import { expect, test } from '@playwright/test';
import { es } from '../src/i18n/es.ts';
import type { AuditEventDto } from '../src/shared/api.ts';
import { expectNoHorizontalOverflow, uniqueTitle } from './helpers.ts';

test('AC-013 crear, editar y borrar con confirmación por título genera eventos en la bitácora', async ({ page, request }, info) => {
  const title = uniqueTitle('Estudio sintético', info.project.name);
  await page.goto('/');

  // Crear
  await page.getByLabel(es.dashboard.createLabel).fill(title);
  await page.getByRole('button', { name: es.dashboard.createButton }).click();
  await expect(page.getByRole('heading', { level: 1, name: es.onboarding.heading })).toBeVisible();
  await page.getByRole('navigation', { name: es.nav.label }).getByRole('link', { name: es.nav.sections.diseno }).click();
  await expect(page.getByRole('heading', { level: 1, name: es.sections.diseno.heading })).toBeVisible();
  const projectId = /#\/p\/([0-9a-f-]{36})\//.exec(page.url())![1]!;

  // Editar un campo del expediente y su estado
  const purpose = page.locator('[data-field="purpose"]');
  await purpose.getByRole('textbox').fill('Comprender cómo personas adultas describen sus trámites digitales');
  await purpose.getByRole('combobox').selectOption('confirmed');
  await page.getByRole('button', { name: es.common.save }).click();
  await expect(page.getByRole('status')).toHaveText(es.common.saved);

  // Añadir una pregunta de investigación
  await page.getByLabel(es.sections.diseno.questionLabel).fill('¿Cómo describen las personas adultas su experiencia con trámites en línea?');
  await page.getByRole('button', { name: es.common.add }).first().click();
  await expect(page.getByLabel(es.sections.diseno.itemLabel(1), { exact: true })).toHaveValue(/trámites en línea/);

  // Cambiar el título
  const newTitle = `${title} (rev.)`;
  await page.getByLabel(es.sections.diseno.titleLabel).fill(newTitle);
  await page.getByRole('button', { name: es.sections.diseno.saveTitle }).click();
  await expect(page.locator('.project-title')).toHaveText(newTitle);

  // La bitácora muestra los eventos
  await page.getByRole('navigation', { name: es.nav.label }).getByRole('link', { name: es.nav.sections.informe }).click();
  const log = page.locator('.audit-table');
  for (const action of ['project.created', 'dossier.field_updated', 'research_question.created', 'project.updated']) {
    await expect(log.locator(`tr[data-action="${action}"]`)).toHaveCount(1);
  }
  await expectNoHorizontalOverflow(page);

  // Borrar: el botón final solo se habilita con el título exacto
  await page.getByRole('navigation', { name: es.nav.label }).getByRole('link', { name: es.nav.sections.diseno }).click();
  await page.getByRole('button', { name: es.deleteProject.open }).click();
  const confirmButton = page.getByRole('button', { name: es.deleteProject.confirm });
  await expect(confirmButton).toBeDisabled();
  await page.getByLabel(es.deleteProject.confirmLabel(newTitle)).fill(title);
  await expect(confirmButton).toBeDisabled();
  await page.getByLabel(es.deleteProject.confirmLabel(newTitle)).fill(newTitle);
  await confirmButton.click();

  await expect(page.getByRole('heading', { level: 1, name: es.dashboard.heading })).toBeVisible();
  await expect(page.getByRole('link', { name: es.dashboard.open(newTitle) })).toHaveCount(0);

  // El borrado también queda en la bitácora, que sobrevive al proyecto
  const events = (await (await request.get(`/api/projects/${projectId}/audit`)).json()) as AuditEventDto[];
  expect(events.map((e) => e.action)).toContain('project.deleted');
});
