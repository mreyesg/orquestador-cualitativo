import { describe, expect, it } from 'vitest';
import { assessPertinence, type PertinenceAnswers } from '../../src/shared/pertinence.ts';

const base: PertinenceAnswers = {
  knowledgeType: 'experiences_meanings',
  claims: 'understand_perspectives',
  contextImportance: 'high',
  needExplore: 'yes',
  needQuantification: 'no',
  participantAccess: 'feasible',
  resources: 'sufficient',
};

describe('evaluación de pertinencia (REQ-050, REQ-051)', () => {
  it('AC-023 appropriate: explorar experiencias con contexto, acceso y recursos', () => {
    const r = assessPertinence(base);
    expect(r.result).toBe('appropriate');
    expect(r.reasons).toEqual(['explore_fit', 'context_matters']);
    expect(r.missing).toEqual([]);
    expect(r.limits).toEqual(expect.arrayContaining(['no_prevalence', 'transferability', 'perspective_bound']));
  });

  it('AC-023 appropriate_with_complements: también se necesitan frecuencias', () => {
    const r = assessPertinence({ ...base, needQuantification: 'partly' });
    expect(r.result).toBe('appropriate_with_complements');
    expect(r.reasons).toContain('quantification_partial');
    expect(r.alternatives).toEqual(expect.arrayContaining(['mixed_methods', 'survey']));
  });

  it('AC-023 appropriate_with_complements: se quiere generalizar o el acceso es limitado', () => {
    expect(assessPertinence({ ...base, claims: 'generalize_population' })).toMatchObject({ result: 'appropriate_with_complements', reasons: expect.arrayContaining(['generalization_claim']) });
    expect(assessPertinence({ ...base, participantAccess: 'limited' })).toMatchObject({ result: 'appropriate_with_complements', alternatives: ['fewer_interviews'] });
  });

  it('AC-023 uncertain: tres o más respuestas «no lo sé»', () => {
    const r = assessPertinence({ ...base, claims: 'unsure', contextImportance: 'unsure', resources: 'unsure' });
    expect(r.result).toBe('uncertain');
    expect(r.missing).toEqual(['claims', 'contextImportance', 'resources']);
    expect(r.alternatives).toEqual(['clarify_purpose']);
  });

  it('AC-023 uncertain: no se necesita explorar experiencias, procesos ni significados', () => {
    expect(assessPertinence({ ...base, needExplore: 'unsure' }).result).toBe('uncertain');
    expect(assessPertinence({ ...base, needExplore: 'no' }).result).toBe('uncertain');
  });

  it('AC-023 uncertain: recursos insuficientes y acceso limitado a la vez', () => {
    expect(assessPertinence({ ...base, resources: 'insufficient', participantAccess: 'limited' }).result).toBe('uncertain');
  });

  it('AC-023 not_recommended: se busca estimar un efecto sin explorar', () => {
    const r = assessPertinence({ ...base, knowledgeType: 'causal_effects', claims: 'estimate_effect', needExplore: 'no', needQuantification: 'yes' });
    expect(r.result).toBe('not_recommended');
    expect(r.reasons).toEqual(['quantitative_core']);
    expect(r.alternatives).toEqual(['experimental_or_quasi']);
  });

  it('AC-023 not_recommended: frecuencias sin exploración sugiere encuesta', () => {
    expect(assessPertinence({ ...base, knowledgeType: 'frequencies', needExplore: 'no' })).toMatchObject({ result: 'not_recommended', alternatives: ['survey'] });
  });

  it('AC-023 not_recommended: no hay acceso a participantes (prevalece sobre todo lo demás)', () => {
    expect(assessPertinence({ ...base, participantAccess: 'not_feasible' })).toMatchObject({ result: 'not_recommended', reasons: ['no_access'] });
  });

  it('las reglas son deterministas', () => {
    expect(assessPertinence({ ...base, needQuantification: 'partly' })).toEqual(assessPertinence({ ...base, needQuantification: 'partly' }));
  });
});
