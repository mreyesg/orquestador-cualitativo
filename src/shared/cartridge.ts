import { z } from 'zod';
import { DossierFieldKey, EntryPoint } from './dossier.ts';

/** Versión del núcleo contra la que los cartuchos declaran compatibilidad (REQ-020). */
export const CORE_VERSION = '0.1.0';

const Semver = z.string().regex(/^\d+\.\d+\.\d+$/, 'debe ser una versión semántica X.Y.Z');
/** Rango simple: "^X.Y.Z" (misma versión mayor, >=) o versión exacta. */
const SemverRange = z.string().regex(/^\^?\d+\.\d+\.\d+$/, 'debe ser una versión X.Y.Z o un rango ^X.Y.Z');
const Id = z.string().regex(/^[a-z][a-z0-9_.]*$/, 'usa minúsculas, dígitos, «_» o «.»');

/** Entidades del expediente que un cartucho puede declarar como leídas o escritas. */
export const DossierEntity = z.enum([
  'project', 'dossier_fields', 'research_questions', 'objectives', 'instruments', 'participants',
  'consent_records', 'sessions', 'media_files', 'transcripts', 'codes', 'categories', 'memos',
  'framework_matrix', 'interpretations', 'ai_suggestions', 'reports', 'pilot_records',
]);

export const CartridgeFamily = z.enum(['design', 'collection', 'analysis', 'quality']);
export const ExportFormat = z.enum(['json', 'csv', 'markdown', 'html']);

export const CartridgeManifest = z
  .object({
    id: Id,
    name: z.string().min(1),
    version: Semver,
    family: CartridgeFamily,
    purpose: z.string().min(1),
    /** Ids de src/methodology/library.v1.json. */
    methodologyRefs: z.array(z.string()).min(1),
    /** Campos del expediente que el cartucho necesita como contexto mínimo (REQ-041). */
    inputRequirements: z.array(z.object({ field: DossierFieldKey, reason: z.string().min(1) })),
    /**
     * Puntos de entrada que ofrece el cartucho y el contexto mínimo que cada uno pide (REQ-040, REQ-041).
     * `landing` es la ruta de sección a la que se llega después.
     */
    entryPoints: z.array(
      z.object({
        id: EntryPoint,
        minimalFields: z.array(DossierFieldKey),
        needsResearchQuestions: z.boolean(),
        landing: z.string().regex(/^[a-z]+(\/[a-z]+)?$/),
      }),
    ),
    reads: z.object({ entities: z.array(DossierEntity), fields: z.array(DossierFieldKey) }),
    writes: z.object({ entities: z.array(DossierEntity), fields: z.array(DossierFieldKey) }),
    capabilities: z
      .array(z.object({ id: Id, description: z.string().min(1), requiresHumanApproval: z.boolean() }))
      .min(1),
    validationRules: z.array(z.object({ id: Id, description: z.string().min(1) })),
    humanApprovalPoints: z.array(z.object({ id: Id, description: z.string().min(1) })),
    risks: z.array(z.object({ id: Id, description: z.string().min(1) })),
    tutorial: z.array(
      z.object({ id: Id, title: z.string().min(1), body: z.string().min(1), sourceIds: z.array(z.string()).min(1) }),
    ),
    compatibility: z.object({
      core: SemverRange,
      cartridges: z.array(z.object({ id: Id, versionRange: SemverRange })),
    }),
    exportFormats: z.array(ExportFormat),
  })
  .strict();
export type CartridgeManifest = z.infer<typeof CartridgeManifest>;

/** Resumen público que la API expone a la interfaz. */
export const CartridgeSummary = CartridgeManifest.pick({ id: true, name: true, version: true, family: true, purpose: true, entryPoints: true });
export type CartridgeSummary = z.infer<typeof CartridgeSummary>;

export function satisfies(version: string, range: string): boolean {
  const parse = (v: string) => v.replace(/^\^/, '').split('.').map(Number) as [number, number, number];
  const [M, m, p] = parse(version);
  const [rM, rm, rp] = parse(range);
  if (!range.startsWith('^')) return M === rM && m === rm && p === rp;
  if (M !== rM) return false;
  if (rM === 0) return m === rm && p >= rp; // ^0.y.z solo admite el mismo menor
  return m > rm || (m === rm && p >= rp);
}
