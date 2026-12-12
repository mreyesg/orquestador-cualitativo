import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AuditEventDto, GuideVersionDto, ProjectDetail } from '../../src/shared/api.ts';
import type { AnalysisDto, CategoryDto, CellDto, CodeDto, CodingDto, InterpretationDto, MemoDto, SearchResultDto, SuggestionDto } from '../../src/shared/analysis.ts';
import type { ParticipantDto } from '../../src/shared/session.ts';
import type { TranscriptDto } from '../../src/shared/transcript.ts';
import { createAiConfig, DEFAULT_ANTHROPIC_MODEL, type AnthropicLike } from '../../src/server/ai/index.ts';
import { makeTestApp } from '../helpers.ts';

let t: ReturnType<typeof makeTestApp>;
afterEach(async () => t?.close());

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

00:00:27.000 --> 00:00:30.000
<v ${who}>Del clima no tengo nada que decir.
`;

const req = async (method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE', url: string, payload?: object) => t.app.inject({ method, url, ...(payload ? { payload } : {}) });
const ok = async <T>(method: 'GET' | 'POST' | 'PUT' | 'PATCH', url: string, payload?: object, status?: number): Promise<T> => {
  const r = await req(method, url, payload);
  expect(r.statusCode, r.body).toBe(status ?? (method === 'POST' ? 201 : 200));
  return r.json() as T;
};
const audit = async (id: string) => (await ok<AuditEventDto[]>('GET', `/api/projects/${id}/audit`)).map((e) => e.action);

async function setup(ai?: Parameters<typeof makeTestApp>[2]) {
  t = makeTestApp(undefined, undefined, ai);
  const p = await ok<ProjectDetail>('POST', '/api/projects', { title: 'Proyecto sintético' });
  const guide = await ok<GuideVersionDto>('POST', `/api/projects/${p.id}/guide/versions`, { items: [item('¿Cómo paga usted sus facturas?'), item('¿Qué le preocupa de los servicios digitales?')] });
  const part = async (pseudonym: string) => ok<ParticipantDto>('POST', `/api/projects/${p.id}/participants`, { pseudonym });
  const p01 = await part('P01');
  const p02 = await part('P02');
  const tr = async (who: ParticipantDto) => ok<TranscriptDto>('POST', `/api/projects/${p.id}/transcripts/import`, { participantId: who.id, filename: `${who.pseudonym}.vtt`, text: vtt(who.pseudonym) });
  const t1 = await tr(p01);
  const t2 = await tr(p02);
  return { p, guide, p01, p02, t1, t2, seg: (n: number, tx = t1) => tx.segments[n]!.id };
}

describe('códigos (REQ-101)', () => {
  it('AC-050 aplicar, crear, fusionar y retirar códigos queda en la bitácora', async () => {
    const { p, seg, t2 } = await setup();
    const a = await ok<CodeDto>('POST', `/api/projects/${p.id}/codes`, { label: 'Ayuda familiar', definition: 'Alguien de la familia ayuda.' });
    const b = await ok<CodeDto>('POST', `/api/projects/${p.id}/codes`, { label: 'Apoyo de otras personas' });
    expect((await req('POST', `/api/projects/${p.id}/codes`, { label: 'ayuda FAMILIAR' })).statusCode).toBe(409);

    expect(await ok('POST', `/api/projects/${p.id}/code-applications`, { codeId: a.id, segmentIds: [seg(1), seg(1, t2)] })).toEqual({ added: 2, skipped: 0 });
    expect(await ok('POST', `/api/projects/${p.id}/code-applications`, { codeId: a.id, segmentIds: [seg(1)] })).toEqual({ added: 0, skipped: 1 });
    await ok('POST', `/api/projects/${p.id}/code-applications`, { codeId: b.id, segmentIds: [seg(1)] });

    const merged = await ok<CodeDto>('POST', `/api/projects/${p.id}/codes/${a.id}/merge`, { targetCodeId: b.id, reason: 'Misma idea' }, 200);
    expect(merged.segmentCount).toBe(2);
    expect(merged.participantCount).toBe(2);
    const analysis = await ok<AnalysisDto>('GET', `/api/projects/${p.id}/analysis`);
    const src = analysis.codes.find((c) => c.id === a.id)!;
    expect(src.mergedIntoId).toBe(b.id);
    expect(src.segmentCount).toBe(0);
    expect((await req('POST', `/api/projects/${p.id}/code-applications`, { codeId: a.id, segmentIds: [seg(2)] })).statusCode).toBe(409);

    const coding = await ok<CodingDto>('GET', `/api/projects/${p.id}/analysis/transcripts/${t2.id}`);
    expect(coding.applications.map((x) => x.codeId)).toEqual([b.id]);
    expect((await req('DELETE', `/api/projects/${p.id}/code-applications/${coding.applications[0]!.id}`)).statusCode).toBe(204);

    const retired = await ok<CodeDto>('POST', `/api/projects/${p.id}/codes/${b.id}/retire`, { reason: 'Demasiado general' }, 200);
    expect(retired.retiredAt).not.toBeNull();
    expect((await req('POST', `/api/projects/${p.id}/codes/${b.id}/retire`, {})).statusCode).toBe(409);

    const log = await audit(p.id);
    for (const action of ['code.created', 'code.applied', 'code.merged', 'code.unapplied', 'code.retired']) expect(log).toContain(action);
  });

  it('REQ-101 la codificación se hace sobre la última versión; las aplicaciones anteriores se conservan y se informan', async () => {
    const { p, t1, seg } = await setup();
    const c = await ok<CodeDto>('POST', `/api/projects/${p.id}/codes`, { label: 'Rutinas' });
    await ok('POST', `/api/projects/${p.id}/code-applications`, { codeId: c.id, segmentIds: [seg(1)] });
    const segments = t1.segments.map(({ startMs, endMs, speaker, text }, i) => ({ startMs, endMs, speaker, text: i === 4 ? 'Del clima no tengo mucho que decir.' : text }));
    await ok('POST', `/api/projects/${p.id}/transcripts/${t1.id}/versions`, { baseVersionId: t1.version.id, segments, changeReason: 'Corrección de una palabra' });
    const coding = await ok<CodingDto>('GET', `/api/projects/${p.id}/analysis/transcripts/${t1.id}`);
    expect(coding.transcript.version.versionNumber).toBe(2);
    expect(coding.applications).toHaveLength(0);
    expect(coding.olderVersionApplications).toBe(1);
  });
});

describe('sugerencias de IA (REQ-110 a REQ-113)', () => {
  it('AC-051 las sugerencias se guardan con procedencia y no cambian datos hasta aceptarlas o modificarlas', async () => {
    const { p, t1, seg } = await setup();
    const sugg = await ok<SuggestionDto[]>('POST', `/api/projects/${p.id}/ai/suggestions`, { transcriptId: t1.id });
    expect(sugg.length).toBeGreaterThanOrEqual(3);
    for (const s of sugg) {
      expect(s).toMatchObject({ status: 'suggested', provider: 'demo', model: 'demo-fixtures', modelVersion: '2', task: 'suggest_codes', transcriptId: t1.id, decidedAt: null });
      expect(s.evidence.length).toBeGreaterThan(0);
      // REQ-111: la pregunta de quien entrevista no se usa como evidencia de la persona participante.
      expect(s.evidence.map((e) => e.speaker)).not.toContain('Entrevistadora');
      expect(s.evidence.every((e) => t1.segments.some((x) => x.id === e.segmentId))).toBe(true);
    }
    // REQ-112: nada cambió todavía.
    let analysis = await ok<AnalysisDto>('GET', `/api/projects/${p.id}/analysis`);
    expect(analysis.codes).toHaveLength(0);
    expect(analysis.pendingSuggestions).toBe(sugg.length);
    expect((await ok<ProjectDetail>('GET', `/api/projects/${p.id}`)).counts.codes).toBe(0);

    const [first, second, third] = sugg as [SuggestionDto, SuggestionDto, SuggestionDto];
    const accepted = await ok<SuggestionDto>('POST', `/api/projects/${p.id}/ai/suggestions/${first.id}/decision`, { decision: 'accept' }, 200);
    expect(accepted).toMatchObject({ status: 'accepted', decidedBy: 'investigador/a' });
    const modified = await ok<SuggestionDto>('POST', `/api/projects/${p.id}/ai/suggestions/${second.id}/decision`, { decision: 'modify', label: 'Inquietud por fraudes', definition: 'Menciones a fraudes.', segmentIds: [seg(2)] }, 200);
    expect(modified.finalPayload).toMatchObject({ label: 'Inquietud por fraudes', segmentIds: [seg(2)] });
    expect(modified.payload.label).toBe(second.payload.label);
    await ok('POST', `/api/projects/${p.id}/ai/suggestions/${third.id}/decision`, { decision: 'reject', reason: 'No encaja' }, 200);
    expect((await req('POST', `/api/projects/${p.id}/ai/suggestions/${third.id}/decision`, { decision: 'accept' })).statusCode).toBe(409);

    analysis = await ok<AnalysisDto>('GET', `/api/projects/${p.id}/analysis`);
    expect(analysis.codes.map((c) => [c.label, c.origin]).sort()).toEqual([[first.payload.label, 'ai_accepted'], ['Inquietud por fraudes', 'ai_modified']].sort());
    expect(analysis.codes.some((c) => c.label === third.payload.label)).toBe(false);
    const coding = await ok<CodingDto>('GET', `/api/projects/${p.id}/analysis/transcripts/${t1.id}`);
    expect(coding.applications.every((a) => a.aiSuggestionId !== null)).toBe(true);

    const log = await ok<AuditEventDto[]>('GET', `/api/projects/${p.id}/audit`);
    expect(log.find((e) => e.action === 'ai.suggestions_created')).toMatchObject({ actor: 'ai', actorLabel: 'demo' });
    for (const a of ['ai.suggestion_accepted', 'ai.suggestion_modified', 'ai.suggestion_rejected']) expect(log.find((e) => e.action === a)?.actor).toBe('human');
  });

  it('REQ-111 la base impide reescribir el contenido de una sugerencia o decidirla dos veces', async () => {
    const { p, t1 } = await setup();
    const [s] = await ok<SuggestionDto[]>('POST', `/api/projects/${p.id}/ai/suggestions`, { transcriptId: t1.id });
    expect(() => t.db.prepare('UPDATE ai_suggestions SET payload = ? WHERE id = ?').run('{}', s!.id)).toThrow(/inmutable/);
    t.db.prepare("UPDATE ai_suggestions SET status = 'rejected', decided_by = 'x', decided_at = 'y' WHERE id = ?").run(s!.id);
    expect(() => t.db.prepare("UPDATE ai_suggestions SET status = 'accepted' WHERE id = ?").run(s!.id)).toThrow(/ya está registrada/);
  });

  it('REQ-111 borrar un proyecto con sugerencias, códigos, matriz e interpretaciones funciona y no deja restos', async () => {
    const { p, t1, p01, seg } = await setup();
    const [s] = await ok<SuggestionDto[]>('POST', `/api/projects/${p.id}/ai/suggestions`, { transcriptId: t1.id });
    await ok('POST', `/api/projects/${p.id}/ai/suggestions/${s!.id}/decision`, { decision: 'accept' }, 200);
    const cat = await ok<CategoryDto>('POST', `/api/projects/${p.id}/categories`, { label: 'Confianza', kind: 'emergent' });
    await ok('PUT', `/api/projects/${p.id}/matrix/cells`, { participantId: p01.id, categoryId: cat.id, summary: 'x', segmentIds: [seg(2)] });
    await ok('POST', `/api/projects/${p.id}/interpretations`, { kind: 'limit', text: 'Datos sintéticos.', evidence: [{ segmentId: seg(2), quote: 'fraude' }] });
    expect(() => t.db.prepare('UPDATE ai_suggestions SET transcript_id = ? WHERE id = ?').run(crypto.randomUUID(), s!.id)).toThrow(/inmutable/);
    const del = await req('DELETE', `/api/projects/${p.id}`, { confirmTitle: 'Proyecto sintético' });
    expect(del.statusCode, del.body).toBe(204);
    for (const table of ['ai_suggestions', 'codes', 'code_applications', 'categories', 'framework_matrix_cells', 'interpretations']) {
      expect((t.db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n, table).toBe(0);
    }
  });

  it('REQ-113 por defecto el proveedor es demo y local; sin configuración explícita no hay proveedor remoto', async () => {
    await setup();
    expect(await ok('GET', '/api/ai/status')).toEqual({ provider: 'demo', kind: 'demo', model: 'demo-fixtures', remote: false, enabled: true });
    expect(createAiConfig({ AI_PROVIDER: 'anthropic' }).status).toMatchObject({ kind: 'off', enabled: false, remote: false });
    expect(createAiConfig({ AI_PROVIDER: 'otro' }).status.enabled).toBe(false);
    const remote = createAiConfig({ AI_PROVIDER: 'anthropic', AI_API_KEY: 'sk-sentinela-123' });
    expect(remote.status).toEqual({ provider: 'anthropic', kind: 'remote', model: DEFAULT_ANTHROPIC_MODEL, remote: true, enabled: true });
    expect(JSON.stringify(remote.status)).not.toContain('sk-sentinela');
  });

  it('REQ-110 con la IA apagada pedir sugerencias responde 409 y el resto del análisis funciona', async () => {
    const { p, t1 } = await setup(createAiConfig({ AI_PROVIDER: 'off' }));
    const r = await req('POST', `/api/projects/${p.id}/ai/suggestions`, { transcriptId: t1.id });
    expect(r.statusCode).toBe(409);
    expect((await ok<AnalysisDto>('GET', `/api/projects/${p.id}/analysis`)).transcripts).toHaveLength(2);
  });

  it('REQ-110 el adaptador de Anthropic envía solo texto de segmentos y guarda solo evidencia válida (SDK simulado, sin red)', async () => {
    const parse = vi.fn();
    const client = { beta: { messages: { parse } } } as unknown as AnthropicLike;
    const { p, t1, seg } = await setup(createAiConfig({ AI_PROVIDER: 'anthropic', AI_API_KEY: 'sk-sentinela-123' }, { client }));
    parse.mockImplementationOnce(async () => ({
      model: 'claude-opus-5-5', stop_reason: 'end_turn',
      parsed_output: { suggestions: [{ label: 'Uso mensual', definition: 'Usa la banca cada mes.', rationale: 'Lo dice.', segmentIds: ['INVENTADO', seg(1)] }, { label: 'Sin evidencia', definition: '', rationale: '', segmentIds: ['NO-EXISTE'] }] },
    }));
    const created = await ok<SuggestionDto[]>('POST', `/api/projects/${p.id}/ai/suggestions`, { transcriptId: t1.id });
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ provider: 'anthropic', model: 'claude-opus-5-5', status: 'suggested' });
    expect(created[0]!.payload.segmentIds).toEqual([seg(1)]);

    const params = parse.mock.calls[0]![0] as { model: string; messages: { content: string }[]; output_config: { format: unknown } };
    expect(params.model).toBe(DEFAULT_ANTHROPIC_MODEL);
    expect(params.output_config.format).toBeDefined();
    const sent = params.messages[0]!.content;
    expect(sent).toContain('Me da miedo un fraude');
    expect(sent).not.toMatch(/audio|mediaFile|sk-sentinela|participantId/i);
    const log = await ok<AuditEventDto[]>('GET', `/api/projects/${p.id}/audit`);
    expect(log.find((e) => e.action === 'ai.suggestions_created')?.details).toMatchObject({ remote: true, discarded: 1, count: 1 });

    parse.mockResolvedValueOnce({ model: 'claude-opus-5-5', stop_reason: 'refusal', parsed_output: null });
    const refused = await req('POST', `/api/projects/${p.id}/ai/suggestions`, { transcriptId: t1.id });
    expect(refused.statusCode).toBe(502);
    expect(refused.body).toMatch(/declinó/);
  });
});

describe('categorías, memos, matriz e interpretaciones (REQ-103 a REQ-107)', () => {
  it('REQ-104 categorías deductivas desde la guía y emergentes; asignación de códigos', async () => {
    const { p, guide } = await setup();
    const ded = await ok<CategoryDto>('POST', `/api/projects/${p.id}/categories`, { label: 'Pago de facturas', kind: 'deductive', sourceGuideItemId: guide.items[0]!.id });
    expect(ded).toMatchObject({ kind: 'deductive', sourceGuideItemText: '¿Cómo paga usted sus facturas?' });
    expect((await req('POST', `/api/projects/${p.id}/categories`, { label: 'Otra', kind: 'emergent', sourceGuideItemId: guide.items[0]!.id })).statusCode).toBe(400);
    expect((await req('POST', `/api/projects/${p.id}/categories`, { label: 'Otra', kind: 'deductive', sourceGuideItemId: crypto.randomUUID() })).statusCode).toBe(400);
    const em = await ok<CategoryDto>('POST', `/api/projects/${p.id}/categories`, { label: 'Confianza', kind: 'emergent' });
    const code = await ok<CodeDto>('POST', `/api/projects/${p.id}/codes`, { label: 'Seguridad' });
    expect((await ok<CategoryDto>('PUT', `/api/projects/${p.id}/categories/${em.id}/codes`, { codeIds: [code.id] })).codeIds).toEqual([code.id]);
    expect(await audit(p.id)).toEqual(expect.arrayContaining(['category.created', 'category.codes_changed']));
  });

  it('REQ-103 memos vinculados al proyecto, a un código, a un segmento y a un participante', async () => {
    const { p, seg, p01 } = await setup();
    const code = await ok<CodeDto>('POST', `/api/projects/${p.id}/codes`, { label: 'Seguridad' });
    await ok<MemoDto>('POST', `/api/projects/${p.id}/memos`, { title: 'Idea general', body: 'Primera lectura.', targetType: 'project' });
    expect((await ok<MemoDto>('POST', `/api/projects/${p.id}/memos`, { title: 'Sobre el código', targetType: 'code', targetId: code.id })).targetLabel).toBe('Seguridad');
    expect((await ok<MemoDto>('POST', `/api/projects/${p.id}/memos`, { title: 'Segmento', targetType: 'segment', targetId: seg(2) })).targetLabel).toMatch(/^P01 · Me da miedo/);
    const m = await ok<MemoDto>('POST', `/api/projects/${p.id}/memos`, { title: 'Persona', targetType: 'participant', targetId: p01.id });
    expect((await ok<MemoDto>('PATCH', `/api/projects/${p.id}/memos/${m.id}`, { body: 'Releer la entrevista.' })).body).toBe('Releer la entrevista.');
    expect((await req('POST', `/api/projects/${p.id}/memos`, { title: 'X', targetType: 'code', targetId: crypto.randomUUID() })).statusCode).toBe(400);
    expect((await req('POST', `/api/projects/${p.id}/memos`, { title: 'X', targetType: 'code' })).statusCode).toBe(400);
    expect(await audit(p.id)).toEqual(expect.arrayContaining(['memo.created', 'memo.updated']));
  });

  it('AC-052 cada celda de la matriz enlaza con segmentos de ese participante', async () => {
    const { p, p01, seg, t2 } = await setup();
    const cat = await ok<CategoryDto>('POST', `/api/projects/${p.id}/categories`, { label: 'Confianza', kind: 'emergent' });
    expect((await req('PUT', `/api/projects/${p.id}/matrix/cells`, { participantId: p01.id, categoryId: cat.id, summary: 'x', segmentIds: [seg(2, t2)] })).statusCode).toBe(400);
    const cell = await ok<CellDto>('PUT', `/api/projects/${p.id}/matrix/cells`, { participantId: p01.id, categoryId: cat.id, summary: 'Teme fraudes y cambia contraseñas.', segmentIds: [seg(2), seg(3)] });
    expect(cell.segments.map((s) => [s.segmentId, s.startMs, s.pseudonym])).toEqual([[seg(2), 13000, 'P01'], [seg(3), 21000, 'P01']]);
    const again = await ok<CellDto>('PUT', `/api/projects/${p.id}/matrix/cells`, { participantId: p01.id, categoryId: cat.id, summary: 'Teme fraudes.', segmentIds: [seg(2)] });
    expect(again.id).toBe(cell.id);
    const log = await ok<AuditEventDto[]>('GET', `/api/projects/${p.id}/audit`);
    expect(log.find((e) => e.action === 'matrix.cell_saved')?.details).toMatchObject({ previousSummary: 'Teme fraudes y cambia contraseñas.' });
  });

  it('REQ-106 REQ-107 interpretaciones y casos negativos con citas textuales; la revisión conserva el texto previo', async () => {
    const { p, seg } = await setup();
    const bad = await req('POST', `/api/projects/${p.id}/interpretations`, { kind: 'interpretation', text: 'La familia es clave.', evidence: [{ segmentId: seg(1), quote: 'mi hijo me enseñó' }] });
    expect(bad.statusCode).toBe(400);
    expect(bad.body).toMatch(/no aparece textualmente/);
    const i = await ok<InterpretationDto>('POST', `/api/projects/${p.id}/interpretations`, { kind: 'interpretation', text: 'La familia acompaña el inicio.', evidence: [{ segmentId: seg(1), quote: 'mi  hija me ayudó  al principio' }] });
    expect(i.evidence[0]).toMatchObject({ startMs: 6000, quote: 'mi  hija me ayudó  al principio', pseudonym: 'P01' });
    await ok('POST', `/api/projects/${p.id}/interpretations`, { kind: 'negative_case', text: 'P01 prefiere la sucursal para trámites grandes.', evidence: [{ segmentId: seg(3), quote: 'Prefiero ir a la sucursal' }] });
    await ok('POST', `/api/projects/${p.id}/interpretations`, { kind: 'limit', text: 'Solo dos entrevistas sintéticas.', evidence: [] });
    const revised = await ok<InterpretationDto>('PATCH', `/api/projects/${p.id}/interpretations/${i.id}`, { text: 'La familia acompaña el inicio, no el uso habitual.' }, 200);
    expect(revised.status).toBe('revised');
    const log = await ok<AuditEventDto[]>('GET', `/api/projects/${p.id}/audit`);
    expect(log.find((e) => e.action === 'interpretation.updated')?.details).toMatchObject({ previousText: 'La familia acompaña el inicio.', from: 'provisional', to: 'revised' });
    const all = (await ok<AnalysisDto>('GET', `/api/projects/${p.id}/analysis`)).interpretations;
    expect(all.map((x) => x.kind)).toEqual(['interpretation', 'negative_case', 'limit']);
  });

  it('REQ-106 búsqueda sin acentos y de segmentos sin codificar para encontrar datos que no encajan', async () => {
    const { p, seg } = await setup();
    const found = await ok<SearchResultDto>('GET', `/api/projects/${p.id}/analysis/search?q=SUCURSAL`);
    expect(found.segments.map((s) => s.pseudonym)).toEqual(['P01', 'P02']);
    expect((await ok<SearchResultDto>('GET', `/api/projects/${p.id}/analysis/search?q=linea`)).segments).toHaveLength(2);
    const code = await ok<CodeDto>('POST', `/api/projects/${p.id}/codes`, { label: 'Clima' });
    await ok('POST', `/api/projects/${p.id}/code-applications`, { codeId: code.id, segmentIds: [seg(4)] });
    const uncoded = await ok<SearchResultDto>('GET', `/api/projects/${p.id}/analysis/search?uncoded=1`);
    expect(uncoded.segments).toHaveLength(9);
    expect(uncoded.segments.some((s) => s.segmentId === seg(4))).toBe(false);
  });
});
