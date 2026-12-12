import { afterEach, describe, expect, it } from 'vitest';
import type { AuditEventDto, GuideVersionDto, ProjectDetail } from '../../src/shared/api.ts';
import type { AnalysisDto, CategoryDto, CodeDto, InterpretationDto, SuggestionDto } from '../../src/shared/analysis.ts';
import type { ParticipantDto, SessionDto } from '../../src/shared/session.ts';
import type { TranscriptDto } from '../../src/shared/transcript.ts';
import type { ProjectExport, ProjectImportResult } from '../../src/shared/exchange.ts';
import type { ChecklistItemDto, ReportDto, ReportSummaryDto } from '../../src/shared/report.ts';
import { EXPORT_TABLES } from '../../src/shared/exchange.ts';
import { makeTestApp } from '../helpers.ts';

let t: ReturnType<typeof makeTestApp>;
afterEach(async () => t?.close());

const AUDIO = Buffer.from('audio sintético de prueba, sin voz humana').toString('base64');
const item = (text: string) => ({ text, itemType: 'main', researchQuestionId: null, objectiveId: null, expectedEvidence: null, languageNotes: null, estimatedMinutes: null });
const vtt = (who: string) => `WEBVTT

00:00:01.000 --> 00:00:05.000
<v Entrevistadora>¿Cómo paga usted sus facturas?

00:00:06.000 --> 00:00:12.000
<v ${who}>Uso la banca en línea cada mes, pero mi hija me ayudó al principio.

00:00:13.000 --> 00:00:20.000
<v ${who}>Me da miedo un fraude, por eso cambio la contraseña.

00:00:21.000 --> 00:00:26.000
<v ${who}>Prefiero ir a la sucursal cuando es algo grande.
`;

const req = async (method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: object) => t.app.inject({ method, url, ...(payload ? { payload } : {}) });
const ok = async <T>(method: 'GET' | 'POST' | 'PUT' | 'PATCH', url: string, payload?: object, status?: number): Promise<T> => {
  const r = await req(method, url, payload);
  expect(r.statusCode, r.body).toBe(status ?? (method === 'POST' ? 201 : 200));
  return r.json() as T;
};

/** Proyecto sintético con datos en todas las etapas: guía, consentimiento, sesión con audio, análisis e informe. */
async function richProject() {
  t = makeTestApp();
  const p = await ok<ProjectDetail>('POST', '/api/projects', { title: 'Servicios digitales <sintético>' });
  await ok('PUT', `/api/projects/${p.id}/fields`, { fields: [{ key: 'purpose', value: 'Comprender cómo usan servicios digitales.', status: 'confirmed' }] });
  await ok('POST', `/api/projects/${p.id}/research-questions`, { text: '¿Cómo describen su uso de la banca en línea?' });
  await ok<GuideVersionDto>('POST', `/api/projects/${p.id}/guide/versions`, { items: [item('¿Cómo paga usted sus facturas?'), item('¿Qué le preocupa de los servicios digitales?')] });
  const p01 = await ok<ParticipantDto>('POST', `/api/projects/${p.id}/participants`, { pseudonym: 'P01' });
  const p02 = await ok<ParticipantDto>('POST', `/api/projects/${p.id}/participants`, { pseudonym: 'P02' });
  await ok('POST', `/api/projects/${p.id}/participants/${p01.id}/consent`, { consentStatus: 'confirmed', recordingPermission: 'granted' });
  const s = await ok<SessionDto>('POST', `/api/projects/${p.id}/sessions`, { participantId: p01.id });
  await ok('POST', `/api/projects/${p.id}/sessions/${s.id}/actions`, { action: 'start' }, 200);
  const withMedia = await ok<SessionDto>('POST', `/api/projects/${p.id}/sessions/${s.id}/media`, { origin: 'recorded', mimeType: 'audio/webm', dataBase64: AUDIO });
  const mediaId = withMedia.media[0]!.id;
  const t1 = await ok<TranscriptDto>('POST', `/api/projects/${p.id}/transcripts/import`, { sessionId: s.id, mediaFileId: mediaId, filename: 'p01.vtt', text: vtt('P01') });
  const t2 = await ok<TranscriptDto>('POST', `/api/projects/${p.id}/transcripts/import`, { participantId: p02.id, filename: 'p02.vtt', text: vtt('P02') });

  const sugg = await ok<SuggestionDto[]>('POST', `/api/projects/${p.id}/ai/suggestions`, { transcriptId: t1.id });
  await ok('POST', `/api/projects/${p.id}/ai/suggestions/${sugg[0]!.id}/decision`, { decision: 'accept' }, 200);
  await ok('POST', `/api/projects/${p.id}/ai/suggestions/${sugg[1]!.id}/decision`, { decision: 'reject', reason: 'No encaja' }, 200);
  const code = await ok<CodeDto>('POST', `/api/projects/${p.id}/codes`, { label: 'Fraude', definition: 'Menciones de fraude.' });
  await ok('POST', `/api/projects/${p.id}/code-applications`, { codeId: code.id, segmentIds: [t1.segments[2]!.id, t2.segments[2]!.id] });
  const cat = await ok<CategoryDto>('POST', `/api/projects/${p.id}/categories`, { label: 'Seguridad', kind: 'emergent' });
  await ok('PUT', `/api/projects/${p.id}/categories/${cat.id}/codes`, { codeIds: [code.id] });
  await ok('PUT', `/api/projects/${p.id}/matrix/cells`, { participantId: p01.id, categoryId: cat.id, summary: 'Cambia la contraseña por miedo a fraudes.', segmentIds: [t1.segments[2]!.id] });
  await ok('POST', `/api/projects/${p.id}/memos`, { title: 'Duda', body: 'Revisar con P02.', targetType: 'segment', targetId: t1.segments[3]!.id });
  await ok<InterpretationDto>('POST', `/api/projects/${p.id}/interpretations`, { kind: 'interpretation', text: 'El temor al fraude orienta prácticas de seguridad.', evidence: [{ segmentId: t1.segments[2]!.id, quote: 'Me da miedo un fraude' }] });
  await ok('POST', `/api/projects/${p.id}/interpretations`, { kind: 'negative_case', text: 'P02 usa la banca en línea pero prefiere la sucursal para trámites grandes.', evidence: [{ segmentId: t2.segments[3]!.id, quote: 'Prefiero ir a la sucursal' }] });
  await ok('POST', `/api/projects/${p.id}/interpretations`, { kind: 'limit', text: 'Solo dos entrevistas sintéticas.', evidence: [] });
  await ok('PUT', `/api/projects/${p.id}/checklist/coreq/coreq-29`, { status: 'reported', location: 'Resultados, tabla 2' });
  await ok<ReportDto>('POST', `/api/projects/${p.id}/reports`);
  return { p, t1, t2, mediaId };
}

const tableCounts = (exp: ProjectExport) => Object.fromEntries(EXPORT_TABLES.map((k) => [k, exp.tables[k]?.length ?? 0]));

describe('exportación e importación (REQ-123, REQ-124)', () => {
  it('AC-061 exportar a JSON y reimportar reconstruye el proyecto con identificadores nuevos', async () => {
    const { p, mediaId } = await richProject();
    const res = await req('GET', `/api/projects/${p.id}/export/project.json`);
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-disposition']).toMatch(/attachment; filename="proyecto-servicios-digitales-sintetico\.json"/);
    const exp = res.json() as ProjectExport;
    expect(exp).toMatchObject({ format: 'orquestador-cualitativo/proyecto', formatVersion: 1 });
    expect(exp.media).toHaveLength(1);
    expect(exp.audit.length).toBeGreaterThan(10);
    for (const k of ['transcript_segments', 'code_applications', 'ai_suggestions', 'interpretation_evidence', 'framework_cell_segments', 'reports', 'reporting_checklist'] as const) {
      expect(exp.tables[k]?.length, k).toBeGreaterThan(0);
    }

    const imported = await ok<ProjectImportResult>('POST', '/api/projects/import', exp);
    expect(imported.projectId).not.toBe(p.id);
    expect(imported.title).toBe(p.title);
    expect(imported.mediaFiles).toBe(1);

    // Misma estructura: mismas filas por tabla y mismos contenidos analíticos.
    const again = (await req('GET', `/api/projects/${imported.projectId}/export/project.json`)).json() as ProjectExport;
    expect(tableCounts(again)).toEqual(tableCounts(exp));
    const before = await ok<AnalysisDto>('GET', `/api/projects/${p.id}/analysis`);
    const after = await ok<AnalysisDto>('GET', `/api/projects/${imported.projectId}/analysis`);
    const strip = (a: AnalysisDto) => ({
      codes: a.codes.map((c) => [c.label, c.origin, c.segmentCount, c.participantCount]),
      categories: a.categories.map((c) => [c.label, c.kind, c.codeIds.length]),
      cells: a.cells.map((c) => [c.summary, c.segments.map((s) => [s.pseudonym, s.startMs, s.text])]),
      interpretations: a.interpretations.map((i) => [i.kind, i.status, i.text, i.evidence.map((e) => [e.pseudonym, e.startMs, e.quote])]),
      memos: a.memos.map((m) => [m.title, m.targetType, m.targetLabel]),
      participants: a.participants.map((x) => x.pseudonym),
    });
    expect(strip(after)).toEqual(strip(before));
    // Ningún identificador del original aparece en el proyecto importado.
    const originalIds = new Set(EXPORT_TABLES.flatMap((k) => (exp.tables[k] ?? []).map((r) => r.id)).filter((x): x is string => typeof x === 'string'));
    for (const k of EXPORT_TABLES) for (const r of again.tables[k] ?? []) if (typeof r.id === 'string') expect(originalIds.has(r.id)).toBe(false);

    // El audio se copia y se sirve en el proyecto nuevo.
    const newMedia = again.tables.media_files![0]!.id as string;
    expect(newMedia).not.toBe(mediaId);
    const audio = await req('GET', `/api/projects/${imported.projectId}/media/${newMedia}`);
    expect(audio.statusCode).toBe(200);
    expect(audio.rawPayload.toString('base64')).toBe(AUDIO);

    // La bitácora importada conserva el historial y registra la importación; el original no cambia.
    const log = (await ok<AuditEventDto[]>('GET', `/api/projects/${imported.projectId}/audit`)).map((e) => e.action);
    expect(log).toContain('project.imported');
    expect(log.filter((a) => a === 'project.created')).toHaveLength(1);
    expect(log).toContain('ai.suggestion_accepted');
    expect(log).toContain('ai.suggestion_rejected');
    const second = await ok<ProjectImportResult>('POST', '/api/projects/import', exp);
    expect(second.projectId).not.toBe(imported.projectId);
    const projects = await ok<{ id: string }[]>('GET', '/api/projects');
    expect(projects).toHaveLength(3);
  });

  it('AC-061 la bitácora se exporta en CSV y JSON con decisiones humanas y sugerencias de IA', async () => {
    const { p } = await richProject();
    const csv = await req('GET', `/api/projects/${p.id}/export/audit/csv`);
    expect(csv.statusCode).toBe(200);
    expect(csv.headers['content-type']).toMatch(/text\/csv/);
    expect(csv.body.charCodeAt(0)).toBe(0xfeff);
    const lines = csv.body.slice(1).split('\r\n');
    expect(lines[0]).toBe('occurred_at,actor,actor_label,action,action_label,entity_type,entity_id,details');
    expect(csv.body).toContain('ai.suggestions_created');
    expect(csv.body).toContain('ai.suggestion_rejected');
    expect(csv.body).toMatch(/,human,/);
    expect(csv.body).toMatch(/,ai,demo,/);
    const json = (await req('GET', `/api/projects/${p.id}/export/audit/json`)).json() as AuditEventDto[];
    expect(json.map((e) => e.action)).toEqual(expect.arrayContaining(['project.created', 'ai.suggestion_accepted', 'interpretation.created', 'report.generated']));
    expect(json[0]!.occurredAt <= json[json.length - 1]!.occurredAt).toBe(true);
  });

  it('REQ-124 tablas en CSV: libro de códigos, matriz, interpretaciones y segmentos', async () => {
    const { p } = await richProject();
    const get = async (table: string) => { const r = await req('GET', `/api/projects/${p.id}/export/csv/${table}`); expect(r.statusCode, table).toBe(200); return r.body; };
    expect((await get('codes')).slice(1)).toMatch(/^code,definition,origin,status,categories\r\n/);
    expect(await get('codes')).toContain('Fraude,Menciones de fraude.,human,active,Seguridad');
    expect(await get('matrix')).toContain('P01,Seguridad,Cambia la contraseña por miedo a fraudes.');
    const interp = await get('interpretations');
    expect(interp).toContain('negative_case,provisional');
    expect(interp).toContain('Prefiero ir a la sucursal');
    expect(await get('segments')).toContain('P01,1,3,00:13');
    expect((await req('GET', `/api/projects/${p.id}/export/csv/otra`)).statusCode).toBe(400);
  });

  it('REQ-124 REQ-132 la importación rechaza archivos que tocarían otros proyectos o rutas inseguras', async () => {
    const { p } = await richProject();
    const exp = (await req('GET', `/api/projects/${p.id}/export/project.json`)).json() as ProjectExport;
    const other = await ok<ProjectDetail>('POST', '/api/projects', { title: 'Otro proyecto' });
    const clone = () => JSON.parse(JSON.stringify(exp)) as ProjectExport;
    const bad: [string, ProjectExport | object][] = [];
    let x = clone(); x.tables.codes![0]!.project_id = other.id; bad.push(['fila de otro proyecto', x]);
    x = clone(); x.tables.codes![0]!.evil = 'x'; bad.push(['columna desconocida', x]);
    x = clone(); x.tables.code_applications![0]!.segment_id = '00000000-0000-4000-8000-000000000000'; bad.push(['referencia externa', x]);
    x = clone(); x.media[0]!.relativePath = '../../fuera.webm'; x.tables.media_files![0]!.relative_path = '../../fuera.webm'; bad.push(['ruta insegura', x]);
    x = clone(); x.schemaVersion = 999; bad.push(['esquema futuro', x]);
    x = clone(); (x.tables as Record<string, unknown>).audit_events = []; bad.push(['tabla no admitida', x]);
    bad.push(['otro formato', { format: 'otra-cosa' }]);
    for (const [why, body] of bad) {
      const r = await req('POST', '/api/projects/import', body);
      expect(r.statusCode, why).toBe(400);
    }
    expect(await ok<unknown[]>('GET', '/api/projects')).toHaveLength(2);
    const otherAnalysis = await ok<AnalysisDto>('GET', `/api/projects/${other.id}/analysis`);
    expect(otherAnalysis.codes).toHaveLength(0);
  });
});

describe('informe (REQ-120 a REQ-122)', () => {
  it('REQ-120 REQ-121 el informe enlaza cada interpretación con seudónimo y marca temporal e incluye casos negativos y límites', async () => {
    const { p, t1 } = await richProject();
    const list = await ok<ReportSummaryDto[]>('GET', `/api/projects/${p.id}/reports`);
    expect(list.map((r) => r.versionNumber)).toEqual([1]);
    const r = await ok<ReportDto>('GET', `/api/projects/${p.id}/reports/${list[0]!.id}`);
    const sections = Object.fromEntries(r.model.sections.map((s) => [s.kind, s.entries]));
    expect(sections.interpretation![0]!.evidence[0]).toMatchObject({ pseudonym: 'P01', clock: '00:13', versionNumber: 1, quote: 'Me da miedo un fraude', transcriptId: t1.id });
    expect(sections.negative_case![0]!.evidence[0]).toMatchObject({ pseudonym: 'P02', clock: '00:21' });
    expect(sections.limit![0]!.text).toBe('Solo dos entrevistas sintéticas.');
    expect(sections.alternative_explanation).toEqual([]);
    expect(r.model.aiSuggestions.map((a) => a.status)).toEqual(expect.arrayContaining(['accepted', 'rejected']));
    expect(r.model.decisions.some((d) => d.text.includes('No encaja'))).toBe(true);
    expect(r.model.checklist.find((c) => c.guideline === 'coreq' && c.number === 29)).toMatchObject({ status: 'reported', location: 'Resultados, tabla 2' });

    const md = await req('GET', `/api/projects/${p.id}/reports/${r.id}/download?format=md`);
    expect(md.headers['content-type']).toMatch(/text\/markdown/);
    expect(md.body).toContain('## Casos negativos');
    expect(md.body).toContain('## Límites');
    expect(md.body).toMatch(/«Me da miedo un fraude» — \[P01, 00:13, v1\]\(#seg-[0-9a-f]{8}\)/);
    const html = await req('GET', `/api/projects/${p.id}/reports/${r.id}/download?format=html`);
    expect(html.body).toMatch(/^<!DOCTYPE html>/);
    expect(html.body).toContain('<html lang="es">');
    expect(html.body).toContain('Servicios digitales &lt;sintético&gt;');
    expect(html.body).not.toContain('<sintético>');
    const anchor = /href="#(seg-[0-9a-f]{8})"/.exec(html.body)![1]!;
    expect(html.body).toContain(`id="${anchor}"`);
    expect(html.body).not.toMatch(/saturaci[oó]n alcanzada|cumple con coreq|valida el estudio/i);
  });

  it('REQ-120 generar de nuevo crea una versión; las anteriores no se modifican', async () => {
    const { p } = await richProject();
    await ok('POST', `/api/projects/${p.id}/interpretations`, { kind: 'alternative_explanation', text: 'Puede ser costumbre y no temor.', evidence: [] });
    const v2 = await ok<ReportDto>('POST', `/api/projects/${p.id}/reports`);
    expect(v2.versionNumber).toBe(2);
    const list = await ok<ReportSummaryDto[]>('GET', `/api/projects/${p.id}/reports`);
    const v1 = await ok<ReportDto>('GET', `/api/projects/${p.id}/reports/${list[1]!.id}`);
    expect(v1.model.sections.find((s) => s.kind === 'alternative_explanation')!.entries).toHaveLength(0);
    expect(v2.model.sections.find((s) => s.kind === 'alternative_explanation')!.entries).toHaveLength(1);
    expect(() => t.db.prepare("UPDATE reports SET content = '{}'").run()).toThrow(/no se sobrescribe/);
    const log = (await ok<AuditEventDto[]>('GET', `/api/projects/${p.id}/audit`)).filter((e) => e.action === 'report.generated');
    expect(log).toHaveLength(2);
  });

  it('REQ-122 la lista COREQ/SRQR registra dónde se informa cada ítem sin declarar cumplimiento', async () => {
    t = makeTestApp();
    const p = await ok<ProjectDetail>('POST', '/api/projects', { title: 'Lista' });
    const items = await ok<ChecklistItemDto[]>('GET', `/api/projects/${p.id}/checklist`);
    expect(items.filter((i) => i.guideline === 'coreq')).toHaveLength(32);
    expect(items.filter((i) => i.guideline === 'srqr')).toHaveLength(21);
    expect(items.every((i) => i.status === 'unknown')).toBe(true);
    const saved = await ok<ChecklistItemDto>('PUT', `/api/projects/${p.id}/checklist/srqr/srqr-19`, { status: 'reported', location: 'Discusión, último párrafo' });
    expect(saved).toMatchObject({ number: 19, status: 'reported', location: 'Discusión, último párrafo' });
    expect((await req('PUT', `/api/projects/${p.id}/checklist/srqr/srqr-40`, { status: 'reported', location: '' })).statusCode).toBe(404);
    expect((await req('PUT', `/api/projects/${p.id}/checklist/srqr/srqr-01`, { status: 'cumple', location: '' })).statusCode).toBe(400);
    const log = await ok<AuditEventDto[]>('GET', `/api/projects/${p.id}/audit`);
    expect(log[0]).toMatchObject({ action: 'checklist.updated', details: { guideline: 'srqr', item: 19, status: 'reported' } });
  });
});
