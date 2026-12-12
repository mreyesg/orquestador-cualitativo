import Fastify, { type FastifyInstance } from 'fastify';
import type { Db } from './db/index.ts';
import { schemaVersion } from './db/index.ts';
import type { HealthResponse } from '../shared/dossier.ts';
import type { ApiError } from '../shared/api.ts';
import type { CartridgeSummary } from '../shared/cartridge.ts';
import type { CartridgeRegistry } from './cartridges/registry.ts';
import { createProductionRegistry } from '../cartridges/index.ts';
import type { StorageAdapter } from './storage/index.ts';
import { UnsafePathError } from './storage/paths.ts';
import { ConflictError, NotFoundError } from './repositories/projects.ts';
import { ValidationError } from './routes/validation.ts';
import { projectRoutes } from './routes/projects.ts';
import { designRoutes } from './routes/design.ts';
import { protocolRoutes } from './routes/protocol.ts';
import { sessionRoutes } from './routes/sessions.ts';
import { createProviders, type TranscriptionProviders } from './transcription/index.ts';
import { analysisRoutes } from './routes/analysis.ts';
import { reportRoutes } from './routes/report.ts';
import { AiProviderError, createAiConfig, type AiConfig } from './ai/index.ts';

export interface AppDeps {
  db: Db;
  storage: StorageAdapter;
  registry?: CartridgeRegistry;
  transcription?: TranscriptionProviders;
  ai?: AiConfig;
  logger?: boolean;
}

export function buildApp({ db, storage, registry = createProductionRegistry(), transcription = createProviders(), ai = createAiConfig(), logger = false }: AppDeps): FastifyInstance {
  const app = Fastify({ logger });

  app.setErrorHandler((err, _req, reply) => {
    const send = (code: number, body: ApiError) => reply.code(code).send(body);
    if (err instanceof ValidationError) return send(400, { error: err.message, issues: err.issues });
    if (err instanceof UnsafePathError) return send(400, { error: err.message });
    if (err instanceof NotFoundError) return send(404, { error: err.message });
    if (err instanceof ConflictError) return send(409, { error: err.message });
    if (err instanceof AiProviderError) return send(502, { error: err.message });
    const status = (err as { statusCode?: number }).statusCode;
    if (status && status >= 400 && status < 500) return send(status, { error: (err as Error).message });
    app.log.error(err);
    return send(500, { error: 'Error interno del servidor' });
  });

  app.get('/api/health', async (): Promise<HealthResponse> => ({ status: 'ok', schemaVersion: schemaVersion(db) }));

  app.get('/api/cartridges', async (): Promise<CartridgeSummary[]> =>
    registry.list().map(({ manifest: m }) => ({ id: m.id, name: m.name, version: m.version, family: m.family, purpose: m.purpose, entryPoints: m.entryPoints })),
  );

  projectRoutes(app, db, storage);
  designRoutes(app, db);
  protocolRoutes(app, db);
  sessionRoutes(app, db, storage, transcription);
  analysisRoutes(app, db, ai);
  reportRoutes(app, db, storage);
  return app;
}
