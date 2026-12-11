import { z } from 'zod';
import { AuditActor, DossierFieldKey, EntryPoint, FieldStatus, HelpLevel } from './dossier.ts';
import { GuideItemInput, GuideItemType, ChangeKind, Detector } from './guide.ts';
import { PertinenceAnswers, PertinenceResult } from './pertinence.ts';
import { PilotObservationKey, ProtocolContent, TEMPLATE_KINDS } from './protocol.ts';

const Id = z.string().uuid();
const Title = z.string().trim().min(1, 'El título no puede estar vacío').max(200);
const LongText = z.string().max(20_000);

export { EntryPoint };

export const Indicator = z.object({
  level: z.enum(['not_started', 'in_progress', 'documented']),
  counts: z.object({ unknown: z.number(), not_applicable: z.number(), pending: z.number(), confirmed: z.number() }),
  total: z.number(),
  resolved: z.number(),
  blocking: z.literal(false),
});

export const ProjectSummary = z.object({
  id: Id,
  title: z.string(),
  helpLevel: HelpLevel,
  entryPoint: EntryPoint.nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
  indicator: Indicator,
  /** Sugerencias de IA aún sin decisión humana. */
  aiPending: z.number().int().nonnegative(),
  /** Total de sugerencias de IA registradas (aceptadas, modificadas, rechazadas o pendientes). */
  aiTotal: z.number().int().nonnegative(),
  /** Decisiones humanas pendientes: sugerencias sin decidir + cambios propuestos sin decidir + campos, preguntas y objetivos «pendiente». */
  pendingDecisions: z.number().int().nonnegative(),
});
export type ProjectSummary = z.infer<typeof ProjectSummary>;

export const DossierFieldDto = z.object({ key: DossierFieldKey, value: z.string().nullable(), status: FieldStatus, updatedAt: z.string() });
export type DossierFieldDto = z.infer<typeof DossierFieldDto>;

export const ListItemDto = z.object({ id: Id, position: z.number().int(), text: z.string(), status: FieldStatus });
export type ListItemDto = z.infer<typeof ListItemDto>;

export const ProjectDetail = ProjectSummary.extend({
  fields: z.array(DossierFieldDto),
  researchQuestions: z.array(ListItemDto),
  objectives: z.array(ListItemDto),
  counts: z.object({
    instruments: z.number(),
    participants: z.number(),
    transcripts: z.number(),
    codes: z.number(),
    categories: z.number(),
  }),
});
export type ProjectDetail = z.infer<typeof ProjectDetail>;

export const CreateProjectInput = z.object({ title: Title, entryPoint: EntryPoint.optional() }).strict();
export const UpdateProjectInput = z.object({ title: Title.optional(), helpLevel: HelpLevel.optional() }).strict();
export const DeleteProjectInput = z.object({ confirmTitle: z.string() }).strict();
export const UpdateFieldsInput = z
  .object({
    fields: z
      .array(z.object({ key: DossierFieldKey, value: LongText.nullable(), status: FieldStatus }).strict())
      .min(1),
  })
  .strict();
export const ListItemInput = z.object({ text: z.string().trim().min(1).max(2000), status: FieldStatus.optional() }).strict();
export const ListItemPatch = z.object({ text: z.string().trim().min(1).max(2000).optional(), status: FieldStatus.optional() }).strict();
export const ListKind = z.enum(['research-questions', 'objectives']);
export type ListKind = z.infer<typeof ListKind>;

export const AuditEventDto = z.object({
  id: Id,
  projectId: z.string().nullable(),
  occurredAt: z.string(),
  actor: AuditActor,
  actorLabel: z.string().nullable(),
  action: z.string(),
  entityType: z.string().nullable(),
  entityId: z.string().nullable(),
  details: z.record(z.string(), z.unknown()),
});
export type AuditEventDto = z.infer<typeof AuditEventDto>;

export const ApiError = z.object({ error: z.string(), issues: z.array(z.string()).optional() });
export type ApiError = z.infer<typeof ApiError>;

// ─── Hito 2: guía, revisión y pertinencia ──────────────────────────────────────────────────

export const GuideItemDto = z.object({
  id: Id,
  position: z.number().int(),
  text: z.string(),
  itemType: GuideItemType,
  researchQuestionId: z.string().nullable(),
  objectiveId: z.string().nullable(),
  expectedEvidence: z.string().nullable(),
  languageNotes: z.string().nullable(),
  estimatedMinutes: z.number().nullable(),
});
export type GuideItemDto = z.infer<typeof GuideItemDto>;

export const VersionOrigin = z.enum(['created', 'imported', 'revised', 'pilot_revision']);
export const GuideVersionSummary = z.object({
  id: Id,
  versionNumber: z.number().int(),
  origin: VersionOrigin,
  parentVersionId: z.string().nullable(),
  sourceFilename: z.string().nullable(),
  changeReason: z.string().nullable(),
  createdAt: z.string(),
  itemCount: z.number().int(),
});
export type GuideVersionSummary = z.infer<typeof GuideVersionSummary>;

export const GuideVersionDto = GuideVersionSummary.extend({ items: z.array(GuideItemDto), sourceText: z.string().nullable() });
export type GuideVersionDto = z.infer<typeof GuideVersionDto>;

export const GuideDto = z.object({ instrumentId: z.string().nullable(), versions: z.array(GuideVersionSummary), current: GuideVersionDto.nullable() });
export type GuideDto = z.infer<typeof GuideDto>;

export const CreateVersionInput = z
  .object({ items: z.array(GuideItemInput).min(1).max(200), changeReason: z.string().trim().max(2000).optional(), parentVersionId: Id.nullable().optional() })
  .strict();

export const ImportInput = z
  .object({
    text: z.string().max(500_000).optional(),
    filename: z.string().max(255).optional(),
    fileBase64: z.string().max(14_000_000).optional(),
  })
  .strict()
  .refine((d) => (d.text?.trim() ? 1 : 0) + (d.fileBase64 ? 1 : 0) === 1, { message: 'Pega un texto o adjunta un archivo (solo uno)' })
  .refine((d) => !d.fileBase64 || !!d.filename, { message: 'Falta el nombre del archivo', path: ['filename'] });

export const ImportResult = z.object({
  version: GuideVersionDto,
  extracted: z.object({
    researchQuestions: z.array(ListItemDto),
    objectives: z.array(ListItemDto),
    fields: z.array(DossierFieldKey),
  }),
});
export type ImportResult = z.infer<typeof ImportResult>;

export const ChangeDto = z.object({
  id: Id,
  guideItemId: z.string().nullable(),
  position: z.number().nullable(),
  changeKind: ChangeKind,
  originalText: z.string().nullable(),
  proposedText: z.string().nullable(),
  finalText: z.string().nullable(),
  detectors: z.array(Detector),
  targetPosition: z.enum(['start', 'end']).nullable(),
  researchQuestionId: z.string().nullable(),
  decision: z.enum(['pending', 'accepted', 'modified', 'rejected']),
  decidedAt: z.string().nullable(),
});
export type ChangeDto = z.infer<typeof ChangeDto>;

export const DiagnosisDto = z.object({
  itemCount: z.number(),
  flagged: z.object({ double: z.number(), closed: z.number(), leading: z.number(), long: z.number() }),
  duplicates: z.number(),
  orderIssues: z.number(),
  uncoveredQuestions: z.number(),
  unlinkedItems: z.number(),
  estimatedMinutes: z.number(),
  availableMinutes: z.number().nullable(),
  exceedsAvailable: z.boolean(),
  keptItems: z.number(),
  mainWithoutFollowUp: z.number(),
  sensitiveTopicsDeclared: z.boolean(),
});

export const ReviewDto = z.object({
  id: Id,
  baseVersionId: Id,
  rulesVersion: z.string(),
  diagnosis: DiagnosisDto,
  appliedVersionId: z.string().nullable(),
  createdAt: z.string(),
  changes: z.array(ChangeDto),
});
export type ReviewDto = z.infer<typeof ReviewDto>;

export const ChangeDecisionInput = z
  .object({ decision: z.enum(['accepted', 'modified', 'rejected']), finalText: z.string().trim().max(4000).optional() })
  .strict()
  .refine((d) => d.decision !== 'modified' || !!d.finalText, { message: 'Para editar un cambio, escribe el texto final', path: ['finalText'] });

export const AlignmentDto = z.object({
  rows: z.array(GuideItemDto.extend({ risks: z.array(z.enum(['double', 'closed', 'leading', 'long'])), minutes: z.number() })),
  uncoveredQuestionIds: z.array(z.string()),
  unlinkedItemIds: z.array(z.string()),
  estimatedMinutes: z.number(),
});

export const PertinenceOutcomeDto = z.object({
  result: PertinenceResult,
  reasons: z.array(z.string()),
  missing: z.array(z.string()),
  alternatives: z.array(z.string()),
  limits: z.array(z.string()),
  rulesVersion: z.string(),
});
export const PertinenceDto = z.object({
  id: Id,
  answers: PertinenceAnswers,
  outcome: PertinenceOutcomeDto,
  decision: z.enum(['pending', 'follow', 'proceed_against']),
  justification: z.string().nullable(),
  decidedAt: z.string().nullable(),
  createdAt: z.string(),
});
export type PertinenceDto = z.infer<typeof PertinenceDto>;

// ---- Hito 3: protocolo, plantillas y pilotaje (REQ-080 a REQ-082) ----
export const DocumentVersionMeta = z.object({
  id: Id,
  versionNumber: z.number().int(),
  changeReason: z.string().nullable(),
  createdAt: z.string(),
});
export type DocumentVersionMeta = z.infer<typeof DocumentVersionMeta>;

export const ProtocolVersionDto = DocumentVersionMeta.extend({ content: ProtocolContent });
export type ProtocolVersionDto = z.infer<typeof ProtocolVersionDto>;
export const ProtocolDto = z.object({ current: ProtocolVersionDto.nullable(), versions: z.array(DocumentVersionMeta) });
export type ProtocolDto = z.infer<typeof ProtocolDto>;
export const SaveProtocolInput = z.object({ content: ProtocolContent, changeReason: z.string().trim().max(2000).optional() }).strict();

export const TemplateVersionDto = DocumentVersionMeta.extend({ text: z.string() });
export type TemplateVersionDto = z.infer<typeof TemplateVersionDto>;
export const TemplateDto = z.object({
  kind: z.enum(TEMPLATE_KINDS),
  current: TemplateVersionDto.nullable(),
  versions: z.array(DocumentVersionMeta),
  defaultText: z.string(),
  draftMarker: z.string(),
});
export type TemplateDto = z.infer<typeof TemplateDto>;
export const SaveTemplateInput = z.object({ text: z.string().trim().min(1).max(100_000), changeReason: z.string().trim().max(2000).optional() }).strict();

export const PilotDto = z.object({
  id: Id,
  label: z.string(),
  conductedOn: z.string().nullable(),
  guideVersionId: Id,
  guideVersionNumber: z.number().int(),
  actualMinutes: z.number().int().nullable(),
  observations: z.partialRecord(PilotObservationKey, z.string()),
  revisionVersionId: z.string().nullable(),
  revisionVersionNumber: z.number().int().nullable(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type PilotDto = z.infer<typeof PilotDto>;
export const PilotRevisionInput = z
  .object({ items: z.array(GuideItemInput).min(1).max(200), changeReason: z.string().trim().min(3).max(2000) })
  .strict();
