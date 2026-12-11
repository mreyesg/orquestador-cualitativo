/**
 * npm run seed:demo — crea el proyecto sintético de demostración de forma idempotente (REQ-142).
 *
 * Hito 0: solo prepara la base de datos local (aplica migraciones). El contenido sintético
 * (REQ-140, REQ-141) se implementa en el hito 7; ver docs/progress.md.
 */
import { join } from 'node:path';
import { loadConfig } from '../src/server/config.ts';
import { openDatabase, schemaVersion } from '../src/server/db/index.ts';

const { dataDir } = loadConfig();
const db = openDatabase(join(dataDir, 'app.sqlite'));
console.log(`Base de datos lista en ${join(dataDir, 'app.sqlite')} (esquema v${schemaVersion(db)}).`);
console.log('El proyecto de demostración aún no está implementado (hito 7).');
db.close();
