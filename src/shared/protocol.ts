import { z } from 'zod';

/** Aspectos del protocolo y del setting de las entrevistas (REQ-080). */
export const PROTOCOL_FIELD_KEYS = [
  'modality', 'space', 'privacy', 'devices', 'microphones', 'third_parties', 'accessibility',
  'duration', 'rapport', 'order', 'recording', 'backup', 'field_notes', 'incidents',
] as const;
export const ProtocolFieldKey = z.enum(PROTOCOL_FIELD_KEYS);
export type ProtocolFieldKey = z.infer<typeof ProtocolFieldKey>;

const Text = z.string().max(5000);

/** Artefacto o tarea de elicitación. Solo se registra: la aplicación no interpreta conductas ni respuestas. */
export const ElicitationArtifact = z
  .object({ name: z.string().trim().min(1).max(200), purpose: Text, instructions: Text })
  .strict();
export type ElicitationArtifact = z.infer<typeof ElicitationArtifact>;

export const ProtocolContent = z
  .object({
    fields: z.partialRecord(ProtocolFieldKey, Text),
    artifacts: z.array(ElicitationArtifact).max(50),
  })
  .strict();
export type ProtocolContent = z.infer<typeof ProtocolContent>;

export const DocumentKind = z.enum(['protocol', 'consent_template', 'data_management_template']);
export type DocumentKind = z.infer<typeof DocumentKind>;
export const TEMPLATE_KINDS = ['consent_template', 'data_management_template'] as const;
export type TemplateKind = (typeof TEMPLATE_KINDS)[number];

/** Marca obligatoria de las plantillas (REQ-081). */
export const DRAFT_MARKER = 'BORRADOR: requiere revisión y aprobación institucional. Esta plantilla no constituye aprobación ética.';

/** Plantillas iniciales: estructura genérica con marcadores [completar]. No contienen datos reales. */
export const DEFAULT_TEMPLATES: Record<TemplateKind, string> = {
  consent_template: `${DRAFT_MARKER}

# Hoja de información y consentimiento

## Título del estudio
[completar]

## Quién realiza el estudio
[completar: persona investigadora, institución y contacto]

## Propósito del estudio
[completar, en lenguaje sencillo]

## Qué implica participar
[completar: entrevista semiestructurada, temas generales, duración aproximada, modalidad]

## Grabación
[completar: si se grabará el audio, para qué se usará la grabación y quién la escuchará. La grabación requiere un permiso explícito y separado.]

## Participación voluntaria y retiro
[completar: la participación es voluntaria; cómo retirarse y qué ocurre con los datos ya recogidos]

## Posibles molestias y beneficios
[completar]

## Confidencialidad y seudónimos
[completar: uso de seudónimos, qué datos identificativos se eliminan de las transcripciones]

## Almacenamiento y conservación
[completar: dónde se guardan los datos, por cuánto tiempo y cómo se eliminan]

## Contacto y dudas
[completar: persona investigadora y, si aplica, comité o instancia institucional]

## Consentimiento
[completar: forma de registrar el consentimiento (escrito o verbal) y el permiso de grabación por separado]
`,
  data_management_template: `${DRAFT_MARKER}

# Plan de manejo de datos

## Datos que se recogerán
[completar: audio, transcripciones, notas de campo, documentos de consentimiento]

## Almacenamiento
[completar: ubicación, cifrado, copias de respaldo]

## Acceso
[completar: quién puede acceder y con qué permisos]

## Seudonimización
[completar: cómo se asignan los seudónimos y dónde se guarda, por separado, la tabla de correspondencia]

## Transcripción
[completar: transcripción manual o con herramientas locales; cualquier servicio externo requiere autorización expresa y revisión institucional]

## Conservación y eliminación
[completar: plazos y procedimiento]

## Compartición y publicación
[completar: qué se compartirá, de qué forma y con qué protecciones]
`,
};

/** Observaciones de una sesión de pilotaje (REQ-082). */
export const PILOT_OBSERVATION_KEYS = [
  'clarity', 'coverage', 'sequence', 'duration', 'redundancies', 'poor_responses', 'unplanned_followups', 'technical_issues', 'resulting_revisions',
] as const;
export const PilotObservationKey = z.enum(PILOT_OBSERVATION_KEYS);
export type PilotObservationKey = z.infer<typeof PilotObservationKey>;

export const PilotInput = z
  .object({
    label: z.string().trim().min(1).max(200),
    conductedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
    guideVersionId: z.string().uuid(),
    actualMinutes: z.number().int().min(0).max(1000).nullable(),
    observations: z.partialRecord(PilotObservationKey, Text),
  })
  .strict();
export type PilotInput = z.infer<typeof PilotInput>;
export const PilotPatch = PilotInput.omit({ guideVersionId: true }).partial().strict();
export type PilotPatch = z.infer<typeof PilotPatch>;
