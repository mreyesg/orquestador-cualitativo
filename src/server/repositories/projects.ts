import { randomUUID } from 'node:crypto';
import type { Db } from '../db/index.ts';
import { recordAudit } from '../audit.ts';
import { DOSSIER_FIELD_KEYS, type AuditActor, type DossierFieldKey, type EntryPoint, type FieldStatus, type HelpLevel } from '../../shared/dossier.ts';
import { computeIndicator } from '../../shared/indicator.ts';
import type { DossierFieldDto, ListItemDto, ListKind, ProjectDetail, ProjectSummary } from '../../shared/api.ts';

export class NotFoundError extends Error {
  constructor(what: string) {
    super(`${what} no existe`);
    this.name = 'NotFoundError';
  }
}
export class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConflictError';
  }
}

interface ProjectRow { id: string; title: string; help_level: HelpLevel; entry_point: EntryPoint | null; created_at: string; updated_at: string }
interface FieldRow { field_key: DossierFieldKey; value: string | null; status: FieldStatus; updated_at: string }
interface Actor { actor: AuditActor; actorLabel?: string | null }
const HUMAN: Actor = { actor: 'human', actorLabel: 'investigador/a' };

const now = () => new Date().toISOString();
const LIST_TABLE: Record<ListKind, 'research_questions' | 'objectives'> = {
  'research-questions': 'research_questions',
  objectives: 'objectives',
};
const LIST_ENTITY: Record<ListKind, string> = { 'research-questions': 'research_question', objectives: 'objective' };

function requireProject(db: Db, id: string): ProjectRow {
  const row = db.prepare('SELECT * FROM projects WHERE id = ?').get(id) as ProjectRow | undefined;
  if (!row) throw new NotFoundError('El proyecto');
  return row;
}

function touch(db: Db, id: string) {
  db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(now(), id);
}

export function getFields(db: Db, projectId: string): DossierFieldDto[] {
  const rows = db.prepare('SELECT field_key, value, status, updated_at FROM dossier_fields WHERE project_id = ?').all(projectId) as FieldRow[];
  const byKey = new Map(rows.map((r) => [r.field_key, r]));
  // Orden canónico; las claves añadidas después de crear el proyecto aparecen como «sin definir».
  return DOSSIER_FIELD_KEYS.map((key) => {
    const r = byKey.get(key);
    return r ? { key, value: r.value, status: r.status, updatedAt: r.updated_at } : { key, value: null, status: 'unknown' as const, updatedAt: '' };
  });
}

function summarize(db: Db, row: ProjectRow): ProjectSummary {
  const statuses = getFields(db, row.id).map((f) => f.status);
  const count = (sql: string) => (db.prepare(sql).get(row.id) as { n: number }).n;
  const aiPending = count("SELECT COUNT(*) AS n FROM ai_suggestions WHERE project_id = ? AND status = 'suggested'");
  const aiTotal = count('SELECT COUNT(*) AS n FROM ai_suggestions WHERE project_id = ?');
  const changesPending = count(
    `SELECT COUNT(*) AS n FROM proposed_changes pc JOIN instrument_versions v ON v.id = pc.base_version_id
     JOIN instruments i ON i.id = v.instrument_id WHERE i.project_id = ? AND pc.decision = 'pending'`,
  );
  const fieldsPending = statuses.filter((s) => s === 'pending').length;
  const itemsPending =
    count("SELECT COUNT(*) AS n FROM research_questions WHERE project_id = ? AND status = 'pending'") +
    count("SELECT COUNT(*) AS n FROM objectives WHERE project_id = ? AND status = 'pending'");
  return {
    id: row.id,
    title: row.title,
    helpLevel: row.help_level,
    entryPoint: row.entry_point,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    indicator: computeIndicator(statuses),
    aiPending,
    aiTotal,
    pendingDecisions: aiPending + changesPending + fieldsPending + itemsPending,
  };
}

export function listProjects(db: Db): ProjectSummary[] {
  const rows = db.prepare('SELECT * FROM projects ORDER BY updated_at DESC').all() as ProjectRow[];
  return rows.map((r) => summarize(db, r));
}

function listItems(db: Db, kind: ListKind, projectId: string): ListItemDto[] {
  return db
    .prepare(`SELECT id, position, text, status FROM ${LIST_TABLE[kind]} WHERE project_id = ? ORDER BY position`)
    .all(projectId) as ListItemDto[];
}

export function getProject(db: Db, id: string): ProjectDetail {
  const row = requireProject(db, id);
  const count = (table: string) => (db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE project_id = ?`).get(id) as { n: number }).n;
  return {
    ...summarize(db, row),
    fields: getFields(db, id),
    researchQuestions: listItems(db, 'research-questions', id),
    objectives: listItems(db, 'objectives', id),
    counts: {
      instruments: count('instruments'),
      participants: count('participants'),
      transcripts: count('transcripts'),
      codes: count('codes'),
      categories: count('categories'),
    },
  };
}

export function createProject(db: Db, input: { title: string; entryPoint?: EntryPoint | undefined }, by: Actor = HUMAN): ProjectDetail {
  const id = randomUUID();
  const t = now();
  db.transaction(() => {
    db.prepare('INSERT INTO projects (id, title, entry_point, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').run(
      id, input.title, input.entryPoint ?? null, t, t,
    );
    const ins = db.prepare("INSERT INTO dossier_fields (project_id, field_key, value, status, updated_at) VALUES (?, ?, NULL, 'unknown', ?)");
    for (const key of DOSSIER_FIELD_KEYS) ins.run(id, key, t);
    recordAudit(db, { projectId: id, ...by, action: 'project.created', entityType: 'project', entityId: id, details: { title: input.title, entryPoint: input.entryPoint ?? null } });
  })();
  return getProject(db, id);
}

export function updateProject(db: Db, id: string, patch: { title?: string | undefined; helpLevel?: HelpLevel | undefined }, by: Actor = HUMAN): ProjectDetail {
  const before = requireProject(db, id);
  db.transaction(() => {
    const changes: Record<string, { from: unknown; to: unknown }> = {};
    if (patch.title !== undefined && patch.title !== before.title) {
      db.prepare('UPDATE projects SET title = ? WHERE id = ?').run(patch.title, id);
      changes.title = { from: before.title, to: patch.title };
    }
    if (patch.helpLevel !== undefined && patch.helpLevel !== before.help_level) {
      db.prepare('UPDATE projects SET help_level = ? WHERE id = ?').run(patch.helpLevel, id);
      changes.helpLevel = { from: before.help_level, to: patch.helpLevel };
    }
    if (Object.keys(changes).length) {
      touch(db, id);
      recordAudit(db, { projectId: id, ...by, action: 'project.updated', entityType: 'project', entityId: id, details: changes });
    }
  })();
  return getProject(db, id);
}

/** Borra el proyecto solo si `confirmTitle` coincide exactamente con su título (REQ-134). La bitácora se conserva. */
export function deleteProject(db: Db, id: string, confirmTitle: string, by: Actor = HUMAN): void {
  const row = requireProject(db, id);
  if (confirmTitle !== row.title) throw new ConflictError('El título escrito no coincide con el del proyecto');
  db.transaction(() => {
    db.prepare('DELETE FROM projects WHERE id = ?').run(id);
    recordAudit(db, { projectId: id, ...by, action: 'project.deleted', entityType: 'project', entityId: id, details: { title: row.title } });
  })();
}

/** Actualiza campos del expediente; registra en la bitácora solo los que cambian. */
export function setFields(
  db: Db,
  projectId: string,
  fields: { key: DossierFieldKey; value: string | null; status: FieldStatus }[],
  by: Actor = HUMAN,
): DossierFieldDto[] {
  requireProject(db, projectId);
  const current = new Map(getFields(db, projectId).map((f) => [f.key, f]));
  db.transaction(() => {
    let changed = false;
    for (const f of fields) {
      const value = f.value === null || f.value.trim() === '' ? null : f.value;
      const prev = current.get(f.key);
      if (prev && prev.value === value && prev.status === f.status) continue;
      const t = now();
      db.prepare(
        `INSERT INTO dossier_fields (project_id, field_key, value, status, updated_at) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(project_id, field_key) DO UPDATE SET value = excluded.value, status = excluded.status, updated_at = excluded.updated_at`,
      ).run(projectId, f.key, value, f.status, t);
      recordAudit(db, {
        projectId, ...by, action: 'dossier.field_updated', entityType: 'dossier_field', entityId: f.key,
        details: { field: f.key, from: { value: prev?.value ?? null, status: prev?.status ?? 'unknown' }, to: { value, status: f.status } },
      });
      changed = true;
    }
    if (changed) touch(db, projectId);
  })();
  return getFields(db, projectId);
}

export function addListItem(db: Db, kind: ListKind, projectId: string, input: { text: string; status?: FieldStatus | undefined }, by: Actor = HUMAN): ListItemDto {
  requireProject(db, projectId);
  const id = randomUUID();
  const table = LIST_TABLE[kind];
  db.transaction(() => {
    const pos = (db.prepare(`SELECT COALESCE(MAX(position), 0) + 1 AS p FROM ${table} WHERE project_id = ?`).get(projectId) as { p: number }).p;
    db.prepare(`INSERT INTO ${table} (id, project_id, position, text, status, created_at) VALUES (?, ?, ?, ?, ?, ?)`).run(
      id, projectId, pos, input.text, input.status ?? 'pending', now(),
    );
    touch(db, projectId);
    recordAudit(db, { projectId, ...by, action: `${LIST_ENTITY[kind]}.created`, entityType: LIST_ENTITY[kind], entityId: id, details: { text: input.text } });
  })();
  return listItems(db, kind, projectId).find((i) => i.id === id)!;
}

export function updateListItem(db: Db, kind: ListKind, projectId: string, itemId: string, patch: { text?: string | undefined; status?: FieldStatus | undefined }, by: Actor = HUMAN): ListItemDto {
  const table = LIST_TABLE[kind];
  const prev = listItems(db, kind, projectId).find((i) => i.id === itemId);
  if (!prev) throw new NotFoundError('El elemento');
  const next = { text: patch.text ?? prev.text, status: patch.status ?? prev.status };
  if (next.text !== prev.text || next.status !== prev.status) {
    db.transaction(() => {
      db.prepare(`UPDATE ${table} SET text = ?, status = ? WHERE id = ?`).run(next.text, next.status, itemId);
      touch(db, projectId);
      recordAudit(db, { projectId, ...by, action: `${LIST_ENTITY[kind]}.updated`, entityType: LIST_ENTITY[kind], entityId: itemId, details: { from: { text: prev.text, status: prev.status }, to: next } });
    })();
  }
  return listItems(db, kind, projectId).find((i) => i.id === itemId)!;
}

export function deleteListItem(db: Db, kind: ListKind, projectId: string, itemId: string, by: Actor = HUMAN): void {
  const prev = listItems(db, kind, projectId).find((i) => i.id === itemId);
  if (!prev) throw new NotFoundError('El elemento');
  db.transaction(() => {
    db.prepare(`DELETE FROM ${LIST_TABLE[kind]} WHERE id = ?`).run(itemId);
    touch(db, projectId);
    recordAudit(db, { projectId, ...by, action: `${LIST_ENTITY[kind]}.deleted`, entityType: LIST_ENTITY[kind], entityId: itemId, details: { text: prev.text } });
  })();
}
