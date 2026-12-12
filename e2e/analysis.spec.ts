import { expect, test, type APIRequestContext } from '@playwright/test';
import { es } from '../src/i18n/es.ts';
import { createProjectViaApi, deleteProjectViaApi, expectNoHorizontalOverflow, expectNoSeriousAxeViolations, uniqueTitle } from './helpers.ts';

const A = es.analysis;
const item = (text: string) => ({ text, itemType: 'main', researchQuestionId: null, objectiveId: null, expectedEvidence: null, languageNotes: null, estimatedMinutes: null });

/** WAV PCM de 8 bits, 8 kHz, mono, en silencio: audio sintético sin voz humana. */
function silentWav(seconds: number): Buffer {
  const rate = 8000;
  const n = rate * seconds;
  const b = Buffer.alloc(44 + n, 128);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate, 28);
  b.writeUInt16LE(1, 32); b.writeUInt16LE(8, 34); b.write('data', 36); b.writeUInt32LE(n, 40);
  return b;
}

const vtt = (who: string) => [
  'WEBVTT', '',
  '00:00:01.000 --> 00:00:05.000', '<v Entrevistadora>¿Cómo paga usted sus facturas?', '',
  '00:00:06.000 --> 00:00:12.000', `<v ${who}>Uso la banca en línea cada mes, pero mi hija me ayudó al principio.`, '',
  '00:00:13.000 --> 00:00:20.000', `<v ${who}>Me da miedo un fraude, por eso cambio la contraseña.`, '',
  '00:00:21.000 --> 00:00:26.000', `<v ${who}>Prefiero ir a la sucursal cuando es algo grande.`, '',
  '00:00:27.000 --> 00:00:30.000', `<v ${who}>Del clima no tengo nada que decir.`, '',
].join('\n');

async function seed(request: APIRequestContext, title: string) {
  const project = await createProjectViaApi(request, title);
  const post = async (url: string, data: object) => {
    const r = await request.post(`/api/projects/${project.id}${url}`, { data });
    expect(r.status(), await r.text()).toBe(201);
    return r.json() as Promise<{ id: string }>;
  };
  await post('/guide/versions', { items: [item('¿Cómo paga usted sus facturas?'), item('¿Qué le preocupa de los servicios digitales?')] });
  const p01 = await post('/participants', { pseudonym: 'P01' });
  const p02 = await post('/participants', { pseudonym: 'P02' });
  await post(`/participants/${p01.id}/consent`, { consentStatus: 'confirmed', recordingPermission: 'granted' });
  const session = await post('/sessions', { participantId: p01.id });
  const withMedia = (await post(`/sessions/${session.id}/media`, { origin: 'imported', mimeType: 'audio/wav', filename: 'silencio.wav', durationMs: 40_000, dataBase64: silentWav(40).toString('base64') })) as unknown as { media: { id: string }[] };
  const t1 = await post('/transcripts/import', { sessionId: session.id, mediaFileId: withMedia.media[0]!.id, filename: 'p01.vtt', text: vtt('P01') });
  const t2 = await post('/transcripts/import', { participantId: p02.id, filename: 'p02.vtt', text: vtt('P02') });
  return { project, t1: t1.id, t2: t2.id, p01: p01.id };
}

test('AC-053 clic en el tiempo de un segmento posiciona el reproductor de audio (REQ-100)', async ({ page, request }, info) => {
  const { project, t1 } = await seed(request, uniqueTitle('Codificación audio', info.project.name));
  await page.goto(`/#/p/${project.id}/analisis/codificacion/${t1}`);
  await expect(page.getByRole('heading', { level: 1, name: A.coding.heading('P01') })).toBeVisible();
  const audio = page.getByTestId('coding-audio');
  await expect.poll(() => audio.evaluate((a: HTMLAudioElement) => a.readyState)).toBeGreaterThan(0);
  await page.getByRole('button', { name: A.coding.play('00:13') }).click();
  await expect.poll(() => audio.evaluate((a: HTMLAudioElement) => a.currentTime)).toBeGreaterThanOrEqual(13);
  expect(await audio.evaluate((a: HTMLAudioElement) => a.currentTime)).toBeLessThan(15);
  await page.getByRole('button', { name: A.coding.play('00:06') }).click();
  await expect.poll(() => audio.evaluate((a: HTMLAudioElement) => Math.floor(a.currentTime))).toBe(6);
  await expectNoSeriousAxeViolations(page);
  await expectNoHorizontalOverflow(page);
  await deleteProjectViaApi(request, project);
});

test('AC-051 las sugerencias de IA se distinguen y no cambian datos hasta aceptarlas o modificarlas (REQ-102, REQ-111, REQ-112)', async ({ page, request }, info) => {
  const { project, t1 } = await seed(request, uniqueTitle('Sugerencias', info.project.name));
  await page.goto(`/#/p/${project.id}/analisis/codificacion/${t1}`);
  await expect(page.getByTestId('ai-notice').first()).toHaveText(A.ai.demo);
  await expect(page.locator('.code-chip')).toHaveCount(0);

  await page.getByRole('button', { name: A.ai.request }).click();
  const cards = page.getByTestId('ai-suggestions').locator('.ai-suggestion');
  await expect(cards).not.toHaveCount(0);
  const n = await cards.count();
  expect(n).toBeGreaterThanOrEqual(3);
  await expect(page.getByRole('status').filter({ hasText: A.ai.requested(n) })).toBeVisible();
  for (let i = 0; i < n; i++) {
    await expect(cards.nth(i)).toHaveAttribute('data-status', 'suggested');
    await expect(cards.nth(i).locator('.ai-badge')).toHaveText(A.ai.badge);
  }
  // REQ-112: pedir sugerencias no aplicó nada.
  await expect(page.locator('.code-chip')).toHaveCount(0);
  await expectNoSeriousAxeViolations(page);
  await expectNoHorizontalOverflow(page);

  const labels = await cards.locator('h4').allTextContents();
  await page.getByRole('button', { name: A.ai.acceptLabel(labels[0]!) }).click();
  await expect(page.locator('.code-chip[data-origin="ai_accepted"]').first()).toContainText(labels[0]!);
  await expect(page.locator('.code-chip[data-origin="ai_accepted"]').first()).toContainText(A.origins.ai_accepted);
  // La confirmación aparece en el panel de IA, junto a las tarjetas.
  await expect(page.getByTestId('notice-ai')).toContainText(`«${labels[0]!}» aceptada y aplicada`);

  const second = cards.filter({ has: page.getByRole('heading', { name: labels[1]!, exact: true }) });
  await second.getByRole('button', { name: A.ai.edit }).click();
  await second.getByLabel(A.codebook.newLabel).fill('Inquietud por fraudes');
  await second.getByRole('button', { name: A.ai.saveModified }).click();
  await expect(page.locator('.code-chip[data-origin="ai_modified"]').first()).toContainText('Inquietud por fraudes');

  await page.getByRole('button', { name: A.ai.rejectLabel(labels[2]!) }).click();
  await expect(cards).toHaveCount(n - 3);
  await expect(page.locator('.code-chip').filter({ hasText: labels[2]! })).toHaveCount(0);
  await expect(page.getByTestId('notice-ai')).toHaveText(A.ai.rejectedDone(labels[2]!));
  await page.getByText(A.ai.decidedHeading(3)).click();
  await expect(page.locator('.decided-suggestions li[data-status="rejected"]')).toContainText(labels[2]!);

  // Un código humano se ve distinto: sin marca de IA.
  await page.getByLabel(A.coding.selectSegment(5)).check();
  await page.getByLabel(A.coding.newCode).fill('Temas ajenos');
  await page.getByRole('button', { name: A.coding.createAndApply }).click();
  const human = page.locator('.code-chip[data-origin="human"]');
  await expect(human).toContainText('Temas ajenos');
  await expect(human.locator('.chip-origin')).toHaveCount(0);
  await expect(page.getByTestId('notice-toolbar')).toHaveText(A.coding.applied('Temas ajenos', 1));
  await expectNoSeriousAxeViolations(page);
  await expectNoHorizontalOverflow(page);

  // REQ-108: el libro de códigos muestra el origen y los conteos con su nota.
  await page.getByRole('link', { name: A.coding.back }).click();
  const book = page.getByTestId('codebook');
  await expect(book.locator('tr[data-code="Inquietud por fraudes"]')).toContainText(A.origins.ai_modified);
  await expect(book.locator('tr[data-code="Temas ajenos"]')).toContainText(A.origins.human);
  await expect(page.getByTestId('count-note').first()).toHaveText(A.countNote);
  await deleteProjectViaApi(request, project);
});

test('AC-052 la matriz participante por categoría enlaza cada celda con sus segmentos (REQ-104, REQ-105)', async ({ page, request }, info) => {
  const { project, t1 } = await seed(request, uniqueTitle('Matriz', info.project.name));
  const code = (await (await request.post(`/api/projects/${project.id}/codes`, { data: { label: 'Seguridad' } })).json()) as { id: string };
  const coding = (await (await request.get(`/api/projects/${project.id}/analysis/transcripts/${t1}`)).json()) as { transcript: { segments: { id: string }[] } };
  expect((await request.post(`/api/projects/${project.id}/code-applications`, { data: { codeId: code.id, segmentIds: [coding.transcript.segments[2]!.id] } })).status()).toBe(201);

  await page.goto(`/#/p/${project.id}/analisis`);
  await page.getByLabel(A.categories.fromGuide).selectOption({ label: '2. ¿Qué le preocupa de los servicios digitales?' });
  await page.getByLabel(A.categories.label).fill('Preocupaciones');
  await page.getByRole('button', { name: A.categories.create }).click();
  await expect(page.getByRole('status').filter({ hasText: A.categories.created('Preocupaciones') })).toBeVisible();
  const cat = page.getByTestId('categories').locator('li.category').filter({ hasText: 'Preocupaciones' });
  await expect(cat).toHaveAttribute('data-kind', 'deductive');
  await expect(cat).toContainText(A.categories.guideSource('¿Qué le preocupa de los servicios digitales?'));
  await cat.getByText(A.categories.editCodesSummary, { exact: true }).click();
  await cat.getByLabel('Seguridad').check();
  await cat.getByRole('button', { name: A.categories.saveCodes }).click();
  await expect(page.getByTestId('categories').locator('li.category').filter({ hasText: 'Preocupaciones' })).toContainText('Seguridad');

  await page.getByRole('link', { name: A.overview.matrixLink }).click();
  await expect(page.getByRole('heading', { level: 1, name: A.matrix.heading })).toBeVisible();
  await page.getByRole('button', { name: A.matrix.editCell('P01', 'Preocupaciones') }).click();
  const form = page.locator('form.cell-form');
  await form.getByLabel(/Me da miedo un fraude/).check();
  await form.getByLabel(A.matrix.summary).fill('Teme los fraudes y cambia la contraseña por precaución.');
  await expectNoSeriousAxeViolations(page);
  await form.getByRole('button', { name: A.matrix.save }).click();
  await expect(page.getByRole('status').filter({ hasText: A.matrix.saved })).toBeVisible();

  const cell = page.getByTestId('cell-P01-Preocupaciones');
  await expect(cell).toContainText('Teme los fraudes');
  const link = cell.getByRole('link', { name: A.matrix.openSegment('P01', '00:13') });
  await expect(link).toHaveAttribute('href', `#/p/${project.id}/analisis/codificacion/${t1}`);
  await expect(page.getByTestId('cell-P02-Preocupaciones')).toContainText(A.matrix.emptyCell);
  await expectNoSeriousAxeViolations(page);
  await expectNoHorizontalOverflow(page);
  await link.click();
  await expect(page.getByRole('heading', { level: 1, name: A.coding.heading('P01') })).toBeVisible();
  await deleteProjectViaApi(request, project);
});

test('REQ-106 REQ-107 casos negativos e interpretaciones con citas textuales y tiempo', async ({ page, request }, info) => {
  const { project } = await seed(request, uniqueTitle('Interpretaciones', info.project.name));
  const I = A.interpretations;
  await page.goto(`/#/p/${project.id}/analisis/interpretaciones`);
  await expect(page.getByRole('heading', { level: 1, name: I.heading })).toBeVisible();
  await page.getByLabel(I.searchLabel).fill('SUCURSAL');
  await page.getByRole('button', { name: I.search, exact: true }).click();
  await expect(page.getByTestId('search-results').locator('li')).toHaveCount(2);
  await page.getByRole('button', { name: I.citeLabel('P01', '00:21') }).click();

  await page.getByLabel(I.kind).selectOption('negative_case');
  await page.getByLabel(I.text, { exact: true }).fill('P01 usa la banca en línea, pero prefiere la sucursal para trámites grandes.');
  const quote = page.getByLabel(I.quote('P01', '00:21'));
  await quote.fill('Prefiero ir al banco');
  await page.getByRole('button', { name: I.create }).click();
  await expect(page.getByRole('alert')).toContainText('no aparece textualmente');
  await quote.fill('Prefiero ir a la sucursal');
  await page.getByRole('button', { name: I.create }).click();
  await expect(page.getByRole('status').filter({ hasText: I.created })).toBeVisible();

  const entry = page.getByTestId('interpretations-negative_case').locator('li.interpretation');
  await expect(entry).toHaveCount(1);
  await expect(entry.locator('blockquote')).toHaveText('Prefiero ir a la sucursal');
  await expect(entry).toContainText('00:21');
  await expect(entry).toContainText(I.statuses.provisional);
  await expectNoSeriousAxeViolations(page);
  await expectNoHorizontalOverflow(page);
  await entry.locator('summary').click();
  await entry.getByLabel(I.reasonLabel).fill('Lo explica mejor otra entrada.');
  await entry.getByLabel(/^Estado de: P01 usa la banca en línea/).selectOption('discarded');
  await entry.getByRole('button', { name: I.changeStatus }).click();
  await expect(page.getByTestId('interpretations-negative_case').locator('li.interpretation')).toHaveAttribute('data-status', 'discarded');
  await deleteProjectViaApi(request, project);
});
