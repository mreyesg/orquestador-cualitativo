import { describe, expect, it } from 'vitest';
import { buildApp } from '../../src/server/app.ts';
import { loadConfig } from '../../src/server/config.ts';
import { openDatabase } from '../../src/server/db/index.ts';
import { HealthResponse } from '../../src/shared/dossier.ts';

describe('servidor (hito 0)', () => {
  it('GET /api/health responde con la versión del esquema', async () => {
    const app = buildApp({ db: openDatabase(':memory:') });
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(HealthResponse.parse(res.json())).toEqual({ status: 'ok', schemaVersion: 1 });
    await app.close();
  });

  it('escucha en 127.0.0.1 por defecto (REQ-135)', () => {
    expect(loadConfig({}).host).toBe('127.0.0.1');
  });
});
