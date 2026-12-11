import { z } from 'zod';

/** Tipos de pregunta de la guía (REQ-070). */
export const GuideItemType = z.enum(['opening', 'main', 'follow_up', 'task', 'closing']);
export type GuideItemType = z.infer<typeof GuideItemType>;

/** Riesgos que marcan los detectores deterministas (REQ-064). */
export const RiskFlag = z.enum(['double', 'closed', 'leading', 'long']);
export type RiskFlag = z.infer<typeof RiskFlag>;

export const GuideItemInput = z
  .object({
    text: z.string().trim().min(1).max(2000),
    itemType: GuideItemType,
    researchQuestionId: z.string().uuid().nullable(),
    objectiveId: z.string().uuid().nullable(),
    expectedEvidence: z.string().max(2000).nullable(),
    languageNotes: z.string().max(2000).nullable(),
    estimatedMinutes: z.number().min(0).max(240).nullable(),
  })
  .strict();
export type GuideItemInput = z.infer<typeof GuideItemInput>;

/** Minutos aproximados por tipo cuando la persona no indica una estimación. Editables por pregunta. */
export const DEFAULT_MINUTES: Record<GuideItemType, number> = { opening: 3, main: 6, follow_up: 2, task: 8, closing: 3 };

export const LIMITS = { maxWords: 35, maxChars: 220 } as const;
/** Similitud a partir de la cual se propone eliminar una pregunta por redundante (la persona decide). */
export const DUPLICATE_THRESHOLD = 0.75;

const INTERROGATIVES = [
  'qué', 'que', 'cómo', 'como', 'cuál', 'cual', 'cuáles', 'cuales', 'cuándo', 'cuando', 'dónde', 'donde', 'adónde', 'adonde',
  'quién', 'quien', 'quiénes', 'quienes', 'cuánto', 'cuanto', 'cuánta', 'cuanta', 'cuántos', 'cuantos', 'cuántas', 'cuantas',
  'por qué', 'por que', 'para qué', 'para que',
];
const PREPOSITIONS = ['en', 'de', 'con', 'a', 'desde', 'hasta', 'sobre', 'por', 'para', 'entre', 'hacia'];
/** Formulaciones abiertas habituales que no empiezan con un interrogativo. */
const OPEN_STARTERS = [
  /^(cuénte|cuente|cuéntame|cuenta|cuéntenos|platíque|platique|platícame|hábleme|hableme|háblame|describa|describe|descríbame|explique|explíqueme|explica|relate|comparta|imagine|piense|recuerde|me gustaría que|quisiera que)/,
  /^(podría|podrías|puede|puedes|pudiera)\s+(usted\s+)?(contar|contarme|describir|describirme|explicar|explicarme|hablar|hablarme|compartir|relatar|dar un ejemplo|darme un ejemplo)/,
];
const LEADING_MARKERS = [
  /\bno cree que\b/, /\bno crees que\b/, /\bno le parece\b/, /\bno te parece\b/, /\bverdad\s*\?/, /¿\s*verdad\b/, /,\s*¿?\s*no\s*\?/,
  /\bno es cierto\b/, /\bno es así\b/, /\best(á|a|ás|as) de acuerdo (en|con) que\b/, /\bobviamente\b/, /\bevidentemente\b/,
  /\bseguramente\b/, /\bclaramente\b/, /\bsin duda\b/, /\bacaso\b/, /\blo (difícil|frustrante|complicado|fácil|bueno|malo|útil) que\b/,
];
const TAIL_TAGS = /\s*,?\s*¿?\s*(verdad|no|cierto)\s*\?\s*$/i;
const ADVERBS = /\b(obviamente|evidentemente|seguramente|claramente|sin duda),?\s*/gi;

export function normalize(text: string): string {
  return text
    .trim()
    .replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '')
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function startsWithInterrogative(s: string): boolean {
  const t = s.replace(/^[¿¡"'«(\s]+/, '');
  const startsWith = (w: string) => t === w || t.startsWith(w + ' ') || t.startsWith(w + ',');
  if (INTERROGATIVES.some(startsWith)) return true;
  // «en qué medida», «de qué manera», «con quién», «hasta qué punto»…
  const [first, ...rest] = t.split(' ');
  if (first && PREPOSITIONS.includes(first)) return INTERROGATIVES.some((w) => rest.join(' ').startsWith(w));
  return false;
}

const isQuestion = (raw: string) => raw.includes('?') || raw.trim().startsWith('¿');
const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;

export function detectRisks(raw: string): RiskFlag[] {
  const flags: RiskFlag[] = [];
  const s = normalize(raw);
  const body = s.replace(/^[¿¡]+/, '');
  if ((raw.match(/\?/g) ?? []).length > 1 || splitDouble(raw) !== null) flags.push('double');
  if (isQuestion(raw) && !startsWithInterrogative(body) && !OPEN_STARTERS.some((r) => r.test(body))) flags.push('closed');
  if (LEADING_MARKERS.some((r) => r.test(s))) flags.push('leading');
  if (wordCount(s) > LIMITS.maxWords || s.length > LIMITS.maxChars) flags.push('long');
  return flags;
}

const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const asQuestion = (s: string) => `¿${capitalize(s.replace(/^[¿\s]+|[?\s.]+$/g, ''))}?`;
const SECOND_Q = new RegExp(`\\s*,?\\s+(?:y|o|e|u)\\s+(?=(?:${INTERROGATIVES.map((w) => w.replace(' ', '\\s+')).join('|')})(?:\\s|\\?|,))`, 'i');

/** Divide una pregunta doble en dos. Devuelve null si no encuentra una división clara. */
export function splitDouble(raw: string): string[] | null {
  const marks = (raw.match(/\?/g) ?? []).length;
  if (marks > 1) {
    const parts = raw.split('?').map((p) => p.trim()).filter((p) => p.replace(/[¿\s]/g, '').length > 0);
    return parts.length > 1 ? parts.map(asQuestion) : null;
  }
  const clean = raw.trim().replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '');
  const m = SECOND_Q.exec(clean);
  if (!m || m.index < 8) return null;
  return [asQuestion(clean.slice(0, m.index)), asQuestion(clean.slice(m.index + m[0].length))];
}

/** Quita marcadores inductores simples (coletillas y adverbios). Null si la reformulación requiere criterio humano. */
export function removeLeadingMarkers(raw: string): string | null {
  const s = normalize(raw);
  if (/\b(no cree que|no crees que|no le parece|no te parece|no es cierto|no es así|de acuerdo (en|con) que|acaso|lo (difícil|frustrante|complicado|fácil|bueno|malo|útil) que)\b/.test(s)) return null;
  const out = raw.trim().replace(TAIL_TAGS, '?').replace(ADVERBS, '').replace(/\s+\?/g, '?').replace(/\s{2,}/g, ' ');
  const fixed = out.replace(/^¿\s*([a-záéíóúñ])/, (_, c: string) => `¿${c.toUpperCase()}`);
  return fixed !== raw.trim() ? fixed : null;
}

export interface MatrixItem {
  id: string;
  position: number;
  text: string;
  itemType: GuideItemType;
  researchQuestionId: string | null;
  objectiveId: string | null;
  expectedEvidence: string | null;
  languageNotes: string | null;
  estimatedMinutes: number | null;
}

export interface AlignmentRow extends MatrixItem {
  risks: RiskFlag[];
  minutes: number;
}

export interface Alignment {
  rows: AlignmentRow[];
  /** Preguntas de investigación sin ninguna pregunta de entrevista asociada (REQ-071). */
  uncoveredQuestionIds: string[];
  unlinkedItemIds: string[];
  estimatedMinutes: number;
}

export function computeAlignment(items: MatrixItem[], researchQuestionIds: string[]): Alignment {
  const rows = [...items]
    .sort((a, b) => a.position - b.position)
    .map((i) => ({ ...i, risks: detectRisks(i.text), minutes: i.estimatedMinutes ?? DEFAULT_MINUTES[i.itemType] }));
  const covered = new Set(rows.map((r) => r.researchQuestionId).filter(Boolean));
  return {
    rows,
    uncoveredQuestionIds: researchQuestionIds.filter((id) => !covered.has(id)),
    unlinkedItemIds: rows.filter((r) => !r.researchQuestionId && !r.objectiveId && r.itemType !== 'opening' && r.itemType !== 'closing').map((r) => r.id),
    estimatedMinutes: rows.reduce((sum, r) => sum + r.minutes, 0),
  };
}

/** Similitud de Jaccard entre conjuntos de palabras de 4 letras o más. */
export function similarity(a: string, b: string): number {
  const words = (s: string) => new Set(normalize(s).replace(/[^\p{L}\s]/gu, ' ').split(/\s+/).filter((w) => w.length >= 4));
  const A = words(a);
  const B = words(b);
  if (A.size === 0 || B.size === 0) return normalize(a) === normalize(b) ? 1 : 0;
  const inter = [...A].filter((w) => B.has(w)).length;
  return inter / (A.size + B.size - inter);
}

/** Extrae el número de minutos de un texto como «45 minutos» o «1 hora». */
export function parseMinutes(text: string | null): number | null {
  if (!text) return null;
  const t = text.toLowerCase();
  const h = /(\d+(?:[.,]\d+)?)\s*h(ora|oras)?\b/.exec(t);
  const m = /(\d+)\s*(min|minutos)\b/.exec(t);
  if (h || m) return (h ? Math.round(parseFloat(h[1]!.replace(',', '.')) * 60) : 0) + (m ? Number(m[1]) : 0);
  const n = /^\s*(\d+)\s*$/.exec(t);
  return n ? Number(n[1]) : null;
}

// ─── Revisión de una versión de la guía (REQ-063 a REQ-067) ─────────────────────────────

export const ChangeKind = z.enum(['keep', 'revise', 'split', 'move', 'delete', 'add']);
export type ChangeKind = z.infer<typeof ChangeKind>;
export const Detector = z.enum(['double', 'closed', 'leading', 'long', 'duplicate', 'order', 'gap']);
export type Detector = z.infer<typeof Detector>;

export interface ChangeDraft {
  guideItemId: string | null;
  position: number;
  changeKind: ChangeKind;
  originalText: string | null;
  /** Null cuando la reformulación requiere redacción humana: solo se puede editar o rechazar. */
  proposedText: string | null;
  detectors: Detector[];
  targetPosition: 'start' | 'end' | null;
  researchQuestionId: string | null;
}

export interface Diagnosis {
  itemCount: number;
  flagged: Record<RiskFlag, number>;
  duplicates: number;
  orderIssues: number;
  uncoveredQuestions: number;
  unlinkedItems: number;
  estimatedMinutes: number;
  availableMinutes: number | null;
  exceedsAvailable: boolean;
  keptItems: number;
  mainWithoutFollowUp: number;
  sensitiveTopicsDeclared: boolean;
}

/** Genera propuestas de cambio deterministas. Una sola propuesta de texto por pregunta (prioridad: doble > inductora > cerrada > larga). */
export function proposeChanges(
  items: MatrixItem[],
  researchQuestionIds: string[],
  context: { availableDuration: string | null; sensitiveTopics: string | null },
): { changes: ChangeDraft[]; diagnosis: Diagnosis } {
  const alignment = computeAlignment(items, researchQuestionIds);
  const rows = alignment.rows;
  const changes: ChangeDraft[] = [];
  const deleted = new Set<string>();

  rows.forEach((row, i) => {
    const earlier = rows.slice(0, i).find((r) => !deleted.has(r.id) && similarity(r.text, row.text) >= DUPLICATE_THRESHOLD);
    if (earlier) {
      deleted.add(row.id);
      changes.push({ guideItemId: row.id, position: row.position, changeKind: 'delete', originalText: row.text, proposedText: null, detectors: ['duplicate'], targetPosition: null, researchQuestionId: null });
    }
  });

  for (const row of rows) {
    if (deleted.has(row.id) || row.risks.length === 0) continue;
    const base = { guideItemId: row.id, position: row.position, originalText: row.text, targetPosition: null, researchQuestionId: null, detectors: row.risks as Detector[] };
    if (row.risks.includes('double')) {
      const parts = splitDouble(row.text);
      changes.push({ ...base, changeKind: 'split', proposedText: parts ? parts.join('\n') : null });
    } else if (row.risks.includes('leading')) {
      changes.push({ ...base, changeKind: 'revise', proposedText: removeLeadingMarkers(row.text) });
    } else {
      changes.push({ ...base, changeKind: 'revise', proposedText: null });
    }
  }

  const live = rows.filter((r) => !deleted.has(r.id));
  live.forEach((row, i) => {
    const misplacedOpening = row.itemType === 'opening' && live.slice(0, i).some((r) => r.itemType !== 'opening');
    const misplacedClosing = row.itemType === 'closing' && live.slice(i + 1).some((r) => r.itemType !== 'closing');
    if (misplacedOpening || misplacedClosing) {
      changes.push({ guideItemId: row.id, position: row.position, changeKind: 'move', originalText: row.text, proposedText: row.text, detectors: ['order'], targetPosition: misplacedOpening ? 'start' : 'end', researchQuestionId: null });
    }
  });

  for (const rqId of alignment.uncoveredQuestionIds) {
    changes.push({ guideItemId: null, position: Number.MAX_SAFE_INTEGER, changeKind: 'add', originalText: null, proposedText: null, detectors: ['gap'], targetPosition: 'end', researchQuestionId: rqId });
  }

  const flagged = { double: 0, closed: 0, leading: 0, long: 0 } as Record<RiskFlag, number>;
  for (const r of rows) for (const f of r.risks) flagged[f] += 1;
  const availableMinutes = parseMinutes(context.availableDuration);
  const touched = new Set(changes.map((c) => c.guideItemId).filter(Boolean));
  const diagnosis: Diagnosis = {
    itemCount: rows.length,
    flagged,
    duplicates: deleted.size,
    orderIssues: changes.filter((c) => c.changeKind === 'move').length,
    uncoveredQuestions: alignment.uncoveredQuestionIds.length,
    unlinkedItems: alignment.unlinkedItemIds.length,
    estimatedMinutes: alignment.estimatedMinutes,
    availableMinutes,
    exceedsAvailable: availableMinutes !== null && alignment.estimatedMinutes > availableMinutes,
    keptItems: rows.filter((r) => !touched.has(r.id)).length,
    mainWithoutFollowUp: rows.filter((r, i) => r.itemType === 'main' && rows[i + 1]?.itemType !== 'follow_up').length,
    sensitiveTopicsDeclared: !!context.sensitiveTopics?.trim(),
  };
  return { changes, diagnosis };
}

export interface DecidedChange extends ChangeDraft {
  decision: 'pending' | 'accepted' | 'modified' | 'rejected';
  finalText: string | null;
}

/** Aplica las decisiones a la versión base y devuelve las preguntas de la versión revisada. No modifica la base. */
export function applyDecisions(items: MatrixItem[], changes: DecidedChange[]): Omit<MatrixItem, 'id'>[] {
  const pending = changes.filter((c) => c.decision === 'pending');
  if (pending.length) throw new Error(`Quedan ${pending.length} cambios sin decidir`);
  const effective = (c: DecidedChange) => (c.decision === 'modified' ? c.finalText : c.decision === 'accepted' ? c.proposedText : null);
  const taken = changes.filter((c) => c.decision === 'accepted' || c.decision === 'modified');
  for (const c of taken) {
    if (['revise', 'split', 'add'].includes(c.changeKind) && !effective(c)?.trim()) {
      throw new Error('Un cambio aceptado no tiene texto: edítalo o recházalo');
    }
  }
  type Row = Omit<MatrixItem, 'id' | 'position'> & { key: string };
  let rows: Row[] = [...items].sort((a, b) => a.position - b.position).flatMap((item) => {
    const { id, position: _p, ...rest } = item;
    if (taken.some((c) => c.guideItemId === id && c.changeKind === 'delete')) return [];
    const split = taken.find((c) => c.guideItemId === id && c.changeKind === 'split');
    if (split) {
      return effective(split)!.split('\n').map((t) => t.trim()).filter(Boolean).map((text, k) => ({ ...rest, text, key: `${id}:${k}`, estimatedMinutes: k === 0 ? rest.estimatedMinutes : null }));
    }
    const revise = taken.find((c) => c.guideItemId === id && c.changeKind === 'revise');
    return [{ ...rest, text: revise ? effective(revise)!.trim() : rest.text, key: id }];
  });
  for (const c of taken.filter((c) => c.changeKind === 'move')) {
    const moving = rows.filter((r) => r.key === c.guideItemId || r.key.startsWith(`${c.guideItemId}:`));
    rows = rows.filter((r) => !moving.includes(r));
    rows = c.targetPosition === 'start' ? [...moving, ...rows] : [...rows, ...moving];
  }
  for (const c of taken.filter((c) => c.changeKind === 'add')) {
    const closingIdx = rows.findIndex((r) => r.itemType === 'closing');
    const added: Row = { key: `add:${rows.length}`, text: effective(c)!.trim(), itemType: 'main', researchQuestionId: c.researchQuestionId, objectiveId: null, expectedEvidence: null, languageNotes: null, estimatedMinutes: null };
    if (closingIdx >= 0) rows.splice(closingIdx, 0, added);
    else rows.push(added);
  }
  return rows.map(({ key: _k, ...r }, i) => ({ ...r, position: i + 1 }));
}

/** Fila del diff entre dos versiones de la guía (REQ-082: diff consultable). */
export type DiffRow =
  | { kind: 'same'; before: string; after: string }
  | { kind: 'changed'; before: string; after: string }
  | { kind: 'removed'; before: string; after: null }
  | { kind: 'added'; before: null; after: string };

/**
 * Compara dos listas de preguntas por subsecuencia común más larga (texto normalizado).
 * Una eliminación seguida de una adición en el mismo lugar se presenta como cambio.
 */
export function diffItems(before: string[], after: string[]): DiffRow[] {
  const a = before.map(normalize);
  const b = after.map(normalize);
  const n = a.length;
  const m = b.length;
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) lcs[i]![j] = a[i] === b[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
  const raw: DiffRow[] = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) raw.push({ kind: 'same', before: before[i++]!, after: after[j++]! });
    else if (j < m && (i === n || lcs[i]![j + 1]! >= lcs[i + 1]![j]!)) raw.push({ kind: 'added', before: null, after: after[j++]! });
    else raw.push({ kind: 'removed', before: before[i++]!, after: null });
  }
  // Emparejar bloques contiguos de eliminaciones y adiciones como cambios.
  const out: DiffRow[] = [];
  for (let k = 0; k < raw.length; ) {
    if (raw[k]!.kind === 'same') { out.push(raw[k++]!); continue; }
    const removed: string[] = [];
    const added: string[] = [];
    while (k < raw.length && raw[k]!.kind !== 'same') {
      const r = raw[k++]!;
      if (r.kind === 'removed') removed.push(r.before);
      else if (r.kind === 'added') added.push(r.after);
    }
    const pairs = Math.min(removed.length, added.length);
    for (let p = 0; p < pairs; p++) out.push({ kind: 'changed', before: removed[p]!, after: added[p]! });
    for (const r of removed.slice(pairs)) out.push({ kind: 'removed', before: r, after: null });
    for (const x of added.slice(pairs)) out.push({ kind: 'added', before: null, after: x });
  }
  return out;
}
