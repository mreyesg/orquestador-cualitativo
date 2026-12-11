import { randomUUID } from 'node:crypto';
import type { Db } from '../db/index.ts';
import { recordAudit } from '../audit.ts';
import { ValidationError } from '../routes/validation.ts';
import { ConflictError, NotFoundError, getProject } from './projects.ts';
import { participantRow } from './participants.ts';
import {
  formatFromFilename, parseTranscript,
  type CorrectionInput, type SegmentDto, type TranscriptDto, type TranscriptFormat, type TranscriptOrigin, type TranscriptSegment,
  type TranscriptSummaryDto, type TranscriptVersionMeta,
} from '../../shared/transcript.ts';

const HUMAN = { actor: 'human' as const, actorLabel: 'investigador/a' };
const now = () => new Date().toISOString();

interface TranscriptRow { id: string; project_id: string; participant_id: string | null; session_id: string | null; media_file_id: string | null; created_at: string; pseudonym: string | null }
interface VersionRow {
  id: string; version_number: number; origin: TranscriptOrigin; parent_version_id: string | null; source_format: TranscriptFormat | null;
  change_reason: string | null; created_at: string; segment_count: number;
}

const SELECT = 'SELECT t.*, p.pseudonym FROM transcripts t LEFT JOIN participants p ON p.id = t.participant_id';
const VERSIONS = `SELECT v.*, (SELECT COUNT(*) FROM transcript_segments s WHERE s.transcript_version_id = v.id) AS segment_count
  FROM transcript_versions v WHERE v.transcript_id = ? ORDER BY v.version_number DESC`;

const metaDto = (v: VersionRow): TranscriptVersionMeta => ({
  id: v.id, versionNumber: v.version_number, origin: v.origin, parentVersionId: v.parent_version_id, sourceFormat: v.source_format,
  changeReason: v.change_reason, createdAt: v.created_at, segmentCount: v.segment_count,
});

function row(db: Db, projectId: string, transcriptId: string): TranscriptRow {
  const r = db.prepare(`${SELECT} WHERE t.id = ? AND t.project_id = ?`).get(transcriptId, projectId) as TranscriptRow | undefined;
  if (!r) throw new NotFoundError('La transcripción');
  return r;
}

const versionsOf = (db: Db, transcriptId: string) => (db.prepare(VERSIONS).all(transcriptId) as VersionRow[]).map(metaDto);

function summary(db: Db, r: TranscriptRow): TranscriptSummaryDto {
  const versions = versionsOf(db, r.id);
  return {
    id: r.id, participantId: r.participant_id, pseudonym: r.pseudonym, sessionId: r.session_id, mediaFileId: r.media_file_id,
    latest: versions[0]!, versionCount: versions.length, createdAt: r.created_at,
  };
}

export function listTranscripts(db: Db, projectId: string): TranscriptSummaryDto[] {
  getProject(db, projectId);
  return (db.prepare(`${SELECT} WHERE t.project_id = ? ORDER BY t.created_at DESC, t.rowid DESC`).all(projectId) as TranscriptRow[]).map((r) => summary(db, r));
}

/** Devuelve la transcripción con los segmentos de la versión pedida (por defecto, la última). */
export function getTranscript(db: Db, projectId: string, transcriptId: string, versionId?: string, warnings: string[] = []): TranscriptDto {
  const r = row(db, projectId, transcriptId);
  const versions = versionsOf(db, transcriptId);
  const version = versionId ? versions.find((v) => v.id === versionId) : versions[0];
  if (!version) throw new NotFoundError('La versión de la transcripción');
  const segments = (db.prepare('SELECT id, position, start_ms, end_ms, speaker, text FROM transcript_segments WHERE transcript_version_id = ? ORDER BY position').all(version.id) as {
    id: string; position: number; start_ms: number | null; end_ms: number | null; speaker: string | null; text: string;
  }[]).map((s): SegmentDto => ({ id: s.id, position: s.position, startMs: s.start_ms, endMs: s.end_ms, speaker: s.speaker, text: s.text }));
  return { ...summary(db, r), versions, version, segments, warnings };
}

export interface Links { sessionId?: string | null | undefined; participantId?: string | null | undefined; mediaFileId?: string | null | undefined }

/** Valida que sesión, participante y audio sean del proyecto y coherentes entre sí; completa lo que se deduce. */
function resolveLinks(db: Db, projectId: string, links: Links): { sessionId: string | null; participantId: string | null; mediaFileId: string | null } {
  let { sessionId = null, participantId = null } = links;
  const mediaFileId = links.mediaFileId ?? null;
  if (mediaFileId) {
    const m = db.prepare('SELECT session_id FROM media_files WHERE id = ? AND project_id = ?').get(mediaFileId, projectId) as { session_id: string | null } | undefined;
    if (!m) throw new ValidationError(['mediaFileId: el audio no pertenece al proyecto']);
    if (sessionId && m.session_id && m.session_id !== sessionId) throw new ValidationError(['mediaFileId: el audio es de otra sesión']);
    sessionId ??= m.session_id;
  }
  if (sessionId) {
    const s = db.prepare('SELECT participant_id FROM sessions WHERE id = ? AND project_id = ?').get(sessionId, projectId) as { participant_id: string } | undefined;
    if (!s) throw new ValidationError(['sessionId: la sesión no pertenece al proyecto']);
    if (participantId && participantId !== s.participant_id) throw new ValidationError(['participantId: no coincide con el participante de la sesión']);
    participantId = s.participant_id;
  }
  if (participantId) participantRow(db, projectId, participantId);
  return { sessionId, participantId, mediaFileId };
}

function insertVersion(db: Db, transcriptId: string, v: { origin: TranscriptOrigin; parentVersionId: string | null; sourceFormat: TranscriptFormat | null; changeReason: string | null; segments: TranscriptSegment[] }): string {
  const n = (db.prepare('SELECT COALESCE(MAX(version_number), 0) + 1 AS n FROM transcript_versions WHERE transcript_id = ?').get(transcriptId) as { n: number }).n;
  const id = randomUUID();
  db.prepare(
    'INSERT INTO transcript_versions (id, transcript_id, version_number, origin, parent_version_id, source_format, change_reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
  ).run(id, transcriptId, n, v.origin, v.parentVersionId, v.sourceFormat, v.changeReason, now());
  const ins = db.prepare('INSERT INTO transcript_segments (id, transcript_version_id, position, start_ms, end_ms, speaker, text) VALUES (?, ?, ?, ?, ?, ?, ?)');
  v.segments.forEach((s, i) => ins.run(randomUUID(), id, i + 1, s.startMs, s.endMs, s.speaker || null, s.text));
  return id;
}

function create(
  db: Db, projectId: string, links: Links,
  v: { origin: TranscriptOrigin; sourceFormat: TranscriptFormat | null; segments: TranscriptSegment[]; action: string; details: Record<string, unknown> },
): string {
  getProject(db, projectId);
  if (v.segments.length === 0) throw new ValidationError(['text: no se encontró ningún segmento con texto']);
  const l = resolveLinks(db, projectId, links);
  const id = randomUUID();
  db.transaction(() => {
    db.prepare('INSERT INTO transcripts (id, project_id, participant_id, session_id, media_file_id, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, projectId, l.participantId, l.sessionId, l.mediaFileId, now());
    insertVersion(db, id, { origin: v.origin, parentVersionId: null, sourceFormat: v.sourceFormat, changeReason: null, segments: v.segments });
    recordAudit(db, { projectId, ...HUMAN, action: v.action, entityType: 'transcript', entityId: id, details: { ...v.details, segments: v.segments.length } });
    db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(now(), projectId);
  })();
  return id;
}

/** Transcripción manual (proveedor `manual`): el texto sigue el formato de texto plano. */
export function createManualTranscript(db: Db, projectId: string, input: Links & { text: string }): TranscriptDto {
  const { segments } = parseTranscript(input.text, 'txt');
  const id = create(db, projectId, input, { origin: 'manual', sourceFormat: null, segments, action: 'transcript.created', details: { provider: 'manual' } });
  return getTranscript(db, projectId, id);
}

/** REQ-094: importa .txt, .md, .vtt o .srt conservando marcas temporales y hablantes. */
export function importTranscript(db: Db, projectId: string, input: Links & { filename: string; text: string }): TranscriptDto {
  const format = formatFromFilename(input.filename);
  const { segments, warnings } = parseTranscript(input.text, format);
  const id = create(db, projectId, input, { origin: 'imported', sourceFormat: format, segments, action: 'transcript.imported', details: { filename: input.filename, format } });
  return getTranscript(db, projectId, id, undefined, warnings);
}

/** Resultado del proveedor local: se guarda como versión de origen `local_whisper`, pendiente de corrección humana. */
export function createLocalTranscript(db: Db, projectId: string, input: Links & { mediaFileId: string }, segments: TranscriptSegment[], engine: string): TranscriptDto {
  const id = create(db, projectId, input, { origin: 'local_whisper', sourceFormat: null, segments, action: 'transcript.transcribed_local', details: { engine } });
  return getTranscript(db, projectId, id);
}

/** REQ-093: una corrección crea una versión nueva; las anteriores se conservan intactas. */
export function correctTranscript(db: Db, projectId: string, transcriptId: string, input: CorrectionInput): TranscriptDto {
  row(db, projectId, transcriptId);
  const latest = versionsOf(db, transcriptId)[0]!;
  if (input.baseVersionId !== latest.id) {
    throw new ConflictError(`La transcripción cambió desde que la abriste (ahora está en la versión ${latest.versionNumber}). Vuelve a cargarla antes de corregir.`);
  }
  const current = getTranscript(db, projectId, transcriptId).segments;
  const same = current.length === input.segments.length && current.every((s, i) => {
    const n = input.segments[i]!;
    return s.text === n.text && (s.speaker ?? null) === (n.speaker || null) && s.startMs === n.startMs && s.endMs === n.endMs;
  });
  if (same) throw new ValidationError(['segments: no hay cambios respecto a la versión actual']);
  let versionId = '';
  db.transaction(() => {
    versionId = insertVersion(db, transcriptId, { origin: 'correction', parentVersionId: latest.id, sourceFormat: null, changeReason: input.changeReason, segments: input.segments });
    recordAudit(db, {
      projectId, ...HUMAN, action: 'transcript.corrected', entityType: 'transcript', entityId: transcriptId,
      details: { fromVersion: latest.versionNumber, toVersion: latest.versionNumber + 1, reason: input.changeReason },
    });
    db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(now(), projectId);
  })();
  return getTranscript(db, projectId, transcriptId, versionId);
}
