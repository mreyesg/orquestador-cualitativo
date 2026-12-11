import { z } from 'zod';

/** Transcripciones: formatos de importación, segmentos y versiones (REQ-092 a REQ-094). */

const Id = z.string().uuid();

export const TRANSCRIPT_FORMATS = ['txt', 'md', 'vtt', 'srt'] as const;
export const TranscriptFormat = z.enum(TRANSCRIPT_FORMATS);
export type TranscriptFormat = z.infer<typeof TranscriptFormat>;
export const TranscriptOrigin = z.enum(['manual', 'imported', 'local_whisper', 'remote', 'correction']);
export type TranscriptOrigin = z.infer<typeof TranscriptOrigin>;

export const TranscriptSegment = z
  .object({
    startMs: z.number().int().min(0).nullable(),
    endMs: z.number().int().min(0).nullable(),
    speaker: z.string().trim().max(80).nullable(),
    text: z.string().trim().min(1).max(20_000),
  })
  .strict()
  .refine((s) => s.startMs === null || s.endMs === null || s.endMs >= s.startMs, { message: 'El final no puede ser anterior al inicio', path: ['endMs'] });
export type TranscriptSegment = z.infer<typeof TranscriptSegment>;

export interface ParseResult {
  segments: TranscriptSegment[];
  /** Avisos legibles (bloques ignorados, marcas no reconocidas). */
  warnings: string[];
}

export class UnsupportedTranscriptFormat extends Error {
  constructor(filename: string) {
    super(`Formato no admitido: ${filename}. Usa .txt, .md, .vtt o .srt`);
    this.name = 'UnsupportedTranscriptFormat';
  }
}

export function formatFromFilename(filename: string): TranscriptFormat {
  const ext = /\.([a-z0-9]+)$/i.exec(filename)?.[1]?.toLowerCase();
  if (ext === 'markdown') return 'md';
  if (ext && (TRANSCRIPT_FORMATS as readonly string[]).includes(ext)) return ext as TranscriptFormat;
  throw new UnsupportedTranscriptFormat(filename);
}

const TIME = String.raw`(?:(\d{1,2}):)?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?`;

/** «01:02:03.450», «02:03,4» o «2:03» → milisegundos. */
export function parseTime(text: string): number | null {
  const m = new RegExp(`^${TIME}$`).exec(text.trim());
  if (!m) return null;
  const [, h, min, s, frac] = m;
  if (Number(s) > 59 || (h !== undefined && Number(min) > 59)) return null;
  const ms = frac ? Number(frac.padEnd(3, '0')) : 0;
  return ((Number(h ?? 0) * 60 + Number(min)) * 60 + Number(s)) * 1000 + ms;
}

/** «Hablante: texto». Como mucho cuatro palabras y sin cifras de hora, para no confundir «Nota: …» largas o «10:30». */
const SPEAKER = /^([\p{L}][\p{L}\p{N}._'’-]*(?: [\p{L}\p{N}._'’-]+){0,3}):\s+(.+)$/u;
const BRACKET_SPEAKER = /^\[([^\]\d][^\]]{0,39})\]\s*(.+)$/;

function splitSpeaker(line: string): { speaker: string | null; text: string } {
  const m = SPEAKER.exec(line) ?? BRACKET_SPEAKER.exec(line);
  return m ? { speaker: m[1]!.trim(), text: m[2]!.trim() } : { speaker: null, text: line };
}

const BOM = String.fromCharCode(0xfeff);
const normalize = (raw: string) => (raw.startsWith(BOM) ? raw.slice(1) : raw).replace(/\r\n?/g, '\n');
const blocksOf = (raw: string) => normalize(raw).split(/\n[ \t]*\n+/).map((b) => b.split('\n').map((l) => l.trim()).filter(Boolean)).filter((b) => b.length > 0);
const CUE_TIMING = new RegExp(`^${TIME}\\s*-->\\s*${TIME}`);

function cueTimes(line: string): { start: number; end: number } | null {
  if (!CUE_TIMING.test(line)) return null;
  const [a, b] = line.split('-->').map((p) => p.trim().split(/\s+/)[0]!);
  const start = parseTime(a!);
  const end = parseTime(b!);
  if (start === null || end === null || end < start) return null;
  return { start, end };
}

const stripTags = (s: string) => s.replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').trim();

/** WebVTT: conserva tiempos y hablantes de las etiquetas de voz «<v Nombre>» o del prefijo «Nombre:». */
export function parseVtt(raw: string): ParseResult {
  const segments: TranscriptSegment[] = [];
  const warnings: string[] = [];
  const blocks = blocksOf(raw);
  if (!/^WEBVTT/.test(blocks[0]?.[0] ?? '')) warnings.push('El archivo no empieza por «WEBVTT»; se interpretó igualmente.');
  for (const [i, block] of blocks.entries()) {
    if (/^(WEBVTT|NOTE|STYLE|REGION)\b/.test(block[0]!)) continue;
    const t = block.findIndex((l) => l.includes('-->'));
    const times = t >= 0 ? cueTimes(block[t]!) : null;
    if (!times) { warnings.push(`Bloque ${i + 1} sin marca temporal válida: se ignoró.`); continue; }
    let current: TranscriptSegment | null = null;
    for (const line of block.slice(t + 1)) {
      const voice = /^<v(?:\.[^\s>]*)?\s+([^>]+)>/.exec(line);
      const plain = stripTags(line);
      if (!plain) continue;
      const { speaker, text } = voice ? { speaker: voice[1]!.trim(), text: plain } : splitSpeaker(plain.replace(/^-\s*/, ''));
      if (current && (speaker === null || speaker === current.speaker)) {
        current.text = `${current.text} ${text}`;
      } else {
        current = { startMs: times.start, endMs: times.end, speaker, text };
        segments.push(current);
      }
    }
  }
  return { segments, warnings };
}

/** SubRip: índice opcional, «00:00:01,000 --> 00:00:04,000» y texto. */
export function parseSrt(raw: string): ParseResult {
  const segments: TranscriptSegment[] = [];
  const warnings: string[] = [];
  for (const [i, block] of blocksOf(raw).entries()) {
    const t = block.findIndex((l) => l.includes('-->'));
    const times = t >= 0 ? cueTimes(block[t]!) : null;
    if (!times) { warnings.push(`Bloque ${i + 1} sin marca temporal válida: se ignoró.`); continue; }
    const text = block.slice(t + 1).map(stripTags).filter(Boolean).join(' ');
    if (!text) continue;
    segments.push({ startMs: times.start, endMs: times.end, ...splitSpeaker(text.replace(/^-\s*/, '')) });
  }
  return { segments, warnings };
}

const LEADING_TIME = new RegExp(String.raw`^[\[(]?(${TIME})[\])]?\s*(?:[-–—]\s*)?`);

/**
 * Texto plano o Markdown. Cada línea que empieza por una marca temporal («[00:01:02]», «(01:02)»)
 * o por «Hablante:» abre un segmento; las líneas siguientes se le añaden; una línea en blanco lo cierra.
 */
export function parsePlain(raw: string, markdown = false): ParseResult {
  const segments: TranscriptSegment[] = [];
  let current: TranscriptSegment | null = null;
  for (let line of normalize(raw).split('\n')) {
    line = line.trim();
    if (markdown) {
      if (/^#{1,6}\s/.test(line) || /^(-{3,}|\*{3,})$/.test(line)) { current = null; continue; }
      line = line.replace(/^>\s?/, '').replace(/^[-*+]\s+/, '').replace(/\*\*|__/g, '').trim();
    }
    if (!line) { current = null; continue; }
    let startMs: number | null = null;
    const tm = LEADING_TIME.exec(line);
    if (tm) {
      startMs = parseTime(tm[1]!);
      if (startMs !== null) line = line.slice(tm[0].length).trim();
    }
    const { speaker, text } = splitSpeaker(line);
    if (!text) continue;
    if (current && startMs === null && speaker === null) { current.text = `${current.text} ${text}`; continue; }
    current = { startMs, endMs: null, speaker, text };
    segments.push(current);
  }
  return { segments, warnings: [] };
}

export function parseTranscript(raw: string, format: TranscriptFormat): ParseResult {
  switch (format) {
    case 'vtt': return parseVtt(raw);
    case 'srt': return parseSrt(raw);
    case 'md': return parsePlain(raw, true);
    case 'txt': return parsePlain(raw);
  }
}

/** Representación editable de una transcripción manual: una línea «[mm:ss] Hablante: texto» por segmento. */
export function segmentsToText(segments: TranscriptSegment[], clock: (ms: number) => string): string {
  return segments.map((s) => `${s.startMs !== null ? `[${clock(s.startMs)}] ` : ''}${s.speaker ? `${s.speaker}: ` : ''}${s.text}`).join('\n\n');
}

export const ProviderId = z.enum(['manual', 'local_whisper', 'remote']);
export type ProviderId = z.infer<typeof ProviderId>;
export const ProviderStatus = z.enum(['always', 'detected', 'not_installed', 'disabled']);
export const ProviderDto = z.object({ id: ProviderId, available: z.boolean(), status: ProviderStatus, engine: z.string().nullable() });
export type ProviderDto = z.infer<typeof ProviderDto>;

const Links = { sessionId: Id.nullable().optional(), participantId: Id.nullable().optional(), mediaFileId: Id.nullable().optional() };

export const ManualTranscriptInput = z.object({ ...Links, text: z.string().trim().min(1).max(2_000_000) }).strict();
export type ManualTranscriptInput = z.infer<typeof ManualTranscriptInput>;
export const ImportTranscriptInput = z.object({ ...Links, filename: z.string().trim().min(1).max(255), text: z.string().min(1).max(5_000_000) }).strict();
export type ImportTranscriptInput = z.infer<typeof ImportTranscriptInput>;
export const LocalTranscriptInput = z.object({ ...Links, mediaFileId: Id }).strict();
export type LocalTranscriptInput = z.infer<typeof LocalTranscriptInput>;

export const CorrectionInput = z
  .object({
    /** Versión sobre la que se corrigió: si ya no es la última, se rechaza para no pisar cambios en silencio. */
    baseVersionId: Id,
    segments: z.array(TranscriptSegment).min(1).max(20_000),
    changeReason: z.string().trim().min(3, 'Indica el motivo de la corrección').max(2000),
  })
  .strict();
export type CorrectionInput = z.infer<typeof CorrectionInput>;

export const SegmentDto = z.object({ id: Id, position: z.number().int(), startMs: z.number().int().nullable(), endMs: z.number().int().nullable(), speaker: z.string().nullable(), text: z.string() });
export type SegmentDto = z.infer<typeof SegmentDto>;

export const TranscriptVersionMeta = z.object({
  id: Id,
  versionNumber: z.number().int(),
  origin: TranscriptOrigin,
  parentVersionId: z.string().nullable(),
  sourceFormat: TranscriptFormat.nullable(),
  changeReason: z.string().nullable(),
  createdAt: z.string(),
  segmentCount: z.number().int(),
});
export type TranscriptVersionMeta = z.infer<typeof TranscriptVersionMeta>;

export const TranscriptSummaryDto = z.object({
  id: Id,
  participantId: z.string().nullable(),
  pseudonym: z.string().nullable(),
  sessionId: z.string().nullable(),
  mediaFileId: z.string().nullable(),
  latest: TranscriptVersionMeta,
  versionCount: z.number().int(),
  createdAt: z.string(),
});
export type TranscriptSummaryDto = z.infer<typeof TranscriptSummaryDto>;

export const TranscriptDto = TranscriptSummaryDto.extend({
  versions: z.array(TranscriptVersionMeta),
  version: TranscriptVersionMeta,
  segments: z.array(SegmentDto),
  warnings: z.array(z.string()),
});
export type TranscriptDto = z.infer<typeof TranscriptDto>;
