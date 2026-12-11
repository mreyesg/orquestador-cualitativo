import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/server/config.ts';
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
  });
});
