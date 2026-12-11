import { defineConfig, devices } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Puertos propios para pruebas, separados de `npm run dev` (5173/3001), y una carpeta de datos
// temporal nueva en cada ejecución: las pruebas nunca tocan data/ ni dependen de ejecuciones previas.
export const E2E_CLIENT_PORT = 5273;
export const E2E_API_PORT = 3101;

export default defineConfig({
  testDir: 'e2e',
  testIgnore: ['screenshots/**'],
  fullyParallel: true,
  reporter: [['list']],
  use: {
    baseURL: `http://127.0.0.1:${E2E_CLIENT_PORT}`, trace: 'retain-on-failure', locale: 'es-ES', timezoneId: 'America/Puerto_Rico',
    // Micrófono falso de Chromium para probar la grabación (AC-041) sin audio real ni diálogos de permiso.
    permissions: ['microphone'],
    launchOptions: { args: ['--lang=es-ES', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
  ],
  webServer: {
    command: 'npm run dev:e2e',
    url: `http://127.0.0.1:${E2E_CLIENT_PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: { PORT: String(E2E_API_PORT), CLIENT_PORT: String(E2E_CLIENT_PORT), DATA_DIR: process.env.E2E_DATA_DIR ?? (process.env.E2E_DATA_DIR = join(tmpdir(), `orq-e2e-${Date.now()}`)) },
  },
});
