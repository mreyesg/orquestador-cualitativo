import { z } from 'zod';

/**
 * Evaluación de pertinencia de las entrevistas semiestructuradas (REQ-050, REQ-051).
 * Reglas explícitas y deterministas; no dependen de IA. Versión de reglas: PERTINENCE_RULES_VERSION.
 */
export const PERTINENCE_RULES_VERSION = 'pertinence-rules-1';

const Unsure = z.literal('unsure');
export const PertinenceAnswers = z
  .object({
    /** Tipo de conocimiento buscado. */
    knowledgeType: z.enum(['experiences_meanings', 'processes', 'mixed', 'frequencies', 'causal_effects']).or(Unsure),
    /** Afirmaciones que se desean realizar. */
    claims: z.enum(['understand_perspectives', 'describe_variation', 'generalize_population', 'estimate_effect']).or(Unsure),
    /** Importancia del contexto. */
    contextImportance: z.enum(['high', 'medium', 'low']).or(Unsure),
    /** Necesidad de explorar experiencias, procesos o significados. */
    needExplore: z.enum(['yes', 'partly', 'no']).or(Unsure),
    /** Necesidad de frecuencia, causalidad o estimaciones. */
    needQuantification: z.enum(['yes', 'partly', 'no']).or(Unsure),
    /** Acceso a participantes. */
    participantAccess: z.enum(['feasible', 'limited', 'not_feasible']).or(Unsure),
    /** Recursos y tiempo. */
    resources: z.enum(['sufficient', 'limited', 'insufficient']).or(Unsure),
  })
  .strict();
export type PertinenceAnswers = z.infer<typeof PertinenceAnswers>;
export type QuestionKey = keyof PertinenceAnswers;
export const QUESTION_KEYS = Object.keys(PertinenceAnswers.shape) as QuestionKey[];

export const PertinenceResult = z.enum(['appropriate', 'appropriate_with_complements', 'uncertain', 'not_recommended']);
export type PertinenceResult = z.infer<typeof PertinenceResult>;

export type ReasonCode =
  | 'explore_fit' | 'context_matters' | 'no_access' | 'quantitative_core' | 'quantification_partial' | 'mixed_knowledge'
  | 'generalization_claim' | 'effect_claim' | 'limited_access' | 'limited_resources' | 'insufficient_resources'
  | 'low_context' | 'too_many_unknowns' | 'weak_explore_fit';
export type AlternativeCode = 'survey' | 'experimental_or_quasi' | 'mixed_methods' | 'document_analysis' | 'fewer_interviews' | 'clarify_purpose';
export type LimitCode = 'no_prevalence' | 'no_causality' | 'transferability' | 'perspective_bound';

export interface PertinenceOutcome {
  result: PertinenceResult;
  reasons: ReasonCode[];
  missing: QuestionKey[];
  alternatives: AlternativeCode[];
  limits: LimitCode[];
  rulesVersion: string;
}

export function assessPertinence(a: PertinenceAnswers): PertinenceOutcome {
  const missing = QUESTION_KEYS.filter((k) => a[k] === 'unsure');
  const reasons: ReasonCode[] = [];
  const alternatives = new Set<AlternativeCode>();
  const limits: LimitCode[] = ['perspective_bound', 'transferability'];
  const out = (result: PertinenceResult): PertinenceOutcome => {
    if (result !== 'not_recommended') {
      limits.push('no_prevalence');
      if (a.claims === 'estimate_effect' || a.knowledgeType === 'causal_effects' || a.needQuantification === 'yes' || a.needQuantification === 'partly') limits.push('no_causality');
    }
    return { result, reasons, missing, alternatives: [...alternatives], limits: [...new Set(limits)], rulesVersion: PERTINENCE_RULES_VERSION };
  };

  // R1. Sin acceso a participantes, las entrevistas no son viables.
  if (a.participantAccess === 'not_feasible') {
    reasons.push('no_access');
    alternatives.add('document_analysis');
    return out('not_recommended');
  }
  // R2. Núcleo cuantitativo: se busca frecuencia, causalidad o estimación sin necesidad de explorar.
  const quantKnowledge = a.knowledgeType === 'frequencies' || a.knowledgeType === 'causal_effects';
  if ((a.needQuantification === 'yes' || quantKnowledge) && a.needExplore === 'no') {
    reasons.push('quantitative_core');
    alternatives.add(a.knowledgeType === 'causal_effects' || a.claims === 'estimate_effect' ? 'experimental_or_quasi' : 'survey');
    return out('not_recommended');
  }
  // R3. Demasiada información desconocida para recomendar.
  if (missing.length >= 3) {
    reasons.push('too_many_unknowns');
    alternatives.add('clarify_purpose');
    return out('uncertain');
  }

  const exploreFit =
    (a.needExplore === 'yes' || a.needExplore === 'partly') &&
    (a.knowledgeType === 'experiences_meanings' || a.knowledgeType === 'processes' || a.knowledgeType === 'mixed');
  if (!exploreFit) {
    reasons.push('weak_explore_fit');
    alternatives.add('clarify_purpose');
    return out('uncertain');
  }
  reasons.push('explore_fit');
  if (a.contextImportance === 'high' || a.contextImportance === 'medium') reasons.push('context_matters');

  // R4. Complementos necesarios.
  const complements: ReasonCode[] = [];
  if (a.needQuantification === 'yes' || a.needQuantification === 'partly' || quantKnowledge) {
    complements.push('quantification_partial');
    alternatives.add('mixed_methods');
    alternatives.add('survey');
  }
  if (a.knowledgeType === 'mixed') complements.push('mixed_knowledge');
  if (a.claims === 'generalize_population') { complements.push('generalization_claim'); alternatives.add('mixed_methods'); }
  if (a.claims === 'estimate_effect') { complements.push('effect_claim'); alternatives.add('experimental_or_quasi'); }
  if (a.participantAccess === 'limited') { complements.push('limited_access'); alternatives.add('fewer_interviews'); }
  if (a.resources === 'limited') { complements.push('limited_resources'); alternatives.add('fewer_interviews'); }
  if (a.resources === 'insufficient') { complements.push('insufficient_resources'); alternatives.add('fewer_interviews'); }
  if (a.contextImportance === 'low') complements.push('low_context');
  reasons.push(...complements);

  if (a.resources === 'insufficient' && a.participantAccess === 'limited') return out('uncertain');
  return out(complements.length ? 'appropriate_with_complements' : 'appropriate');
}

export const PertinenceDecisionInput = z
  .object({
    decision: z.enum(['follow', 'proceed_against']),
    justification: z.string().trim().max(4000).optional(),
  })
  .strict()
  .refine((d) => d.decision === 'follow' || (d.justification?.length ?? 0) >= 10, {
    message: 'Para continuar contra la recomendación, escribe una justificación (al menos 10 caracteres)',
    path: ['justification'],
  });
