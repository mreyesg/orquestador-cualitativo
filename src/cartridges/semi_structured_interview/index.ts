import type { Cartridge } from '../../server/cartridges/registry.ts';
import type { DossierFieldKey } from '../../shared/dossier.ts';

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
    version: '0.1.0',
    family: 'collection',
    purpose: 'Apoyar a la persona investigadora en el diseño, la conducción y el análisis de entrevistas semiestructuradas que ella misma conduce.',
    methodologyRefs: ['kallio2016', 'castillo2016', 'gale2013'],
    inputRequirements: INPUTS,
    reads: {
      entities: ['project', 'dossier_fields', 'research_questions', 'objectives'],
      fields: ['summary', 'problem', 'purpose', 'perspective', 'design', 'unit_of_analysis', 'population', 'sample', 'recruitment', 'sources_and_techniques', 'ethics_protocol', 'authorization_status'],
    },
    writes: {
      entities: ['instruments', 'participants', 'consent_records', 'sessions', 'media_files', 'transcripts', 'codes', 'categories', 'memos', 'framework_matrix', 'interpretations', 'ai_suggestions', 'reports'],
      fields: [],
    },
    capabilities: [
      {
        id: 'context.missing_inputs',
        description: 'Indica qué campos del contexto mínimo siguen sin confirmar, sin impedir avanzar.',
        requiresHumanApproval: false,
      },
    ],
    validationRules: [
      { id: 'guide.items_linked', description: 'Cada pregunta de entrevista debería vincularse con una pregunta u objetivo de investigación.' },
    ],
    humanApprovalPoints: [
      { id: 'guide.change', description: 'Aceptar, editar o rechazar cada cambio propuesto a la guía.' },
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
    'context.missing_inputs': (ctx) =>
      INPUTS.filter(({ field }) => {
        const { status } = ctx.readField(field);
        return status !== 'confirmed' && status !== 'not_applicable';
      }).map(({ field, reason }) => ({ field, reason })),
  },
};
