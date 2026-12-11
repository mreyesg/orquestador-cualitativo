import { afterEach, describe, expect, it } from 'vitest';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { LocalStorageAdapter } from '../../src/server/storage/index.ts';
import type { AuditEventDto, ProjectDetail } from '../../src/shared/api.ts';
import { makeTestApp } from '../helpers.ts';

let t: ReturnType<typeof makeTestApp>;
afterEach(async () => t?.close());

async function create(title = 'Proyecto sintético') {
  const res = await t.app.inject({ method: 'POST', url: '/api/projects', payload: { title } });
  expect(res.statusCode).toBe(201);
  return res.json() as ProjectDetail;
}
const audit = async (id: string) => (await t.app.inject({ method: 'GET', url: `/api/projects/${id}/audit` })).json() as AuditEventDto[];

describe('API de proyectos y expediente (REQ-030, REQ-031, REQ-131, REQ-134)', () => {
  it('crear, editar campos, preguntas y título genera eventos en la bitácora', async () => {
    t = makeTestApp();
    const p = await create();
    expect(p.fields.every((f) => f.status === 'unknown')).toBe(true);

    await t.app.inject({ method: 'PUT', url: `/api/projects/${p.id}/fields`, payload: { fields: [{ key: 'purpose', value: 'Comprender', status: 'confirmed' }] } });
    // Repetir el mismo valor no genera un evento nuevo.
    await t.app.inject({ method: 'PUT', url: `/api/projects/${p.id}/fields`, payload: { fields: [{ key: 'purpose', value: 'Comprender', status: 'confirmed' }] } });
    const q = (await t.app.inject({ method: 'POST', url: `/api/projects/${p.id}/research-questions`, payload: { text: '¿Cómo describen…?' } })).json() as { id: string };
    await t.app.inject({ method: 'PATCH', url: `/api/projects/${p.id}/research-questions/${q.id}`, payload: { status: 'confirmed' } });
    await t.app.inject({ method: 'PATCH', url: `/api/projects/${p.id}`, payload: { title: 'Proyecto sintético 2' } });

    const actions = (await audit(p.id)).map((e) => e.action).reverse();
    expect(actions).toEqual(['project.created', 'dossier.field_updated', 'research_question.created', 'research_question.updated', 'project.updated']);
  });

  it('REQ-134 borrar exige el título exacto; la bitácora y los archivos se tratan correctamente', async () => {
    t = makeTestApp();
    const p = await create('Mi estudio');
    await new LocalStorageAdapter(t.dataDir).write(p.id, 'notas/a.txt', 'sintético');
    const folder = join(t.dataDir, 'projects', p.id);
    expect(existsSync(folder)).toBe(true);

    const wrong = await t.app.inject({ method: 'DELETE', url: `/api/projects/${p.id}`, payload: { confirmTitle: 'mi estudio' } });
    expect(wrong.statusCode).toBe(409);
    const ok = await t.app.inject({ method: 'DELETE', url: `/api/projects/${p.id}`, payload: { confirmTitle: 'Mi estudio' } });
    expect(ok.statusCode).toBe(204);
    expect(existsSync(folder)).toBe(false);
    expect((await t.app.inject({ method: 'GET', url: `/api/projects/${p.id}` })).statusCode).toBe(404);
    const rows = t.db.prepare('SELECT action FROM audit_events WHERE project_id = ? ORDER BY rowid').all(p.id) as { action: string }[];
    expect(rows.map((r) => r.action)).toEqual(['project.created', 'project.deleted']);
  });

  it.each([
    ['POST', '/api/projects', { title: '' }],
    ['POST', '/api/projects', { title: 'x', extra: 1 }],
    ['PUT', '/api/projects/00000000-0000-4000-8000-000000000000/fields', { fields: [{ key: 'inventado', value: 'x', status: 'confirmed' }] }],
    ['PUT', '/api/projects/00000000-0000-4000-8000-000000000000/fields', { fields: [{ key: 'purpose', value: 'x', status: 'complete' }] }],
    ['GET', '/api/projects/no-es-uuid', undefined],
    ['DELETE', '/api/projects/00000000-0000-4000-8000-000000000000', {}],
  ] as const)('REQ-131 %s %s con entrada inválida responde 400 con detalle', async (method, url, payload) => {
    t = makeTestApp();
    const res = await t.app.inject({ method, url, ...(payload ? { payload } : {}) });
    expect(res.statusCode).toBe(400);
    expect((res.json() as { issues: string[] }).issues.length).toBeGreaterThan(0);
  });

  it('el tablero expone indicadores de IA y decisiones pendientes', async () => {
    t = makeTestApp();
    const p = await create();
    t.db.prepare("INSERT INTO ai_suggestions (id, project_id, task, provider, payload, created_at) VALUES ('a1', ?, 'demo', 'demo', '{}', ?)").run(p.id, new Date().toISOString());
    const list = (await t.app.inject({ method: 'GET', url: '/api/projects' })).json() as ProjectDetail[];
    expect(list[0]).toMatchObject({ aiPending: 1, aiTotal: 1, pendingDecisions: 1, indicator: { blocking: false } });
  });
});
