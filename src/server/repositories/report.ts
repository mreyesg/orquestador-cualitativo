import { randomUUID } from 'node:crypto';
import type { Db } from '../db/index.ts';
import { recordAudit, listAudit } from '../audit.ts';
import { NotFoundError, getProject } from './projects.ts';
import { getAnalysis } from './analysis.ts';
import { es } from '../../i18n/es.ts';
import { formatClock } from '../../shared/session.ts';
import type { SegmentRef } from '../../shared/analysis.ts';
import {
  ReportModel, SECTION_ORDER, checklistItems, type ChecklistItemDto, type ChecklistStatus, type EvidenceRef, type Guideline,
  type ReportDto, type ReportSummaryDto,
} from '../../shared/report.ts';
import { toCsv, type CsvTable } from '../../shared/exchange.ts';

// ---------- lista de verificación (REQ-122) ----------

export function getChecklist(db: Db, projectId: string, guideline?: Guideline): ChecklistItemDto[] {
  getProject(db, projectId);
  const rows = db.prepare('SELECT * FROM reporting_checklist WHERE project_id = ?').all(projectId) as { guideline: Guideline; item_key: string; status: ChecklistStatus; location: string; updated_at: string }[];
  const saved = new Map(rows.map((r) => [r.item_key, r]));
  return (guideline ? [guideline] : (['coreq', 'srqr'] as const)).flatMap((g) => checklistItems(g).map((i) => {
    const r = saved.get(i.key);
    return { guideline: g, ...i, status: r?.status ?? 'unknown', location: r?.location ?? '', updatedAt: r?.updated_at ?? null };
  }));
}

export function saveChecklistItem(db: Db, projectId: string, guideline: Guideline, itemKey: string, input: { status: ChecklistStatus; location: string }): ChecklistItemDto {
  getProject(db, projectId);
  const item = checklistItems(guideline).find((i) => i.key === itemKey);
  if (!item) throw new NotFoundError('El ítem de la lista');
  const previous = db.prepare('SELECT status, location FROM reporting_checklist WHERE project_id = ? AND item_key = ?').get(projectId, itemKey) as { status: string; location: string } | undefined;
  const now = new Date().toISOString();
  db.transaction(() => {
    db.prepare(`INSERT INTO reporting_checklist (project_id, guideline, item_key, status, location, updated_at) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT (project_id, guideline, item_key) DO UPDATE SET status = excluded.status, location = excluded.location, updated_at = excluded.updated_at`)
      .run(projectId, guideline, itemKey, input.status, input.location, now);
    recordAudit(db, {
      projectId, actor: 'human', action: 'checklist.updated', entityType: 'reporting_checklist', entityId: itemKey,
      details: { guideline, item: item.number, status: input.status, location: input.location, previousStatus: previous?.status ?? null, previousLocation: previous?.location ?? null },
    });
  })();
  return getChecklist(db, projectId, guideline).find((i) => i.key === itemKey)!;
}

// ---------- informe (REQ-120, REQ-121) ----------

/** Acciones de la bitácora que cuentan como decisiones metodológicas en el informe. */
const DECISION_ACTIONS = new Set([
  'pertinence.followed', 'pertinence.proceeded_against', 'guide.version_created', 'guide.review_applied', 'pilot.revision_created',
  'transcript.corrected', 'code.merged', 'code.retired', 'category.created', 'category.codes_changed',
  'ai.suggestion_accepted', 'ai.suggestion_modified', 'ai.suggestion_rejected', 'interpretation.updated',
]);

const STATUS_LABELS: Record<string, string> = { ...es.analysis.interpretations.statuses, ...es.analysis.ai.statuses };

function decisionDetail(details: Record<string, unknown>): string | null {
  const parts: string[] = [];
  for (const k of ['label', 'targetLabel', 'finalLabel', 'status', 'to', 'justification', 'reason', 'changeReason']) {
    const raw = details[k];
    // Los estados se guardan en inglés en la bitácora; el informe los muestra en español.
    const v = (k === 'status' || k === 'to') && typeof raw === 'string' ? (STATUS_LABELS[raw] ?? raw) : raw;
    if (typeof v === 'string' && v.trim() && !parts.includes(v.trim())) parts.push(v.trim());
  }
  return parts.length ? parts.join(' · ') : null;
}

const toEvidence = (s: SegmentRef & { quote?: string | null }): EvidenceRef => ({
  anchor: `seg-${s.segmentId.slice(0, 8)}`, segmentId: s.segmentId, transcriptId: s.transcriptId,
  pseudonym: s.pseudonym ?? es.analysis.overview.unlinked, clock: s.startMs === null ? null : formatClock(s.startMs),
  versionNumber: s.versionNumber, speaker: s.speaker, text: s.text, quote: s.quote ?? null,
});

export function buildReportModel(db: Db, projectId: string, versionNumber: number): ReportModel {
  const project = getProject(db, projectId);
  const a = getAnalysis(db, projectId);
  const codeLabel = new Map(a.codes.map((c) => [c.id, c.label]));
  const catLabel = new Map(a.categories.map((c) => [c.id, c.label]));
  const activeCodes = a.codes.filter((c) => !c.retiredAt && !c.mergedIntoId).sort((x, y) => x.label.localeCompare(y.label, 'es'));
  const guide = db.prepare(`SELECT MAX(v.version_number) AS n FROM instrument_versions v JOIN instruments i ON i.id = v.instrument_id
    WHERE i.project_id = ? AND i.kind = 'interview_guide'`).get(projectId) as { n: number | null };
  const providers = (db.prepare('SELECT DISTINCT provider, model FROM ai_suggestions WHERE project_id = ? ORDER BY provider').all(projectId) as { provider: string; model: string | null }[])
    .map((p) => (p.model ? `${p.provider} · ${p.model}` : p.provider));
  const suggestions = db.prepare('SELECT payload, final_payload, status, provider, model FROM ai_suggestions WHERE project_id = ? ORDER BY created_at').all(projectId) as { payload: string; final_payload: string | null; status: ReportModel['aiSuggestions'][number]['status']; provider: string; model: string | null }[];
  const pseudonym = new Map(a.participants.map((p) => [p.id, p.pseudonym]));

  const decisions = listAudit(db, projectId).filter((e) => e.actor === 'human' && DECISION_ACTIONS.has(e.action)).reverse()
    .map((e) => ({ date: e.occurredAt, text: es.report.decision(es.auditActions[e.action] ?? e.action, decisionDetail(e.details)) }));

  const model: ReportModel = {
    format: 'informe/1',
    projectId,
    projectTitle: project.title,
    versionNumber,
    generatedAt: new Date().toISOString(),
    context: project.fields.filter((f) => f.value && f.value.trim() && f.status !== 'not_applicable')
      .map((f) => ({ label: es.fields[f.key].label, value: f.value!.trim(), pending: f.status !== 'confirmed' })),
    researchQuestions: project.researchQuestions.map((q) => q.text),
    objectives: project.objectives.map((o) => o.text),
    method: {
      guideVersion: guide.n,
      participants: a.participants.map((p) => p.pseudonym),
      transcripts: a.transcripts.map((t) => ({ pseudonym: t.pseudonym ?? es.analysis.overview.unlinked, versionNumber: t.latestVersionNumber })),
      aiProviders: providers,
    },
    codebook: activeCodes.map((c) => ({ label: c.label, definition: c.definition, origin: c.origin, categories: c.categoryIds.map((id) => catLabel.get(id) ?? '').filter(Boolean) })),
    categories: a.categories.map((c) => ({ label: c.label, kind: c.kind, definition: c.definition, guideItem: c.sourceGuideItemText, codes: c.codeIds.map((id) => codeLabel.get(id) ?? '').filter(Boolean) })),
    matrix: a.categories.map((c) => ({
      category: c.label,
      rows: a.cells.filter((x) => x.categoryId === c.id && (x.summary.trim() || x.segments.length))
        .map((x) => ({ pseudonym: pseudonym.get(x.participantId) ?? es.analysis.overview.unlinked, summary: x.summary, evidence: x.segments.map(toEvidence) }))
        .sort((p, q) => p.pseudonym.localeCompare(q.pseudonym, 'es')),
    })).filter((c) => c.rows.length > 0),
    sections: SECTION_ORDER.map((kind) => ({
      kind,
      entries: a.interpretations.filter((i) => i.kind === kind && i.status !== 'discarded')
        .map((i) => ({ text: i.text, status: i.status, evidence: i.evidence.map(toEvidence) })),
    })),
    decisions,
    aiSuggestions: suggestions.map((s) => {
      const p = JSON.parse(s.payload) as { label: string };
      const f = s.final_payload ? (JSON.parse(s.final_payload) as { label?: string }) : null;
      return { label: p.label, status: s.status, finalLabel: f?.label && f.label !== p.label ? f.label : null, provider: s.provider, model: s.model };
    }),
    checklist: getChecklist(db, projectId).map((c) => ({ guideline: c.guideline, number: c.number, label: c.label, status: c.status, location: c.location })),
  };
  return ReportModel.parse(model);
}

interface ReportRow { id: string; project_id: string; version_number: number; title: string; content: string; created_at: string }
const summary = (r: ReportRow): ReportSummaryDto => ({ id: r.id, versionNumber: r.version_number, title: r.title, createdAt: r.created_at });

export function listReports(db: Db, projectId: string): ReportSummaryDto[] {
  getProject(db, projectId);
  return (db.prepare('SELECT * FROM reports WHERE project_id = ? ORDER BY version_number DESC').all(projectId) as ReportRow[]).map(summary);
}

export function getReport(db: Db, projectId: string, reportId: string): ReportDto {
  const r = db.prepare('SELECT * FROM reports WHERE id = ? AND project_id = ?').get(reportId, projectId) as ReportRow | undefined;
  if (!r) throw new NotFoundError('El informe');
  return { ...summary(r), model: ReportModel.parse(JSON.parse(r.content)) };
}

/** Genera una versión nueva del informe; las anteriores no se tocan. */
export function generateReport(db: Db, projectId: string): ReportDto {
  const id = randomUUID();
  db.transaction(() => {
    const next = ((db.prepare('SELECT MAX(version_number) AS n FROM reports WHERE project_id = ?').get(projectId) as { n: number | null }).n ?? 0) + 1;
    const model = buildReportModel(db, projectId, next);
    const evidence = model.sections.reduce((n, s) => n + s.entries.reduce((m, e) => m + e.evidence.length, 0), 0);
    db.prepare('INSERT INTO reports (id, project_id, version_number, title, content, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, projectId, next, model.projectTitle, JSON.stringify(model), model.generatedAt);
    recordAudit(db, {
      projectId, actor: 'human', action: 'report.generated', entityType: 'report', entityId: id,
      details: { version: next, interpretations: model.sections.reduce((n, s) => n + s.entries.length, 0), evidence },
    });
  })();
  return getReport(db, projectId, id);
}

// ---------- CSV (REQ-123, REQ-124) ----------

export function auditCsv(db: Db, projectId: string): string {
  const rows = listAudit(db, projectId).reverse();
  return toCsv(['occurred_at', 'actor', 'actor_label', 'action', 'action_label', 'entity_type', 'entity_id', 'details'],
    rows.map((e) => [e.occurredAt, e.actor, e.actorLabel, e.action, es.auditActions[e.action] ?? '', e.entityType, e.entityId, JSON.stringify(e.details)]));
}

export function tableCsv(db: Db, projectId: string, table: CsvTable): string {
  const a = getAnalysis(db, projectId);
  const codeLabel = new Map(a.codes.map((c) => [c.id, c.label]));
  const catLabel = new Map(a.categories.map((c) => [c.id, c.label]));
  const pseudonym = new Map(a.participants.map((p) => [p.id, p.pseudonym]));
  const clock = (ms: number | null) => (ms === null ? '' : formatClock(ms));
  switch (table) {
    case 'codes':
      return toCsv(['code', 'definition', 'origin', 'status', 'categories'], a.codes.map((c) => [
        c.label, c.definition, c.origin, c.mergedIntoId ? `merged_into:${codeLabel.get(c.mergedIntoId) ?? ''}` : c.retiredAt ? 'retired' : 'active',
        c.categoryIds.map((id) => catLabel.get(id)).join('; '),
      ]));
    case 'matrix':
      return toCsv(['participant', 'category', 'summary', 'segments'], a.cells.map((c) => [
        pseudonym.get(c.participantId) ?? '', catLabel.get(c.categoryId) ?? '', c.summary,
        c.segments.map((s) => `${clock(s.startMs)} v${s.versionNumber}: ${s.text}`).join(' | '),
      ]));
    case 'interpretations':
      return toCsv(['kind', 'status', 'text', 'participant', 'time', 'transcript_version', 'quote', 'segment_text'], a.interpretations.flatMap((i) =>
        (i.evidence.length ? i.evidence : [null]).map((e) => [
          i.kind, i.status, i.text, e?.pseudonym ?? '', e ? clock(e.startMs) : '', e?.versionNumber ?? '', e?.quote ?? '', e?.text ?? '',
        ])));
    case 'segments': {
      const rows = db.prepare(`SELECT s.id, p.pseudonym, v.version_number, s.position, s.start_ms, s.end_ms, s.speaker, s.text,
          (SELECT group_concat(c.label, '; ') FROM code_applications ca JOIN codes c ON c.id = ca.code_id WHERE ca.segment_id = s.id AND ca.removed_at IS NULL) AS codes
        FROM transcript_segments s JOIN transcript_versions v ON v.id = s.transcript_version_id JOIN transcripts t ON t.id = v.transcript_id
        LEFT JOIN participants p ON p.id = t.participant_id
        WHERE t.project_id = ? AND v.version_number = (SELECT MAX(v2.version_number) FROM transcript_versions v2 WHERE v2.transcript_id = t.id)
        ORDER BY p.pseudonym, s.position`).all(projectId) as { pseudonym: string | null; version_number: number; position: number; start_ms: number | null; end_ms: number | null; speaker: string | null; text: string; codes: string | null }[];
      return toCsv(['participant', 'transcript_version', 'position', 'start', 'end', 'speaker', 'text', 'codes'],
        rows.map((r) => [r.pseudonym ?? '', r.version_number, r.position, clock(r.start_ms), clock(r.end_ms), r.speaker, r.text, r.codes]));
    }
  }
}
