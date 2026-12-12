import { randomUUID } from 'node:crypto';
import type { Db } from '../db/index.ts';
import { schemaVersion } from '../db/index.ts';
import type { StorageAdapter } from '../storage/index.ts';
import { recordAudit } from '../audit.ts';
import { ValidationError } from '../routes/validation.ts';
import { getProject } from './projects.ts';
import {
  EXPORT_FORMAT, EXPORT_FORMAT_VERSION, EXPORT_TABLES, ProjectExport, type ExportTable, type ProjectImportResult,
} from '../../shared/exchange.ts';

const VERSIONS = 'SELECT v.id FROM instrument_versions v JOIN instruments i ON i.id = v.instrument_id WHERE i.project_id = ?';
const TVERSIONS = 'SELECT v.id FROM transcript_versions v JOIN transcripts t ON t.id = v.transcript_id WHERE t.project_id = ?';

/** Cómo se seleccionan las filas de un proyecto en cada tabla. Todas reciben el id del proyecto como único parámetro. */
const SELECT: Record<ExportTable, string> = {
  projects: 'SELECT * FROM projects WHERE id = ?',
  dossier_fields: 'SELECT * FROM dossier_fields WHERE project_id = ? ORDER BY field_key',
  research_questions: 'SELECT * FROM research_questions WHERE project_id = ? ORDER BY position',
  objectives: 'SELECT * FROM objectives WHERE project_id = ? ORDER BY position',
  instruments: 'SELECT * FROM instruments WHERE project_id = ? ORDER BY created_at',
  instrument_versions: 'SELECT v.* FROM instrument_versions v JOIN instruments i ON i.id = v.instrument_id WHERE i.project_id = ? ORDER BY v.instrument_id, v.version_number',
  guide_items: `SELECT * FROM guide_items WHERE instrument_version_id IN (${VERSIONS}) ORDER BY instrument_version_id, position`,
  pertinence_assessments: 'SELECT * FROM pertinence_assessments WHERE project_id = ? ORDER BY created_at',
  guide_reviews: 'SELECT * FROM guide_reviews WHERE project_id = ? ORDER BY created_at',
  participants: 'SELECT * FROM participants WHERE project_id = ? ORDER BY created_at',
  consent_records: 'SELECT c.* FROM consent_records c JOIN participants p ON p.id = c.participant_id WHERE p.project_id = ? ORDER BY c.recorded_at',
  pilot_records: 'SELECT * FROM pilot_records WHERE project_id = ? ORDER BY created_at',
  sessions: 'SELECT * FROM sessions WHERE project_id = ? ORDER BY created_at',
  session_markers: 'SELECT m.* FROM session_markers m JOIN sessions s ON s.id = m.session_id WHERE s.project_id = ? ORDER BY m.session_id, m.time_ms',
  media_files: 'SELECT * FROM media_files WHERE project_id = ? ORDER BY created_at',
  transcripts: 'SELECT * FROM transcripts WHERE project_id = ? ORDER BY created_at',
  transcript_versions: 'SELECT v.* FROM transcript_versions v JOIN transcripts t ON t.id = v.transcript_id WHERE t.project_id = ? ORDER BY v.transcript_id, v.version_number',
  transcript_segments: `SELECT * FROM transcript_segments WHERE transcript_version_id IN (${TVERSIONS}) ORDER BY transcript_version_id, position`,
  ai_suggestions: 'SELECT * FROM ai_suggestions WHERE project_id = ? ORDER BY created_at',
  ai_suggestion_evidence: 'SELECT e.* FROM ai_suggestion_evidence e JOIN ai_suggestions s ON s.id = e.suggestion_id WHERE s.project_id = ?',
  proposed_changes: `SELECT * FROM proposed_changes WHERE base_version_id IN (${VERSIONS}) ORDER BY created_at, position`,
  codes: 'SELECT * FROM codes WHERE project_id = ? ORDER BY created_at',
  code_applications: 'SELECT a.* FROM code_applications a JOIN codes c ON c.id = a.code_id WHERE c.project_id = ? ORDER BY a.created_at',
  categories: 'SELECT * FROM categories WHERE project_id = ? ORDER BY created_at',
  category_codes: 'SELECT cc.* FROM category_codes cc JOIN categories c ON c.id = cc.category_id WHERE c.project_id = ?',
  memos: 'SELECT * FROM memos WHERE project_id = ? ORDER BY created_at',
  framework_matrix_cells: 'SELECT * FROM framework_matrix_cells WHERE project_id = ? ORDER BY updated_at',
  framework_cell_segments: 'SELECT s.* FROM framework_cell_segments s JOIN framework_matrix_cells c ON c.id = s.cell_id WHERE c.project_id = ?',
  interpretations: 'SELECT * FROM interpretations WHERE project_id = ? ORDER BY created_at',
  interpretation_evidence: 'SELECT e.* FROM interpretation_evidence e JOIN interpretations i ON i.id = e.interpretation_id WHERE i.project_id = ?',
  reports: 'SELECT * FROM reports WHERE project_id = ? ORDER BY version_number',
  reporting_checklist: 'SELECT * FROM reporting_checklist WHERE project_id = ? ORDER BY guideline, item_key',
};

type Row = Record<string, string | number | null>;

/** Exporta el proyecto completo: tablas, bitácora y audio (REQ-123, REQ-124). */
export async function exportProject(db: Db, storage: StorageAdapter, projectId: string): Promise<ProjectExport> {
  getProject(db, projectId);
  const tables: Partial<Record<ExportTable, Row[]>> = {};
  for (const t of EXPORT_TABLES) {
    const sql = SELECT[t];
    const params = Array.from({ length: (sql.match(/\?/g) ?? []).length }, () => projectId);
    tables[t] = db.prepare(sql).all(...params) as Row[];
  }
  const audit = db.prepare('SELECT * FROM audit_events WHERE project_id = ? ORDER BY occurred_at, rowid').all(projectId) as Row[];
  const media: ProjectExport['media'] = [];
  for (const m of tables.media_files ?? []) {
    try {
      const buf = await storage.read(projectId, String(m.relative_path));
      media.push({ id: String(m.id), relativePath: String(m.relative_path), base64: buf.toString('base64') });
    } catch {
      // Si el archivo ya no está en disco, la fila se exporta igual y la importación la conserva sin audio.
    }
  }
  recordAudit(db, { projectId, actor: 'human', action: 'project.exported', entityType: 'project', entityId: projectId, details: { format: 'json', mediaFiles: media.length } });
  return {
    format: EXPORT_FORMAT,
    formatVersion: EXPORT_FORMAT_VERSION,
    schemaVersion: schemaVersion(db),
    exportedAt: new Date().toISOString(),
    notice: 'Prototipo no autorizado para datos reales. Exportación de datos sintéticos.',
    tables,
    audit,
    media,
  };
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

interface ColumnInfo { names: Set<string>; fks: Set<string> }

function columns(db: Db, table: string): ColumnInfo {
  const names = new Set((db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).map((c) => c.name));
  const fks = new Set((db.prepare(`PRAGMA foreign_key_list(${table})`).all() as { from: string }[]).map((f) => f.from));
  return { names, fks };
}

/**
 * Reconstruye un proyecto desde una exportación JSON. Crea identificadores nuevos para todo, de modo que
 * importar dos veces da dos proyectos independientes. Solo se aceptan tablas y columnas conocidas, y cada
 * referencia debe apuntar a una fila del propio archivo: un archivo no puede tocar otros proyectos.
 */
export async function importProject(db: Db, storage: StorageAdapter, input: unknown): Promise<ProjectImportResult> {
  const parsed = ProjectExport.safeParse(input);
  if (!parsed.success) throw new ValidationError(['El archivo no es una exportación válida de este prototipo.', ...parsed.error.issues.slice(0, 5).map((i) => `${i.path.join('.') || 'archivo'}: ${i.message}`)]);
  const data = parsed.data;
  const current = schemaVersion(db);
  if (data.schemaVersion > current) throw new ValidationError([`La exportación usa el esquema ${data.schemaVersion}, más nuevo que el de esta instalación (${current}).`]);
  const projects = data.tables.projects ?? [];
  if (projects.length !== 1) throw new ValidationError(['La exportación debe contener exactamente un proyecto.']);

  // Identificadores nuevos para cada fila con id.
  const map = new Map<string, string>();
  for (const t of EXPORT_TABLES) {
    for (const r of data.tables[t] ?? []) {
      if (typeof r.id === 'string') {
        if (map.has(r.id.toLowerCase())) throw new ValidationError([`Identificador repetido en la exportación: ${r.id}`]);
        map.set(r.id.toLowerCase(), randomUUID());
      }
    }
  }
  const remapValue = (v: string | number | null) => (typeof v === 'string' ? v.replace(UUID, (m) => map.get(m.toLowerCase()) ?? m) : v);
  const newIds = new Set(map.values());
  const newProjectId = map.get(String(projects[0]!.id).toLowerCase())!;

  const prepared: { table: ExportTable; cols: string[]; values: (string | number | null)[] }[] = [];
  for (const t of EXPORT_TABLES) {
    const info = columns(db, t);
    for (const r of data.tables[t] ?? []) {
      const cols = Object.keys(r);
      const unknown = cols.filter((c) => !info.names.has(c));
      if (unknown.length) throw new ValidationError([`Columnas desconocidas en ${t}: ${unknown.join(', ')}`]);
      const row: Row = {};
      for (const c of cols) row[c] = remapValue(r[c]!);
      if (t === 'projects') row.is_demo = 0;
      if ('project_id' in row && row.project_id !== newProjectId) throw new ValidationError([`Una fila de ${t} pertenece a otro proyecto.`]);
      for (const fk of info.fks) {
        const v = row[fk];
        if (v !== null && v !== undefined && !newIds.has(String(v))) throw new ValidationError([`La referencia ${t}.${fk} apunta fuera de la exportación.`]);
      }
      if (t === 'memos' && row.target_id !== null && row.target_id !== undefined && !newIds.has(String(row.target_id))) {
        throw new ValidationError(['Un memo apunta a un elemento que no está en la exportación.']);
      }
      prepared.push({ table: t, cols, values: cols.map((c) => row[c] ?? null) });
    }
  }

  const auditCols = columns(db, 'audit_events');
  const auditRows = data.audit.map((r) => {
    const cols = Object.keys(r).filter((c) => c !== 'id');
    const unknown = cols.filter((c) => !auditCols.names.has(c));
    if (unknown.length) throw new ValidationError([`Columnas desconocidas en la bitácora: ${unknown.join(', ')}`]);
    const row: Row = {};
    for (const c of cols) row[c] = remapValue(r[c]!);
    row.project_id = newProjectId;
    return row;
  });

  // Audio: se valida la ruta antes de escribir nada (REQ-132).
  const mediaRows = new Map((data.tables.media_files ?? []).map((m) => [String(m.id).toLowerCase(), m]));
  const files = data.media.map((m) => {
    const row = mediaRows.get(m.id.toLowerCase());
    if (!row) throw new ValidationError(['Un archivo de audio no corresponde a ninguna fila de media_files.']);
    const relativePath = String(remapValue(m.relativePath));
    storage.absolutePath(newProjectId, relativePath);
    return { relativePath, data: Buffer.from(m.base64, 'base64') };
  });

  db.transaction(() => {
    db.pragma('defer_foreign_keys = ON');
    for (const p of prepared) {
      db.prepare(`INSERT INTO ${p.table} (${p.cols.join(', ')}) VALUES (${p.cols.map(() => '?').join(', ')})`).run(...p.values);
    }
    for (const r of auditRows) {
      const cols = Object.keys(r);
      db.prepare(`INSERT INTO audit_events (id, ${cols.join(', ')}) VALUES (?, ${cols.map(() => '?').join(', ')})`).run(randomUUID(), ...cols.map((c) => r[c] ?? null));
    }
    recordAudit(db, {
      projectId: newProjectId, actor: 'human', action: 'project.imported', entityType: 'project', entityId: newProjectId,
      details: { sourceProjectId: String(projects[0]!.id), schemaVersion: data.schemaVersion, rows: prepared.length, mediaFiles: files.length },
    });
  })();

  try {
    for (const f of files) await storage.write(newProjectId, f.relativePath, f.data);
  } catch (e) {
    await storage.removeProject(newProjectId).catch(() => undefined);
    db.prepare('DELETE FROM projects WHERE id = ?').run(newProjectId);
    throw e;
  }
  return { projectId: newProjectId, title: String(projects[0]!.title), rows: prepared.length, mediaFiles: files.length };
}
