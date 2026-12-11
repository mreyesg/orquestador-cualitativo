import type { Cartridge } from '../../../src/server/cartridges/registry.ts';

/** Cartucho ficticio mínimo para probar el contrato (REQ-022). Nunca se registra en producción. */
export const dummyCartridge: Cartridge = {
  manifest: {
    id: 'test_dummy',
    name: 'Cartucho ficticio de prueba',
    version: '1.0.0',
    family: 'quality',
    purpose: 'Probar el contrato de cartuchos.',
    methodologyRefs: ['kallio2016'],
    inputRequirements: [{ field: 'purpose', reason: 'prueba' }],
    entryPoints: [],
    reads: { entities: ['dossier_fields'], fields: ['purpose', 'summary'] },
    writes: { entities: ['dossier_fields'], fields: ['summary'] },
    capabilities: [{ id: 'summarize_purpose', description: 'Copia el propósito al resumen.', requiresHumanApproval: true }],
    validationRules: [],
    humanApprovalPoints: [{ id: 'run', description: 'La persona ejecuta la acción.' }],
    risks: [],
    tutorial: [],
    compatibility: { core: '^0.1.0', cartridges: [] },
    exportFormats: ['json'],
  },
  actions: {
    summarize_purpose: (ctx) => {
      const { value } = ctx.readField('purpose');
      ctx.writeField('summary', `Resumen: ${value ?? ''}`, 'pending');
      return ctx.readField('summary');
    },
  },
};

/** Manifiesto inválido: falta `family`, versión mal formada, fuente inexistente y sin acción. */
export const invalidCartridge = {
  manifest: {
    ...dummyCartridge.manifest,
    id: 'test_invalid',
    version: 'uno',
    family: undefined,
    methodologyRefs: ['fuente_inventada2099'],
  },
  actions: {},
};
