import { defineConfig } from '@playwright/test';
import base from './playwright.config.ts';

/** `npm run screenshots`: capturas 1280x800 y 390x844 en artifacts/screenshots/. En serie: cada proyecto parte de un tablero vacío. */
export default defineConfig({
  ...base,
  testDir: 'e2e/screenshots',
  testIgnore: [],
  globalSetup: undefined,
  fullyParallel: false,
  workers: 1,
});
