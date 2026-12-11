import { randomUUID } from 'node:crypto';
import type { Db } from '../db/index.ts';
import { recordAudit } from '../audit.ts';
import { ValidationError } from '../routes/validation.ts';
import { ConflictError, NotFoundError, getProject } from './projects.ts';
import { looksLikeFullName, type ConsentDto, type ConsentInput, type ParticipantDto, type ParticipantInput } from '../../shared/session.ts';

const HUMAN = { actor: 'human' as const, actorLabel: 'investigador/a' };
const now = () => new Date().toISOString();

interface ParticipantRow { id: string; pseudonym: string; notes: string | null; created_at: string }
interface ConsentRow {
  id: string; consent_status: ConsentDto['consentStatus']; recording_permission: ConsentDto['recordingPermission'];
  consent_version_id: string | null; version_number: number | null; notes: string | null; recorded_at: string;
}

const consentDto = (r: ConsentRow): ConsentDto => ({
  id: r.id, consentStatus: r.consent_status, recordingPermission: r.recording_permission, consentVersionId: r.consent_version_id,
  consentVersionNumber: r.version_number, notes: r.notes, recordedAt: r.recorded_at,
});

/** Historial de consentimiento, del más reciente al más antiguo. El primero es el vigente. */
export function consentHistory(db: Db, participantId: string): ConsentDto[] {
  return (db.prepare(
    `SELECT c.*, v.version_number FROM consent_records c LEFT JOIN instrument_versions v ON v.id = c.consent_version_id
     WHERE c.participant_id = ? ORDER BY c.recorded_at DESC, c.rowid DESC`,
  ).all(participantId) as ConsentRow[]).map(consentDto);
}

function toDto(db: Db, r: ParticipantRow): ParticipantDto {
  const history = consentHistory(db, r.id);
  const sessionCount = (db.prepare('SELECT COUNT(*) AS n FROM sessions WHERE participant_id = ?').get(r.id) as { n: number }).n;
  return { id: r.id, pseudonym: r.pseudonym, notes: r.notes, createdAt: r.created_at, consent: history[0] ?? null, consentHistory: history, sessionCount };
}

export function participantRow(db: Db, projectId: string, participantId: string): ParticipantRow {
  const r = db.prepare('SELECT id, pseudonym, notes, created_at FROM participants WHERE id = ? AND project_id = ?').get(participantId, projectId) as ParticipantRow | undefined;
  if (!r) throw new NotFoundError('El participante');
  return r;
}

export function listParticipants(db: Db, projectId: string): ParticipantDto[] {
  getProject(db, projectId);
  return (db.prepare('SELECT id, pseudonym, notes, created_at FROM participants WHERE project_id = ? ORDER BY created_at, rowid').all(projectId) as ParticipantRow[]).map((r) => toDto(db, r));
}

export function getParticipant(db: Db, projectId: string, participantId: string): ParticipantDto {
  return toDto(db, participantRow(db, projectId, participantId));
}

const isDemo = (db: Db, projectId: string) => (db.prepare('SELECT is_demo FROM projects WHERE id = ?').get(projectId) as { is_demo: number }).is_demo === 1;

/**
 * REQ-091. Un seudónimo con forma de nombre completo se rechaza en el proyecto de demostración;
 * en los demás proyectos se pide confirmación explícita de que es un seudónimo.
 */
export function createParticipant(db: Db, projectId: string, input: ParticipantInput): ParticipantDto {
  getProject(db, projectId);
  if (looksLikeFullName(input.pseudonym)) {
    if (isDemo(db, projectId)) throw new ValidationError(['pseudonym: el proyecto de demostración solo admite seudónimos; esta entrada tiene forma de nombre completo']);
    if (!input.confirmPseudonym) throw new ValidationError(['pseudonym: tiene forma de nombre completo; confirma que es un seudónimo']);
  }
  const dup = db.prepare('SELECT 1 FROM participants WHERE project_id = ? AND lower(pseudonym) = lower(?)').get(projectId, input.pseudonym);
  if (dup) throw new ConflictError(`Ya existe un participante con el seudónimo «${input.pseudonym}»`);
  const id = randomUUID();
  db.transaction(() => {
    db.prepare('INSERT INTO participants (id, project_id, pseudonym, notes, created_at) VALUES (?, ?, ?, ?, ?)').run(id, projectId, input.pseudonym, input.notes?.trim() || null, now());
    recordAudit(db, { projectId, ...HUMAN, action: 'participant.created', entityType: 'participant', entityId: id, details: { pseudonym: input.pseudonym } });
    db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(now(), projectId);
  })();
  return getParticipant(db, projectId, id);
}

/** Registra el estado de consentimiento y permiso de grabación. Nunca modifica registros anteriores. */
export function recordConsent(db: Db, projectId: string, participantId: string, input: ConsentInput): ParticipantDto {
  const p = participantRow(db, projectId, participantId);
  if (input.consentVersionId) {
    const ok = db.prepare(
      `SELECT 1 FROM instrument_versions v JOIN instruments i ON i.id = v.instrument_id WHERE v.id = ? AND i.project_id = ? AND i.kind = 'consent_template'`,
    ).get(input.consentVersionId, projectId);
    if (!ok) throw new ValidationError(['consentVersionId: no es una versión de la plantilla de consentimiento de este proyecto']);
  }
  const id = randomUUID();
  db.transaction(() => {
    db.prepare(
      'INSERT INTO consent_records (id, participant_id, consent_status, recording_permission, consent_version_id, notes, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    ).run(id, participantId, input.consentStatus, input.recordingPermission, input.consentVersionId ?? null, input.notes?.trim() || null, now());
    recordAudit(db, {
      projectId, ...HUMAN, action: 'consent.recorded', entityType: 'participant', entityId: participantId,
      details: { pseudonym: p.pseudonym, consentStatus: input.consentStatus, recordingPermission: input.recordingPermission },
    });
    db.prepare('UPDATE projects SET updated_at = ? WHERE id = ?').run(now(), projectId);
  })();
  return getParticipant(db, projectId, participantId);
}
