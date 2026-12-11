import { randomUUID } from 'node:crypto';
import type { Db } from '../db/index.ts';
import { recordAudit } from '../audit.ts';
import { ConflictError, NotFoundError, addListItem, getFields, getProject, setFields } from './projects.ts';
import { ValidationError } from '../routes/validation.ts';
import { parseDraft, type ExtractedFieldKey } from '../../shared/draft-parser.ts';
import { applyDecisions, computeAlignment, detectRisks, normalize, proposeChanges, type DecidedChange, type MatrixItem } from '../../shared/guide.ts';
import type { GuideItemInput } from '../../shared/guide.ts';
import type { ChangeDto, GuideDto, GuideVersionDto, GuideVersionSummary, ImportResult, ListItemDto, ReviewDto } from '../../shared/api.ts';
import type { DossierFieldKey } from '../../shared/dossier.ts';

const RULES_VERSION = 'guide-review-rules-1';
const now = () => new Date().toISOString();
const HUMAN = { actor: 'human' as const, actorLabel: 'investigador/a' };
const IMPORTER = { actor: 'system' as const, actorLabel: 'importador' };

interface VersionRow {
  id: string; instrument_id: string; version_number: number; origin: GuideVersionDto['origin']; parent_version_id: string | null;
  source_filename: string | null; content: string; change_reason: string | null; created_at: string; source_text: string | null;
}
interface ItemRow {
  id: string; position: number; text: string; item_type: MatrixItem['itemType']; research_question_id: string | null; objective_id: string | null;
  expected_evidence: string | null; language_notes: string | null; estimated_minutes: number | null;
}

function guideInstrumentId(db: Db, projectId: string): string | null {
  const row = db.prepare("SELECT id FROM instruments WHERE project_id = ? AND kind = 'interview_guide' ORDER BY created_at LIMIT 1").get(projectId) as { id: string } | undefined;
  return row?.id ?? null;
}

function ensureInstrument(db: Db, projectId: string): string {
  const existing = guideInstrumentId(db, projectId);
  if (existing) return existing;
  const id = randomUUID();
  db.prepare("INSERT INTO instruments (id, project_id, kind, title, created_at) VALUES (?, ?, 'interview_guide', 'Guía de entrevista', ?)").run(id, projectId, now());
  return id;
}

function itemsOf(db: Db, versionId: string): MatrixItem[] {
  const rows = db.prepare('SELECT * FROM guide_items WHERE instrument_version_id = ? ORDER BY position').all(versionId) as ItemRow[];
  return rows.map((r) => ({
    id: r.id, position: r.position, text: r.text, itemType: r.item_type, researchQuestionId: r.research_question_id,
    objectiveId: r.objective_id, expectedEvidence: r.expected_evidence, languageNotes: r.language_notes, estimatedMinutes: r.estimated_minutes,
  }));
}

const summary = (db: Db, v: VersionRow): GuideVersionSummary => ({
  id: v.id, versionNumber: v.version_number, origin: v.origin, parentVersionId: v.parent_version_id, sourceFilename: v.source_filename,
  changeReason: v.change_reason, createdAt: v.created_at,
  itemCount: (db.prepare('SELECT COUNT(*) AS n FROM guide_items WHERE instrument_version_id = ?').get(v.id) as { n: number }).n,
});

function versionRow(db: Db, projectId: string, versionId: string): VersionRow {
  const v = db
    .prepare(`SELECT v.* FROM instrument_versions v JOIN instruments i ON i.id = v.instrument_id WHERE v.id = ? AND i.project_id = ? AND i.kind = 'interview_guide'`)
    .get(versionId, projectId) as VersionRow | undefined;
  if (!v) throw new NotFoundError('La versión de la guía');
  return v;
}

export function getVersion(db: Db, projectId: string, versionId: string): GuideVersionDto {
  const v = versionRow(db, projectId, versionId);
  return { ...summary(db, v), items: itemsOf(db, v.id), sourceText: v.source_text };
}

export function getGuide(db: Db, projectId: string): GuideDto {
  getProject(db, projectId);
  const instrumentId = guideInstrumentId(db, projectId);
  if (!instrumentId) return { instrumentId: null, versions: [], current: null };
  const rows = db.prepare('SELECT * FROM instrument_versions WHERE instrument_id = ? ORDER BY version_number DESC').all(instrumentId) as VersionRow[];
  return { instrumentId, versions: rows.map((r) => summary(db, r)), current: rows[0] ? getVersion(db, projectId, rows[0].id) : null };
}

function checkLinks(db: Db, projectId: string, items: Omit<MatrixItem, 'id'>[]) {
  const rqs = new Set((db.prepare('SELECT id FROM research_questions WHERE project_id = ?').all(projectId) as { id: string }[]).map((r) => r.id));
  const objs = new Set((db.prepare('SELECT id FROM objectives WHERE project_id = ?').all(projectId) as { id: string }[]).map((r) => r.id));
  const bad = items.flatMap((i, k) => [
    ...(i.researchQuestionId && !rqs.has(i.researchQuestionId) ? [`items.${k}.researchQuestionId: no pertenece al proyecto`] : []),
    ...(i.objectiveId && !objs.has(i.objectiveId) ? [`items.${k}.objectiveId: no pertenece al proyecto`] : []),
  ]);
  if (bad.length) throw new ValidationError(bad);
}

/** Crea una versión nueva e inmutable de la guía. Nunca modifica versiones anteriores. */
export function createVersion(
  db: Db,
  projectId: string,
  input: {
    items: (GuideItemInput | Omit<MatrixItem, 'id'>)[];
    origin: GuideVersionDto['origin'];
    parentVersionId?: string | null | undefined;
    changeReason?: string | null | undefined;
    sourceFilename?: string | null;
    sourceText?: string | null;
  },
  by: { actor: 'human' | 'system'; actorLabel: string } = HUMAN,
): GuideVersionDto {
  getProject(db, projectId);
  const items = input.items.map((i, k) => ({ ...i, position: k + 1 }));
  checkLinks(db, projectId, items);
  if (input.parentVersionId) versionRow(db, projectId, input.parentVersionId);
  const id = randomUUID();
  db.transaction(() => {
    const instrumentId = ensureInstrument(db, projectId);
    const n = (db.prepare('SELECT COALESCE(MAX(version_number), 0) + 1 AS n FROM instrument_versions WHERE instrument_id = ?').get(instrumentId) as { n: number }).n;
    db.prepare(
      `INSERT INTO instrument_versions (id, instrument_id, version_number, origin, parent_version_id, source_filename, content, change_reason, created_at, source_text)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, instrumentId, n, input.origin, input.parentVersionId ?? null, input.sourceFilename ?? null, JSON.stringify(items.map((i) => i.text)), input.changeReason ?? null, now(), input.sourceText ?? null);
    const ins = db.prepare(
      `INSERT INTO guide_items (id, instrument_version_id, position, text, item_type, research_question_id, objective_id, expected_evidence, risks, language_notes, estimated_minutes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const i of items) {
      ins.run(randomUUID(), id, i.position, i.text, i.itemType, i.researchQuestionId, i.objectiveId, i.expectedEvidence, JSON.stringify(detectRisks(i.text)), i.languageNotes, i.estimatedMinutes);
    }
    recordAudit(db, { projectId, ...by, action: 'guide.version_created', entityType: 'instrument_version', entityId: id, details: { versionNumber: n, origin: input.origin, items: items.length, parentVersionId: input.parentVersionId ?? null } });
    db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(now(), projectId);
  })();
  return getVersion(db, projectId, id);
}

/** Importa un borrador (REQ-061, REQ-062). El texto original se conserva en la versión importada. */
export function importDraft(db: Db, projectId: string, text: string, filename: string | null): ImportResult {
  const parsed = parseDraft(text);
  if (parsed.items.length === 0) throw new ValidationError(['No se encontraron preguntas en el borrador. Cada pregunta debería ir en su propia línea.']);
  const project = getProject(db, projectId);
  const extracted: ImportResult['extracted'] = { researchQuestions: [], objectives: [], fields: [] };
  let version!: GuideVersionDto;
  db.transaction(() => {
    version = createVersion(
      db, projectId,
      {
        items: parsed.items.map((t) => ({ text: t, itemType: 'main' as const, researchQuestionId: null, objectiveId: null, expectedEvidence: null, languageNotes: null, estimatedMinutes: null })),
        origin: 'imported', sourceFilename: filename, sourceText: text, changeReason: 'Borrador importado',
      },
      IMPORTER,
    );
    const known = (list: ListItemDto[]) => new Set(list.map((i) => normalize(i.text)));
    const rqKnown = known(project.researchQuestions);
    for (const q of parsed.researchQuestions) {
      if (rqKnown.has(normalize(q))) continue;
      extracted.researchQuestions.push(addListItem(db, 'research-questions', projectId, { text: q, status: 'pending' }, IMPORTER));
    }
    const objKnown = known(project.objectives);
    for (const o of parsed.objectives) {
      if (objKnown.has(normalize(o))) continue;
      extracted.objectives.push(addListItem(db, 'objectives', projectId, { text: o, status: 'pending' }, IMPORTER));
    }
    const current = new Map(getFields(db, projectId).map((f) => [f.key, f]));
    const updates = (Object.entries(parsed.fields) as [ExtractedFieldKey, string][])
      .filter(([k]) => current.get(k)?.status === 'unknown')
      .map(([key, value]) => ({ key: key as DossierFieldKey, value, status: 'pending' as const }));
    if (updates.length) setFields(db, projectId, updates, IMPORTER);
    extracted.fields = updates.map((u) => u.key);
    recordAudit(db, { projectId, ...HUMAN, action: 'guide.imported', entityType: 'instrument_version', entityId: version.id, details: { filename, items: parsed.items.length, extracted: { researchQuestions: extracted.researchQuestions.length, objectives: extracted.objectives.length, fields: extracted.fields } } });
  })();
  return { version, extracted };
}

export function alignmentFor(db: Db, projectId: string, versionId: string) {
  const version = getVersion(db, projectId, versionId);
  const rqIds = (db.prepare('SELECT id FROM research_questions WHERE project_id = ? ORDER BY position').all(projectId) as { id: string }[]).map((r) => r.id);
  return computeAlignment(version.items, rqIds);
}

// ─── Revisión ─────────────────────────────────────────────────────────────────────────────

interface ChangeRow {
  id: string; guide_item_id: string | null; position: number | null; change_kind: ChangeDto['changeKind']; original_text: string | null;
  proposed_text: string | null; final_text: string | null; detectors: string; target_position: 'start' | 'end' | null;
  research_question_id: string | null; decision: ChangeDto['decision']; decided_at: string | null;
}
const toChange = (r: ChangeRow): ChangeDto => ({
  id: r.id, guideItemId: r.guide_item_id, position: r.position, changeKind: r.change_kind, originalText: r.original_text,
  proposedText: r.proposed_text, finalText: r.final_text, detectors: JSON.parse(r.detectors) as ChangeDto['detectors'],
  targetPosition: r.target_position, researchQuestionId: r.research_question_id, decision: r.decision, decidedAt: r.decided_at,
});

interface ReviewRow { id: string; project_id: string; base_version_id: string; rules_version: string; diagnosis: string; applied_version_id: string | null; created_at: string }

export function getReview(db: Db, projectId: string, reviewId: string): ReviewDto {
  const r = db.prepare('SELECT * FROM guide_reviews WHERE id = ? AND project_id = ?').get(reviewId, projectId) as ReviewRow | undefined;
  if (!r) throw new NotFoundError('La revisión');
  const changes = (db.prepare('SELECT * FROM proposed_changes WHERE review_id = ? ORDER BY COALESCE(position, 1e9), rowid').all(r.id) as ChangeRow[]).map(toChange);
  return { id: r.id, baseVersionId: r.base_version_id, rulesVersion: r.rules_version, diagnosis: JSON.parse(r.diagnosis) as ReviewDto['diagnosis'], appliedVersionId: r.applied_version_id, createdAt: r.created_at, changes };
}

export function latestReview(db: Db, projectId: string, versionId: string): ReviewDto | null {
  const r = db.prepare('SELECT id FROM guide_reviews WHERE project_id = ? AND base_version_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1').get(projectId, versionId) as { id: string } | undefined;
  return r ? getReview(db, projectId, r.id) : null;
}

/** Genera propuestas deterministas sobre una versión (REQ-064, REQ-065). La versión no cambia. */
export function createReview(db: Db, projectId: string, versionId: string): ReviewDto {
  const version = getVersion(db, projectId, versionId);
  const rqIds = (db.prepare('SELECT id FROM research_questions WHERE project_id = ? ORDER BY position').all(projectId) as { id: string }[]).map((r) => r.id);
  const fields = new Map(getFields(db, projectId).map((f) => [f.key, f.value]));
  const { changes, diagnosis } = proposeChanges(version.items, rqIds, {
    availableDuration: fields.get('available_duration') ?? null,
    sensitiveTopics: fields.get('sensitive_topics') ?? null,
  });
  const id = randomUUID();
  db.transaction(() => {
    db.prepare('INSERT INTO guide_reviews (id, project_id, base_version_id, rules_version, diagnosis, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(id, projectId, versionId, RULES_VERSION, JSON.stringify(diagnosis), now());
    const ins = db.prepare(
      `INSERT INTO proposed_changes (id, base_version_id, guide_item_id, change_kind, original_text, proposed_text, rationale, origin, created_at, review_id, detectors, position, target_position, research_question_id)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'heuristic', ?, ?, ?, ?, ?, ?)`,
    );
    for (const c of changes) {
      ins.run(randomUUID(), versionId, c.guideItemId, c.changeKind, c.originalText, c.proposedText, `detectores: ${c.detectors.join(', ')}`, now(), id, JSON.stringify(c.detectors), c.position === Number.MAX_SAFE_INTEGER ? null : c.position, c.targetPosition, c.researchQuestionId);
    }
    recordAudit(db, { projectId, actor: 'system', actorLabel: RULES_VERSION, action: 'guide.review_created', entityType: 'guide_review', entityId: id, details: { versionId, changes: changes.length } });
  })();
  return getReview(db, projectId, id);
}

/** Decisión humana sobre un cambio propuesto: aceptar, editar o rechazar (REQ-066). */
export function decideChange(db: Db, projectId: string, changeId: string, input: { decision: 'accepted' | 'modified' | 'rejected'; finalText?: string | undefined }): ChangeDto {
  const row = db
    .prepare('SELECT pc.*, r.applied_version_id FROM proposed_changes pc JOIN guide_reviews r ON r.id = pc.review_id WHERE pc.id = ? AND r.project_id = ?')
    .get(changeId, projectId) as (ChangeRow & { applied_version_id: string | null }) | undefined;
  if (!row) throw new NotFoundError('El cambio propuesto');
  if (row.applied_version_id) throw new ConflictError('Esta revisión ya generó una versión; inicia una revisión nueva para cambiar decisiones');
  if (input.decision === 'accepted' && !row.proposed_text && ['revise', 'split', 'add'].includes(row.change_kind)) {
    throw new ValidationError(['Este cambio no trae una redacción propuesta: edítalo o recházalo']);
  }
  const finalText = input.decision === 'modified' ? input.finalText!.trim() : null;
  const t = now();
  db.transaction(() => {
    db.prepare('UPDATE proposed_changes SET decision = ?, final_text = ?, decided_at = ? WHERE id = ?').run(input.decision, finalText, t, changeId);
    recordAudit(db, {
      projectId, ...HUMAN, action: 'guide.change_decided', entityType: 'proposed_change', entityId: changeId,
      details: { decision: input.decision, changeKind: row.change_kind, detectors: JSON.parse(row.detectors) as string[], original: row.original_text, proposed: row.proposed_text, final: finalText, previousDecision: row.decision },
    });
  })();
  return toChange(db.prepare('SELECT * FROM proposed_changes WHERE id = ?').get(changeId) as ChangeRow);
}

/** Genera la versión revisada a partir de las decisiones. La versión base permanece intacta. */
export function applyReview(db: Db, projectId: string, reviewId: string): GuideVersionDto {
  const review = getReview(db, projectId, reviewId);
  if (review.appliedVersionId) throw new ConflictError('Esta revisión ya generó una versión');
  const base = getVersion(db, projectId, review.baseVersionId);
  let items: Omit<MatrixItem, 'id'>[];
  try {
    items = applyDecisions(base.items, review.changes as DecidedChange[]);
  } catch (e) {
    throw new ConflictError((e as Error).message);
  }
  if (!items.length) throw new ConflictError('La versión revisada quedaría sin preguntas');
  const count = (d: string) => review.changes.filter((c) => c.decision === d).length;
  let version!: GuideVersionDto;
  db.transaction(() => {
    version = createVersion(db, projectId, {
      items, origin: 'revised', parentVersionId: base.id,
      changeReason: `Revisión de la versión ${base.versionNumber}: ${count('accepted')} aceptados, ${count('modified')} editados, ${count('rejected')} rechazados`,
    });
    db.prepare('UPDATE guide_reviews SET applied_version_id = ?, applied_at = ? WHERE id = ?').run(version.id, now(), reviewId);
    recordAudit(db, { projectId, ...HUMAN, action: 'guide.review_applied', entityType: 'guide_review', entityId: reviewId, details: { baseVersionId: base.id, newVersionId: version.id, accepted: count('accepted'), modified: count('modified'), rejected: count('rejected') } });
  })();
  return version;
}
