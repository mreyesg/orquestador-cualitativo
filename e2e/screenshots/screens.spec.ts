import { expect, test, type Page } from '@playwright/test';
import { es } from '../../src/i18n/es.ts';

const shot = (page: Page, project: string, name: string) =>
  page.screenshot({ path: `artifacts/screenshots/${project}-${name}.png`, fullPage: true });

/** Recorre las pantallas existentes. Cada proyecto Playwright parte de un tablero vacío y lo deja vacío. */
test('capturas de las pantallas principales', async ({ page }, info) => {
  const p = info.project.name;
  const title = `Experiencias con servicios digitales (${p})`;

  await page.goto('/');
  await expect(page.getByText(es.dashboard.empty)).toBeVisible();
  await shot(page, p, '01-tablero-vacio');

  await page.getByLabel(es.dashboard.createLabel).fill(title);
  await page.getByRole('button', { name: es.dashboard.createButton }).click();
  await expect(page.getByRole('heading', { level: 1, name: es.sections.diseno.heading })).toBeVisible();
  const purpose = page.locator('[data-field="purpose"]');
  await purpose.getByRole('textbox').fill('Comprender cómo personas adultas describen sus trámites digitales.');
  await purpose.getByRole('combobox').selectOption('confirmed');
  const problem = page.locator('[data-field="problem"]');
  await problem.getByRole('textbox').fill('Los servicios públicos migraron a canales digitales sin documentar la experiencia de uso.');
  await problem.getByRole('combobox').selectOption('pending');
  await page.getByRole('button', { name: es.common.save }).click();
  await expect(page.getByRole('status')).toHaveText(es.common.saved);
  await page.getByLabel(es.sections.diseno.questionLabel).fill('¿Cómo describen las personas adultas su experiencia con trámites en línea?');
  await page.getByRole('button', { name: es.common.add }).first().click();
  await expect(page.getByLabel(es.sections.diseno.itemLabel(1), { exact: true })).toBeVisible();
  await shot(page, p, '02-diseno');

  for (const section of ['guia', 'protocolo', 'sesiones', 'datos', 'analisis', 'informe'] as const) {
    await page.getByRole('navigation', { name: es.nav.label }).getByRole('link', { name: es.nav.sections[section], exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: es.sections[section].heading })).toBeVisible();
    if (section === 'informe') await expect(page.locator('.audit-table')).toBeVisible();
    await shot(page, p, `03-${section}`);
  }

  await page.getByRole('navigation', { name: es.nav.label }).getByRole('link', { name: es.nav.projects }).click();
  await expect(page.getByRole('link', { name: es.dashboard.open(title) })).toBeVisible();
  await shot(page, p, '04-tablero');

  await page.getByRole('button', { name: es.help.close }).click();
  await shot(page, p, '05-tablero-sin-ayuda');
  await page.getByRole('button', { name: es.help.open }).click();

  await page.getByRole('link', { name: es.dashboard.open(title) }).click();
  await page.getByRole('button', { name: es.deleteProject.open }).click();
  await page.getByLabel(es.deleteProject.confirmLabel(title)).fill(title);
  await page.locator('.danger-zone').scrollIntoViewIfNeeded();
  await shot(page, p, '06-borrar');
  await page.getByRole('button', { name: es.deleteProject.confirm }).click();
  await expect(page.getByText(es.dashboard.empty)).toBeVisible();
});
