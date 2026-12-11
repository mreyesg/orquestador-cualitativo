import { defineConfig, devices } from '@playwright/test';

// Puertos propios para pruebas, separados de `npm run dev` (5173/3001), y datos en data/test-e2e.
export const E2E_CLIENT_PORT = 5273;
export const E2E_API_PORT = 3101;

export default defineConfig({
  testDir: 'e2e',
  testIgnore: ['screenshots/**'],
  fullyParallel: true,
  reporter: [['list']],
  use: { baseURL: `http://127.0.0.1:${E2E_CLIENT_PORT}`, trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    { name: 'mobile', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
  ],
  webServer: {
    command: 'npm run dev',
    url: `http://127.0.0.1:${E2E_CLIENT_PORT}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    env: { PORT: String(E2E_API_PORT), CLIENT_PORT: String(E2E_CLIENT_PORT), DATA_DIR: 'data/test-e2e' },
  },
});
