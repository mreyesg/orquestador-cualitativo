import { z } from 'zod';

/**
 * Formato abierto de intercambio de un proyecto (REQ-124). Documentado en docs/export-format.md.
 * Cada tabla se exporta con sus filas tal como están en SQLite (nombres de columna en inglés);
 * el audio va en base64. Importar crea un proyecto nuevo con identificadores nuevos.
 */
export const EXPORT_FORMAT = 'orquestador-cualitativo/proyecto' as const;
export const EXPORT_FORMAT_VERSION = 1 as const;

/** Tablas del proyecto, en orden de dependencia (padres antes que hijos). */
export const EXPORT_TABLES = [
  'projects', 'dossier_fields', 'research_questions', 'objectives',
  'instruments', 'instrument_versions', 'guide_items',
  'pertinence_assessments', 'guide_reviews',
  'participants', 'consent_records', 'pilot_records',
  'sessions', 'session_markers', 'media_files',
  'transcripts', 'transcript_versions', 'transcript_segments',
  'ai_suggestions', 'ai_suggestion_evidence', 'proposed_changes',
  'codes', 'code_applications', 'categories', 'category_codes', 'memos',
  'framework_matrix_cells', 'framework_cell_segments',
  'interpretations', 'interpretation_evidence',
  'reports', 'reporting_checklist',
] as const;
export type ExportTable = (typeof EXPORT_TABLES)[number];

const Cell = z.union([z.string(), z.number(), z.null()]);
const Row = z.record(z.string(), Cell);

export const ProjectExport = z.object({
  format: z.literal(EXPORT_FORMAT),
  formatVersion: z.literal(EXPORT_FORMAT_VERSION),
  schemaVersion: z.number().int().positive(),
  exportedAt: z.string(),
  notice: z.string().optional(),
  tables: z.partialRecord(z.enum(EXPORT_TABLES), z.array(Row)),
  audit: z.array(Row).default([]),
  media: z.array(z.object({ id: z.string(), relativePath: z.string().min(1), base64: z.string() })).default([]),
});
export type ProjectExport = z.infer<typeof ProjectExport>;

export const ProjectImportResult = z.object({ projectId: z.string(), title: z.string(), rows: z.number().int(), mediaFiles: z.number().int() });
export type ProjectImportResult = z.infer<typeof ProjectImportResult>;

/** Tablas que también se exportan en CSV (REQ-124). */
export const CSV_TABLES = ['codes', 'matrix', 'interpretations', 'segments'] as const;
export type CsvTable = (typeof CSV_TABLES)[number];

/** CSV con separador coma, comillas dobles y BOM para que las hojas de cálculo lean bien los acentos. */
export function toCsv(header: string[], rows: (string | number | null | undefined)[][]): string {
  const esc = (v: string | number | null | undefined) => {
    if (v === null || v === undefined) return '';
    let s = String(v);
    // Evita que una hoja de cálculo interprete el texto como fórmula.
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\r\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return String.fromCharCode(0xfeff) + [header, ...rows].map((r) => r.map(esc).join(',')).join('\r\n') + '\r\n';
}
