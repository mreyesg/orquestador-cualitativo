import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import { migrate, openDatabase, schemaVersion } from '../../src/server/db/index.ts';
import { LATEST_SCHEMA } from '../helpers.ts';

const ENTITY_TABLES = [
  'projects', 'dossier_fields', 'research_questions', 'objectives', 'instruments', 'instrument_versions',
  'guide_items', 'proposed_changes', 'participants', 'consent_records', 'sessions', 'session_markers',
  'media_files', 'transcripts', 'transcript_versions', 'transcript_segments', 'codes', 'code_applications',
  'categories', 'memos', 'framework_matrix_cells', 'interpretations', 'ai_suggestions', 'audit_events', 'reports',
];
const now = () => new Date().toISOString();

function newProject(db: ReturnType<typeof openDatabase>) {
  const id = randomUUID();
  db.prepare('INSERT INTO projects (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)').run(id, 'Proyecto sintético', now(), now());
  return id;
}

describe('esquema inicial del expediente (REQ-030, hito 0)', () => {
  it('crea una tabla por cada entidad mínima de la sección 5', () => {
    const db = openDatabase(':memory:');
    const tables = db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map((r) => (r as { name: string }).name);
    for (const t of ENTITY_TABLES) expect(tables, t).toContain(t);
    expect(schemaVersion(db)).toBe(LATEST_SCHEMA);
  });

  it('las migraciones son idempotentes', () => {
    const db = openDatabase(':memory:');
    expect(migrate(db)).toEqual([]);
  });

  it('los campos del expediente aceptan solo unknown, not_applicable, pending y confirmed (REQ-031)', () => {
    const db = openDatabase(':memory:');
    const pid = newProject(db);
    const insert = db.prepare('INSERT INTO dossier_fields (project_id, field_key, status, updated_at) VALUES (?, ?, ?, ?)');
    for (const s of ['unknown', 'not_applicable', 'pending', 'confirmed']) insert.run(pid, `k_${s}`, s, now());
    expect(() => insert.run(pid, 'k_bad', 'complete', now())).toThrow(/CHECK/);
  });

  it('la bitácora es de solo anexado', () => {
    const db = openDatabase(':memory:');
    const id = randomUUID();
    db.prepare("INSERT INTO audit_events (id, occurred_at, actor, action) VALUES (?, ?, 'system', 'test')").run(id, now());
    expect(() => db.prepare("UPDATE audit_events SET action = 'x' WHERE id = ?").run(id)).toThrow(/solo anexado/);
    expect(() => db.prepare('DELETE FROM audit_events WHERE id = ?').run(id)).toThrow(/solo anexado/);
  });

  it('una sugerencia de IA no puede estar decidida sin fecha de decisión ni a la inversa', () => {
    const db = openDatabase(':memory:');
    const pid = newProject(db);
    const insert = db.prepare(
      "INSERT INTO ai_suggestions (id, project_id, task, provider, payload, status, decided_at, created_at) VALUES (?, ?, 'demo', 'demo', '{}', ?, ?, ?)",
    );
    insert.run(randomUUID(), pid, 'suggested', null, now());
    insert.run(randomUUID(), pid, 'accepted', now(), now());
    expect(() => insert.run(randomUUID(), pid, 'accepted', null, now())).toThrow(/CHECK/);
  });

  it('una versión de instrumento no se sobrescribe', () => {
    const db = openDatabase(':memory:');
    const pid = newProject(db);
    const iid = randomUUID();
    const vid = randomUUID();
    db.prepare("INSERT INTO instruments (id, project_id, kind, title, created_at) VALUES (?, ?, 'interview_guide', 'Guía', ?)").run(iid, pid, now());
    db.prepare("INSERT INTO instrument_versions (id, instrument_id, version_number, origin, content, created_at) VALUES (?, ?, 1, 'created', 'v1', ?)").run(vid, iid, now());
    expect(() => db.prepare("UPDATE instrument_versions SET content = 'v2' WHERE id = ?").run(vid)).toThrow(/no se sobrescribe/);
  });

  it('la bitácora sobrevive al borrado del proyecto', () => {
    const db = openDatabase(':memory:');
    const pid = newProject(db);
    db.prepare("INSERT INTO audit_events (id, project_id, occurred_at, actor, action) VALUES (?, ?, ?, 'human', 'project.created')").run(randomUUID(), pid, now());
    db.prepare('DELETE FROM projects WHERE id = ?').run(pid);
    const n = db.prepare('SELECT COUNT(*) AS n FROM audit_events WHERE project_id = ?').get(pid) as { n: number };
    expect(n.n).toBe(1);
  });
});
