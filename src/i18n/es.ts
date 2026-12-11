import type { DossierFieldKey, FieldStatus } from '../shared/dossier.ts';
import type { IndicatorLevel } from '../shared/indicator.ts';

export type SectionKey = 'diseno' | 'guia' | 'protocolo' | 'sesiones' | 'datos' | 'analisis' | 'informe';
export type HelpKey = 'dashboard' | SectionKey;

/** Textos de interfaz en español. Ningún componente debe contener texto visible fuera de este archivo. */
export const es = {
  app: {
    name: 'Orquestador cualitativo',
    skipToContent: 'Saltar al contenido',
    tagline:
      'Entra donde estás, recibe solo el apoyo que necesitas y conserva la conexión entre cada interpretación, su evidencia y las decisiones que la hicieron posible.',
  },
  prototypeNotice: 'Prototipo no autorizado para datos reales. Usa solo datos sintéticos.',
  status: {
    error: 'No se pudo contactar el servidor local. Inicia la aplicación con «npm run dev».',
  },
  common: {
    save: 'Guardar cambios',
    saving: 'Guardando…',
    saved: 'Cambios guardados.',
    cancel: 'Cancelar',
    add: 'Añadir',
    edit: 'Editar',
    remove: 'Quitar',
    loading: 'Cargando…',
    noChanges: 'No hay cambios por guardar.',
    errorPrefix: 'Error: ',
  },
  nav: {
    label: 'Secciones',
    projects: 'Proyectos',
    sections: {
      diseno: 'Diseño',
      guia: 'Guía',
      protocolo: 'Protocolo',
      sesiones: 'Sesiones',
      datos: 'Datos',
      analisis: 'Análisis',
      informe: 'Informe',
    } satisfies Record<SectionKey, string>,
    activeProject: (title: string) => `Proyecto activo: ${title}`,
    noProject: 'Crea un proyecto para navegar por sus secciones.',
  },
  dashboard: {
    heading: 'Proyectos',
    createLabel: 'Título provisional del nuevo proyecto',
    createButton: 'Crear proyecto',
    createHint: 'Podrás cambiar el título y completar el expediente después.',
    empty: 'Aún no hay proyectos. Crea el primero con un título provisional.',
    columns: { title: 'Proyecto', indicator: 'Estado del expediente', ai: 'Contenido de IA', pending: 'Decisiones pendientes', updated: 'Última modificación' },
    open: (title: string) => `Abrir ${title}`,
  },
  indicator: {
    levels: { not_started: 'Sin empezar', in_progress: 'En curso', documented: 'Documentado' } satisfies Record<IndicatorLevel, string>,
    resolved: (resolved: number, total: number) => `${resolved} de ${total} campos resueltos`,
    note: 'Describe cuánto del expediente has documentado. No bloquea el avance ni evalúa la calidad del estudio.',
  },
  ai: {
    none: 'Sin contenido de IA',
    summary: (pending: number, total: number) => `${total} sugerencias · ${pending} por revisar`,
  },
  pending: {
    count: (n: number) => (n === 0 ? 'Ninguna' : n === 1 ? '1 decisión' : `${n} decisiones`),
  },
  fieldStatus: {
    unknown: 'Sin definir',
    not_applicable: 'No aplica',
    pending: 'Pendiente',
    confirmed: 'Confirmado',
  } satisfies Record<FieldStatus, string>,
  statusLabel: (field: string) => `Estado de «${field}»`,
  fields: {
    summary: { label: 'Resumen', hint: 'Dos o tres frases sobre el estudio.' },
    problem: { label: 'Problema', hint: 'Qué situación o vacío motiva el estudio.' },
    purpose: { label: 'Propósito', hint: 'Qué quieres comprender o describir.' },
    perspective: { label: 'Perspectiva o supuestos declarados', hint: 'Posicionamiento teórico o epistemológico, si lo has definido.' },
    design: { label: 'Diseño', hint: 'Diseño cualitativo general del estudio.' },
    unit_of_analysis: { label: 'Unidad de análisis', hint: 'Personas, casos, episodios u otra unidad.' },
    population: { label: 'Población', hint: 'Quiénes podrían participar.' },
    sample: { label: 'Muestra', hint: 'Criterios y tamaño previsto, si ya los tienes.' },
    recruitment: { label: 'Reclutamiento', hint: 'Cómo contactarás a las personas participantes.' },
    sources_and_techniques: { label: 'Fuentes y técnicas', hint: 'Qué datos recogerás y con qué técnicas.' },
    ethics_protocol: { label: 'Protocolo ético', hint: 'Referencia o descripción del protocolo previsto.' },
    authorization_status: { label: 'Estado de autorización (declarado por ti)', hint: 'Lo que tú declaras; la aplicación no lo determina.' },
  } satisfies Record<DossierFieldKey, { label: string; hint: string }>,
  sections: {
    diseno: {
      heading: 'Diseño',
      projectHeading: 'Proyecto',
      titleLabel: 'Título del proyecto',
      saveTitle: 'Guardar título',
      dossierHeading: 'Expediente',
      questionsHeading: 'Preguntas de investigación',
      questionsEmpty: 'Aún no hay preguntas de investigación.',
      questionLabel: 'Nueva pregunta de investigación',
      objectivesHeading: 'Objetivos',
      objectivesEmpty: 'Aún no hay objetivos.',
      objectiveLabel: 'Nuevo objetivo',
      itemLabel: (n: number) => `Texto del elemento ${n}`,
    },
    guia: {
      heading: 'Guía de entrevista',
      empty: 'Este expediente aún no tiene guías de entrevista.',
      emptyExplain: 'Aquí aparecerán las guías del proyecto, creadas desde cero o importadas desde un borrador, con todas sus versiones. Esa función se incorpora en la siguiente etapa del prototipo.',
      questionsHeading: 'Preguntas de investigación que la guía deberá cubrir',
      questionsEmpty: 'Aún no hay preguntas de investigación. Puedes añadirlas en Diseño.',
    },
    protocolo: {
      heading: 'Protocolo y ética',
      institutionalNote:
        'La aplicación ayuda a preparar documentos, pero no decide si un proyecto está exento ni sustituye la revisión de tu institución.',
    },
    sesiones: {
      heading: 'Sesiones y participantes',
      participantsEmpty: 'Este expediente aún no tiene participantes registrados.',
      emptyExplain: 'Aquí se registrarán participantes con seudónimo, su consentimiento y las sesiones de entrevista, en una etapa posterior del prototipo.',
    },
    datos: {
      heading: 'Datos',
      transcriptsEmpty: 'Este expediente aún no tiene audios ni transcripciones.',
      emptyExplain: 'Aquí se guardarán audios y transcripciones con marcas temporales, en una etapa posterior del prototipo.',
    },
    analisis: {
      heading: 'Análisis',
      empty: 'Este expediente aún no tiene códigos ni categorías.',
      emptyExplain: 'Aquí se codificarán segmentos de las transcripciones, se construirán categorías y la matriz por participante. Requiere transcripciones y se incorpora en una etapa posterior del prototipo.',
    },
    informe: {
      heading: 'Informe y bitácora',
      auditHeading: 'Bitácora del proyecto',
      auditEmpty: 'La bitácora está vacía.',
      columns: { when: 'Fecha', actor: 'Autoría', action: 'Acción', detail: 'Detalle' },
    },
  },
  actors: { human: 'Persona', system: 'Sistema', ai: 'IA' },
  auditActions: {
    'project.created': 'Proyecto creado',
    'project.updated': 'Proyecto modificado',
    'project.deleted': 'Proyecto borrado',
    'dossier.field_updated': 'Campo del expediente actualizado',
    'research_question.created': 'Pregunta de investigación añadida',
    'research_question.updated': 'Pregunta de investigación modificada',
    'research_question.deleted': 'Pregunta de investigación quitada',
    'objective.created': 'Objetivo añadido',
    'objective.updated': 'Objetivo modificado',
    'objective.deleted': 'Objetivo quitado',
  } as Record<string, string>,
  deleteProject: {
    heading: 'Borrar proyecto',
    open: 'Borrar proyecto…',
    warning: 'Se borrarán el expediente y sus archivos. La bitácora conserva el registro del borrado.',
    confirmLabel: (title: string) => `Escribe «${title}» para confirmar`,
    confirm: 'Borrar definitivamente',
  },
  help: {
    heading: 'Ayuda metodológica',
    close: 'Cerrar ayuda',
    open: 'Mostrar ayuda metodológica',
    source: 'Fuente',
    pendingVerification: 'pendiente de verificación',
    verified: 'verificada',
  },
} as const;

/** Contenido tutorial por pantalla. Cada entrada cita al menos una fuente de la biblioteca (REQ-011). */
export const helpContent: Record<HelpKey, { body: string; sourceIds: string[] }> = {
  dashboard: {
    body: 'Antes de diseñar una guía de entrevista conviene documentar los requisitos previos del estudio: propósito, preguntas y lo que ya se sabe del tema. Puedes dejar campos sin definir y volver más tarde.',
    sourceIds: ['kallio2016'],
  },
  diseno: {
    body: 'Las preguntas de entrevista deberían derivarse de las preguntas de investigación. Escribir primero estas últimas facilita revisar después la alineación entre ambas.',
    sourceIds: ['castillo2016', 'kallio2016'],
  },
  guia: {
    body: 'Una guía suele desarrollarse por fases: se formula un borrador, se pilota y se revisa antes de usar la versión completa.',
    sourceIds: ['kallio2016', 'castillo2016'],
  },
  protocolo: {
    body: 'Refinar el protocolo con retroalimentación y pilotaje ayuda a preparar la conducción de las entrevistas.',
    sourceIds: ['castillo2016'],
  },
  sesiones: {
    body: 'Población, muestra y reclutamiento forman parte de los requisitos previos que conviene documentar antes de formular la guía.',
    sourceIds: ['kallio2016'],
  },
  datos: {
    body: 'Registrar qué fuentes y técnicas usarás ayuda a mantener la coherencia entre el diseño del estudio y su análisis.',
    sourceIds: ['braun2022'],
  },
  analisis: {
    body: 'El Framework Method es la estrategia por defecto: combina categorías definidas de antemano con otras que emergen y organiza resúmenes en una matriz caso por categoría. Existen otros enfoques, como el análisis temático reflexivo; combinarlos exige reconocer sus supuestos.',
    sourceIds: ['gale2013', 'braun2006', 'braun2021'],
  },
  informe: {
    body: 'Las listas COREQ y SRQR sirven para indicar dónde reportas cada elemento del estudio; usarlas no equivale a cumplirlas automáticamente.',
    sourceIds: ['tong2007', 'obrien2014'],
  },
};
