import Fastify, { type FastifyInstance } from 'fastify';
import type { Db } from './db/index.ts';
import { schemaVersion } from './db/index.ts';
import type { HealthResponse } from '../shared/dossier.ts';

export interface AppDeps {
  db: Db;
  logger?: boolean;
}

export function buildApp({ db, logger = false }: AppDeps): FastifyInstance {
  const app = Fastify({ logger });

  app.get('/api/health', async (): Promise<HealthResponse> => ({
    status: 'ok',
    schemaVersion: schemaVersion(db),
  }));

  return app;
}
