import { randomUUID } from 'node:crypto';
import type { Db } from './db/index.ts';
import type { AuditActor } from '../shared/dossier.ts';
import type { AuditEventDto } from '../shared/api.ts';

export interface AuditInput {
  projectId: string | null;
  actor: AuditActor;
  actorLabel?: string | null;
  action: string;
  entityType?: string | null;
  entityId?: string | null;
  details?: Record<string, unknown>;
}

/** Registra una entrada en la bitácora (solo anexado). Toda acción relevante pasa por aquí. */
export function recordAudit(db: Db, e: AuditInput): string {
  const id = randomUUID();
  db.prepare(
    `INSERT INTO audit_events (id, project_id, occurred_at, actor, actor_label, action, entity_type, entity_id, details)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(id, e.projectId, new Date().toISOString(), e.actor, e.actorLabel ?? null, e.action, e.entityType ?? null, e.entityId ?? null, JSON.stringify(e.details ?? {}));
  return id;
}

interface AuditRow {
  id: string; project_id: string | null; occurred_at: string; actor: AuditActor; actor_label: string | null;
  action: string; entity_type: string | null; entity_id: string | null; details: string;
}

export function listAudit(db: Db, projectId: string): AuditEventDto[] {
  const rows = db
    .prepare('SELECT * FROM audit_events WHERE project_id = ? ORDER BY occurred_at DESC, rowid DESC')
    .all(projectId) as AuditRow[];
  return rows.map((r) => ({
    id: r.id,
    projectId: r.project_id,
    occurredAt: r.occurred_at,
    actor: r.actor,
    actorLabel: r.actor_label,
    action: r.action,
    entityType: r.entity_type,
    entityId: r.entity_id,
    details: JSON.parse(r.details) as Record<string, unknown>,
  }));
}
