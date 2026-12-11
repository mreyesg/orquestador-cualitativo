import { randomUUID } from 'node:crypto';
import type { Db } from '../db/index.ts';
import { recordAudit } from '../audit.ts';
import { getProject } from './projects.ts';
import { DEFAULT_TEMPLATES, DRAFT_MARKER, ProtocolContent, type DocumentKind, type TemplateKind } from '../../shared/protocol.ts';
import type { DocumentVersionMeta, ProtocolDto, TemplateDto } from '../../shared/api.ts';

const HUMAN = { actor: 'human' as const, actorLabel: 'investigador/a' };
const now = () => new Date().toISOString();
const TITLES: Record<DocumentKind, string> = {
  protocol: 'Protocolo y contexto de las entrevistas',
  consent_template: 'Plantilla de consentimiento',
  data_management_template: 'Plantilla de manejo de datos',
};

interface Row { id: string; version_number: number; change_reason: string | null; created_at: string; content: string }

function instrumentId(db: Db, projectId: string, kind: DocumentKind): string | null {
  const r = db.prepare('SELECT id FROM instruments WHERE project_id = ? AND kind = ? ORDER BY created_at LIMIT 1').get(projectId, kind) as { id: string } | undefined;
  return r?.id ?? null;
}

function rows(db: Db, projectId: string, kind: DocumentKind): Row[] {
  const iid = instrumentId(db, projectId, kind);
  if (!iid) return [];
  return db.prepare('SELECT id, version_number, change_reason, created_at, content FROM instrument_versions WHERE instrument_id = ? ORDER BY version_number DESC').all(iid) as Row[];
}

const meta = (r: Row): DocumentVersionMeta => ({ id: r.id, versionNumber: r.version_number, changeReason: r.change_reason, createdAt: r.created_at });

/** Guarda el documento como versión nueva e inmutable (nunca sobrescribe). */
function saveVersion(db: Db, projectId: string, kind: DocumentKind, content: string, changeReason: string | null): void {
  getProject(db, projectId);
  db.transaction(() => {
    let iid = instrumentId(db, projectId, kind);
    if (!iid) {
      iid = randomUUID();
      db.prepare('INSERT INTO instruments (id, project_id, kind, title, created_at) VALUES (?, ?, ?, ?, ?)').run(iid, projectId, kind, TITLES[kind], now());
    }
    const n = (db.prepare('SELECT COALESCE(MAX(version_number), 0) + 1 AS n FROM instrument_versions WHERE instrument_id = ?').get(iid) as { n: number }).n;
    const prev = db.prepare('SELECT id FROM instrument_versions WHERE instrument_id = ? ORDER BY version_number DESC LIMIT 1').get(iid) as { id: string } | undefined;
    const id = randomUUID();
    db.prepare(
      `INSERT INTO instrument_versions (id, instrument_id, version_number, origin, parent_version_id, content, change_reason, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, iid, n, prev ? 'revised' : 'created', prev?.id ?? null, content, changeReason, now());
    recordAudit(db, { projectId, ...HUMAN, action: 'protocol.version_saved', entityType: 'instrument_version', entityId: id, details: { kind, versionNumber: n } });
    db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(now(), projectId);
  })();
}

export function getProtocol(db: Db, projectId: string): ProtocolDto {
  getProject(db, projectId);
  const all = rows(db, projectId, 'protocol');
  const top = all[0];
  return { current: top ? { ...meta(top), content: ProtocolContent.parse(JSON.parse(top.content)) } : null, versions: all.map(meta) };
}

export function saveProtocol(db: Db, projectId: string, content: ProtocolContent, changeReason: string | null): ProtocolDto {
  // Los campos vacíos no se guardan: «sin definir» es un estado válido.
  const fields = Object.fromEntries(Object.entries(content.fields).map(([k, v]) => [k, v?.trim() ?? '']).filter(([, v]) => v));
  saveVersion(db, projectId, 'protocol', JSON.stringify({ fields, artifacts: content.artifacts }), changeReason);
  return getProtocol(db, projectId);
}

export function getTemplate(db: Db, projectId: string, kind: TemplateKind): TemplateDto {
  getProject(db, projectId);
  const all = rows(db, projectId, kind);
  const top = all[0];
  return { kind, current: top ? { ...meta(top), text: top.content } : null, versions: all.map(meta), defaultText: DEFAULT_TEMPLATES[kind], draftMarker: DRAFT_MARKER };
}

/** REQ-081: la plantilla siempre queda marcada como borrador; si la marca falta, se antepone. */
export function saveTemplate(db: Db, projectId: string, kind: TemplateKind, text: string, changeReason: string | null): TemplateDto {
  const body = text.trim();
  const marked = body.startsWith(DRAFT_MARKER) ? body : `${DRAFT_MARKER}\n\n${body}`;
  saveVersion(db, projectId, kind, marked + '\n', changeReason);
  return getTemplate(db, projectId, kind);
}

