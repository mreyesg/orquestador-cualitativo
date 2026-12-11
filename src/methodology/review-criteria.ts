/**
 * Criterios explícitos de revisión de cada pregunta del borrador (REQ-063).
 * Cada criterio indica si lo apoya un detector determinista o si requiere juicio humano.
 */
export interface ReviewCriterion {
  id: string;
  sourceIds: string[];
  /** Detector determinista que lo apoya, si existe. El resto requiere juicio humano. */
  detector: 'double' | 'closed' | 'leading' | 'long' | 'duplicate' | 'order' | 'gap' | 'duration' | null;
  /** El vínculo entre el criterio y sus fuentes es débil o falta: la interfaz lo marca como pendiente de verificación. */
  sourcePending?: true;
}

export const REVIEW_CRITERIA: ReviewCriterion[] = [
  { id: 'alignment', sourceIds: ['castillo2016', 'kallio2016'], detector: 'gap' },
  { id: 'contribution', sourceIds: ['castillo2016'], detector: null },
  { id: 'clarity', sourceIds: ['kallio2016'], detector: null },
  { id: 'neutrality', sourceIds: ['kallio2016'], detector: 'leading' },
  { id: 'double_ambiguous', sourceIds: ['kallio2016'], detector: 'double' },
  { id: 'open_ended', sourceIds: ['castillo2016', 'kallio2016'], detector: 'closed' },
  { id: 'load', sourceIds: ['kallio2016'], detector: 'long', sourcePending: true },
  { id: 'elicitation', sourceIds: ['castillo2016'], detector: null },
  { id: 'redundancy_gaps', sourceIds: ['castillo2016'], detector: 'duplicate' },
  { id: 'flow', sourceIds: ['castillo2016'], detector: 'order' },
  { id: 'duration', sourceIds: ['castillo2016'], detector: 'duration', sourcePending: true },
  { id: 'analysis_fit', sourceIds: ['gale2013', 'braun2022'], detector: null },
  { id: 'ethics_access', sourceIds: ['dempsey2016', 'hollomotz2018'], detector: null },
];
