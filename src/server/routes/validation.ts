import type { z } from 'zod';

export class ValidationError extends Error {
  constructor(readonly issues: string[]) {
    super('Datos de entrada inválidos');
    this.name = 'ValidationError';
  }
}

/** Valida entradas con Zod en cada endpoint (REQ-131). */
export function parse<T extends z.ZodType>(schema: T, data: unknown): z.infer<T> {
  const r = schema.safeParse(data ?? {});
  if (!r.success) throw new ValidationError(r.error.issues.map((i) => `${i.path.join('.') || 'entrada'}: ${i.message}`));
  return r.data;
}
