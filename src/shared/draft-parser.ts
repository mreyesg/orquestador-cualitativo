import type { DossierFieldKey } from './dossier.ts';

/**
 * Analiza el texto de un borrador de guía (REQ-061, REQ-062).
 * Separa las preguntas de la guía del contexto que el borrador declara (preguntas de investigación,
 * objetivos, población, contexto, duración, temas sensibles, evidencia esperada).
 * Todo lo extraído se guarda como «pendiente» hasta que la persona lo confirme.
 */
export type ExtractedFieldKey = Extract<DossierFieldKey, 'population' | 'context_and_modality' | 'available_duration' | 'sensitive_topics' | 'expected_evidence'>;

export interface ParsedDraft {
  items: string[];
  researchQuestions: string[];
  objectives: string[];
  fields: Partial<Record<ExtractedFieldKey, string>>;
}

type Bucket = 'items' | 'researchQuestions' | 'objectives' | ExtractedFieldKey | 'ignore';

const LABELS: [RegExp, Bucket][] = [
  [/^preguntas?\s+de\s+investigaci[oó]n/i, 'researchQuestions'],
  [/^objetivos?(\s+(general|generales|espec[ií]ficos?))?\b/i, 'objectives'],
  [/^(poblaci[oó]n|participantes|criterios(\s+de\s+(inclusi[oó]n|selecci[oó]n))?)\b/i, 'population'],
  [/^(contexto|modalidad|contexto\s+y\s+modalidad|setting)\b/i, 'context_and_modality'],
  [/^(duraci[oó]n|tiempo\s+disponible)\b/i, 'available_duration'],
  [/^(temas?\s+sensibles?|asuntos\s+sensibles|restricciones|consideraciones\s+[eé]ticas)\b/i, 'sensitive_topics'],
  [/^evidencia\s+esperada\b/i, 'expected_evidence'],
  [/^(gu[ií]a|preguntas(\s+de\s+(la\s+)?(entrevista|gu[ií]a))?|guion|protocolo\s+de\s+preguntas|bloque|secci[oó]n|tema)\b/i, 'items'],
];

const LIST_MARKER = /^\s*(?:[-*•–]|\d+[.)]|[a-z][.)])\s+/i;
const OPEN_IMPERATIVE = /^(cuénte|cuente|cuéntame|hábleme|háblame|describa|descríbame|explique|explíqueme|platíque|relate|comparta|imagine|piense en)/i;

function labelOf(line: string): { bucket: Bucket; rest: string } | null {
  const plain = line.replace(/^#+\s*/, '').replace(/^\*\*|\*\*$/g, '').replace(/\*\*/g, '').trim();
  for (const [re, bucket] of LABELS) {
    const m = re.exec(plain);
    if (m) {
      const after = plain.slice(m[0].length);
      if (after === '' || /^\s*[:.\-–]/.test(after) || line.trim().startsWith('#')) {
        return { bucket, rest: after.replace(/^\s*[:.\-–]\s*/, '').trim() };
      }
    }
  }
  return null;
}

const looksLikeItem = (s: string) => s.includes('?') || s.startsWith('¿') || OPEN_IMPERATIVE.test(s);

export function parseDraft(text: string): ParsedDraft {
  const out: ParsedDraft = { items: [], researchQuestions: [], objectives: [], fields: {} };
  let bucket: Bucket = 'items';
  const push = (b: Bucket, value: string) => {
    const v = value.trim();
    if (!v || b === 'ignore') return;
    if (b === 'items' || b === 'researchQuestions' || b === 'objectives') out[b].push(v);
    else out.fields[b] = out.fields[b] ? `${out.fields[b]}\n${v}` : v;
  };

  for (const rawLine of text.replace(/\r\n?/g, '\n').split('\n')) {
    const line = rawLine.trim();
    if (!line) continue;
    const isHeading = line.startsWith('#');
    const label = labelOf(line);
    if (label) {
      bucket = label.bucket;
      const rest = label.rest.replace(LIST_MARKER, '');
      // En el bloque de preguntas, el resto de un título («Guía preliminar…») no es una pregunta.
      if (rest && (bucket !== 'items' || looksLikeItem(rest))) push(bucket, rest);
      continue;
    }
    if (isHeading) {
      bucket = 'items'; // un encabezado no reconocido abre un bloque de la guía
      continue;
    }
    const content = line.replace(LIST_MARKER, '').trim();
    if (bucket === 'items') {
      if (looksLikeItem(content)) push('items', content);
    } else {
      push(bucket, content);
    }
  }
  return out;
}
