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

  // Sesión y datos (hito 4).
  const S = es.sessions;
  const W = es.session;
  await page.goto(`/#/p/${id}/sesiones`);
  await page.getByLabel(S.pseudonym, { exact: true }).fill('Ana Rivera');
  await expect(page.getByText(S.fullNameWarning)).toBeVisible();
  await shot(page, p, '08d-sesiones-aviso-nombre');
  await page.getByLabel(S.pseudonym, { exact: true }).fill('P03');
  await page.getByRole('button', { name: S.add }).click();
  const participant = page.getByTestId('participant').filter({ hasText: 'P03' });
  await participant.getByText(S.editConsent('P03')).click();
  await participant.getByLabel(S.consentStatus, { exact: true }).selectOption('confirmed');
  await participant.getByLabel(S.recordingPermission, { exact: true }).selectOption('granted');
  await participant.getByRole('button', { name: S.saveConsent }).click();
  await expect(participant.getByTestId('consent-summary')).toHaveText(S.consentSummary(S.consentStatuses.confirmed, S.recordingStatuses.granted));
  await shot(page, p, '08e-sesiones');

  await page.getByRole('button', { name: S.createSession }).click();
  await expect(page.getByRole('heading', { level: 1, name: W.heading('P03') })).toBeVisible();
  await page.getByRole('button', { name: W.start }).click();
  await page.getByRole('button', { name: W.record, exact: true }).click();
  await expect(page.getByTestId('rec-state')).toHaveText(W.recording);
  await page.getByRole('button', { name: W.addMarker }).click();
  await page.getByLabel(W.noteLabel, { exact: true }).fill('Muestra el teléfono para explicar el trámite');
  await page.getByRole('button', { name: W.addNote }).click();
  await page.getByLabel(W.questionLabel, { exact: true }).fill('¿Quién le ayudó la primera vez?');
  await page.getByRole('button', { name: W.addQuestion }).click();
  await page.getByLabel(W.covered(1)).click();
  await expect(page.getByTestId('markers').locator('li')).toHaveCount(3);
  await shot(page, p, '08f-sesion-en-curso');
  await page.getByRole('button', { name: W.close }).click();
  await expect(page.getByTestId('summary-status')).toHaveText(W.summaryPending);
  await shot(page, p, '08g-sesion-cerrada');

  const T = es.transcripts;
  await page.goto(`/#/p/${id}/datos`);
  await expect(page.getByTestId('providers')).toBeVisible();
  await shot(page, p, '08h-datos');
  const vtt = [
    'WEBVTT', '',
    '00:00:01.000 --> 00:00:04.000', '<v Investigadora>¿Cómo empezó a usar la banca en línea?', '',
    '00:00:04.500 --> 00:00:09.000', '<v P03>Hace dos anos, con ayuda de mi hija. Al principio me daba miedo equivocarme.', '',
    '00:00:09.500 --> 00:00:14.000', '<v P03>Ahora pago la factura de la luz cada mes desde el celular.', '',
  ].join('\n');
  await page.getByLabel(T.importLabel).setInputFiles({ name: 'entrevista-p03.vtt', mimeType: 'text/vtt', buffer: Buffer.from(vtt) });
  await expect(page.getByRole('heading', { level: 1, name: T.view.heading('P03') })).toBeVisible();
  await page.getByText(T.view.correctHeading).click();
  await page.getByLabel(T.view.segmentText(2)).fill('Hace dos años, con ayuda de mi hija. Al principio me daba miedo equivocarme.');
  await page.getByLabel(T.view.reason).fill('Ortografía');
  await page.getByRole('button', { name: T.view.saveCorrection }).click();
  await expect(page.getByRole('status')).toHaveText(T.view.saved(2));
  await shot(page, p, '08i-transcripcion');

  // Análisis (hito 5).
  const A = es.analysis;
  await page.goto(`/#/p/${id}/analisis`);
  await page.getByRole('link', { name: A.overview.code('P03') }).click();
  await expect(page.getByRole('heading', { level: 1, name: A.coding.heading('P03') })).toBeVisible();
  await page.getByRole('button', { name: A.ai.request }).click();
  await expect(page.locator('.ai-suggestion').first()).toBeVisible();
  await shot(page, p, '08j-codificacion-sugerencias');
  const suggested = 'Apoyo de otras personas';
  await page.getByRole('button', { name: A.ai.acceptLabel(suggested) }).click();
  await page.getByRole('button', { name: A.ai.rejectLabel('Rutinas de uso') }).click();
  await expect(page.locator('.ai-suggestion')).toHaveCount(0);
  await page.getByLabel(A.coding.selectSegment(2)).check();
  await page.getByLabel(A.coding.newCode).fill('Miedo a equivocarse');
  await page.getByRole('button', { name: A.coding.createAndApply }).click();
  await expect(page.locator('.code-chip[data-origin="human"]')).toBeVisible();
  await shot(page, p, '08k-codificacion');
  await page.getByRole('link', { name: A.coding.back }).click();
  await page.getByLabel(A.categories.fromGuide).selectOption({ index: 2 });
  await page.getByLabel(A.categories.label).fill('Uso de la banca en línea');
  await page.getByRole('button', { name: A.categories.create }).click();
  await expect(page.getByRole('status').filter({ hasText: A.categories.created('Uso de la banca en línea') })).toBeVisible();
  await page.getByRole('radio', { name: new RegExp(`^${A.kinds.emergent}`) }).check();
  await page.getByLabel(A.categories.label).fill('Acompañamiento familiar');
  await page.getByRole('button', { name: A.categories.create }).click();
  const fam = page.getByTestId('categories').locator('li.category').filter({ hasText: 'Acompañamiento familiar' });
  await fam.getByText(A.categories.editCodesSummary, { exact: true }).click();
  await fam.getByLabel(suggested).check();
  await fam.getByRole('button', { name: A.categories.saveCodes }).click();
  await expect(page.getByTestId('categories').locator('li.category').filter({ hasText: 'Acompañamiento familiar' })).toContainText(suggested);
  await shot(page, p, '08l-analisis');
  await page.getByRole('link', { name: A.overview.matrixLink }).click();
  await page.getByRole('button', { name: A.matrix.editCell('P03', 'Acompañamiento familiar') }).click();
  await page.locator('form.cell-form').getByLabel(/con ayuda de mi hija/).check();
  await page.getByLabel(A.matrix.summary).fill('Empezó a usar la banca en línea con ayuda de su hija.');
  await page.getByRole('button', { name: A.matrix.save }).click();
  await expect(page.getByTestId('cell-P03-Acompañamiento familiar')).toContainText('con ayuda de su hija');
  await shot(page, p, '08m-matriz');
  await page.goto(`/#/p/${id}/analisis/interpretaciones`);
  await page.getByLabel(A.interpretations.searchLabel).fill('hija');
  await page.getByRole('button', { name: A.interpretations.search, exact: true }).click();
  await page.getByRole('button', { name: A.interpretations.citeLabel('P03', '00:04') }).click();
  await page.getByLabel(A.interpretations.text, { exact: true }).fill('El acompañamiento familiar aparece al inicio del uso, no en el uso habitual.');
  await page.getByLabel(A.interpretations.quote('P03', '00:04')).fill('con ayuda de mi hija');
  await page.getByRole('button', { name: A.interpretations.create }).click();
  await expect(page.getByTestId('interpretations-interpretation').locator('li.interpretation')).toHaveCount(1);
  await shot(page, p, '08n-interpretaciones');

  // Informe (hito 6).
  await page.goto(`/#/p/${id}/informe`);
  await page.getByRole('button', { name: es.report.generate }).click();
  await expect(page.getByTestId('report-notice')).toHaveText(es.report.generated(1));
  await shot(page, p, '08o-informe');
  await page.getByRole('link', { name: es.reporting.link }).click();
  const coreq29 = page.locator('li.checklist-item[data-key="coreq-29"]');
  await coreq29.getByLabel(es.reporting.statusLabel('29', 'Citas presentadas e identificadas')).selectOption('reported');
  await coreq29.getByLabel(es.reporting.locationLabel('29', 'Citas presentadas e identificadas')).fill('Resultados, tabla 2');
  await coreq29.getByRole('button', { name: es.reporting.saveLabel('29') }).click();
  await expect(page.locator('li.checklist-item[data-key="coreq-29"]')).toHaveAttribute('data-status', 'reported');
  await shot(page, p, '08p-lista-coreq-srqr');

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
