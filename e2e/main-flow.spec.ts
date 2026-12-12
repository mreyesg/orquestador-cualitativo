import { expect, test } from '@playwright/test';
import { es } from '../src/i18n/es.ts';
import { runMainFlow, nav } from './flows/main-flow.ts';
import { DEMO_TITLE } from '../src/server/demo/seed.ts';
import { deleteProjectViaApi, expectNoHorizontalOverflow, expectNoSeriousAxeViolations, uniqueTitle } from './helpers.ts';

/**
 * AC-072: el flujo principal completo pasa en escritorio (1280x800) y en móvil (390x844).
 * AC-073: en cada pantalla del flujo, ya con datos, no hay violaciones axe serious o critical
 * ni desbordamiento horizontal. El detalle de axe queda en artifacts/axe/<proyecto>/<pantalla>.json.
 */
test('AC-072 AC-073 flujo principal completo, sin violaciones axe serias ni desbordamiento horizontal en cada pantalla (REQ-045)', async ({ page, request }, info) => {
  test.setTimeout(180_000);
  const title = uniqueTitle('Flujo principal', info.project.name);
  const visited: string[] = [];
  const id = await runMainFlow(page, title, async (name) => {
    visited.push(name);
    await expectNoHorizontalOverflow(page);
    await expectNoSeriousAxeViolations(page, `${info.project.name}/${name}`);
  });
  // Todas las secciones principales se recorrieron con datos.
  expect(visited).toEqual(expect.arrayContaining(['03-diseno', '05-guia-importar', '08e-sesiones', '08i-transcripcion', '08k-codificacion', '08m-matriz', '08o-informe', '08p-lista-coreq-srqr', '09-informe']));
  expect(visited.length).toBeGreaterThanOrEqual(25);

  // El tablero refleja el proyecto y también cumple REQ-045.
  await nav(page).getByRole('link', { name: es.nav.projects }).click();
  await expect(page.getByRole('link', { name: es.dashboard.open(title) })).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoSeriousAxeViolations(page, `${info.project.name}/11-tablero`);
  await deleteProjectViaApi(request, { id, title });
});

test('REQ-045 la aplicación se recorre con teclado: saltar al contenido, navegación y creación de un proyecto', async ({ page, request }, info) => {
  const title = uniqueTitle('Teclado', info.project.name);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: es.dashboard.heading })).toBeVisible();

  // El primer Tab llega al enlace para saltar al contenido; activarlo mueve el foco sin cambiar la ruta.
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: es.app.skipToContent })).toBeFocused();
  const before = page.url();
  await page.keyboard.press('Enter');
  await expect(page.locator('main#main')).toBeFocused();
  expect(page.url()).toBe(before);

  // Desde el contenido, el formulario de creación se alcanza con Tab y se envía con Enter.
  const input = page.getByLabel(es.dashboard.createLabel);
  for (let i = 0; i < 10 && !(await input.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab');
  await expect(input).toBeFocused();
  await page.keyboard.type(title);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: es.onboarding.heading })).toBeVisible();
  const id = /#\/p\/([0-9a-f-]{36})\//.exec(page.url())![1]!;

  // Los enlaces de navegación se activan con el teclado y el foco es visible.
  const link = nav(page).getByRole('link', { name: es.nav.sections.analisis, exact: true });
  await link.focus();
  const outline = await link.evaluate((el) => getComputedStyle(el).outlineStyle);
  expect(outline).not.toBe('none');
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: es.sections.analisis.heading })).toBeVisible();
  await deleteProjectViaApi(request, { id, title });
});

test('AC-073 las pantallas del proyecto de demostración, con más datos, no tienen violaciones axe serias ni desbordamiento horizontal (REQ-045)', async ({ page, request }, info) => {
  const projects = (await (await request.get('/api/projects')).json()) as { id: string; title: string }[];
  const demo = projects.find((p) => p.title === DEMO_TITLE);
  expect(demo, 'el globalSetup siembra el proyecto de demostración').toBeTruthy();
  const check = async (name: string) => {
    await expectNoHorizontalOverflow(page);
    await expectNoSeriousAxeViolations(page, `${info.project.name}/${name}`);
  };
  const A = es.analysis;
  await page.goto(`/#/p/${demo!.id}/analisis`);
  await expect(page.getByRole('heading', { level: 1, name: es.sections.analisis.heading })).toBeVisible();
  await check('14a-demo-analisis');
  await page.getByRole('link', { name: A.overview.code('P01') }).click();
  await expect(page.locator('audio')).toBeVisible();
  await check('14b-demo-codificacion-p01');
  await page.getByRole('link', { name: A.coding.back }).click();
  await page.getByRole('link', { name: A.overview.matrixLink }).click();
  await expect(page.getByTestId('cell-P05-Cómo aprendieron')).toBeVisible();
  await check('14c-demo-matriz');
  await page.goto(`/#/p/${demo!.id}/analisis/interpretaciones`);
  await expect(page.getByTestId('interpretations-negative_case').locator('li.interpretation')).toHaveCount(1);
  await check('14d-demo-interpretaciones');
  await page.goto(`/#/p/${demo!.id}/informe`);
  await expect(page.getByTestId('report-section-negative_case')).toContainText('P05');
  await check('14e-demo-informe');
  await page.goto(`/#/p/${demo!.id}/informe/lista`);
  await check('14f-demo-lista');
});
