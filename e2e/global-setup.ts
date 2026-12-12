import { execSync } from 'node:child_process';

/**
 * Siembra el proyecto de demostración una sola vez en la carpeta de datos de esta ejecución,
 * para comprobar sus pantallas con axe (AC-073). Nunca toca data/.
 */
export default function globalSetup() {
  const DATA_DIR = process.env.E2E_DATA_DIR;
  if (!DATA_DIR) throw new Error('E2E_DATA_DIR no está definido');
  execSync('npx tsx scripts/seed-demo.ts', { env: { ...process.env, DATA_DIR }, stdio: 'pipe' });
}
