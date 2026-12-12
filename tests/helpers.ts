import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildApp } from '../src/server/app.ts';
import type { CartridgeRegistry } from '../src/server/cartridges/registry.ts';
import { openDatabase } from '../src/server/db/index.ts';
import { LocalStorageAdapter } from '../src/server/storage/index.ts';
import type { TranscriptionProviders } from '../src/server/transcription/index.ts';
import type { AiConfig } from '../src/server/ai/index.ts';

/** App con base en memoria y carpeta de datos temporal propia de la prueba. */
export function makeTestApp(registry?: CartridgeRegistry, transcription?: TranscriptionProviders, ai?: AiConfig) {
  const dataDir = mkdtempSync(join(tmpdir(), 'orq-test-'));
  const db = openDatabase(':memory:');
  const app = buildApp({ db, storage: new LocalStorageAdapter(dataDir), ...(registry ? { registry } : {}), ...(transcription ? { transcription } : {}), ...(ai ? { ai } : {}) });
  return {
    app,
    db,
    dataDir,
    async close() {
      await app.close();
      db.close();
      rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

import { readdirSync } from 'node:fs';
/** Versión de esquema esperada: número de migraciones en src/server/db/migrations. */
export const LATEST_SCHEMA = readdirSync('src/server/db/migrations').filter((f) => /^\d{3}_.+\.sql$/.test(f)).length;
