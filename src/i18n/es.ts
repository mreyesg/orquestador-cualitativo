/** Textos de interfaz en español. Ningún componente debe contener texto visible fuera de este archivo. */
export const es = {
  app: {
    name: 'Orquestador cualitativo',
    tagline:
      'Entra donde estás, recibe solo el apoyo que necesitas y conserva la conexión entre cada interpretación, su evidencia y las decisiones que la hicieron posible.',
  },
  prototypeNotice:
    'Prototipo no autorizado para datos reales. Usa solo datos sintéticos.',
  status: {
    heading: 'Estado del sistema',
    checking: 'Comprobando el servidor…',
    ok: (schemaVersion: number) => `Servidor local conectado. Esquema de datos v${schemaVersion}.`,
    error: 'No se pudo contactar el servidor local. Inicia la aplicación con «npm run dev».',
  },
  buildStage: {
    heading: 'Etapa de construcción',
    body: 'Base técnica instalada. El tablero de proyectos llega en la siguiente etapa.',
  },
} as const;
