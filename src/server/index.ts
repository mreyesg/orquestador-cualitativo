import { join } from 'node:path';
import { loadConfig } from './config.ts';
import { openDatabase } from './db/index.ts';
import { LocalStorageAdapter } from './storage/index.ts';
import { buildApp } from './app.ts';

const config = loadConfig();
const db = openDatabase(join(config.dataDir, 'app.sqlite'));
const app = buildApp({ db, storage: new LocalStorageAdapter(config.dataDir), logger: true });

const shutdown = async () => {
  await app.close();
  db.close();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

await app.listen({ host: config.host, port: config.port });
