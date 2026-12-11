import { expect, test, type APIRequestContext } from '@playwright/test';
import { es } from '../src/i18n/es.ts';
import { createProjectViaApi, deleteProjectViaApi, expectNoHorizontalOverflow, expectNoSeriousAxeViolations, uniqueTitle } from './helpers.ts';

const item = (text: string, itemType = 'main') => ({ text, itemType, researchQuestionId: null, objectiveId: null, expectedEvidence: null, languageNotes: null, estimatedMinutes: null });
const S = es.sessions;
const W = es.session;
const T = es.transcripts;

async function seed(request: APIRequestContext, title: string, opts: { consent?: [string, string] } = {}) {
  const project = await createProjectViaApi(request, title);
  expect((await request.post(`/api/projects/${project.id}/guide/versions`, { data: { items: [item('¿Podría contarme sobre su trabajo?', 'opening'), item('¿Cómo usa la banca en línea?')] } })).status()).toBe(201);
  const part = (await (await request.post(`/api/projects/${project.id}/participants`, { data: { pseudonym: 'P03' } })).json()) as { id: string };
  if (opts.consent) {
    const [consentStatus, recordingPermission] = opts.consent;
    expect((await request.post(`/api/projects/${project.id}/participants/${part.id}/consent`, { data: { consentStatus, recordingPermission } })).status()).toBe(201);
  }
  const session = (await (await request.post(`/api/projects/${project.id}/sessions`, { data: { participantId: part.id } })).json()) as { id: string };
  return { project, participantId: part.id, sessionId: session.id };
}

test('AC-040 sin consentimiento y permiso de grabación confirmados, la grabación está deshabilitada (REQ-090, REQ-091)', async ({ page, request }, info) => {
  const project = await createProjectViaApi(request, uniqueTitle('Sesiones', info.project.name));
  await page.goto(`/#/p/${project.id}/sesiones`);
  await expect(page.getByRole('heading', { level: 1, name: es.sections.sesiones.heading })).toBeVisible();

  // REQ-091 · Una entrada con forma de nombre completo exige confirmar que es un seudónimo.
  const pseudonym = page.getByLabel(S.pseudonym, { exact: true });
  await pseudonym.fill('Ana Rivera');
  await expect(page.getByText(S.fullNameWarning)).toBeVisible();
  await expect(page.getByRole('button', { name: S.add })).toBeDisabled();
  await pseudonym.fill('P03');
  await expect(page.getByText(S.fullNameWarning)).toHaveCount(0);
  await page.getByRole('button', { name: S.add }).click();
  const card = page.getByTestId('participant').filter({ hasText: 'P03' });
  await expect(card).toBeVisible();
  await expect(card.getByTestId('consent-summary')).toHaveText(S.consentNone);

  // Crear la sesión lleva al espacio de sesión.
  await page.getByRole('button', { name: S.createSession }).click();
  await expect(page.getByRole('heading', { level: 1, name: W.heading('P03') })).toBeVisible();
  const record = page.getByRole('button', { name: W.record, exact: true });
  await expect(record).toBeDisabled();
  await expect(page.getByTestId('record-reason')).toContainText(W.recordingBlocked);
  await page.getByRole('button', { name: W.start }).click();
  await expect(page.getByTestId('session-status')).toHaveText(S.statuses.in_progress);
  await expect(record).toBeDisabled();
  await expect(page.getByLabel(W.importAudio)).toBeDisabled();
  await expectNoSeriousAxeViolations(page);
  await expectNoHorizontalOverflow(page);

  // Consentimiento confirmado pero permiso de grabación pendiente: sigue deshabilitada.
  await page.getByRole('link', { name: W.goToConsent }).click();
  await page.getByText(S.editConsent('P03')).click();
  await card.getByLabel(S.consentStatus, { exact: true }).selectOption('confirmed');
  await card.getByRole('button', { name: S.saveConsent }).click();
  await expect(card.getByTestId('consent-summary')).toHaveText(S.consentSummary(S.consentStatuses.confirmed, S.recordingStatuses.pending));
  await expectNoSeriousAxeViolations(page);
  await expectNoHorizontalOverflow(page);
  await page.getByRole('link', { name: S.open('P03') }).click();
  await expect(record).toBeDisabled();

  // Con ambos confirmados se habilita.
  await page.getByRole('link', { name: W.goToConsent }).click();
  await page.getByText(S.editConsent('P03')).click();
  await card.getByLabel(S.recordingPermission, { exact: true }).selectOption('granted');
  await card.getByRole('button', { name: S.saveConsent }).click();
  await expect(card.getByTestId('consent-summary')).toHaveText(S.consentSummary(S.consentStatuses.confirmed, S.recordingStatuses.granted));
  await expect(card.locator('.doc-versions li')).toHaveCount(2);
  await page.getByRole('link', { name: S.open('P03') }).click();
  await expect(record).toBeEnabled();
  await expect(page.getByTestId('record-reason')).toHaveCount(0);
  await deleteProjectViaApi(request, project);
});

test('AC-041 grabación con dispositivo falso, marcas temporales, notas, pausa y cierre con resumen pendiente (REQ-090)', async ({ page, request }, info) => {
  const { project, sessionId } = await seed(request, uniqueTitle('Grabación', info.project.name), { consent: ['confirmed', 'granted'] });
  await page.goto(`/#/p/${project.id}/sesiones/sesion/${sessionId}`);
  await expect(page.getByRole('heading', { level: 1, name: W.heading('P03') })).toBeVisible();
  await expect(page.getByTestId('guide-progress')).toHaveText(W.progress(0, 2));
  await page.getByRole('button', { name: W.start }).click();
  await expect(page.getByTestId('session-status')).toHaveText(S.statuses.in_progress);

  await page.getByRole('button', { name: W.record, exact: true }).click();
  await expect(page.getByTestId('rec-state')).toHaveText(W.recording);
  await expect(page.getByTestId('session-clock')).not.toHaveText('00:00', { timeout: 5000 });

  await page.getByRole('button', { name: W.addMarker }).click();
  await page.getByLabel(W.noteLabel, { exact: true }).fill('Muestra el teléfono para explicar');
  await page.getByRole('button', { name: W.addNote }).click();
  await page.getByLabel(W.questionLabel, { exact: true }).fill('¿Quién le ayudó la primera vez?');
  await page.getByRole('button', { name: W.addQuestion }).click();
  await page.getByLabel(W.covered(1)).check();
  await expect(page.getByTestId('guide-progress')).toHaveText(W.progress(1, 2));
  await expect(page.getByTestId('markers').locator('li')).toHaveCount(3);

  // Pausa: el cronómetro se detiene y la grabación también.
  await page.getByRole('button', { name: W.pause }).click();
  await expect(page.getByTestId('session-status')).toHaveText(S.statuses.paused);
  await expect(page.getByTestId('rec-state')).toHaveText(W.recordingPaused);
  const frozen = await page.getByTestId('session-clock').textContent();
  await page.waitForTimeout(1200);
  await expect(page.getByTestId('session-clock')).toHaveText(frozen!);
  await page.getByLabel(W.incidentLabel, { exact: true }).fill('Llaman a la puerta; pausa de un minuto');
  await page.getByRole('button', { name: W.addIncident }).click();
  await page.getByRole('button', { name: W.resume }).click();
  await expect(page.getByTestId('rec-state')).toHaveText(W.recording);
  await expectNoSeriousAxeViolations(page);
  await expectNoHorizontalOverflow(page);

  // Cerrar detiene y guarda la grabación y deja un resumen pendiente de revisión.
  await page.getByRole('button', { name: W.close }).click();
  await expect(page.getByTestId('session-status')).toHaveText(S.statuses.closed);
  await expect(page.getByTestId('media-item')).toHaveCount(1);
  await expect(page.getByTestId('summary-status')).toHaveText(W.summaryPending);
  const summary = page.getByLabel(W.summaryLabel);
  await expect(summary).toHaveValue(/Pendiente de revisión/);
  await expect(summary).toHaveValue(/¿Quién le ayudó la primera vez\?/);
  await expect(summary).toHaveValue(/abordadas: 1 de 2/);
  await expect(page.getByTestId('markers').locator('li')).toHaveCount(4);
  await expect(page.getByRole('button', { name: W.addMarker })).toHaveCount(0);
  await expect(page.getByLabel(W.covered(1))).toBeDisabled();
  await summary.fill('Sesión sintética de prueba. Resumen revisado.');
  await page.getByRole('button', { name: W.confirmSummary }).click();
  await expect(page.getByTestId('summary-status')).toHaveText(W.summaryConfirmed);
  await expectNoSeriousAxeViolations(page);
  await expectNoHorizontalOverflow(page);

  // El audio grabado se sirve desde el servidor local y queda en la bitácora.
  const session = (await (await request.get(`/api/projects/${project.id}/sessions/${sessionId}`)).json()) as { media: { id: string; origin: string; mimeType: string; sizeBytes: number }[] };
  expect(session.media[0]).toMatchObject({ origin: 'recorded' });
  expect(session.media[0]!.sizeBytes).toBeGreaterThan(0);
  const audio = await request.get(`/api/projects/${project.id}/media/${session.media[0]!.id}`);
  expect(audio.status()).toBe(200);
  expect(audio.headers()['content-type']).toMatch(/^audio\//);
  const audit = (await (await request.get(`/api/projects/${project.id}/audit`)).json()) as { action: string }[];
  expect(audit.map((e) => e.action)).toEqual(expect.arrayContaining(['session.started', 'session.paused', 'session.resumed', 'media.recorded', 'session.closed', 'session.summary_confirmed']));
  await deleteProjectViaApi(request, project);
});

test('AC-042 AC-043 importar VTT conserva tiempos y hablantes; corregir crea una versión nueva y la anterior se conserva (REQ-092 a REQ-094)', async ({ page, request }, info) => {
  const { project } = await seed(request, uniqueTitle('Transcripción', info.project.name));
  await page.goto(`/#/p/${project.id}/datos`);
  await expect(page.getByRole('heading', { level: 1, name: es.sections.datos.heading })).toBeVisible();
  // REQ-092 · El manual siempre está; el remoto, desactivado; el local se informa según el equipo.
  const providers = page.getByTestId('providers');
  await expect(providers.locator('[data-provider="manual"] dd')).toHaveText(T.providers.manual.always);
  await expect(providers.locator('[data-provider="remote"] dd')).toHaveText(T.providers.remote.disabled);
  await expect(providers.locator('[data-provider="local_whisper"] dd')).not.toBeEmpty();
  await expectNoSeriousAxeViolations(page);
  await expectNoHorizontalOverflow(page);

  const vtt = 'WEBVTT\n\n00:00:01.000 --> 00:00:04.000\n<v Investigadora>¿Cómo empezó a usar la banca en línea?\n\n00:00:04.500 --> 00:00:09.000\n<v P03>Hace dos anos, con ayuda de mi hija.\n';
  await page.getByLabel(T.importLabel).setInputFiles({ name: 'entrevista-p03.vtt', mimeType: 'text/vtt', buffer: Buffer.from(vtt) });
  await expect(page.getByRole('heading', { level: 1, name: T.view.heading('P03') })).toBeVisible();
  const rows = page.getByTestId('segments').locator('tbody tr');
  await expect(rows).toHaveCount(2);
  await expect(rows.nth(0)).toContainText('00:01');
  await expect(rows.nth(0)).toContainText('Investigadora');
  await expect(rows.nth(1)).toContainText('00:04');
  await expect(rows.nth(1)).toContainText('P03');
  await expect(page.getByTestId('transcript-versions').locator('li')).toHaveCount(1);

  await page.getByText(T.view.correctHeading).click();
  await page.getByLabel(T.view.segmentText(2)).fill('Hace dos años, con ayuda de mi hija.');
  await page.getByLabel(T.view.reason).fill('Ortografía');
  await expectNoSeriousAxeViolations(page);
  await expectNoHorizontalOverflow(page);
  await page.getByRole('button', { name: T.view.saveCorrection }).click();
  await expect(page.getByRole('status')).toHaveText(T.view.saved(2));
  await expect(page.getByTestId('transcript-versions').locator('li')).toHaveCount(2);
  await expect(rows.nth(1)).toContainText('Hace dos años');

  // La versión 1 sigue disponible e intacta.
  await page.getByRole('button', { name: T.view.viewing(1) }).click();
  await expect(page.getByTestId('old-version')).toBeVisible();
  await expect(rows.nth(1)).toContainText('Hace dos anos');
  await expect(page.getByText(T.view.correctHeading)).toHaveCount(0);

  await page.goto(`/#/p/${project.id}/datos`);
  await expect(page.getByTestId('transcript-item')).toContainText(T.item('P03', 2, T.origins.correction, 2));
  await deleteProjectViaApi(request, project);
});
