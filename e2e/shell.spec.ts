import { expect, test } from '@playwright/test';
import { es } from '../src/i18n/es.ts';
import { expectNoHorizontalOverflow, expectNoSeriousAxeViolations } from './helpers.ts';

test('hito 0: la aplicación carga, contacta el servidor y muestra el aviso de prototipo', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: es.app.name })).toBeVisible();
  await expect(page.getByRole('note')).toHaveText(es.prototypeNotice);
  await expect(page.getByTestId('health')).toHaveText(es.status.ok(1));
  await expectNoHorizontalOverflow(page);
  await expectNoSeriousAxeViolations(page);
});
