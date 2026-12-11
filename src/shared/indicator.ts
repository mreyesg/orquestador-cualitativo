import type { FieldStatus } from './dossier.ts';

/**
 * Indicador de estado metodológico del expediente (REQ-032).
 * Solo describe cuántos campos están definidos; nunca bloquea el avance ni juzga calidad.
 */
export type IndicatorLevel = 'not_started' | 'in_progress' | 'documented';

export interface MethodologicalIndicator {
  level: IndicatorLevel;
  counts: Record<FieldStatus, number>;
  total: number;
  /** Campos resueltos: confirmados o marcados como «no aplica». */
  resolved: number;
  blocking: false;
}

export function computeIndicator(statuses: FieldStatus[]): MethodologicalIndicator {
  const counts: Record<FieldStatus, number> = { unknown: 0, not_applicable: 0, pending: 0, confirmed: 0 };
  for (const s of statuses) counts[s] += 1;
  const total = statuses.length;
  const resolved = counts.confirmed + counts.not_applicable;
  const level: IndicatorLevel =
    total === 0 || counts.unknown === total ? 'not_started' : resolved === total ? 'documented' : 'in_progress';
  return { level, counts, total, resolved, blocking: false };
}
