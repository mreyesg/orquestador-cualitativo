import { createHash, randomUUID } from 'node:crypto';
import type { Db } from '../db/index.ts';
import type { StorageAdapter } from '../storage/index.ts';
import { recordAudit } from '../audit.ts';
import { ValidationError } from '../routes/validation.ts';
import { ConflictError, NotFoundError, getProject } from './projects.ts';
import { getGuide, getVersion } from './guide.ts';
import { consentHistory, participantRow } from './participants.ts';
import {
  AUDIO_EXT, MAX_AUDIO_BYTES, canRecord, type MediaUploadInput, formatClock,
  type MarkerDto, type MarkerInput, type MediaDto, type SessionAction, type SessionDto, type SessionInput, type SessionPatch, type SessionSummaryDto,
} from '../../shared/session.ts';
import type { z } from 'zod';

const HUMAN = { actor: 'human' as const, actorLabel: 'investigador/a' };
const SYSTEM = { actor: 'system' as const, actorLabel: 'aplicación' };
const now = () => new Date().toISOString();

interface SessionRow {
  id: string; project_id: string; participant_id: string; guide_version_id: string | null; status: SessionDto['status']; modality: string | null;
  context_notes: string | null; incidents: string | null; summary: string | null; summary_status: SessionDto['summaryStatus'];
  started_at: string | null; ended_at: string | null; created_at: string; elapsed_ms: number; running_since: string | null; covered_items: string;
  pseudonym: string; guide_n: number | null;
}
interface MediaRow {
  id: string; session_id: string | null; origin: MediaDto['origin']; mime_type: string; original_filename: string | null; duration_ms: number | null;
  size_bytes: number | null; synthetic: number; created_at: string; relative_path: string;
}

const SELECT = `SELECT s.*, p.pseudonym, v.version_number AS guide_n FROM sessions s
  JOIN participants p ON p.id = s.participant_id LEFT JOIN instrument_versions v ON v.id = s.guide_version_id`;

const summaryDto = (r: SessionRow): SessionSummaryDto => ({
  id: r.id, participantId: r.participant_id, pseudonym: r.pseudonym, guideVersionId: r.guide_version_id, guideVersionNumber: r.guide_n,
  status: r.status, modality: r.modality, summaryStatus: r.summary_status, startedAt: r.started_at, endedAt: r.ended_at, createdAt: r.created_at,
});

const mediaDto = (m: MediaRow): MediaDto => ({
  id: m.id, sessionId: m.session_id, origin: m.origin, mimeType: m.mime_type, originalFilename: m.original_filename, durationMs: m.duration_ms,
  sizeBytes: m.size_bytes, synthetic: m.synthetic === 1, createdAt: m.created_at,
});

const elapsed = (r: Pick<SessionRow, 'elapsed_ms' | 'running_since'>, at: string) =>
  r.elapsed_ms + (r.running_since ? Math.max(0, Date.parse(at) - Date.parse(r.running_since)) : 0);

function row(db: Db, projectId: string, sessionId: string): SessionRow {
  const r = db.prepare(`${SELECT} WHERE s.id = ? AND s.project_id = ?`).get(sessionId, projectId) as SessionRow | undefined;
  if (!r) throw new NotFoundError('La sesión');
  return r;
}

const touch = (db: Db, projectId: string) => db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(now(), projectId);

export function listSessions(db: Db, projectId: string): SessionSummaryDto[] {
  getProject(db, projectId);
  return (db.prepare(`${SELECT} WHERE s.project_id = ? ORDER BY s.created_at DESC, s.rowid DESC`).all(projectId) as SessionRow[]).map(summaryDto);
}

export function listMedia(db: Db, projectId: string): MediaDto[] {
  getProject(db, projectId);
  return (db.prepare('SELECT * FROM media_files WHERE project_id = ? ORDER BY created_at').all(projectId) as MediaRow[]).map(mediaDto);
}

export function getSession(db: Db, projectId: string, sessionId: string): SessionDto {
  const r = row(db, projectId, sessionId);
  const t = now();
  const markers = (db.prepare('SELECT * FROM session_markers WHERE session_id = ? ORDER BY time_ms, created_at').all(sessionId) as {
    id: string; time_ms: number; kind: MarkerDto['kind']; text: string; guide_item_id: string | null; created_at: string;
  }[]).map((m) => ({ id: m.id, timeMs: m.time_ms, kind: m.kind, text: m.text, guideItemId: m.guide_item_id, createdAt: m.created_at }));
  const media = (db.prepare('SELECT * FROM media_files WHERE session_id = ? ORDER BY created_at').all(sessionId) as MediaRow[]).map(mediaDto);
  const consent = consentHistory(db, r.participant_id)[0] ?? null;
  return {
    ...summaryDto(r), contextNotes: r.context_notes, incidents: r.incidents, summary: r.summary, elapsedMs: elapsed(r, t), serverTime: t,
    coveredItems: JSON.parse(r.covered_items) as string[], markers, media, consent, canRecord: canRecord(consent),
  };
}

export function createSession(db: Db, projectId: string, input: SessionInput): SessionDto {
  const p = participantRow(db, projectId, input.participantId);
  // Sin indicación, se usa la versión vigente de la guía; null significa «sin guía».
  const guideVersionId = input.guideVersionId === undefined ? (getGuide(db, projectId).current?.id ?? null) : input.guideVersionId;
  if (guideVersionId) getVersion(db, projectId, guideVersionId);
  const id = randomUUID();
  db.transaction(() => {
    db.prepare('INSERT INTO sessions (id, project_id, participant_id, guide_version_id, modality, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, projectId, p.id, guideVersionId, input.modality?.trim() || null, now());
    recordAudit(db, { projectId, ...HUMAN, action: 'session.created', entityType: 'session', entityId: id, details: { pseudonym: p.pseudonym } });
    touch(db, projectId);
  })();
  return getSession(db, projectId, id);
}

const TRANSITIONS: Record<SessionAction, { from: SessionDto['status'][]; to: SessionDto['status'] }> = {
  start: { from: ['planned'], to: 'in_progress' },
  pause: { from: ['in_progress'], to: 'paused' },
  resume: { from: ['paused'], to: 'in_progress' },
};

export function sessionAction(db: Db, projectId: string, sessionId: string, action: SessionAction): SessionDto {
  const r = row(db, projectId, sessionId);
  const tr = TRANSITIONS[action];
  if (!tr.from.includes(r.status)) throw new ConflictError(`No se puede ${action === 'start' ? 'iniciar' : action === 'pause' ? 'pausar' : 'reanudar'} una sesión en estado «${r.status}»`);
  const t = now();
  db.transaction(() => {
    if (action === 'pause') {
      db.prepare('UPDATE sessions SET status = ?, elapsed_ms = ?, running_since = NULL WHERE id = ?').run(tr.to, elapsed(r, t), sessionId);
    } else {
      db.prepare('UPDATE sessions SET status = ?, running_since = ?, started_at = COALESCE(started_at, ?) WHERE id = ?').run(tr.to, t, t, sessionId);
    }
    recordAudit(db, { projectId, ...HUMAN, action: `session.${action === 'start' ? 'started' : action === 'pause' ? 'paused' : 'resumed'}`, entityType: 'session', entityId: sessionId, details: { pseudonym: r.pseudonym, elapsedMs: elapsed(r, t) } });
    touch(db, projectId);
  })();
  return getSession(db, projectId, sessionId);
}

export function updateSession(db: Db, projectId: string, sessionId: string, patch: SessionPatch): SessionDto {
  const r = row(db, projectId, sessionId);
  const next = {
    context_notes: patch.contextNotes !== undefined ? patch.contextNotes.trim() || null : r.context_notes,
    incidents: patch.incidents !== undefined ? patch.incidents.trim() || null : r.incidents,
    covered_items: patch.coveredItems !== undefined ? JSON.stringify([...new Set(patch.coveredItems)]) : r.covered_items,
  };
  if (patch.coveredItems?.length) {
    if (!r.guide_version_id) throw new ValidationError(['coveredItems: la sesión no tiene guía asociada']);
    const ids = new Set(getVersion(db, projectId, r.guide_version_id).items.map((i) => i.id));
    if (patch.coveredItems.some((i) => !ids.has(i))) throw new ValidationError(['coveredItems: hay preguntas que no son de la guía de esta sesión']);
  }
  const changed = (Object.keys(next) as (keyof typeof next)[]).filter((k) => next[k] !== r[k]);
  if (changed.length === 0) return getSession(db, projectId, sessionId);
  db.transaction(() => {
    db.prepare('UPDATE sessions SET context_notes = ?, incidents = ?, covered_items = ? WHERE id = ?').run(next.context_notes, next.incidents, next.covered_items, sessionId);
    recordAudit(db, { projectId, ...HUMAN, action: 'session.updated', entityType: 'session', entityId: sessionId, details: { pseudonym: r.pseudonym, changed } });
    touch(db, projectId);
  })();
  return getSession(db, projectId, sessionId);
}

export function addMarker(db: Db, projectId: string, sessionId: string, input: MarkerInput): SessionDto {
  const r = row(db, projectId, sessionId);
  if (r.status !== 'in_progress' && r.status !== 'paused') throw new ConflictError('Solo se añaden marcas y notas a una sesión iniciada y no cerrada');
  if (input.guideItemId) {
    const ok = r.guide_version_id && getVersion(db, projectId, r.guide_version_id).items.some((i) => i.id === input.guideItemId);
    if (!ok) throw new ValidationError(['guideItemId: no es una pregunta de la guía de esta sesión']);
  }
  const id = randomUUID();
  db.transaction(() => {
    db.prepare('INSERT INTO session_markers (id, session_id, time_ms, kind, text, guide_item_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(id, sessionId, input.timeMs, input.kind, input.text, input.guideItemId ?? null, now());
    recordAudit(db, { projectId, ...HUMAN, action: 'session.marker_added', entityType: 'session', entityId: sessionId, details: { pseudonym: r.pseudonym, kind: input.kind, timeMs: input.timeMs } });
    touch(db, projectId);
  })();
  return getSession(db, projectId, sessionId);
}

/** Borrador del resumen a partir de lo registrado. No es IA ni interpreta: solo reúne datos para que la persona lo revise. */
function draftSummary(s: SessionDto, guideItems: { id: string; text: string }[]): string {
  const by = (k: MarkerDto['kind']) => s.markers.filter((m) => m.kind === k);
  const list = (ms: MarkerDto[]) => ms.map((m) => `  - [${formatClock(m.timeMs)}] ${m.text}`).join('\n');
  const lines = [
    'Borrador generado por la aplicación a partir del registro de la sesión. Pendiente de revisión: complétalo y corrígelo antes de confirmarlo.',
    `Participante: ${s.pseudonym}.`,
    `Tiempo registrado: ${formatClock(s.elapsedMs)}.`,
  ];
  if (guideItems.length) {
    const covered = guideItems.filter((i) => s.coveredItems.includes(i.id));
    const missing = guideItems.filter((i) => !s.coveredItems.includes(i.id));
    lines.push(`Preguntas de la guía marcadas como abordadas: ${covered.length} de ${guideItems.length}.`);
    if (missing.length) lines.push(`Sin marcar como abordadas:\n${missing.map((i) => `  - ${i.text}`).join('\n')}`);
  }
  if (by('question_asked').length) lines.push(`Preguntas adicionales formuladas:\n${list(by('question_asked'))}`);
  if (by('note').length) lines.push(`Notas:\n${list(by('note'))}`);
  if (by('incident').length) lines.push(`Incidencias durante la sesión:\n${list(by('incident'))}`);
  if (by('marker').length) lines.push(`Marcas temporales: ${by('marker').map((m) => formatClock(m.timeMs)).join(', ')}.`);
  if (s.contextNotes) lines.push(`Contexto: ${s.contextNotes}`);
  if (s.incidents) lines.push(`Incidencias registradas: ${s.incidents}`);
  lines.push(s.media.length ? `Audio: ${s.media.length} ${s.media.length === 1 ? 'archivo' : 'archivos'} vinculado${s.media.length === 1 ? '' : 's'} a la sesión.` : 'Audio: ninguno.');
  return lines.join('\n');
}

export function closeSession(db: Db, projectId: string, sessionId: string): SessionDto {
  const r = row(db, projectId, sessionId);
  if (r.status !== 'in_progress' && r.status !== 'paused') throw new ConflictError('Solo se cierra una sesión iniciada y no cerrada');
  const t = now();
  db.transaction(() => {
    db.prepare("UPDATE sessions SET status = 'closed', elapsed_ms = ?, running_since = NULL, ended_at = ? WHERE id = ?").run(elapsed(r, t), t, sessionId);
    const s = getSession(db, projectId, sessionId);
    const items = r.guide_version_id ? getVersion(db, projectId, r.guide_version_id).items : [];
    db.prepare("UPDATE sessions SET summary = ?, summary_status = 'pending' WHERE id = ?").run(draftSummary(s, items), sessionId);
    recordAudit(db, { projectId, ...HUMAN, action: 'session.closed', entityType: 'session', entityId: sessionId, details: { pseudonym: r.pseudonym, elapsedMs: s.elapsedMs } });
    recordAudit(db, { projectId, ...SYSTEM, action: 'session.summary_drafted', entityType: 'session', entityId: sessionId, details: { pseudonym: r.pseudonym } });
    touch(db, projectId);
  })();
  return getSession(db, projectId, sessionId);
}

export function confirmSummary(db: Db, projectId: string, sessionId: string, summary: string): SessionDto {
  const r = row(db, projectId, sessionId);
  if (r.status !== 'closed') throw new ConflictError('El resumen se confirma después de cerrar la sesión');
  db.transaction(() => {
    db.prepare("UPDATE sessions SET summary = ?, summary_status = 'confirmed' WHERE id = ?").run(summary, sessionId);
    recordAudit(db, { projectId, ...HUMAN, action: 'session.summary_confirmed', entityType: 'session', entityId: sessionId, details: { pseudonym: r.pseudonym, edited: summary !== r.summary } });
    touch(db, projectId);
  })();
  return getSession(db, projectId, sessionId);
}

/**
 * Guarda audio grabado o importado en data/projects/<projectId>/media/ (REQ-132).
 * Sin consentimiento confirmado y permiso de grabación concedido, se rechaza (REQ-090).
 */
export async function addMedia(db: Db, storage: StorageAdapter, projectId: string, sessionId: string, input: z.output<typeof MediaUploadInput>): Promise<SessionDto> {
  const r = row(db, projectId, sessionId);
  const consent = consentHistory(db, r.participant_id)[0] ?? null;
  if (!canRecord(consent)) throw new ConflictError('Sin consentimiento confirmado y permiso de grabación concedido no se puede guardar audio de esta sesión');
  if (r.status === 'closed' && input.origin === 'recorded') throw new ConflictError('La sesión está cerrada: no se puede añadir una grabación nueva');
  if (r.status === 'planned' && input.origin === 'recorded') throw new ConflictError('Inicia la sesión antes de grabar');
  const data = Buffer.from(input.dataBase64, 'base64');
  if (data.length === 0) throw new ValidationError(['dataBase64: el archivo está vacío']);
  if (data.length > MAX_AUDIO_BYTES) throw new ValidationError([`dataBase64: el audio supera ${MAX_AUDIO_BYTES / 1024 / 1024} MB`]);
  const id = randomUUID();
  const relPath = `media/${id}.${AUDIO_EXT[input.mimeType]}`;
  await storage.write(projectId, relPath, data);
  try {
    db.transaction(() => {
      db.prepare(
        `INSERT INTO media_files (id, project_id, session_id, relative_path, mime_type, duration_ms, sha256, synthetic, origin, original_filename, size_bytes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
      ).run(id, projectId, sessionId, relPath, input.mimeType, input.durationMs ?? null, createHash('sha256').update(data).digest('hex'), input.origin, input.filename ?? null, data.length, now());
      recordAudit(db, {
        projectId, ...HUMAN, action: input.origin === 'recorded' ? 'media.recorded' : 'media.imported', entityType: 'media_file', entityId: id,
        details: { pseudonym: r.pseudonym, sessionId, sizeBytes: data.length, filename: input.filename ?? null },
      });
      touch(db, projectId);
    })();
  } catch (e) {
    await storage.remove(projectId, relPath);
    throw e;
  }
  return getSession(db, projectId, sessionId);
}

export function mediaFile(db: Db, projectId: string, mediaId: string): { relativePath: string; mimeType: string } {
  const m = db.prepare('SELECT relative_path, mime_type FROM media_files WHERE id = ? AND project_id = ?').get(mediaId, projectId) as { relative_path: string; mime_type: string } | undefined;
  if (!m) throw new NotFoundError('El archivo de audio');
  return { relativePath: m.relative_path, mimeType: m.mime_type };
}
