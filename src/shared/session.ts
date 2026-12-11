import { z } from 'zod';

/** Participantes, consentimiento y sesiones (REQ-090, REQ-091). */

const Id = z.string().uuid();
const Text = z.string().max(5000);

export const ConsentStatus = z.enum(['pending', 'confirmed', 'withdrawn']);
export type ConsentStatus = z.infer<typeof ConsentStatus>;
export const RecordingPermission = z.enum(['pending', 'granted', 'denied']);
export type RecordingPermission = z.infer<typeof RecordingPermission>;
export const SessionStatus = z.enum(['planned', 'in_progress', 'paused', 'closed']);
export type SessionStatus = z.infer<typeof SessionStatus>;
export const MarkerKind = z.enum(['marker', 'note', 'question_asked', 'incident']);
export type MarkerKind = z.infer<typeof MarkerKind>;

/** Palabras que forman seudónimos habituales y no cuentan como nombre propio. */
const PSEUDONYM_WORDS = new Set([
  'participante', 'persona', 'entrevistado', 'entrevistada', 'entrevistade', 'informante', 'caso', 'sujeto', 'p', 'e', 'piloto',
]);

/**
 * REQ-091. Heurística conservadora: dos o más palabras con mayúscula inicial y solo letras
 * (p. ej. «Ana Rivera») tienen forma de nombre completo. «P01», «Participante A» o «Lirio» no.
 * Es un aviso, no una detección de identidad: puede fallar en ambos sentidos.
 */
export function looksLikeFullName(text: string): boolean {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const nameLike = words.filter((w) => /^\p{Lu}[\p{Ll}'’-]+$/u.test(w) && !PSEUDONYM_WORDS.has(w.toLowerCase()));
  const connectors = words.filter((w) => /^(de|del|la|las|los|y|van|von|da|do|dos)$/i.test(w));
  return nameLike.length >= 2 && nameLike.length + connectors.length === words.length;
}

export const ParticipantInput = z
  .object({
    pseudonym: z.string().trim().min(1).max(80),
    notes: Text.optional(),
    /** La persona usuaria confirma que es un seudónimo pese al aviso (fuera del proyecto de demostración). */
    confirmPseudonym: z.boolean().optional(),
  })
  .strict();
export type ParticipantInput = z.infer<typeof ParticipantInput>;

export const ConsentInput = z
  .object({
    consentStatus: ConsentStatus,
    recordingPermission: RecordingPermission,
    consentVersionId: Id.nullable().optional(),
    notes: Text.optional(),
  })
  .strict();
export type ConsentInput = z.infer<typeof ConsentInput>;

export const ConsentDto = z.object({
  id: Id,
  consentStatus: ConsentStatus,
  recordingPermission: RecordingPermission,
  consentVersionId: z.string().nullable(),
  consentVersionNumber: z.number().int().nullable(),
  notes: z.string().nullable(),
  recordedAt: z.string(),
});
export type ConsentDto = z.infer<typeof ConsentDto>;

export const ParticipantDto = z.object({
  id: Id,
  pseudonym: z.string(),
  notes: z.string().nullable(),
  createdAt: z.string(),
  consent: ConsentDto.nullable(),
  consentHistory: z.array(ConsentDto),
  sessionCount: z.number().int(),
});
export type ParticipantDto = z.infer<typeof ParticipantDto>;

/** Sin consentimiento confirmado y permiso de grabación concedido no se graba (REQ-090). */
export const canRecord = (c: Pick<ConsentDto, 'consentStatus' | 'recordingPermission'> | null): boolean =>
  c?.consentStatus === 'confirmed' && c.recordingPermission === 'granted';

export const SessionInput = z
  .object({ participantId: Id, guideVersionId: Id.nullable().optional(), modality: z.string().trim().max(200).optional() })
  .strict();
export type SessionInput = z.infer<typeof SessionInput>;

export const SessionAction = z.enum(['start', 'pause', 'resume']);
export type SessionAction = z.infer<typeof SessionAction>;

export const SessionPatch = z
  .object({
    contextNotes: Text.optional(),
    incidents: Text.optional(),
    coveredItems: z.array(Id).max(500).optional(),
  })
  .strict();
export type SessionPatch = z.infer<typeof SessionPatch>;

export const MarkerInput = z
  .object({
    timeMs: z.number().int().min(0).max(24 * 3600 * 1000),
    kind: MarkerKind,
    text: z.string().trim().max(5000),
    guideItemId: Id.nullable().optional(),
  })
  .strict()
  .refine((m) => m.kind === 'marker' || m.text.length > 0, { message: 'Las notas, preguntas e incidencias necesitan texto', path: ['text'] });
export type MarkerInput = z.infer<typeof MarkerInput>;

export const SummaryInput = z.object({ summary: z.string().trim().min(1).max(20_000) }).strict();

export const MarkerDto = z.object({
  id: Id,
  timeMs: z.number().int(),
  kind: MarkerKind,
  text: z.string(),
  guideItemId: z.string().nullable(),
  createdAt: z.string(),
});
export type MarkerDto = z.infer<typeof MarkerDto>;

export const MediaDto = z.object({
  id: Id,
  sessionId: z.string().nullable(),
  origin: z.enum(['recorded', 'imported']),
  mimeType: z.string(),
  originalFilename: z.string().nullable(),
  durationMs: z.number().int().nullable(),
  sizeBytes: z.number().int().nullable(),
  synthetic: z.boolean(),
  createdAt: z.string(),
});
export type MediaDto = z.infer<typeof MediaDto>;

export const SessionSummaryDto = z.object({
  id: Id,
  participantId: Id,
  pseudonym: z.string(),
  guideVersionId: z.string().nullable(),
  guideVersionNumber: z.number().int().nullable(),
  status: SessionStatus,
  modality: z.string().nullable(),
  summaryStatus: z.enum(['pending', 'confirmed']),
  startedAt: z.string().nullable(),
  endedAt: z.string().nullable(),
  createdAt: z.string(),
});
export type SessionSummaryDto = z.infer<typeof SessionSummaryDto>;

export const SessionDto = SessionSummaryDto.extend({
  contextNotes: z.string().nullable(),
  incidents: z.string().nullable(),
  summary: z.string().nullable(),
  /** Tiempo acumulado hasta `serverTime`; si la sesión está en curso, sigue corriendo. */
  elapsedMs: z.number().int(),
  serverTime: z.string(),
  coveredItems: z.array(z.string()),
  markers: z.array(MarkerDto),
  media: z.array(MediaDto),
  consent: ConsentDto.nullable(),
  canRecord: z.boolean(),
});
export type SessionDto = z.infer<typeof SessionDto>;

export const AUDIO_MIME = ['audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/x-wav', 'audio/wave'] as const;
export const AUDIO_EXT: Record<string, string> = {
  'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/wave': 'wav',
};
export const MAX_AUDIO_BYTES = 100 * 1024 * 1024;

export const MediaUploadInput = z
  .object({
    origin: z.enum(['recorded', 'imported']),
    /** El navegador puede añadir parámetros, p. ej. «audio/webm;codecs=opus». */
    mimeType: z.string().max(100).transform((m) => m.split(';')[0]!.trim().toLowerCase()).pipe(z.enum(AUDIO_MIME)),
    filename: z.string().trim().max(255).optional(),
    durationMs: z.number().int().min(0).nullable().optional(),
    dataBase64: z.string().min(1),
  })
  .strict();
export type MediaUploadInput = z.input<typeof MediaUploadInput>;

/** «mm:ss» o «h:mm:ss». */
export function formatClock(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}
