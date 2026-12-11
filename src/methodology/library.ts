import { z } from 'zod';
import raw from './library.v1.json';

export const MethodologySource = z.object({
  id: z.string().regex(/^[a-z]+\d{4}$/),
  short: z.string().min(1),
  reference: z.string().min(1),
  doi: z.string().min(1),
  usage: z.string().min(1),
  summary: z.string(),
  status: z.enum(['verified', 'partially_verified', 'pending_verification']),
  verificationNote: z.string().optional(),
  verifiedAt: z.string().optional(),
});
export type MethodologySource = z.infer<typeof MethodologySource>;

export const MethodologyLibrary = z.object({
  version: z.number().int().positive(),
  note: z.string(),
  sources: z.array(MethodologySource).min(1),
});

export const library = MethodologyLibrary.parse(raw);
export const SOURCE_IDS = new Set(library.sources.map((s) => s.id));

export function getSource(id: string): MethodologySource {
  const s = library.sources.find((x) => x.id === id);
  if (!s) throw new Error(`Fuente metodológica desconocida: ${id}`);
  return s;
}
