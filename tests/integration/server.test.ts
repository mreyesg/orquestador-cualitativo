import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/server/config.ts';
import { registerStaticClient } from '../../src/server/static.ts';
import { HealthResponse } from '../../src/shared/dossier.ts';
import { LATEST_SCHEMA, makeTestApp } from '../helpers.ts';

describe('servidor', () => {
  it('GET /api/health responde con la versión del esquema', async () => {
    const t = makeTestApp();
    const res = await t.app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(HealthResponse.parse(res.json())).toEqual({ status: 'ok', schemaVersion: LATEST_SCHEMA });
    await t.close();
  });

  it('REQ-135 escucha en 127.0.0.1 por defecto', () => {
    expect(loadConfig({}).host).toBe('127.0.0.1');
    expect(loadConfig({}).clientDir).toBeNull();
  });

  it('con CLIENT_DIR sirve el cliente compilado sin salir de su carpeta ni tapar la API (D-046)', async () => {
    const t = makeTestApp();
    const dir = mkdtempSync(join(tmpdir(), 'orq-client-'));
    mkdirSync(join(dir, 'assets'));
    writeFileSync(join(dir, 'index.html'), '<!doctype html><title>cliente</title>');
    writeFileSync(join(dir, 'assets', 'app.js'), 'console.log(1)');
    writeFileSync(join(dir, '..', 'fuera-del-cliente.txt'), 'secreto');
    try {
      registerStaticClient(t.app, dir);
      const index = await t.app.inject({ method: 'GET', url: '/' });
      expect(index.statusCode).toBe(200);
      expect(index.headers['content-type']).toMatch(/text\/html/);
      expect(index.body).toContain('cliente');
      const js = await t.app.inject({ method: 'GET', url: '/assets/app.js' });
      expect(js.headers['content-type']).toMatch(/javascript/);
      // Ruta desconocida: index.html (el router usa el hash).
      expect((await t.app.inject({ method: 'GET', url: '/cualquier/cosa' })).body).toContain('cliente');
      // Nunca sale de la carpeta.
      for (const url of ['/../fuera-del-cliente.txt', '/%2e%2e/fuera-del-cliente.txt', '/assets/%2e%2e%2f%2e%2e%2ffuera-del-cliente.txt']) {
        expect((await t.app.inject({ method: 'GET', url })).body, url).not.toContain('secreto');
      }
      // La API sigue respondiendo y una ruta /api desconocida no devuelve el cliente.
      expect((await t.app.inject({ method: 'GET', url: '/api/health' })).statusCode).toBe(200);
      expect((await t.app.inject({ method: 'GET', url: '/api/no-existe' })).statusCode).toBe(404);
    } finally {
      await t.close();
      rmSync(dir, { recursive: true, force: true });
      rmSync(join(dir, '..', 'fuera-del-cliente.txt'), { force: true });
    }
  });
});
