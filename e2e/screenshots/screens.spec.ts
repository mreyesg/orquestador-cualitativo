import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { es } from '../../src/i18n/es.ts';

const shot = (page: Page, project: string, name: string) =>
  page.screenshot({ path: `artifacts/screenshots/${project}-${name}.png`, fullPage: true });

const nav = (page: Page) => page.getByRole('navigation', { name: es.nav.label });

/** Recorre las pantallas existentes. Cada proyecto Playwright parte de un tablero vacío y lo deja vacío. */
test('capturas de las pantallas principales', async ({ page }, info) => {
  const p = info.project.name;
  const title = `Experiencias con servicios digitales (${p})`;

  await page.goto('/');
  await expect(page.getByText(es.dashboard.empty)).toBeVisible();
  await shot(page, p, '01-tablero-vacio');

  // Crear desde cero: aterriza en el contexto mínimo.
  await page.getByLabel(es.dashboard.createLabel).fill(title);
  await page.getByRole('button', { name: es.dashboard.createButton }).click();
  await expect(page.getByRole('heading', { level: 1, name: es.onboarding.heading })).toBeVisible();
  const id = /#\/p\/([0-9a-f-]{36})\//.exec(page.url())![1]!;
  await shot(page, p, '02-inicio');

  await nav(page).getByRole('link', { name: es.nav.sections.diseno, exact: true }).click();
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
  await shot(page, p, '03-diseno');

  // Pertinencia con resultado.
  await page.getByRole('link', { name: es.pertinence.linkFromDesign }).click();
  await expect(page.getByRole('heading', { level: 1, name: es.pertinence.heading })).toBeVisible();
  const Q = es.pertinence.questions;
  const pick = (q: keyof typeof Q, label: string) =>
    page.locator(`fieldset[data-question="${q}"]`).getByRole('radio', { name: label, exact: true }).check();
  await pick('knowledgeType', Q.knowledgeType.options.experiences_meanings);
  await pick('claims', Q.claims.options.understand_perspectives);
  await pick('contextImportance', Q.contextImportance.options.high);
  await pick('needExplore', Q.needExplore.options.yes);
  await pick('needQuantification', Q.needQuantification.options.no);
  await pick('participantAccess', Q.participantAccess.options.feasible);
  await pick('resources', Q.resources.options.sufficient);
  await page.getByRole('button', { name: es.pertinence.submit }).click();
  await expect(page.getByRole('heading', { name: new RegExp(`^${es.pertinence.resultHeading}`) })).toBeVisible();
  await shot(page, p, '04-pertinencia');

  // Guía: importar un borrador, revisar y ver la matriz.
  await page.goto(`/#/p/${id}/guia/importar`);
  await expect(page.getByRole('heading', { level: 1, name: es.importer.heading })).toBeVisible();
  await page.getByLabel(es.importer.pasteLabel).fill(readFileSync('tests/fixtures/drafts/borrador.md', 'utf8'));
  await page.getByRole('button', { name: es.importer.submit }).click();
  await expect(page.getByRole('heading', { name: es.importer.extractedHeading })).toBeVisible();
  await shot(page, p, '05-guia-importar');

  await page.getByRole('button', { name: es.importer.toReview }).click();
  await expect(page.getByRole('heading', { level: 1, name: es.review.of(1) })).toBeVisible();
  const split = page.locator('li.change[data-change-kind="split"]').first();
  await split.getByRole('button', { name: es.review.accept }).click();
  await expect(split).toHaveAttribute('data-decision', 'accepted');
  await shot(page, p, '06-guia-revision');

  await page.goto(`/#/p/${id}/guia/matriz`);
  await expect(page.getByRole('heading', { level: 1, name: es.matrix.heading })).toBeVisible();
  await shot(page, p, '07-guia-matriz');

  await page.goto(`/#/p/${id}/guia/editar`);
  await expect(page.getByRole('heading', { level: 1, name: es.editor.heading })).toBeVisible();
  await shot(page, p, '08-guia-editar');

  // Protocolo, plantillas y pilotaje (hito 3).
  const P = es.protocolDocs;
  await page.goto(`/#/p/${id}/protocolo/setting`);
  await expect(page.getByRole('heading', { level: 1, name: P.setting.heading })).toBeVisible();
  await page.getByLabel(P.setting.fields.modality.label, { exact: true }).fill('Videollamada desde un espacio privado');
  await page.getByRole('button', { name: P.setting.addArtifact }).click();
  await page.getByLabel(P.setting.artifactName(1)).fill('Línea de tiempo de trámites');
  await page.getByRole('button', { name: P.setting.save }).click();
  await expect(page.getByRole('status')).toHaveText(P.saved(1));
  await shot(page, p, '08a-protocolo-setting');

  await page.goto(`/#/p/${id}/protocolo/consentimiento`);
  await expect(page.getByTestId('draft-banner')).toBeVisible();
  await shot(page, p, '08b-protocolo-consentimiento');

  await page.goto(`/#/p/${id}/protocolo/pilotaje`);
  const pilotForm = page.locator('section[aria-labelledby="pilot-new-heading"]');
  await pilotForm.getByLabel(P.pilot.label).fill('Piloto 1');
  await pilotForm.getByLabel(P.pilot.observations.clarity.label, { exact: true }).fill('La pregunta 2 se respondió con sí o no.');
  await pilotForm.getByRole('button', { name: P.pilot.create }).click();
  const card = page.locator('article.pilot[data-pilot-label="Piloto 1"]');
  await card.getByRole('button', { name: P.pilot.reviseHeading }).click();
  await card.getByLabel(es.editor.itemText(2)).fill('¿Cómo usa usted la banca en línea en su día a día?');
  await card.getByLabel(P.pilot.reviseReason).fill('Abrir la pregunta 2 tras el pilotaje');
  await card.getByRole('button', { name: P.pilot.reviseSubmit }).click();
  await expect(card.getByTestId('pilot-revised')).toBeVisible();
  await expect(card.locator('.version-diff')).toBeVisible();
  await shot(page, p, '08c-protocolo-pilotaje');

  for (const section of ['guia', 'protocolo', 'sesiones', 'datos', 'analisis', 'informe'] as const) {
    await nav(page).getByRole('link', { name: es.nav.sections[section], exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: es.sections[section].heading })).toBeVisible();
    if (section === 'informe') await expect(page.locator('.audit-table')).toBeVisible();
    await shot(page, p, `09-${section}`);
  }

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
