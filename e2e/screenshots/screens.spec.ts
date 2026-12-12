import { expect, test, type Page } from '@playwright/test';
import { execSync } from 'node:child_process';
import { DEMO_TITLE } from '../../src/server/demo/seed.ts';
import { es } from '../../src/i18n/es.ts';
import { nav, runMainFlow } from '../flows/main-flow.ts';

const shot = (page: Page, project: string, name: string) =>
  page.screenshot({ path: `artifacts/screenshots/${project}-${name}.png`, fullPage: true });

/** Recorre las pantallas del flujo principal. Cada proyecto Playwright parte de un tablero vacío y lo deja vacío. */
test('capturas de las pantallas principales', async ({ page }, info) => {
  test.setTimeout(120_000);
  const p = info.project.name;
  const title = `Experiencias con servicios digitales (${p})`;

  await page.goto('/');
  await expect(page.getByText(es.dashboard.empty)).toBeVisible();
  await shot(page, p, '01-tablero-vacio');

  const id = await runMainFlow(page, title, async (name) => { await shot(page, p, name); });

  // Nivel experto: menos ayuda, mismas funciones.
  await page.getByLabel(es.helpLevel.label).selectOption('expert');
  await page.goto(`/#/p/${id}/diseno/pertinencia`);
  await expect(page.getByRole('heading', { level: 1, name: es.pertinence.heading })).toBeVisible();
  await shot(page, p, '10-pertinencia-experto');
  await page.getByLabel(es.helpLevel.label).selectOption('guided');

  await nav(page).getByRole('link', { name: es.nav.projects }).click();
  await expect(page.getByRole('link', { name: es.dashboard.open(title) })).toBeVisible();
  await shot(page, p, '11-tablero');

  await page.getByRole('button', { name: es.help.close }).click();
  await shot(page, p, '12-tablero-sin-ayuda');
  await page.getByRole('button', { name: es.help.open }).click();

  await page.getByRole('link', { name: es.dashboard.open(title) }).click();
  await page.getByRole('button', { name: es.deleteProject.open }).click();
  await page.getByLabel(es.deleteProject.confirmLabel(title)).fill(title);
  await page.locator('.danger-zone').scrollIntoViewIfNeeded();
  await shot(page, p, '13-borrar');
  await page.getByRole('button', { name: es.deleteProject.confirm }).click();
  await expect(page.getByText(es.dashboard.empty)).toBeVisible();
});

/** El proyecto de demostración (npm run seed:demo) sembrado en la carpeta de datos de esta ejecución. */
test('capturas del proyecto de demostración', async ({ page, request }, info) => {
  test.setTimeout(120_000);
  const p = info.project.name;
  execSync('npx tsx scripts/seed-demo.ts', { env: { ...process.env, DATA_DIR: process.env.E2E_DATA_DIR }, stdio: 'pipe' });
  await page.goto('/');
  await expect(page.getByRole('link', { name: es.dashboard.open(DEMO_TITLE) })).toBeVisible();
  await shot(page, p, '14-demo-tablero');
  await page.getByRole('link', { name: es.dashboard.open(DEMO_TITLE) }).click();
  const id = /#\/p\/([0-9a-f-]{36})\//.exec(page.url())![1]!;

  const A = es.analysis;
  await page.goto(`/#/p/${id}/analisis`);
  await expect(page.getByRole('heading', { level: 1, name: es.sections.analisis.heading })).toBeVisible();
  await shot(page, p, '14a-demo-analisis');
  await page.getByRole('link', { name: A.overview.code('P01') }).click();
  await expect(page.getByRole('heading', { level: 1, name: A.coding.heading('P01') })).toBeVisible();
  await expect(page.locator('audio')).toBeVisible();
  await shot(page, p, '14b-demo-codificacion-p01');
  await page.getByRole('link', { name: A.coding.back }).click();
  await page.getByRole('link', { name: A.overview.matrixLink }).click();
  await expect(page.getByTestId('cell-P05-Cómo aprendieron')).toBeVisible();
  await shot(page, p, '14c-demo-matriz');
  await page.goto(`/#/p/${id}/analisis/interpretaciones`);
  await expect(page.getByTestId('interpretations-negative_case').locator('li.interpretation')).toHaveCount(1);
  await shot(page, p, '14d-demo-interpretaciones');
  await page.goto(`/#/p/${id}/informe`);
  await expect(page.getByTestId('report-section-negative_case')).toContainText('P05');
  await shot(page, p, '14e-demo-informe');

  const del = await request.delete(`/api/projects/${id}`, { data: { confirmTitle: DEMO_TITLE } });
  expect(del.status()).toBe(204);
});
