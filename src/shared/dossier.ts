import { z } from 'zod';

/** Estado de cada campo escalar del expediente (REQ-031). Nunca se exige completar todos. */
export const FieldStatus = z.enum(['unknown', 'not_applicable', 'pending', 'confirmed']);
export type FieldStatus = z.infer<typeof FieldStatus>;

/** Estado de toda salida de IA (REQ-111). */
export const AiSuggestionStatus = z.enum(['suggested', 'accepted', 'modified', 'rejected']);
export type AiSuggestionStatus = z.infer<typeof AiSuggestionStatus>;

export const HelpLevel = z.enum(['guided', 'assisted', 'expert']);
export type HelpLevel = z.infer<typeof HelpLevel>;

/** Cinco puntos de entrada (REQ-040). */
export const EntryPoint = z.enum(['from_scratch', 'from_questions', 'import_guide', 'collected_data', 'direct_analysis']);
export type EntryPoint = z.infer<typeof EntryPoint>;
/** Entradas tardías: piden solo el contexto mínimo (REQ-041). */
export const LATE_ENTRY_POINTS: EntryPoint[] = ['import_guide', 'collected_data', 'direct_analysis'];

export const AuditActor = z.enum(['human', 'system', 'ai']);
export type AuditActor = z.infer<typeof AuditActor>;

/**
 * Campos escalares del expediente común (REQ-030). Se guardan en `dossier_fields`.
 * Las entidades con varias filas (preguntas, participantes, códigos…) tienen tabla propia.
 */
export const DOSSIER_FIELD_KEYS = [
  'summary',
  'problem',
  'purpose',
  'perspective',
  'design',
  'unit_of_analysis',
  'population',
  'sample',
  'recruitment',
  'sources_and_techniques',
  'ethics_protocol',
  'authorization_status',
  'institutional_policy',
  'context_and_modality',
  'available_duration',
  'sensitive_topics',
  'expected_evidence',
] as const;
export const DossierFieldKey = z.enum(DOSSIER_FIELD_KEYS);
export type DossierFieldKey = z.infer<typeof DossierFieldKey>;

export const DossierField = z.object({
  key: DossierFieldKey,
  value: z.string().nullable(),
  status: FieldStatus,
});
export type DossierField = z.infer<typeof DossierField>;

export const HealthResponse = z.object({
  status: z.literal('ok'),
  schemaVersion: z.number().int().nonnegative(),
});
export type HealthResponse = z.infer<typeof HealthResponse>;
