import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { es, helpContent, type HelpKey } from '../src/i18n/es.ts';
import { EntryPoint } from '../src/shared/dossier.ts';
import { semiStructuredInterview } from '../src/cartridges/semi_structured_interview/index.ts';
import { createProjectViaApi, deleteProjectViaApi, expectNoHorizontalOverflow, expectNoSeriousAxeViolations, uniqueTitle } from './helpers.ts';

const ROUTES: { key: HelpKey; path: string }[] = [
  { key: 'diseno', path: 'diseno' },
  { key: 'pertinencia', path: 'diseno/pertinencia' },
  { key: 'guia', path: 'guia' },
  { key: 'editar', path: 'guia/editar' },
  { key: 'importar', path: 'guia/importar' },
  { key: 'revision', path: 'guia/revision' },
  { key: 'matriz', path: 'guia/matriz' },
  { key: 'protocolo', path: 'protocolo' },
  { key: 'setting', path: 'protocolo/setting' },
  { key: 'consentimiento', path: 'protocolo/consentimiento' },
  { key: 'manejo', path: 'protocolo/manejo' },
  { key: 'pilotaje', path: 'protocolo/pilotaje' },
  { key: 'analisis', path: 'analisis' },
  { key: 'marco', path: 'analisis/marco' },
  { key: 'interpretaciones', path: 'analisis/interpretaciones' },
  { key: 'informe', path: 'informe' },
  { key: 'lista', path: 'informe/lista' },
  { key: 'inicio', path: 'inicio' },
];

async function setLevel(page: Page, level: 'guided' | 'assisted' | 'expert') {
  await page.getByLabel(es.helpLevel.label).selectOption(level);
}

test('AC-020 cada contenido tutorial visible muestra una fuente de la biblioteca, en los tres niveles', async ({ page, request }, info) => {
  const project = await createProjectViaApi(request, uniqueTitle('Tutorial', info.project.name));
  const library = JSON.parse(readFileSync('src/methodology/library.v1.json', 'utf8')) as { sources: { id: string }[] };
  const known = new Set(library.sources.map((s) => s.id));
  await page.goto('/');
  for (const level of ['guided', 'assisted', 'expert'] as const) {
    await setLevel(page, level);
    for (const r of ROUTES) {
      await page.goto(`/#/p/${project.id}/${r.path}`);
      const help = page.getByRole('complementary', { name: es.help.heading });
      await expect(help.getByTestId('help-body')).toHaveText(helpContent[r.key][level].body);
      const ids = await help.locator('[data-source-id]').evaluateAll((els) => els.map((e) => e.getAttribute('data-source-id')));
      expect(ids.length, `${level} ${r.path}`).toBeGreaterThan(0);
      for (const id of ids) expect(known.has(id!), `${id} en ${r.path}`).toBe(true);
    }
  }
  // Los criterios de revisión (contenido tutorial dentro de la página) también citan fuentes de la biblioteca.
  const imported = (await (await request.post(`/api/projects/${project.id}/guide/import`, { data: { text: readFileSync('tests/fixtures/drafts/borrador.md', 'utf8') } })).json()) as { version: { id: string } };
  expect((await request.post(`/api/projects/${project.id}/guide/versions/${imported.version.id}/review`)).status()).toBe(201);
  for (const level of ['guided', 'assisted', 'expert'] as const) {
    await setLevel(page, level);
    await page.goto(`/#/p/${project.id}/guia/revision`);
    const criteria = page.locator('main details.criteria');
    await expect(criteria).toHaveCount(1);
    const ids = await criteria.locator('[data-source-id]').evaluateAll((els) => els.map((e) => e.getAttribute('data-source-id')));
    expect(ids.length, `criterios ${level}`).toBeGreaterThan(0);
    for (const id of ids) expect(known.has(id!), `${id} en criterios`).toBe(true);
  }
  // Cada criterio muestra sus propias fuentes; «Ética y accesibilidad» tiene fuente en la biblioteca.
  const ethics = page.locator('main li[data-criterion="ethics_access"] [data-criterion-sources]');
  await expect(ethics).toHaveAttribute('data-criterion-sources', 'dempsey2016 hollomotz2018');
  await expect(ethics).not.toContainText(es.review.sourcePending);
  await deleteProjectViaApi(request, project);
});

test('AC-021 los cinco puntos de entrada están disponibles y los de entrada tardía piden solo el contexto mínimo', async ({ page, request }, info) => {
  await page.goto('/');
  const radios = page.getByRole('radiogroup').or(page.locator('fieldset.entry-points')).getByRole('radio');
  await expect(radios).toHaveCount(5);
  for (const ep of EntryPoint.options) await expect(page.getByRole('radio', { name: es.entryPoints[ep].label })).toBeVisible();

  for (const ep of ['import_guide', 'collected_data', 'direct_analysis'] as const) {
    const title = uniqueTitle(`Entrada ${ep}`, info.project.name);
    await page.goto('/');
    await page.getByLabel(es.dashboard.createLabel).fill(title);
    await page.getByRole('radio', { name: es.entryPoints[ep].label }).check();
    await page.getByRole('button', { name: es.dashboard.createButton }).click();
    await expect(page.getByRole('heading', { level: 1, name: es.onboarding.heading })).toBeVisible();

    const declared = semiStructuredInterview.manifest.entryPoints.find((e) => e.id === ep)!;
    const shown = await page.locator('main [data-field]').evaluateAll((els) => els.map((e) => e.getAttribute('data-field')));
    expect(shown, ep).toEqual(declared.minimalFields);
    await expect(page.getByRole('heading', { name: es.onboarding.questionsHeading })).toHaveCount(declared.needsResearchQuestions ? 1 : 0);
    // Revisión metodológica ofrecida como opcional, sin bloquear.
    await expect(page.getByRole('link', { name: es.onboarding.reviewLink })).toBeVisible();
    await expect(page.getByRole('link', { name: es.onboarding.continueLink })).toBeEnabled();
    await expectNoHorizontalOverflow(page);
    await page.getByRole('link', { name: es.onboarding.continueLink }).click();
    await expect(page).toHaveURL(new RegExp(`/${declared.landing}$`));

    const id = /#\/p\/([0-9a-f-]{36})\//.exec(page.url())![1]!;
    await deleteProjectViaApi(request, { id, title });
  }
});

test('AC-022 cambiar entre guiado, asistido y experto altera la ayuda pero no las funciones', async ({ page, request }, info) => {
  const project = await createProjectViaApi(request, uniqueTitle('Niveles', info.project.name));
  const controls = async () => {
    const main = page.locator('main');
    const buttons = await main.getByRole('button').evaluateAll((els) => els.map((e) => e.textContent?.trim()));
    const links = await main.getByRole('link').evaluateAll((els) => els.map((e) => e.textContent?.trim()));
    const inputs = await main.locator('input, textarea, select').count();
    return { buttons, links, inputs };
  };
  const snapshot: Record<string, { help: string; controls: Awaited<ReturnType<typeof controls>> }> = {};
  for (const path of ['diseno', 'diseno/pertinencia', 'guia/editar']) {
    for (const level of ['guided', 'assisted', 'expert'] as const) {
      await page.goto(`/#/p/${project.id}/${path}`);
      await setLevel(page, level);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      snapshot[`${path}:${level}`] = { help: (await page.getByTestId('help-body').textContent()) ?? '', controls: await controls() };
    }
    const g = snapshot[`${path}:guided`]!;
    const a = snapshot[`${path}:assisted`]!;
    const x = snapshot[`${path}:expert`]!;
    expect(new Set([g.help, a.help, x.help]).size, path).toBe(3);
    expect(g.help.length).toBeGreaterThan(x.help.length);
    expect(a.controls, path).toEqual(g.controls);
    expect(x.controls, path).toEqual(g.controls);
  }
  await page.goto(`/#/p/${project.id}/diseno/pertinencia`);
  await setLevel(page, 'guided');
  await expect(page.getByText(es.pertinence.questions.knowledgeType.explain)).toBeVisible();
  await expect(page.getByRole('heading', { name: es.help.socratic })).toBeVisible();
  await setLevel(page, 'expert');
  await expect(page.getByText(es.pertinence.questions.knowledgeType.explain)).toHaveCount(0);
  await expect(page.getByRole('heading', { name: es.help.socratic })).toHaveCount(0);
  await deleteProjectViaApi(request, project);
});

test('AC-027 el diff muestra original y propuesta; cada cambio se acepta, edita o rechaza; el original permanece intacto', async ({ page, request }, info) => {
  const project = await createProjectViaApi(request, uniqueTitle('Revisión', info.project.name));
  const draft = readFileSync('tests/fixtures/drafts/borrador.md', 'utf8');
  await page.goto(`/#/p/${project.id}/guia/importar`);
  await page.getByLabel(es.importer.pasteLabel).fill(draft);
  await page.getByRole('button', { name: es.importer.submit }).click();
  await expect(page.getByRole('status').filter({ hasText: es.importer.resultHeading(1, 8) })).toBeVisible();
  await expect(page.getByRole('heading', { name: es.importer.extractedHeading })).toBeVisible();
  // El contexto extraído se muestra con su texto y queda pendiente de confirmar (REQ-062).
  const population = page.locator('main [data-field="population"]');
  await expect(population.getByRole('textbox')).toHaveValue(/Personas adultas de 30 a 70 años/);
  await expect(population.getByRole('combobox')).toHaveValue('pending');
  await page.getByRole('button', { name: es.importer.toReview }).click();

  await expect(page.getByRole('heading', { level: 1, name: es.review.of(1) })).toBeVisible();
  await expect(page.getByTestId('review-scope')).toHaveText(es.review.scope);
  const changes = page.locator('li.change');
  const total = await changes.count();
  expect(total).toBeGreaterThan(3);

  // Vista lado a lado de cada cambio
  const split = page.locator('li.change[data-change-kind="split"]').first();
  await expect(split.locator('.diff-original')).toContainText('¿Qué servicios digitales usa y cómo se siente al usarlos?');
  await expect(split.locator('.diff-proposal')).toContainText('¿Qué servicios digitales usa?');
  await expect(split.locator('.diff-proposal')).toContainText('¿Cómo se siente al usarlos?');

  // Aceptar
  await split.getByRole('button', { name: es.review.accept }).click();
  await expect(split).toHaveAttribute('data-decision', 'accepted');

  // Editar una pregunta cerrada (sin redacción propuesta: aceptar está deshabilitado)
  const closed = page.locator('li.change[data-change-kind="revise"]').filter({ hasText: '¿Usa usted la banca en línea?' });
  await expect(closed.getByRole('button', { name: es.review.accept })).toBeDisabled();
  await closed.getByRole('button', { name: es.review.editBtn }).click();
  await closed.getByLabel(es.review.finalLabel).fill('¿Cómo usa usted la banca en línea en su día a día?');
  await closed.getByRole('button', { name: es.review.saveEdit }).click();
  await expect(closed).toHaveAttribute('data-decision', 'modified');

  // Rechazar todo lo demás
  const apply = page.getByRole('button', { name: es.review.apply });
  await expect(apply).toBeDisabled();
  while ((await page.locator('li.change[data-decision="pending"]').count()) > 0) {
    const labelledBy = await page.locator('li.change[data-decision="pending"]').first().getAttribute('aria-labelledby');
    const change = page.locator(`li.change[aria-labelledby="${labelledBy}"]`);
    await change.getByRole('button', { name: es.review.reject }).click();
    await expect(change).toHaveAttribute('data-decision', 'rejected');
  }
  await expect(page.locator('li.change[data-decision="rejected"]')).toHaveCount(total - 2);
  await expect(page.getByText(es.review.pendingCount(0))).toBeVisible();
  await apply.click();

  // La versión 2 existe; la versión 1 (original importado) sigue intacta
  await expect(page.getByRole('heading', { level: 2, name: es.sections.guia.itemsHeading(2) })).toBeVisible();
  const v2 = page.locator('ol.guide-items');
  await expect(v2).toContainText('¿Qué servicios digitales usa?');
  await expect(v2).toContainText('¿Cómo usa usted la banca en línea en su día a día?');
  await page.getByLabel(es.sections.guia.versionLabel).selectOption({ index: 1 });
  await expect(page.getByRole('heading', { level: 2, name: es.sections.guia.itemsHeading(1) })).toBeVisible();
  const v1 = page.locator('ol.guide-items');
  await expect(v1).toContainText('¿Qué servicios digitales usa y cómo se siente al usarlos?');
  await expect(v1).toContainText('¿Usa usted la banca en línea?');
  await page.getByText(es.sections.guia.showSource).click();
  await expect(page.locator('pre.source-text')).toHaveText(draft);
  await expectNoHorizontalOverflow(page);
  await expectNoSeriousAxeViolations(page);

  // Bitácora: una decisión por cambio y la aplicación
  const events = (await (await request.get(`/api/projects/${project.id}/audit`)).json()) as { action: string }[];
  expect(events.filter((e) => e.action === 'guide.change_decided')).toHaveLength(total);
  expect(events.some((e) => e.action === 'guide.review_applied')).toBe(true);
  await deleteProjectViaApi(request, project);
});

test('pertinencia: continuar contra la recomendación exige justificación y queda registrado (REQ-052)', async ({ page, request }, info) => {
  const project = await createProjectViaApi(request, uniqueTitle('Pertinencia', info.project.name));
  await page.goto(`/#/p/${project.id}/diseno/pertinencia`);
  const pick = async (q: keyof typeof es.pertinence.questions, label: string) =>
    page.locator(`fieldset[data-question="${q}"]`).getByRole('radio', { name: label, exact: true }).check();
  const Q = es.pertinence.questions;
  await pick('knowledgeType', Q.knowledgeType.options.frequencies);
  await pick('claims', Q.claims.options.generalize_population);
  await pick('contextImportance', Q.contextImportance.options.low);
  await pick('needExplore', Q.needExplore.options.no);
  await pick('needQuantification', Q.needQuantification.options.yes);
  await pick('participantAccess', Q.participantAccess.options.feasible);
  await pick('resources', Q.resources.options.sufficient);
  await page.getByRole('button', { name: es.pertinence.submit }).click();
  await expect(page.getByRole('heading', { name: `${es.pertinence.resultHeading}: ${es.pertinence.results.not_recommended.label}` })).toBeVisible();
  await expect(page.getByText(es.pertinence.alternatives.survey)).toBeVisible();
  await expectNoSeriousAxeViolations(page);

  await page.getByRole('button', { name: es.pertinence.proceed }).click();
  const confirm = page.locator('.justification').getByRole('button', { name: es.pertinence.proceed });
  await expect(confirm).toBeDisabled();
  await page.getByLabel(es.pertinence.justificationLabel).fill('Fase exploratoria previa al diseño de una encuesta.');
  await confirm.click();
  await expect(page.getByTestId('pertinence-decision')).toContainText(es.pertinence.decided.proceed_against);
  await deleteProjectViaApi(request, project);
});
