import { z } from 'zod';
import { AiSuggestionStatus } from './dossier.ts';
import { TranscriptDto } from './transcript.ts';

/** Contratos del análisis (Hito 5): códigos, sugerencias de IA, categorías, memos, matriz e interpretaciones. */

const Id = z.string().uuid();
const Label = z.string().trim().min(1, 'no puede estar vacío').max(120);
const LongText = z.string().trim().max(4000);

export const CodeOrigin = z.enum(['human', 'ai_accepted', 'ai_modified']);
export type CodeOrigin = z.infer<typeof CodeOrigin>;

export const CodeInput = z.object({ label: Label, definition: LongText.nullish() });
export type CodeInput = z.infer<typeof CodeInput>;
export const MergeInput = z.object({ targetCodeId: Id, reason: z.string().trim().max(2000).nullish() });
export type MergeInput = z.infer<typeof MergeInput>;
export const RetireInput = z.object({ reason: z.string().trim().max(2000).nullish() });
export const ApplyInput = z.object({ codeId: Id, segmentIds: z.array(Id).min(1, 'selecciona al menos un segmento').max(500) });
export type ApplyInput = z.infer<typeof ApplyInput>;

// ---------- IA (REQ-110 a REQ-113) ----------

export const AiTask = z.enum(['suggest_codes']);
export type AiTask = z.infer<typeof AiTask>;

/** Un código sugerido: siempre con los segmentos que lo respaldan (evidencia) y una justificación. */
export const CodeSuggestion = z.object({
  label: Label,
  definition: z.string().trim().max(2000),
  rationale: z.string().trim().max(2000),
  segmentIds: z.array(z.string()).min(1),
});
export type CodeSuggestion = z.infer<typeof CodeSuggestion>;
export const CodeSuggestionSet = z.object({ suggestions: z.array(CodeSuggestion).max(20) });
export type CodeSuggestionSet = z.infer<typeof CodeSuggestionSet>;

export const SuggestRequest = z.object({ transcriptId: Id });
export const SuggestionDecision = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('accept') }),
  z.object({ decision: z.literal('reject'), reason: z.string().trim().max(2000).nullish() }),
  z.object({ decision: z.literal('modify'), label: Label, definition: z.string().trim().max(2000), segmentIds: z.array(Id).min(1, 'deja al menos un segmento como evidencia') }),
]);
export type SuggestionDecision = z.infer<typeof SuggestionDecision>;

export const AiStatusDto = z.object({
  provider: z.string(),
  kind: z.enum(['demo', 'remote', 'off']),
  model: z.string().nullable(),
  /** true si las sugerencias envían texto de los segmentos a un servicio externo (REQ-113). */
  remote: z.boolean(),
  enabled: z.boolean(),
});
export type AiStatusDto = z.infer<typeof AiStatusDto>;

/** Referencia a un segmento con lo necesario para citarlo: transcripción, versión, participante y tiempo. */
export const SegmentRef = z.object({
  segmentId: Id,
  transcriptId: Id,
  versionNumber: z.number().int(),
  participantId: Id.nullable(),
  pseudonym: z.string().nullable(),
  startMs: z.number().int().nullable(),
  speaker: z.string().nullable(),
  text: z.string(),
});
export type SegmentRef = z.infer<typeof SegmentRef>;

export const SuggestionDto = z.object({
  id: Id,
  task: AiTask,
  transcriptId: Id.nullable(),
  provider: z.string(),
  model: z.string().nullable(),
  modelVersion: z.string().nullable(),
  status: AiSuggestionStatus,
  payload: CodeSuggestion,
  finalPayload: CodeSuggestion.nullable(),
  decidedBy: z.string().nullable(),
  decidedAt: z.string().nullable(),
  createdAt: z.string(),
  evidence: z.array(SegmentRef),
});
export type SuggestionDto = z.infer<typeof SuggestionDto>;

// ---------- códigos y aplicaciones ----------

export const CodeDto = z.object({
  id: Id,
  label: z.string(),
  definition: z.string().nullable(),
  origin: CodeOrigin,
  mergedIntoId: Id.nullable(),
  retiredAt: z.string().nullable(),
  createdAt: z.string(),
  segmentCount: z.number().int(),
  participantCount: z.number().int(),
  categoryIds: z.array(Id),
});
export type CodeDto = z.infer<typeof CodeDto>;

export const ApplicationDto = z.object({ id: Id, codeId: Id, segmentId: Id, origin: CodeOrigin, aiSuggestionId: Id.nullable(), createdAt: z.string() });
export type ApplicationDto = z.infer<typeof ApplicationDto>;

// ---------- categorías (REQ-104) ----------

export const CategoryKind = z.enum(['deductive', 'emergent']);
export type CategoryKind = z.infer<typeof CategoryKind>;
export const CategoryInput = z.object({ label: Label, definition: LongText.nullish(), kind: CategoryKind, sourceGuideItemId: Id.nullish() })
  .refine((c) => c.kind === 'deductive' || !c.sourceGuideItemId, { message: 'solo una categoría deductiva se vincula a un ítem de la guía', path: ['sourceGuideItemId'] });
export type CategoryInput = z.infer<typeof CategoryInput>;
export const CategoryCodesInput = z.object({ codeIds: z.array(Id).max(500) });
export const CategoryDto = z.object({
  id: Id, label: z.string(), definition: z.string().nullable(), kind: CategoryKind,
  sourceGuideItemId: Id.nullable(), sourceGuideItemText: z.string().nullable(), codeIds: z.array(Id), createdAt: z.string(),
});
export type CategoryDto = z.infer<typeof CategoryDto>;

// ---------- memos (REQ-103) ----------

export const MemoTarget = z.enum(['project', 'code', 'category', 'segment', 'participant']);
export type MemoTarget = z.infer<typeof MemoTarget>;
export const MemoInput = z.object({ title: Label, body: LongText.default(''), targetType: MemoTarget, targetId: Id.nullish() })
  .refine((m) => (m.targetType === 'project') === !m.targetId, { message: 'un memo del proyecto no lleva destino; los demás sí', path: ['targetId'] });
export type MemoInput = z.input<typeof MemoInput>;
export const MemoPatch = z.object({ title: Label.optional(), body: LongText.optional() });
export const MemoDto = z.object({
  id: Id, title: z.string(), body: z.string(), targetType: MemoTarget, targetId: Id.nullable(), targetLabel: z.string().nullable(),
  createdAt: z.string(), updatedAt: z.string(),
});
export type MemoDto = z.infer<typeof MemoDto>;

// ---------- matriz Framework (REQ-105) ----------

export const CellInput = z.object({ participantId: Id, categoryId: Id, summary: LongText, segmentIds: z.array(Id).max(200) });
export type CellInput = z.infer<typeof CellInput>;
export const CellDto = z.object({ id: Id, participantId: Id, categoryId: Id, summary: z.string(), updatedAt: z.string(), segments: z.array(SegmentRef) });
export type CellDto = z.infer<typeof CellDto>;

// ---------- interpretaciones, casos negativos y límites (REQ-106, REQ-107) ----------

export const InterpretationKind = z.enum(['interpretation', 'alternative_explanation', 'negative_case', 'limit']);
export type InterpretationKind = z.infer<typeof InterpretationKind>;
export const InterpretationStatus = z.enum(['provisional', 'revised', 'discarded']);
export type InterpretationStatus = z.infer<typeof InterpretationStatus>;
export const EvidenceInput = z.object({ segmentId: Id, quote: z.string().trim().min(1, 'la cita no puede estar vacía').max(1000) });
export const InterpretationInput = z.object({ kind: InterpretationKind, text: z.string().trim().min(3).max(4000), evidence: z.array(EvidenceInput).max(30) });
export type InterpretationInput = z.infer<typeof InterpretationInput>;
export const InterpretationPatch = z.object({ status: InterpretationStatus.optional(), text: z.string().trim().min(3).max(4000).optional(), reason: z.string().trim().max(2000).nullish() })
  .refine((p) => p.status !== undefined || p.text !== undefined, { message: 'indica un estado o un texto nuevo' });
export type InterpretationPatch = z.infer<typeof InterpretationPatch>;
export const InterpretationDto = z.object({
  id: Id, kind: InterpretationKind, text: z.string(), status: InterpretationStatus, createdAt: z.string(), updatedAt: z.string(),
  evidence: z.array(SegmentRef.extend({ quote: z.string().nullable() })),
});
export type InterpretationDto = z.infer<typeof InterpretationDto>;

// ---------- vistas agregadas ----------

export const AnalysisTranscript = z.object({
  id: Id, participantId: Id.nullable(), pseudonym: z.string().nullable(), latestVersionNumber: z.number().int(),
  segmentCount: z.number().int(), codedSegmentCount: z.number().int(), pendingSuggestions: z.number().int(),
});
export const AnalysisDto = z.object({
  codes: z.array(CodeDto),
  categories: z.array(CategoryDto),
  memos: z.array(MemoDto),
  cells: z.array(CellDto),
  interpretations: z.array(InterpretationDto),
  participants: z.array(z.object({ id: Id, pseudonym: z.string() })),
  transcripts: z.array(AnalysisTranscript),
  guideItems: z.array(z.object({ id: Id, position: z.number().int(), text: z.string() })),
  pendingSuggestions: z.number().int(),
});
export type AnalysisDto = z.infer<typeof AnalysisDto>;

/** Vista de codificación de una transcripción: siempre sobre su última versión. */
export const CodingDto = z.object({
  transcript: TranscriptDto,
  applications: z.array(ApplicationDto),
  /** Aplicaciones que quedaron en versiones anteriores de la transcripción (se conservan, no se migran). */
  olderVersionApplications: z.number().int(),
  suggestions: z.array(SuggestionDto),
});
export type CodingDto = z.infer<typeof CodingDto>;

export const SearchQuery =z.object({ q: z.string().trim().max(200).default(''), uncoded: z.enum(['1', '0']).default('0') });
export const SearchResultDto = z.object({ segments: z.array(SegmentRef.extend({ codeIds: z.array(Id) })), truncated: z.boolean() });
export type SearchResultDto = z.infer<typeof SearchResultDto>;

// ---------- conteos (REQ-108) ----------

/** Marca que acompaña obligatoriamente a todo conteo: la interfaz la traduce en una nota visible. */
export const COUNT_NOTE = 'counts_do_not_indicate_importance' as const;

export interface FrequencyRow { codeId: string; label: string; segments: number; participants: number }
export interface FrequencyTable { rows: FrequencyRow[]; note: typeof COUNT_NOTE }

/**
 * Frecuencias descriptivas de los códigos activos (REQ-108). Siempre llevan la nota de que no indican
 * importancia; se ordenan alfabéticamente, no por frecuencia, para no sugerir una jerarquía.
 * Deliberadamente no hay cálculo de saturación ni de confiabilidad entre codificadores.
 */
export function frequencyTable(codes: Pick<CodeDto, 'id' | 'label' | 'segmentCount' | 'participantCount' | 'retiredAt' | 'mergedIntoId'>[]): FrequencyTable {
  const rows = codes
    .filter((c) => !c.retiredAt && !c.mergedIntoId)
    .map((c) => ({ codeId: c.id, label: c.label, segments: c.segmentCount, participants: c.participantCount }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es'));
  return { rows, note: COUNT_NOTE };
}

/** Normaliza para comparar citas: espacios colapsados y comillas tipográficas unificadas. */
/**
 * Reconoce etiquetas de hablante habituales para quien entrevista («Investigadora», «Entrevistador», «E:», «I»).
 * Sus turnos son contexto: no sirven como evidencia de lo que dice la persona participante.
 */
export function isInterviewerSpeaker(speaker: string | null | undefined): boolean {
  if (!speaker) return false;
  const s = speaker.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  return /^(investigador|investigadora|entrevistador|entrevistadora|moderador|moderadora|interviewer|researcher|e|i)\b/.test(s);
}

export function normalizeQuote(s: string): string {
  return s.replace(/[“”«»]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();
}

/** Una cita es textual si aparece tal cual (salvo espacios, comillas y mayúsculas) en el segmento (REQ-107). */
export function isVerbatim(quote: string, segmentText: string): boolean {
  return normalizeQuote(segmentText).includes(normalizeQuote(quote));
}
