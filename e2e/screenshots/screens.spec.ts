import { expect, test, type Page } from '@playwright/test';
import { es } from '../../src/i18n/es.ts';

/** Una entrada por pantalla. Se añaden rutas a medida que los hitos crean pantallas. */
const SCREENS: { name: string; path: string; ready: (p: Page) => Promise<void> }[] = [
  {
    name: 'home',
    path: '/',
    ready: async (page) => {
      await expect(page.getByTestId('health')).toHaveText(es.status.ok(1));
    },
  },
];

for (const screen of SCREENS) {
  test(`captura ${screen.name}`, async ({ page }, info) => {
    await page.goto(screen.path);
    await screen.ready(page);
    await page.screenshot({ path: `artifacts/screenshots/${info.project.name}-${screen.name}.png`, fullPage: true });
  });
}
