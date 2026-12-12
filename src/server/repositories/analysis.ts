import { randomUUID } from 'node:crypto';
import type { Db } from '../db/index.ts';
import { recordAudit } from '../audit.ts';
import { ValidationError } from '../routes/validation.ts';
import type { AiProvider } from '../ai/index.ts';
import { AiUnavailableError } from '../ai/index.ts';
import { ConflictError, NotFoundError, getProject } from './projects.ts';
import { getGuide } from './guide.ts';
import { getTranscript } from './transcripts.ts';
import {
  CodeSuggestion, isInterviewerSpeaker, isVerbatim,
  type AnalysisDto, type ApplicationDto, type ApplyInput, type CategoryDto, type CategoryInput, type CellDto, type CellInput, type CodeDto, type CodeInput,
  type CodeOrigin, type CodingDto, type InterpretationDto, type InterpretationInput, type InterpretationPatch, type MemoDto, type MemoTarget,
  type MergeInput, type SearchResultDto, type SegmentRef, type SuggestionDecision, type SuggestionDto,
} from '../../shared/analysis.ts';
import type { AiSuggestionStatus } from '../../shared/dossier.ts';

/** Repositorio del análisis (REQ-100 a REQ-108, REQ-111, REQ-112). Toda operación relevante deja huella en la bitácora. */

const HUMAN = { actor: 'human' as const, actorLabel: 'investigador/a' };
const now = () => new Date().toISOString();
const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
const marks = (n: number) => Array.from({ length: n }, () => '?').join(',');

// ---------- segmentos ----------

interface SegRow { segment_id: string; transcript_id: string; version_number: number; participant_id: string | null; pseudonym: string | null; start_ms: number | null; speaker: string | null; text: string; position: number }
const SEG_SELECT = `SELECT s.id AS segment_id, t.id AS transcript_id, v.version_number, t.participant_id, p.pseudonym, s.start_ms, s.speaker, s.text, s.position
  FROM transcript_segments s JOIN transcript_versions v ON v.id = s.transcript_version_id JOIN transcripts t ON t.id = v.transcript_id
  LEFT JOIN participants p ON p.id = t.participant_id`;
const LATEST = `v.version_number = (SELECT MAX(v2.version_number) FROM transcript_versions v2 WHERE v2.transcript_id = t.id)`;
const toRef = (r: SegRow): SegmentRef => ({
  segmentId: r.segment_id, transcriptId: r.transcript_id, versionNumber: r.version_number, participantId: r.participant_id,
  pseudonym: r.pseudonym, startMs: r.start_ms, speaker: r.speaker, text: r.text,
});

function segRows(db: Db, projectId: string, ids: string[]): Map<string, SegRow> {
  if (ids.length === 0) return new Map();
  const rows = db.prepare(`${SEG_SELECT} WHERE t.project_id = ? AND s.id IN (${marks(ids.length)})`).all(projectId, ...ids) as SegRow[];
  return new Map(rows.map((r) => [r.segment_id, r]));
}

/** Comprueba que todos los segmentos existan en el proyecto; devuelve sus filas en el orden pedido. */
function requireSegments(db: Db, projectId: string, ids: string[], field = 'segmentIds'): SegRow[] {
  const unique = [...new Set(ids)];
  const found = segRows(db, projectId, unique);
  const missing = unique.filter((id) => !found.has(id));
  if (missing.length) throw new ValidationError([`${field}: ${missing.length} segmento(s) no pertenecen al proyecto`]);
  return unique.map((id) => found.get(id)!);
}

const refsOf = (db: Db, projectId: string, ids: string[]) => {
  const found = segRows(db, projectId, ids);
  return ids.flatMap((id) => (found.has(id) ? [toRef(found.get(id)!)] : []));
};

// ---------- códigos ----------

interface CodeRow { id: string; label: string; definition: string | null; origin: CodeOrigin; merged_into_id: string | null; retired_at: string | null; created_at: string; segment_count: number; participant_count: number }
const CODE_SELECT = `SELECT c.*,
  (SELECT COUNT(DISTINCT a.segment_id) FROM code_applications a WHERE a.code_id = c.id AND a.removed_at IS NULL) AS segment_count,
  (SELECT COUNT(DISTINCT t.participant_id) FROM code_applications a JOIN transcript_segments s ON s.id = a.segment_id
     JOIN transcript_versions v ON v.id = s.transcript_version_id JOIN transcripts t ON t.id = v.transcript_id
     WHERE a.code_id = c.id AND a.removed_at IS NULL AND t.participant_id IS NOT NULL) AS participant_count
  FROM codes c`;

function codeDto(db: Db, r: CodeRow): CodeDto {
  const categoryIds = (db.prepare('SELECT category_id FROM category_codes WHERE code_id = ?').all(r.id) as { category_id: string }[]).map((x) => x.category_id);
  return {
    id: r.id, label: r.label, definition: r.definition, origin: r.origin, mergedIntoId: r.merged_into_id, retiredAt: r.retired_at, createdAt: r.created_at,
    segmentCount: r.segment_count, participantCount: r.participant_count, categoryIds,
  };
}

export function listCodes(db: Db, projectId: string): CodeDto[] {
  return (db.prepare(`${CODE_SELECT} WHERE c.project_id = ? ORDER BY c.label COLLATE NOCASE`).all(projectId) as CodeRow[]).map((r) => codeDto(db, r));
}

function codeRow(db: Db, projectId: string, codeId: string): CodeRow {
  const r = db.prepare(`${CODE_SELECT} WHERE c.id = ? AND c.project_id = ?`).get(codeId, projectId) as CodeRow | undefined;
  if (!r) throw new NotFoundError('El código');
  return r;
}

function activeCode(db: Db, projectId: string, codeId: string): CodeRow {
  const r = codeRow(db, projectId, codeId);
  if (r.retired_at || r.merged_into_id) throw new ConflictError(`El código «${r.label}» está retirado o fusionado; no admite cambios.`);
  return r;
}

const findActiveByLabel = (db: Db, projectId: string, label: string) =>
  (db.prepare('SELECT id, label FROM codes WHERE project_id = ? AND retired_at IS NULL AND merged_into_id IS NULL').all(projectId) as { id: string; label: string }[])
    .find((c) => fold(c.label.trim()) === fold(label.trim()));

function insertCode(db: Db, projectId: string, input: CodeInput, origin: CodeOrigin, via: string | null): string {
  if (findActiveByLabel(db, projectId, input.label)) throw new ConflictError(`Ya existe un código activo llamado «${input.label}».`);
  const id = randomUUID();
  db.prepare('INSERT INTO codes (id, project_id, label, definition, origin, created_at) VALUES (?, ?, ?, ?, ?, ?)')
    .run(id, projectId, input.label.trim(), input.definition?.trim() || null, origin, now());
  recordAudit(db, { projectId, ...HUMAN, action: 'code.created', entityType: 'code', entityId: id, details: { label: input.label.trim(), origin, ...(via ? { suggestionId: via } : {}) } });
  return id;
}

export function createCode(db: Db, projectId: string, input: CodeInput): CodeDto {
  getProject(db, projectId);
  const id = db.transaction(() => insertCode(db, projectId, input, 'human', null))();
  return codeDto(db, codeRow(db, projectId, id));
}

function insertApplications(db: Db, projectId: string, codeId: string, segmentIds: string[], origin: CodeOrigin, suggestionId: string | null): string[] {
  const existing = new Set((db.prepare('SELECT segment_id FROM code_applications WHERE code_id = ? AND removed_at IS NULL').all(codeId) as { segment_id: string }[]).map((r) => r.segment_id));
  const added: string[] = [];
  const ins = db.prepare('INSERT INTO code_applications (id, code_id, segment_id, origin, ai_suggestion_id, created_at) VALUES (?, ?, ?, ?, ?, ?)');
  for (const segmentId of segmentIds) {
    if (existing.has(segmentId)) continue;
    ins.run(randomUUID(), codeId, segmentId, origin, suggestionId, now());
    existing.add(segmentId);
    added.push(segmentId);
  }
  return added;
}

/** Aplica un código a uno o varios segmentos (REQ-101). Los segmentos ya codificados con ese código se omiten. */
export function applyCode(db: Db, projectId: string, input: ApplyInput): { added: number; skipped: number } {
  const code = activeCode(db, projectId, input.codeId);
  requireSegments(db, projectId, input.segmentIds);
  return db.transaction(() => {
    const added = insertApplications(db, projectId, code.id, [...new Set(input.segmentIds)], 'human', null);
    if (added.length) recordAudit(db, { projectId, ...HUMAN, action: 'code.applied', entityType: 'code', entityId: code.id, details: { label: code.label, segments: added.length } });
    return { added: added.length, skipped: new Set(input.segmentIds).size - added.length };
  })();
}

export function removeApplication(db: Db, projectId: string, applicationId: string): void {
  const r = db.prepare(`SELECT a.id, a.code_id, c.label FROM code_applications a JOIN codes c ON c.id = a.code_id WHERE a.id = ? AND c.project_id = ? AND a.removed_at IS NULL`)
    .get(applicationId, projectId) as { id: string; code_id: string; label: string } | undefined;
  if (!r) throw new NotFoundError('La aplicación del código');
  db.transaction(() => {
    db.prepare('UPDATE code_applications SET removed_at = ? WHERE id = ?').run(now(), r.id);
    recordAudit(db, { projectId, ...HUMAN, action: 'code.unapplied', entityType: 'code', entityId: r.code_id, details: { label: r.label } });
  })();
}

/**
 * Fusiona un código en otro (REQ-101). Las aplicaciones del código de origen se reproducen en el de destino
 * y las originales se marcan como retiradas, de modo que se conserva el rastro; las categorías se heredan.
 */
export function mergeCode(db: Db, projectId: string, sourceId: string, input: MergeInput): CodeDto {
  if (sourceId === input.targetCodeId) throw new ValidationError(['targetCodeId: un código no se fusiona consigo mismo']);
  const source = activeCode(db, projectId, sourceId);
  const target = activeCode(db, projectId, input.targetCodeId);
  db.transaction(() => {
    const apps = db.prepare('SELECT id, segment_id, origin, ai_suggestion_id FROM code_applications WHERE code_id = ? AND removed_at IS NULL').all(source.id) as
      { id: string; segment_id: string; origin: CodeOrigin; ai_suggestion_id: string | null }[];
    let moved = 0;
    for (const a of apps) {
      moved += insertApplications(db, projectId, target.id, [a.segment_id], a.origin, a.ai_suggestion_id).length;
      db.prepare('UPDATE code_applications SET removed_at = ? WHERE id = ?').run(now(), a.id);
    }
    db.prepare('INSERT OR IGNORE INTO category_codes (category_id, code_id) SELECT category_id, ? FROM category_codes WHERE code_id = ?').run(target.id, source.id);
    db.prepare('UPDATE codes SET merged_into_id = ?, retired_at = ? WHERE id = ?').run(target.id, now(), source.id);
    recordAudit(db, {
      projectId, ...HUMAN, action: 'code.merged', entityType: 'code', entityId: source.id,
      details: { label: source.label, into: target.label, intoId: target.id, moved, reason: input.reason ?? null },
    });
  })();
  return codeDto(db, codeRow(db, projectId, target.id));
}

/** Retira un código: deja de poder aplicarse y no entra en los conteos, pero sus aplicaciones se conservan como rastro. */
export function retireCode(db: Db, projectId: string, codeId: string, reason: string | null | undefined): CodeDto {
  const code = activeCode(db, projectId, codeId);
  db.transaction(() => {
    db.prepare('UPDATE codes SET retired_at = ? WHERE id = ?').run(now(), code.id);
    recordAudit(db, { projectId, ...HUMAN, action: 'code.retired', entityType: 'code', entityId: code.id, details: { label: code.label, reason: reason ?? null } });
  })();
  return codeDto(db, codeRow(db, projectId, code.id));
}

// ---------- sugerencias de IA (REQ-111, REQ-112) ----------

interface SuggestionRow {
  id: string; task: 'suggest_codes'; transcript_id: string | null; provider: string; model: string | null; model_version: string | null;
  status: AiSuggestionStatus; payload: string; final_payload: string | null; decided_by: string | null; decided_at: string | null; created_at: string;
}

function suggestionDto(db: Db, projectId: string, r: SuggestionRow): SuggestionDto {
  const ids = (db.prepare('SELECT e.segment_id FROM ai_suggestion_evidence e JOIN transcript_segments s ON s.id = e.segment_id WHERE e.suggestion_id = ? ORDER BY s.position').all(r.id) as { segment_id: string }[]).map((x) => x.segment_id);
  return {
    id: r.id, task: r.task, transcriptId: r.transcript_id, provider: r.provider, model: r.model, modelVersion: r.model_version, status: r.status,
    payload: CodeSuggestion.parse(JSON.parse(r.payload)), finalPayload: r.final_payload ? CodeSuggestion.parse(JSON.parse(r.final_payload)) : null,
    decidedBy: r.decided_by, decidedAt: r.decided_at, createdAt: r.created_at, evidence: refsOf(db, projectId, ids),
  };
}

export function listSuggestions(db: Db, projectId: string, transcriptId: string): SuggestionDto[] {
  return (db.prepare('SELECT * FROM ai_suggestions WHERE project_id = ? AND transcript_id = ? ORDER BY created_at DESC, rowid ASC').all(projectId, transcriptId) as SuggestionRow[])
    .map((r) => suggestionDto(db, projectId, r));
}

function latestSegments(db: Db, projectId: string, transcriptId: string): SegRow[] {
  const rows = db.prepare(`${SEG_SELECT} WHERE t.project_id = ? AND t.id = ? AND ${LATEST} ORDER BY s.position`).all(projectId, transcriptId) as SegRow[];
  if (rows.length === 0) {
    if (!db.prepare('SELECT 1 FROM transcripts WHERE id = ? AND project_id = ?').get(transcriptId, projectId)) throw new NotFoundError('La transcripción');
  }
  return rows;
}

/**
 * Pide sugerencias de códigos para la última versión de una transcripción. Cada código sugerido se guarda como
 * una AiSuggestion en estado «suggested» con su evidencia; nada se aplica hasta una decisión humana (REQ-112).
 */
export async function requestSuggestions(db: Db, provider: AiProvider | null, projectId: string, transcriptId: string): Promise<SuggestionDto[]> {
  getProject(db, projectId);
  if (!provider) throw new AiUnavailableError();
  const segments = latestSegments(db, projectId, transcriptId);
  if (segments.length === 0) throw new ConflictError('La transcripción no tiene segmentos que analizar.');
  const existingCodes = (db.prepare('SELECT label, definition FROM codes WHERE project_id = ? AND retired_at IS NULL AND merged_into_id IS NULL').all(projectId)) as { label: string; definition: string | null }[];
  const researchQuestions = (db.prepare('SELECT text FROM research_questions WHERE project_id = ? ORDER BY position').all(projectId) as { text: string }[]).map((r) => r.text);
  const result = await provider.suggestCodes({ segments: segments.map((s) => ({ id: s.segment_id, speaker: s.speaker, text: s.text })), existingCodes, researchQuestions });

  // Solo se guarda lo que respeta el contrato y cita segmentos reales de esta versión.
  // Los turnos de quien entrevista no cuentan como evidencia de lo que dice la persona participante.
  const valid = new Set(segments.filter((s) => !isInterviewerSpeaker(s.speaker)).map((s) => s.segment_id));
  const clean = result.output.suggestions.flatMap((s) => {
    const parsed = CodeSuggestion.safeParse({ ...s, segmentIds: [...new Set(s.segmentIds)].filter((id) => valid.has(id)) });
    return parsed.success ? [parsed.data] : [];
  });
  const versionId = (db.prepare('SELECT s.transcript_version_id AS v FROM transcript_segments s WHERE s.id = ?').get(segments[0]!.segment_id) as { v: string }).v;
  const ids = db.transaction(() => {
    const created = clean.map((s) => {
      const id = randomUUID();
      db.prepare(`INSERT INTO ai_suggestions (id, project_id, task, inputs, provider, model, model_version, payload, status, created_at, transcript_id)
        VALUES (?, ?, 'suggest_codes', ?, ?, ?, ?, ?, 'suggested', ?, ?)`).run(
        id, projectId, JSON.stringify({ transcriptId, versionId, segmentIds: segments.map((x) => x.segment_id) }),
        provider.id, result.model, result.modelVersion, JSON.stringify(s), now(), transcriptId,
      );
      const ev = db.prepare('INSERT INTO ai_suggestion_evidence (suggestion_id, segment_id) VALUES (?, ?)');
      for (const seg of s.segmentIds) ev.run(id, seg);
      return id;
    });
    recordAudit(db, {
      projectId, actor: 'ai', actorLabel: provider.id, action: 'ai.suggestions_created', entityType: 'transcript', entityId: transcriptId,
      details: { provider: provider.id, model: result.model, count: created.length, discarded: result.output.suggestions.length - clean.length, remote: provider.kind === 'remote' },
    });
    return created;
  })();
  return ids.map((id) => suggestionDto(db, projectId, db.prepare('SELECT * FROM ai_suggestions WHERE id = ?').get(id) as SuggestionRow));
}

/** Acepta, modifica o rechaza una sugerencia. Solo aceptar o modificar cambia el expediente (REQ-102, REQ-112). */
export function decideSuggestion(db: Db, projectId: string, suggestionId: string, decision: SuggestionDecision): SuggestionDto {
  const r = db.prepare('SELECT * FROM ai_suggestions WHERE id = ? AND project_id = ?').get(suggestionId, projectId) as SuggestionRow | undefined;
  if (!r) throw new NotFoundError('La sugerencia');
  if (r.status !== 'suggested') throw new ConflictError('Esta sugerencia ya tiene una decisión registrada.');
  const payload = CodeSuggestion.parse(JSON.parse(r.payload));
  db.transaction(() => {
    if (decision.decision === 'reject') {
      db.prepare("UPDATE ai_suggestions SET status = 'rejected', decided_by = ?, decided_at = ? WHERE id = ?").run(HUMAN.actorLabel, now(), r.id);
      recordAudit(db, { projectId, ...HUMAN, action: 'ai.suggestion_rejected', entityType: 'ai_suggestion', entityId: r.id, details: { label: payload.label, reason: decision.reason ?? null } });
      return;
    }
    const final = decision.decision === 'accept' ? payload : { label: decision.label, definition: decision.definition, rationale: payload.rationale, segmentIds: [...new Set(decision.segmentIds)] };
    requireSegments(db, projectId, final.segmentIds);
    const origin: CodeOrigin = decision.decision === 'accept' ? 'ai_accepted' : 'ai_modified';
    const existing = findActiveByLabel(db, projectId, final.label);
    const codeId = existing?.id ?? insertCode(db, projectId, { label: final.label, definition: final.definition || null }, origin, r.id);
    const added = insertApplications(db, projectId, codeId, final.segmentIds, origin, r.id);
    const status = decision.decision === 'accept' ? 'accepted' : 'modified';
    db.prepare('UPDATE ai_suggestions SET status = ?, final_payload = ?, decided_by = ?, decided_at = ? WHERE id = ?').run(status, JSON.stringify(final), HUMAN.actorLabel, now(), r.id);
    recordAudit(db, {
      projectId, ...HUMAN, action: `ai.suggestion_${status}`, entityType: 'ai_suggestion', entityId: r.id,
      details: { label: payload.label, finalLabel: final.label, codeId, segments: added.length, reusedCode: Boolean(existing) },
    });
  })();
  return suggestionDto(db, projectId, db.prepare('SELECT * FROM ai_suggestions WHERE id = ?').get(r.id) as SuggestionRow);
}

// ---------- vista de codificación (REQ-100) ----------

export function getCoding(db: Db, projectId: string, transcriptId: string): CodingDto {
  const transcript = getTranscript(db, projectId, transcriptId);
  const segIds = transcript.segments.map((s) => s.id);
  const applications = segIds.length === 0 ? [] : (db.prepare(`SELECT a.* FROM code_applications a WHERE a.removed_at IS NULL AND a.segment_id IN (${marks(segIds.length)}) ORDER BY a.created_at`).all(...segIds) as {
    id: string; code_id: string; segment_id: string; origin: CodeOrigin; ai_suggestion_id: string | null; created_at: string;
  }[]).map((a): ApplicationDto => ({ id: a.id, codeId: a.code_id, segmentId: a.segment_id, origin: a.origin, aiSuggestionId: a.ai_suggestion_id, createdAt: a.created_at }));
  const older = (db.prepare(`SELECT COUNT(*) AS n FROM code_applications a JOIN transcript_segments s ON s.id = a.segment_id JOIN transcript_versions v ON v.id = s.transcript_version_id
    WHERE v.transcript_id = ? AND v.id <> ? AND a.removed_at IS NULL`).get(transcriptId, transcript.version.id) as { n: number }).n;
  return { transcript, applications, olderVersionApplications: older, suggestions: listSuggestions(db, projectId, transcriptId) };
}

// ---------- categorías (REQ-104) ----------

interface CategoryRow { id: string; label: string; definition: string | null; kind: 'deductive' | 'emergent'; source_guide_item_id: string | null; created_at: string; item_text: string | null }

function categoryDto(db: Db, r: CategoryRow): CategoryDto {
  const codeIds = (db.prepare('SELECT code_id FROM category_codes WHERE category_id = ?').all(r.id) as { code_id: string }[]).map((x) => x.code_id);
  return { id: r.id, label: r.label, definition: r.definition, kind: r.kind, sourceGuideItemId: r.source_guide_item_id, sourceGuideItemText: r.item_text, codeIds, createdAt: r.created_at };
}
const CAT_SELECT = 'SELECT c.*, gi.text AS item_text FROM categories c LEFT JOIN guide_items gi ON gi.id = c.source_guide_item_id';

export function listCategories(db: Db, projectId: string): CategoryDto[] {
  return (db.prepare(`${CAT_SELECT} WHERE c.project_id = ? ORDER BY c.kind, c.created_at, c.rowid`).all(projectId) as CategoryRow[]).map((r) => categoryDto(db, r));
}

function categoryRow(db: Db, projectId: string, id: string): CategoryRow {
  const r = db.prepare(`${CAT_SELECT} WHERE c.id = ? AND c.project_id = ?`).get(id, projectId) as CategoryRow | undefined;
  if (!r) throw new NotFoundError('La categoría');
  return r;
}

export function createCategory(db: Db, projectId: string, input: CategoryInput): CategoryDto {
  getProject(db, projectId);
  if (input.sourceGuideItemId) {
    const ok = db.prepare(`SELECT 1 FROM guide_items gi JOIN instrument_versions v ON v.id = gi.instrument_version_id JOIN instruments i ON i.id = v.instrument_id
      WHERE gi.id = ? AND i.project_id = ? AND i.kind = 'interview_guide'`).get(input.sourceGuideItemId, projectId);
    if (!ok) throw new ValidationError(['sourceGuideItemId: el ítem no pertenece a la guía del proyecto']);
  }
  const exists = (db.prepare('SELECT label FROM categories WHERE project_id = ?').all(projectId) as { label: string }[]).some((c) => fold(c.label) === fold(input.label));
  if (exists) throw new ConflictError(`Ya existe una categoría llamada «${input.label}».`);
  const id = randomUUID();
  db.transaction(() => {
    db.prepare('INSERT INTO categories (id, project_id, label, definition, kind, source_guide_item_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id, projectId, input.label.trim(), input.definition?.trim() || null, input.kind, input.sourceGuideItemId ?? null, now());
    recordAudit(db, { projectId, ...HUMAN, action: 'category.created', entityType: 'category', entityId: id, details: { label: input.label.trim(), kind: input.kind, fromGuide: Boolean(input.sourceGuideItemId) } });
  })();
  return categoryDto(db, categoryRow(db, projectId, id));
}

export function setCategoryCodes(db: Db, projectId: string, categoryId: string, codeIds: string[]): CategoryDto {
  const cat = categoryRow(db, projectId, categoryId);
  const wanted = [...new Set(codeIds)];
  for (const id of wanted) codeRow(db, projectId, id);
  const current = new Set(categoryDto(db, cat).codeIds);
  const added = wanted.filter((id) => !current.has(id));
  const removed = [...current].filter((id) => !wanted.includes(id));
  if (added.length + removed.length > 0) {
    db.transaction(() => {
      for (const id of added) db.prepare('INSERT INTO category_codes (category_id, code_id) VALUES (?, ?)').run(cat.id, id);
      for (const id of removed) db.prepare('DELETE FROM category_codes WHERE category_id = ? AND code_id = ?').run(cat.id, id);
      recordAudit(db, { projectId, ...HUMAN, action: 'category.codes_changed', entityType: 'category', entityId: cat.id, details: { label: cat.label, added: added.length, removed: removed.length } });
    })();
  }
  return categoryDto(db, categoryRow(db, projectId, cat.id));
}

// ---------- memos (REQ-103) ----------

interface MemoRow { id: string; title: string; body: string; target_type: MemoTarget; target_id: string | null; created_at: string; updated_at: string }

function targetLabel(db: Db, projectId: string, type: MemoTarget, id: string | null): string | null {
  if (!id) return null;
  const one = (sql: string) => (db.prepare(sql).get(id, projectId) as { l: string } | undefined)?.l ?? null;
  switch (type) {
    case 'code': return one('SELECT label AS l FROM codes WHERE id = ? AND project_id = ?');
    case 'category': return one('SELECT label AS l FROM categories WHERE id = ? AND project_id = ?');
    case 'participant': return one('SELECT pseudonym AS l FROM participants WHERE id = ? AND project_id = ?');
    case 'segment': {
      const r = segRows(db, projectId, [id]).get(id);
      return r ? `${r.pseudonym ?? '—'} · ${r.text.length > 60 ? `${r.text.slice(0, 57)}…` : r.text}` : null;
    }
    default: return null;
  }
}

const memoDto = (db: Db, projectId: string, r: MemoRow): MemoDto => ({
  id: r.id, title: r.title, body: r.body, targetType: r.target_type, targetId: r.target_id, targetLabel: targetLabel(db, projectId, r.target_type, r.target_id),
  createdAt: r.created_at, updatedAt: r.updated_at,
});

export function listMemos(db: Db, projectId: string): MemoDto[] {
  return (db.prepare('SELECT * FROM memos WHERE project_id = ? ORDER BY updated_at DESC, rowid DESC').all(projectId) as MemoRow[]).map((r) => memoDto(db, projectId, r));
}

export function createMemo(db: Db, projectId: string, input: { title: string; body: string; targetType: MemoTarget; targetId?: string | null | undefined }): MemoDto {
  getProject(db, projectId);
  const targetId = input.targetType === 'project' ? null : input.targetId ?? null;
  if (targetId && targetLabel(db, projectId, input.targetType, targetId) === null) throw new ValidationError(['targetId: el destino del memo no pertenece al proyecto']);
  const id = randomUUID();
  const ts = now();
  db.transaction(() => {
    db.prepare('INSERT INTO memos (id, project_id, title, body, target_type, target_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(id, projectId, input.title.trim(), input.body.trim(), input.targetType, targetId, ts, ts);
    recordAudit(db, { projectId, ...HUMAN, action: 'memo.created', entityType: 'memo', entityId: id, details: { title: input.title.trim(), targetType: input.targetType } });
  })();
  return memoDto(db, projectId, db.prepare('SELECT * FROM memos WHERE id = ?').get(id) as MemoRow);
}

export function updateMemo(db: Db, projectId: string, memoId: string, patch: { title?: string | undefined; body?: string | undefined }): MemoDto {
  const r = db.prepare('SELECT * FROM memos WHERE id = ? AND project_id = ?').get(memoId, projectId) as MemoRow | undefined;
  if (!r) throw new NotFoundError('El memo');
  db.transaction(() => {
    db.prepare('UPDATE memos SET title = ?, body = ?, updated_at = ? WHERE id = ?').run(patch.title?.trim() ?? r.title, patch.body?.trim() ?? r.body, now(), r.id);
    recordAudit(db, { projectId, ...HUMAN, action: 'memo.updated', entityType: 'memo', entityId: r.id, details: { title: patch.title?.trim() ?? r.title } });
  })();
  return memoDto(db, projectId, db.prepare('SELECT * FROM memos WHERE id = ?').get(r.id) as MemoRow);
}

// ---------- matriz Framework (REQ-105) ----------

interface CellRow { id: string; participant_id: string; category_id: string; summary: string; updated_at: string }

function cellDto(db: Db, projectId: string, r: CellRow): CellDto {
  const ids = (db.prepare('SELECT cs.segment_id FROM framework_cell_segments cs JOIN transcript_segments s ON s.id = cs.segment_id WHERE cs.cell_id = ? ORDER BY s.start_ms, s.position').all(r.id) as { segment_id: string }[]).map((x) => x.segment_id);
  return { id: r.id, participantId: r.participant_id, categoryId: r.category_id, summary: r.summary, updatedAt: r.updated_at, segments: refsOf(db, projectId, ids) };
}

export function listCells(db: Db, projectId: string): CellDto[] {
  return (db.prepare('SELECT * FROM framework_matrix_cells WHERE project_id = ? ORDER BY updated_at').all(projectId) as CellRow[]).map((r) => cellDto(db, projectId, r));
}

/** Guarda el resumen de una celda participante × categoría y sus segmentos de origen, que deben ser de ese participante. */
export function saveCell(db: Db, projectId: string, input: CellInput): CellDto {
  const part = db.prepare('SELECT pseudonym FROM participants WHERE id = ? AND project_id = ?').get(input.participantId, projectId) as { pseudonym: string } | undefined;
  if (!part) throw new ValidationError(['participantId: el participante no pertenece al proyecto']);
  const cat = categoryRow(db, projectId, input.categoryId);
  const segs = requireSegments(db, projectId, input.segmentIds);
  if (segs.some((s) => s.participant_id !== input.participantId)) throw new ValidationError([`segmentIds: todos los segmentos deben ser de ${part.pseudonym}`]);
  if (!input.summary && segs.length === 0) throw new ValidationError(['summary: escribe un resumen o vincula al menos un segmento']);
  const existing = db.prepare('SELECT * FROM framework_matrix_cells WHERE participant_id = ? AND category_id = ?').get(input.participantId, input.categoryId) as CellRow | undefined;
  const id = existing?.id ?? randomUUID();
  db.transaction(() => {
    if (existing) db.prepare('UPDATE framework_matrix_cells SET summary = ?, updated_at = ? WHERE id = ?').run(input.summary, now(), id);
    else db.prepare('INSERT INTO framework_matrix_cells (id, project_id, participant_id, category_id, summary, updated_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, projectId, input.participantId, input.categoryId, input.summary, now());
    db.prepare('DELETE FROM framework_cell_segments WHERE cell_id = ?').run(id);
    for (const s of segs) db.prepare('INSERT INTO framework_cell_segments (cell_id, segment_id) VALUES (?, ?)').run(id, s.segment_id);
    recordAudit(db, {
      projectId, ...HUMAN, action: 'matrix.cell_saved', entityType: 'framework_cell', entityId: id,
      details: { participant: part.pseudonym, category: cat.label, segments: segs.length, previousSummary: existing?.summary ?? null },
    });
  })();
  return cellDto(db, projectId, db.prepare('SELECT * FROM framework_matrix_cells WHERE id = ?').get(id) as CellRow);
}

// ---------- interpretaciones (REQ-106, REQ-107) ----------

interface InterpRow { id: string; kind: InterpretationDto['kind']; text: string; status: InterpretationDto['status']; created_at: string; updated_at: string }

function interpretationDto(db: Db, projectId: string, r: InterpRow): InterpretationDto {
  const ev = db.prepare('SELECT segment_id, quote FROM interpretation_evidence WHERE interpretation_id = ? ORDER BY rowid').all(r.id) as { segment_id: string; quote: string | null }[];
  const refs = new Map(refsOf(db, projectId, ev.map((e) => e.segment_id)).map((x) => [x.segmentId, x]));
  return {
    id: r.id, kind: r.kind, text: r.text, status: r.status, createdAt: r.created_at, updatedAt: r.updated_at,
    evidence: ev.flatMap((e) => (refs.has(e.segment_id) ? [{ ...refs.get(e.segment_id)!, quote: e.quote }] : [])),
  };
}

export function listInterpretations(db: Db, projectId: string): InterpretationDto[] {
  return (db.prepare('SELECT * FROM interpretations WHERE project_id = ? ORDER BY created_at, rowid').all(projectId) as InterpRow[]).map((r) => interpretationDto(db, projectId, r));
}

/** Registra una interpretación provisional, explicación alternativa, caso negativo o límite con citas textuales. */
export function createInterpretation(db: Db, projectId: string, input: InterpretationInput): InterpretationDto {
  getProject(db, projectId);
  const segs = requireSegments(db, projectId, input.evidence.map((e) => e.segmentId), 'evidence');
  const bySeg = new Map(segs.map((s) => [s.segment_id, s]));
  if (new Set(input.evidence.map((e) => e.segmentId)).size !== input.evidence.length) throw new ValidationError(['evidence: cada segmento se cita una sola vez']);
  const bad = input.evidence.flatMap((e, i) => (isVerbatim(e.quote, bySeg.get(e.segmentId)!.text) ? [] : [`evidence.${i}.quote: la cita no aparece textualmente en el segmento`]));
  if (bad.length) throw new ValidationError(bad);
  const id = randomUUID();
  const ts = now();
  db.transaction(() => {
    db.prepare("INSERT INTO interpretations (id, project_id, kind, text, status, created_at, updated_at) VALUES (?, ?, ?, ?, 'provisional', ?, ?)").run(id, projectId, input.kind, input.text, ts, ts);
    for (const e of input.evidence) db.prepare('INSERT INTO interpretation_evidence (interpretation_id, segment_id, quote) VALUES (?, ?, ?)').run(id, e.segmentId, e.quote);
    recordAudit(db, { projectId, ...HUMAN, action: 'interpretation.created', entityType: 'interpretation', entityId: id, details: { kind: input.kind, quotes: input.evidence.length } });
  })();
  return interpretationDto(db, projectId, db.prepare('SELECT * FROM interpretations WHERE id = ?').get(id) as InterpRow);
}

/** Cambia estado o texto; el texto anterior queda en la bitácora para no perder cómo evolucionó la interpretación. */
export function updateInterpretation(db: Db, projectId: string, id: string, patch: InterpretationPatch): InterpretationDto {
  const r = db.prepare('SELECT * FROM interpretations WHERE id = ? AND project_id = ?').get(id, projectId) as InterpRow | undefined;
  if (!r) throw new NotFoundError('La interpretación');
  const status = patch.status ?? (patch.text !== undefined && patch.text !== r.text && r.status === 'provisional' ? 'revised' : r.status);
  db.transaction(() => {
    db.prepare('UPDATE interpretations SET text = ?, status = ?, updated_at = ? WHERE id = ?').run(patch.text ?? r.text, status, now(), r.id);
    recordAudit(db, {
      projectId, ...HUMAN, action: 'interpretation.updated', entityType: 'interpretation', entityId: r.id,
      details: { kind: r.kind, from: r.status, to: status, ...(patch.text !== undefined && patch.text !== r.text ? { previousText: r.text } : {}), reason: patch.reason ?? null },
    });
  })();
  return interpretationDto(db, projectId, db.prepare('SELECT * FROM interpretations WHERE id = ?').get(r.id) as InterpRow);
}

// ---------- búsqueda de datos que no encajan (REQ-106) ----------

/** Busca en la última versión de cada transcripción, sin distinguir acentos; opcionalmente solo segmentos sin codificar. */
export function searchSegments(db: Db, projectId: string, q: string, uncodedOnly: boolean): SearchResultDto {
  getProject(db, projectId);
  const LIMIT = 200;
  const rows = db.prepare(`${SEG_SELECT} WHERE t.project_id = ? AND ${LATEST} ORDER BY p.pseudonym, t.created_at, s.position`).all(projectId) as SegRow[];
  const codes = new Map<string, string[]>();
  for (const a of db.prepare(`SELECT a.segment_id, a.code_id FROM code_applications a JOIN codes c ON c.id = a.code_id
    WHERE c.project_id = ? AND a.removed_at IS NULL AND c.retired_at IS NULL AND c.merged_into_id IS NULL`).all(projectId) as { segment_id: string; code_id: string }[]) {
    codes.set(a.segment_id, [...(codes.get(a.segment_id) ?? []), a.code_id]);
  }
  const needle = fold(q.trim());
  const hits = rows.filter((r) => (!needle || fold(r.text).includes(needle)) && (!uncodedOnly || !codes.has(r.segment_id)));
  return { segments: hits.slice(0, LIMIT).map((r) => ({ ...toRef(r), codeIds: codes.get(r.segment_id) ?? [] })), truncated: hits.length > LIMIT };
}

// ---------- vista general ----------

export function getAnalysis(db: Db, projectId: string): AnalysisDto {
  getProject(db, projectId);
  const transcripts = (db.prepare(`SELECT t.id, t.participant_id, p.pseudonym,
      (SELECT MAX(version_number) FROM transcript_versions v WHERE v.transcript_id = t.id) AS latest
    FROM transcripts t LEFT JOIN participants p ON p.id = t.participant_id WHERE t.project_id = ? ORDER BY p.pseudonym, t.created_at`).all(projectId) as
    { id: string; participant_id: string | null; pseudonym: string | null; latest: number }[]).map((t) => {
    const counts = db.prepare(`SELECT COUNT(*) AS total,
        SUM(EXISTS (SELECT 1 FROM code_applications a JOIN codes c ON c.id = a.code_id WHERE a.segment_id = s.id AND a.removed_at IS NULL AND c.retired_at IS NULL AND c.merged_into_id IS NULL)) AS coded
      FROM transcript_segments s JOIN transcript_versions v ON v.id = s.transcript_version_id WHERE v.transcript_id = ? AND v.version_number = ?`).get(t.id, t.latest) as { total: number; coded: number | null };
    const pending = (db.prepare("SELECT COUNT(*) AS n FROM ai_suggestions WHERE transcript_id = ? AND status = 'suggested'").get(t.id) as { n: number }).n;
    return { id: t.id, participantId: t.participant_id, pseudonym: t.pseudonym, latestVersionNumber: t.latest, segmentCount: counts.total, codedSegmentCount: counts.coded ?? 0, pendingSuggestions: pending };
  });
  const guide = getGuide(db, projectId).current;
  return {
    codes: listCodes(db, projectId),
    categories: listCategories(db, projectId),
    memos: listMemos(db, projectId),
    cells: listCells(db, projectId),
    interpretations: listInterpretations(db, projectId),
    participants: db.prepare('SELECT id, pseudonym FROM participants WHERE project_id = ? ORDER BY pseudonym').all(projectId) as { id: string; pseudonym: string }[],
    transcripts,
    guideItems: guide ? guide.items.map((i) => ({ id: i.id, position: i.position, text: i.text })) : [],
    pendingSuggestions: (db.prepare("SELECT COUNT(*) AS n FROM ai_suggestions WHERE project_id = ? AND status = 'suggested'").get(projectId) as { n: number }).n,
  };
}
