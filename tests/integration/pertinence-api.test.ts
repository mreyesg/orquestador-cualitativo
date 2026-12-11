import { afterEach, describe, expect, it } from 'vitest';
import type { AuditEventDto, PertinenceDto, ProjectDetail } from '../../src/shared/api.ts';
import { makeTestApp } from '../helpers.ts';

let t: ReturnType<typeof makeTestApp>;
afterEach(async () => t?.close());

const quantitative = {
  knowledgeType: 'frequencies', claims: 'generalize_population', contextImportance: 'low', needExplore: 'no',
  needQuantification: 'yes', participantAccess: 'feasible', resources: 'sufficient',
};

describe('decisión sobre la pertinencia (REQ-052)', () => {
  it('AC-024 continuar contra la recomendación queda registrado con justificación', async () => {
    t = makeTestApp();
    const p = (await t.app.inject({ method: 'POST', url: '/api/projects', payload: { title: 'Proyecto sintético' } })).json() as ProjectDetail;
    const a = (await t.app.inject({ method: 'POST', url: `/api/projects/${p.id}/pertinence`, payload: quantitative })).json() as PertinenceDto;
    expect(a.outcome.result).toBe('not_recommended');
    expect(a.decision).toBe('pending');

    const noReason = await t.app.inject({ method: 'POST', url: `/api/projects/${p.id}/pertinence/${a.id}/decision`, payload: { decision: 'proceed_against' } });
    expect(noReason.statusCode).toBe(400);

    const justification = 'Estudio piloto exploratorio previo a una encuesta; las entrevistas servirán para diseñar ítems.';
    const ok = await t.app.inject({ method: 'POST', url: `/api/projects/${p.id}/pertinence/${a.id}/decision`, payload: { decision: 'proceed_against', justification } });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toMatchObject({ decision: 'proceed_against', justification });

    const audit = (await t.app.inject({ method: 'GET', url: `/api/projects/${p.id}/audit` })).json() as AuditEventDto[];
    const event = audit.find((e) => e.action === 'pertinence.proceeded_against');
    expect(event?.details).toMatchObject({ result: 'not_recommended', justification });
    expect(audit.some((e) => e.action === 'pertinence.assessed')).toBe(true);
  });

  it('AC-024 la base de datos rechaza una decisión contraria sin justificación', async () => {
    t = makeTestApp();
    const p = (await t.app.inject({ method: 'POST', url: '/api/projects', payload: { title: 'Proyecto sintético' } })).json() as ProjectDetail;
    const a = (await t.app.inject({ method: 'POST', url: `/api/projects/${p.id}/pertinence`, payload: quantitative })).json() as PertinenceDto;
    expect(() => t.db.prepare("UPDATE pertinence_assessments SET decision = 'proceed_against' WHERE id = ?").run(a.id)).toThrow(/CHECK/);
  });

  it('respuestas inválidas responden 400 (REQ-131)', async () => {
    t = makeTestApp();
    const p = (await t.app.inject({ method: 'POST', url: '/api/projects', payload: { title: 'Proyecto sintético' } })).json() as ProjectDetail;
    const res = await t.app.inject({ method: 'POST', url: `/api/projects/${p.id}/pertinence`, payload: { ...quantitative, needExplore: 'quizás' } });
    expect(res.statusCode).toBe(400);
  });
});
