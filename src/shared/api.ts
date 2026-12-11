import { z } from 'zod';
import { AuditActor, DossierFieldKey, FieldStatus, HelpLevel } from './dossier.ts';

const Id = z.string().uuid();
const Title = z.string().trim().min(1, 'El título no puede estar vacío').max(200);
const LongText = z.string().max(20_000);

export const EntryPoint = z.enum(['from_scratch', 'from_questions', 'import_guide', 'collected_data', 'direct_analysis']);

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
