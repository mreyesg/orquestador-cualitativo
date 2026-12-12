import { afterEach, describe, expect, it } from 'vitest';
import { makeTestApp } from '../helpers.ts';
import { createAiConfig } from '../../src/server/ai/index.ts';
import { DEMO_TITLE, seedDemo } from '../../src/server/demo/seed.ts';
import type { AuditEventDto, GuideDto, ProjectDetail, ProjectSummary } from '../../src/shared/api.ts';
import type { AnalysisDto, CodingDto } from '../../src/shared/analysis.ts';
import type { ParticipantDto, SessionDto } from '../../src/shared/session.ts';
import type { TranscriptDto, TranscriptSummaryDto } from '../../src/shared/transcript.ts';
import type { ReportDto, ReportSummaryDto } from '../../src/shared/report.ts';

let t: ReturnType<typeof makeTestApp>;
afterEach(async () => t?.close());

const setup = () => (t = makeTestApp(undefined, undefined, createAiConfig({ AI_PROVIDER: 'demo' })));
const get = async <T>(url: string): Promise<T> => {
  const r = await t.app.inject({ method: 'GET', url });
  expect(r.statusCode, `${url}: ${r.body}`).toBe(200);
  return r.json() as T;
};

describe('proyecto de demostración (REQ-140 a REQ-142)', () => {
  it('AC-071 contiene participantes ficticios, audio sintético, sugerencias aceptada, modificada y rechazada, un caso negativo y categorías deductivas y emergentes', async () => {
    setup();
    const { projectId, created } = await seedDemo(t.app, t.db);
    expect(created).toBe(true);
    const api = `/api/projects/${projectId}`;
    const project = await get<ProjectDetail>(api);
    expect(project.title).toBe(DEMO_TITLE);
    expect(t.db.prepare('SELECT is_demo FROM projects WHERE id = ?').get(projectId)).toEqual({ is_demo: 1 });

    // REQ-140: 4 a 6 participantes con seudónimo, transcripciones con marcas temporales y un audio sintético.
    const participants = await get<ParticipantDto[]>(`${api}/participants`);
    expect(participants.length).toBeGreaterThanOrEqual(4);
    expect(participants.length).toBeLessThanOrEqual(6);
    expect(participants.every((p) => /^P\d{2}$/.test(p.pseudonym))).toBe(true);
    const transcripts = await get<TranscriptSummaryDto[]>(`${api}/transcripts`);
    expect(transcripts).toHaveLength(participants.length);
    const p01 = await get<TranscriptDto>(`${api}/transcripts/${transcripts.find((x) => x.pseudonym === 'P01')!.id}`);
    expect(p01.segments.every((s) => s.startMs !== null)).toBe(true);
    expect(p01.mediaFileId).toBeTruthy();
    const audio = await t.app.inject({ method: 'GET', url: `${api}/media/${p01.mediaFileId}` });
    expect(audio.statusCode).toBe(200);
    expect(audio.headers['content-type']).toMatch(/audio\/wav/);
    expect(audio.rawPayload.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(t.db.prepare('SELECT synthetic FROM media_files WHERE id = ?').get(p01.mediaFileId)).toEqual({ synthetic: 1 });
    // P04 no dio permiso de grabación: su sesión no tiene audio.
    const sessions = await get<SessionDto[]>(`${api}/sessions`);
    const p04Session = await get<SessionDto>(`${api}/sessions/${sessions.find((s) => s.pseudonym === 'P04')!.id}`);
    expect(p04Session.media).toHaveLength(0);

    // REQ-141: guía importada con cambios aceptados, editados y rechazados.
    const guide = await get<GuideDto>(`${api}/guide`);
    expect(guide.versions.map((v) => v.origin)).toEqual(expect.arrayContaining(['imported', 'revised', 'pilot_revision']));
    const decisions = (t.db.prepare('SELECT decision FROM proposed_changes').all() as { decision: string }[]).map((d) => d.decision);
    expect(new Set(decisions)).toEqual(new Set(['accepted', 'modified', 'rejected']));

    // REQ-141: sugerencias de IA aceptada, modificada y rechazada.
    const coding = await get<CodingDto>(`${api}/analysis/transcripts/${p01.id}`);
    expect(coding.suggestions.map((s) => s.status)).toEqual(expect.arrayContaining(['accepted', 'modified', 'rejected']));

    // REQ-141: categorías deductivas y emergentes, caso negativo y diferencia entre autodescripción y experiencia descrita.
    const a = await get<AnalysisDto>(`${api}/analysis`);
    expect(new Set(a.categories.map((c) => c.kind))).toEqual(new Set(['deductive', 'emergent']));
    expect(a.categories.filter((c) => c.kind === 'deductive').every((c) => c.sourceGuideItemId)).toBe(true);
    const negative = a.interpretations.filter((i) => i.kind === 'negative_case');
    expect(negative).toHaveLength(1);
    expect(negative[0]!.evidence.length).toBeGreaterThan(0);
    const gap = a.categories.find((c) => c.label.startsWith('Distancia entre cómo se describen'))!;
    expect(gap.kind).toBe('emergent');
    expect(a.interpretations.some((i) => i.kind === 'interpretation' && /se describen/.test(i.text) && i.evidence.length >= 2)).toBe(true);
    expect(a.interpretations.map((i) => i.kind)).toEqual(expect.arrayContaining(['alternative_explanation', 'limit']));

    // REQ-141: evidencia vinculada al informe.
    const [summary] = await get<ReportSummaryDto[]>(`${api}/reports`);
    const report = await get<ReportDto>(`${api}/reports/${summary!.id}`);
    const sections = Object.fromEntries(report.model.sections.map((s) => [s.kind, s.entries]));
    expect(sections.negative_case![0]!.evidence[0]).toMatchObject({ pseudonym: 'P05', clock: '00:06' });
    expect(sections.interpretation!.flatMap((e) => e.evidence).length).toBeGreaterThanOrEqual(4);
    expect(report.model.aiSuggestions.map((s) => s.status)).toEqual(expect.arrayContaining(['accepted', 'modified', 'rejected', 'suggested']));
    expect(report.model.decisions.some((d) => d.text.includes('Descartada'))).toBe(true);

    // Las decisiones humanas quedan en la bitácora.
    const log = (await get<AuditEventDto[]>(`${api}/audit`)).map((e) => e.action);
    expect(log).toEqual(expect.arrayContaining(['guide.review_applied', 'ai.suggestion_modified', 'transcript.corrected', 'report.generated']));
  });

  it('AC-071 REQ-142 sembrar dos veces no duplica el proyecto; reset solo reemplaza el proyecto de demostración', async () => {
    setup();
    const other = (await t.app.inject({ method: 'POST', url: '/api/projects', payload: { title: 'Proyecto propio' } })).json() as ProjectDetail;
    const first = await seedDemo(t.app, t.db);
    const again = await seedDemo(t.app, t.db);
    expect(again).toEqual({ projectId: first.projectId, created: false, replaced: false });
    expect(await get<ProjectSummary[]>('/api/projects')).toHaveLength(2);

    const reset = await seedDemo(t.app, t.db, { reset: true });
    expect(reset.created && reset.replaced).toBe(true);
    expect(reset.projectId).not.toBe(first.projectId);
    const ids = (await get<ProjectSummary[]>('/api/projects')).map((p) => p.id).sort();
    expect(ids).toEqual([other.id, reset.projectId].sort());
  });
});
