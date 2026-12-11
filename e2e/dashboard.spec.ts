import { expect, test } from '@playwright/test';
import { es, helpContent } from '../src/i18n/es.ts';
import { createProjectViaApi, deleteProjectViaApi, expectNoHorizontalOverflow, expectNoSeriousAxeViolations, uniqueTitle } from './helpers.ts';

test('AC-015 el tablero es la primera pantalla y muestra navegación, aviso de prototipo, indicadores y ayuda cerrable', async ({ page, request }, info) => {
  const project = await createProjectViaApi(request, uniqueTitle('Tablero', info.project.name));
  await page.goto('/');

  // Primera pantalla: tablero de proyectos, no una página de mercadeo (REQ-043).
  await expect(page.getByRole('heading', { level: 1, name: es.dashboard.heading })).toBeVisible();
  await expect(page.getByRole('button', { name: es.dashboard.createButton })).toBeVisible();

  // Aviso persistente de prototipo (REQ-044).
  await expect(page.getByRole('note')).toHaveText(es.prototypeNotice);

  // Navegación por secciones.
  const nav = page.getByRole('navigation', { name: es.nav.label });
  await page.getByRole('link', { name: es.dashboard.open(project.title) }).click();
  for (const label of Object.values(es.nav.sections)) await expect(nav.getByRole('link', { name: label, exact: true })).toBeVisible();
  await nav.getByRole('link', { name: es.nav.projects }).click();

  // Indicadores de estado metodológico, contenido de IA y decisiones pendientes en la fila del proyecto.
  const row = page.locator(`tr[data-project-id="${project.id}"]`);
  await expect(row).toContainText(es.indicator.levels.not_started);
  await expect(row).toContainText(es.ai.none);
  await expect(row).toContainText(es.pending.count(0));

  // Panel de ayuda metodológica con fuente; se cierra y se vuelve a abrir.
  const help = page.getByRole('complementary', { name: es.help.heading });
  await expect(help).toContainText(helpContent.dashboard.guided.body);
  await expect(help.locator('[data-source-id="kallio2016"]')).toBeVisible();
  await expectNoHorizontalOverflow(page);
  await expectNoSeriousAxeViolations(page);

  await help.getByRole('button', { name: es.help.close }).click();
  await expect(help).toBeHidden();
  await page.reload();
  await expect(page.getByRole('complementary', { name: es.help.heading })).toBeHidden();
  await page.getByRole('button', { name: es.help.open }).click();
  await expect(page.getByRole('complementary', { name: es.help.heading })).toBeVisible();

  await deleteProjectViaApi(request, project);
});

test('AC-015 cada sección del proyecto muestra ayuda con fuente y no desborda', async ({ page, request }, info) => {
  const project = await createProjectViaApi(request, uniqueTitle('Secciones', info.project.name));
  for (const [key, label] of Object.entries(es.nav.sections)) {
    await page.goto(`/#/p/${project.id}/${key}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const help = page.getByRole('complementary', { name: es.help.heading });
    for (const id of helpContent[key as keyof typeof helpContent].sourceIds) {
      await expect(help.locator(`[data-source-id="${id}"]`), `${label}: ${id}`).toBeVisible();
    }
    await expectNoHorizontalOverflow(page);
    await expectNoSeriousAxeViolations(page);
  }
  await deleteProjectViaApi(request, project);
});
