/**
 * npm run seed:demo — crea el proyecto sintético de demostración de forma idempotente (REQ-142).
 *
 * Si ya existe un proyecto de demostración, no hace nada. Con `-- --reset` borra ese proyecto
 * (y solo ese) y lo vuelve a crear. Las sugerencias de IA salen siempre del proveedor de
 * demostración: el seed nunca envía datos fuera del equipo, aunque haya una clave configurada.
 */
import { join } from 'node:path';
import { loadConfig } from '../src/server/config.ts';
import { openDatabase } from '../src/server/db/index.ts';
import { buildApp } from '../src/server/app.ts';
import { LocalStorageAdapter } from '../src/server/storage/index.ts';
import { createAiConfig } from '../src/server/ai/index.ts';
import { DEMO_TITLE, seedDemo } from '../src/server/demo/seed.ts';

const reset = process.argv.includes('--reset');
const { dataDir } = loadConfig();
const db = openDatabase(join(dataDir, 'app.sqlite'));
const app = buildApp({ db, storage: new LocalStorageAdapter(dataDir), ai: createAiConfig({ AI_PROVIDER: 'demo' }) });

try {
  const r = await seedDemo(app, db, { reset });
  if (!r.created) console.log(`El proyecto de demostración ya existe (${r.projectId}); no se cambió nada. Usa «npm run seed:demo -- --reset» para recrearlo.`);
  else console.log(`${r.replaced ? 'Proyecto de demostración recreado' : 'Proyecto de demostración creado'}: «${DEMO_TITLE}» (${r.projectId}) en ${dataDir}.`);
} catch (e) {
  console.error('No se pudo crear el proyecto de demostración:', (e as Error).message);
  process.exitCode = 1;
} finally {
  await app.close();
  db.close();
}
