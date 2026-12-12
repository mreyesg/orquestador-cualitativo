import type { Cartridge } from '../../server/cartridges/registry.ts';
import type { DossierFieldKey } from '../../shared/dossier.ts';
import { assessPertinence, PertinenceAnswers } from '../../shared/pertinence.ts';
import { parseDraft } from '../../shared/draft-parser.ts';

const INPUTS: { field: DossierFieldKey; reason: string }[] = [
  { field: 'purpose', reason: 'La guía se construye a partir del propósito del estudio.' },
  { field: 'problem', reason: 'El problema orienta qué experiencias o procesos conviene explorar.' },
  { field: 'population', reason: 'El lenguaje y la duración de la guía dependen de las personas participantes.' },
];

/**
 * Cartucho de entrevistas semiestructuradas. Sus capacidades crecen por hitos;
 * el manifiesto solo declara las que ya están implementadas.
 */
export const semiStructuredInterview: Cartridge = {
  manifest: {
    id: 'semi_structured_interview',
    name: 'Entrevista semiestructurada',
    version: '0.6.0',
    family: 'collection',
    purpose: 'Apoyar a la persona investigadora en el diseño, la conducción y el análisis de entrevistas semiestructuradas que ella misma conduce.',
    methodologyRefs: ['kallio2016', 'castillo2016', 'gale2013', 'tong2007', 'obrien2014', 'dempsey2016'],
    inputRequirements: INPUTS,
    entryPoints: [
      { id: 'from_scratch', minimalFields: ['problem', 'purpose', 'population'], needsResearchQuestions: true, landing: 'diseno/pertinencia' },
      { id: 'from_questions', minimalFields: ['purpose'], needsResearchQuestions: true, landing: 'guia/editar' },
      { id: 'import_guide', minimalFields: ['purpose'], needsResearchQuestions: false, landing: 'guia/importar' },
      { id: 'collected_data', minimalFields: ['purpose', 'population'], needsResearchQuestions: false, landing: 'datos' },
      { id: 'direct_analysis', minimalFields: ['purpose'], needsResearchQuestions: true, landing: 'analisis' },
    ],
    reads: {
      entities: ['project', 'dossier_fields', 'research_questions', 'objectives'],
      fields: ['summary', 'problem', 'purpose', 'perspective', 'design', 'unit_of_analysis', 'population', 'sample', 'recruitment', 'sources_and_techniques', 'ethics_protocol', 'authorization_status', 'institutional_policy', 'context_and_modality', 'available_duration', 'sensitive_topics', 'expected_evidence'],
    },
    writes: {
      entities: ['instruments', 'pilot_records', 'participants', 'consent_records', 'sessions', 'media_files', 'transcripts', 'codes', 'categories', 'memos', 'framework_matrix', 'interpretations', 'ai_suggestions', 'reports'],
      fields: ['population', 'context_and_modality', 'available_duration', 'sensitive_topics', 'expected_evidence'],
    },
    capabilities: [
      { id: 'context.missing_inputs', description: 'Indica qué campos del contexto mínimo siguen sin confirmar, sin impedir avanzar.', requiresHumanApproval: false },
      { id: 'design.assess_pertinence', description: 'Evalúa con reglas explícitas si las entrevistas semiestructuradas son pertinentes.', requiresHumanApproval: true },
      { id: 'guide.create', description: 'Construye la guía desde el expediente y guarda cada edición como versión nueva.', requiresHumanApproval: true },
      { id: 'guide.import', description: 'Importa un borrador (texto, .md, .txt, .docx) y extrae contexto marcado como pendiente.', requiresHumanApproval: true },
      { id: 'guide.review', description: 'Propone cambios con detectores deterministas; cada cambio se acepta, edita o rechaza.', requiresHumanApproval: true },
      { id: 'guide.alignment_matrix', description: 'Matriz pregunta–investigación–evidencia; señala preguntas de investigación sin cobertura.', requiresHumanApproval: false },
      { id: 'protocol.setting', description: 'Registra protocolo, setting y artefactos de elicitación, sin interpretar conductas; cada guardado es una versión.', requiresHumanApproval: true },
      { id: 'protocol.templates', description: 'Plantillas editables de consentimiento y manejo de datos, siempre marcadas como borrador para revisión institucional.', requiresHumanApproval: true },
      { id: 'pilot.record', description: 'Registra observaciones del pilotaje de la guía.', requiresHumanApproval: true },
      { id: 'pilot.revise', description: 'Crea una versión nueva de la guía a partir del pilotaje, con diff consultable.', requiresHumanApproval: true },
      { id: 'session.participants', description: 'Registra participantes solo con seudónimo y el historial de su consentimiento y permiso de grabación.', requiresHumanApproval: true },
      { id: 'session.conduct', description: 'Espacio de sesión: guía y progreso, marcas, notas, preguntas formuladas, incidencias, pausa y cierre con resumen pendiente de revisión.', requiresHumanApproval: true },
      { id: 'session.media', description: 'Graba o importa audio solo con consentimiento y permiso de grabación confirmados; se guarda en el equipo.', requiresHumanApproval: true },
      { id: 'transcript.create', description: 'Transcripción manual, importación .txt/.md/.vtt/.srt o transcripción local si está disponible.', requiresHumanApproval: true },
      { id: 'transcript.correct', description: 'Cada corrección de una transcripción crea una versión nueva; las anteriores se conservan.', requiresHumanApproval: true },
      { id: 'analysis.code', description: 'Codificación de la última versión de cada transcripción con audio sincronizado; libro de códigos con fusión y retiro sin borrar rastro.', requiresHumanApproval: true },
      { id: 'analysis.ai_suggestions', description: 'Sugerencias de códigos con procedencia y evidencia; no cambian datos hasta que la persona las acepta o modifica.', requiresHumanApproval: true },
      { id: 'analysis.framework_matrix', description: 'Categorías deductivas e inductivas, memos y matriz participante × categoría con enlaces a los segmentos de origen.', requiresHumanApproval: true },
      { id: 'analysis.interpretations', description: 'Interpretaciones provisionales, explicaciones alternativas, casos negativos y límites con citas textuales verificadas.', requiresHumanApproval: true },
      { id: 'report.generate', description: 'Borrador de informe versionado con evidencia enlazada, límites, casos negativos, decisiones y sugerencias de IA; en Markdown y HTML.', requiresHumanApproval: true },
      { id: 'report.checklist', description: 'Lista COREQ y SRQR para indicar dónde se informa cada ítem, sin declarar cumplimiento.', requiresHumanApproval: true },
      { id: 'project.export', description: 'Exportación abierta del expediente (JSON reimportable, CSV) y de la bitácora (CSV y JSON).', requiresHumanApproval: false },
    ],
    validationRules: [
      { id: 'guide.items_linked', description: 'Cada pregunta de entrevista debería vincularse con una pregunta u objetivo de investigación.' },
    ],
    humanApprovalPoints: [
      { id: 'guide.change', description: 'Aceptar, editar o rechazar cada cambio propuesto a la guía.' },
      { id: 'pilot.revision', description: 'Decidir qué cambios del pilotaje pasan a una versión nueva de la guía.' },
      { id: 'session.summary', description: 'Revisar y confirmar el resumen de cada sesión.' },
      { id: 'transcript.review', description: 'Revisar y corregir toda transcripción, en especial la automática.' },
      { id: 'institutional.review', description: 'Las plantillas de consentimiento y manejo de datos requieren revisión institucional.' },
      { id: 'ai.suggestion', description: 'Aceptar, modificar o rechazar cada sugerencia de IA.' },
      { id: 'participant.question', description: 'Toda pregunta a participantes la formula la persona investigadora.' },
    ],
    risks: [
      { id: 'leading_questions', description: 'Preguntas que presuponen o inducen respuestas.' },
      { id: 'identifiable_data', description: 'Registrar datos que permitan identificar a participantes.' },
    ],
    tutorial: [
      {
        id: 'guide.prerequisites',
        title: 'Antes de redactar la guía',
        body: 'Conviene tener por escrito el propósito y las preguntas de investigación: cada pregunta de entrevista debería poder justificarse a partir de ellos.',
        sourceIds: ['kallio2016', 'castillo2016'],
      },
    ],
    compatibility: { core: '^0.1.0', cartridges: [] },
    exportFormats: ['json', 'csv', 'markdown', 'html'],
  },
  actions: {
    // Las capacidades de diseño se ejecutan desde la API del núcleo (src/server/repositories/guide.ts y pertinence.ts),
    // que registra cada acción humana en la bitácora. Estas acciones exponen la lógica pura al contrato.
    'design.assess_pertinence': (_ctx, input) => assessPertinence(PertinenceAnswers.parse(input)),
    'guide.create': () => ({ handledBy: 'POST /api/projects/:id/guide/versions' }),
    'guide.import': (_ctx, input) => parseDraft(String(input ?? '')),
    'guide.review': () => ({ handledBy: 'POST /api/projects/:id/guide/versions/:versionId/review' }),
    'guide.alignment_matrix': () => ({ handledBy: 'GET /api/projects/:id/guide/versions/:versionId/matrix' }),
    'protocol.setting': () => ({ handledBy: 'POST /api/projects/:id/protocol' }),
    'protocol.templates': () => ({ handledBy: 'POST /api/projects/:id/templates/:kind' }),
    'pilot.record': () => ({ handledBy: 'POST /api/projects/:id/pilots' }),
    'pilot.revise': () => ({ handledBy: 'POST /api/projects/:id/pilots/:pilotId/revision' }),
    'session.participants': () => ({ handledBy: 'POST /api/projects/:id/participants' }),
    'session.conduct': () => ({ handledBy: 'POST /api/projects/:id/sessions' }),
    'session.media': () => ({ handledBy: 'POST /api/projects/:id/sessions/:sessionId/media' }),
    'transcript.create': () => ({ handledBy: 'POST /api/projects/:id/transcripts' }),
    'transcript.correct': () => ({ handledBy: 'POST /api/projects/:id/transcripts/:transcriptId/versions' }),
    'analysis.code': () => ({ handledBy: 'POST /api/projects/:id/code-applications' }),
    'analysis.ai_suggestions': () => ({ handledBy: 'POST /api/projects/:id/ai/suggestions' }),
    'analysis.framework_matrix': () => ({ handledBy: 'PUT /api/projects/:id/matrix/cells' }),
    'analysis.interpretations': () => ({ handledBy: 'POST /api/projects/:id/interpretations' }),
    'report.generate': () => ({ handledBy: 'POST /api/projects/:id/reports' }),
    'report.checklist': () => ({ handledBy: 'PUT /api/projects/:id/checklist/:guideline/:itemKey' }),
    'project.export': () => ({ handledBy: 'GET /api/projects/:id/export/project.json' }),
    'context.missing_inputs': (ctx) =>
      INPUTS.filter(({ field }) => {
        const { status } = ctx.readField(field);
        return status !== 'confirmed' && status !== 'not_applicable';
      }).map(({ field, reason }) => ({ field, reason })),
  },
};
