import { randomUUID } from 'node:crypto';
import type { Db } from '../db/index.ts';
import { recordAudit } from '../audit.ts';
import { ConflictError, NotFoundError, getProject } from './projects.ts';
import { createVersion, getVersion } from './guide.ts';
import type { GuideItemInput } from '../../shared/guide.ts';
import type { PilotInput, PilotPatch } from '../../shared/protocol.ts';
import type { GuideVersionDto, PilotDto } from '../../shared/api.ts';

const HUMAN = { actor: 'human' as const, actorLabel: 'investigador/a' };
const now = () => new Date().toISOString();

interface Row {
  id: string; project_id: string; guide_version_id: string; label: string; conducted_on: string | null; actual_minutes: number | null;
  observations: string; revision_version_id: string | null; created_at: string; updated_at: string;
  guide_n: number; revision_n: number | null;
}

const SELECT = `SELECT p.*, g.version_number AS guide_n, r.version_number AS revision_n
  FROM pilot_records p JOIN instrument_versions g ON g.id = p.guide_version_id LEFT JOIN instrument_versions r ON r.id = p.revision_version_id`;

const toDto = (r: Row): PilotDto => ({
  id: r.id, label: r.label, conductedOn: r.conducted_on, guideVersionId: r.guide_version_id, guideVersionNumber: r.guide_n,
  actualMinutes: r.actual_minutes, observations: JSON.parse(r.observations) as PilotDto['observations'],
  revisionVersionId: r.revision_version_id, revisionVersionNumber: r.revision_n, createdAt: r.created_at, updatedAt: r.updated_at,
});

const clean = (o: PilotInput['observations']) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v?.trim() ?? '']).filter(([, v]) => v));

function row(db: Db, projectId: string, pilotId: string): Row {
  const r = db.prepare(`${SELECT} WHERE p.id = ? AND p.project_id = ?`).get(pilotId, projectId) as Row | undefined;
  if (!r) throw new NotFoundError('El registro de pilotaje');
  return r;
}

export function listPilots(db: Db, projectId: string): PilotDto[] {
  getProject(db, projectId);
  return (db.prepare(`${SELECT} WHERE p.project_id = ? ORDER BY p.created_at DESC`).all(projectId) as Row[]).map(toDto);
}

export function createPilot(db: Db, projectId: string, input: PilotInput): PilotDto {
  getVersion(db, projectId, input.guideVersionId); // la versión pilotada debe ser de este proyecto
  const id = randomUUID();
  const t = now();
  db.transaction(() => {
    db.prepare(
      `INSERT INTO pilot_records (id, project_id, guide_version_id, label, conducted_on, actual_minutes, observations, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ).run(id, projectId, input.guideVersionId, input.label, input.conductedOn, input.actualMinutes, JSON.stringify(clean(input.observations)), t, t);
    recordAudit(db, { projectId, ...HUMAN, action: 'pilot.recorded', entityType: 'pilot_record', entityId: id, details: { label: input.label, guideVersionId: input.guideVersionId } });
  })();
  return toDto(row(db, projectId, id));
}

export function updatePilot(db: Db, projectId: string, pilotId: string, patch: PilotPatch): PilotDto {
  const before = row(db, projectId, pilotId);
  const obs = patch.observations ? clean(patch.observations) : (JSON.parse(before.observations) as Record<string, string>);
  const next = {
    label: patch.label ?? before.label,
    conducted_on: patch.conductedOn !== undefined ? patch.conductedOn : before.conducted_on,
    actual_minutes: patch.actualMinutes !== undefined ? patch.actualMinutes : before.actual_minutes,
    observations: JSON.stringify(obs),
  };
  const changed = (Object.keys(next) as (keyof typeof next)[]).filter((k) => next[k] !== before[k]);
  if (changed.length === 0) return toDto(before);
  db.transaction(() => {
    db.prepare('UPDATE pilot_records SET label = ?, conducted_on = ?, actual_minutes = ?, observations = ?, updated_at = ? WHERE id = ?')
      .run(next.label, next.conducted_on, next.actual_minutes, next.observations, now(), pilotId);
    recordAudit(db, { projectId, ...HUMAN, action: 'pilot.updated', entityType: 'pilot_record', entityId: pilotId, details: { label: next.label, changed } });
  })();
  return toDto(row(db, projectId, pilotId));
}

/** REQ-082: la revisión resultante del pilotaje crea una versión nueva de la guía; la pilotada queda intacta. */
export function createPilotRevision(db: Db, projectId: string, pilotId: string, input: { items: GuideItemInput[]; changeReason: string }): { pilot: PilotDto; version: GuideVersionDto } {
  const p = row(db, projectId, pilotId);
  if (p.revision_version_id) throw new ConflictError('Este pilotaje ya generó una versión revisada. Para más cambios, edita la guía.');
  let version: GuideVersionDto | undefined;
  db.transaction(() => {
    version = createVersion(db, projectId, { items: input.items, origin: 'pilot_revision', parentVersionId: p.guide_version_id, changeReason: `Pilotaje «${p.label}»: ${input.changeReason}` });
    db.prepare('UPDATE pilot_records SET revision_version_id = ?, updated_at = ? WHERE id = ?').run(version.id, now(), pilotId);
    recordAudit(db, { projectId, ...HUMAN, action: 'pilot.revision_created', entityType: 'pilot_record', entityId: pilotId, details: { label: p.label, baseVersionNumber: p.guide_n, newVersionNumber: version.versionNumber } });
  })();
  return { pilot: toDto(row(db, projectId, pilotId)), version: version! };
}
