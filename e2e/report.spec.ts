import { expect, test, type APIRequestContext } from '@playwright/test';
import { es } from '../src/i18n/es.ts';
import { createProjectViaApi, deleteProjectViaApi, expectNoHorizontalOverflow, expectNoSeriousAxeViolations, uniqueTitle } from './helpers.ts';

const R = es.report;
const vtt = (who: string) => [
  'WEBVTT', '',
  '00:00:01.000 --> 00:00:05.000', '<v Entrevistadora>¿Cómo paga usted sus facturas?', '',
  '00:00:06.000 --> 00:00:12.000', `<v ${who}>Uso la banca en línea cada mes, pero mi hija me ayudó al principio.`, '',
  '00:00:13.000 --> 00:00:20.000', `<v ${who}>Me da miedo un fraude, por eso cambio la contraseña.`, '',
  '00:00:21.000 --> 00:00:26.000', `<v ${who}>Prefiero ir a la sucursal cuando es algo grande.`, '',
].join('\n');

async function seed(request: APIRequestContext, title: string) {
  const project = await createProjectViaApi(request, title);
  const call = async (method: 'post' | 'put', url: string, data: object, status = method === 'post' ? 201 : 200) => {
    const r = await request[method](`/api/projects/${project.id}${url}`, { data });
    expect(r.status(), await r.text()).toBe(status);
    return r.json() as Promise<{ id: string }>;
  };
  const p01 = await call('post', '/participants', { pseudonym: 'P01' });
  const p02 = await call('post', '/participants', { pseudonym: 'P02' });
  const t1 = await call('post', '/transcripts/import', { participantId: p01.id, filename: 'p01.vtt', text: vtt('P01') });
  const t2 = await call('post', '/transcripts/import', { participantId: p02.id, filename: 'p02.vtt', text: vtt('P02') });
  const segs = async (t: { id: string }) => ((await (await request.get(`/api/projects/${project.id}/analysis/transcripts/${t.id}`)).json()) as { transcript: { segments: { id: string }[] } }).transcript.segments;
  const s1 = await segs(t1);
  const s2 = await segs(t2);
  await call('post', '/interpretations', { kind: 'interpretation', text: 'El temor al fraude orienta prácticas de seguridad.', evidence: [{ segmentId: s1[2]!.id, quote: 'Me da miedo un fraude' }] });
  await call('post', '/interpretations', { kind: 'negative_case', text: 'P02 usa la banca en línea pero prefiere la sucursal para trámites grandes.', evidence: [{ segmentId: s2[3]!.id, quote: 'Prefiero ir a la sucursal' }] });
  await call('post', '/interpretations', { kind: 'limit', text: 'Solo dos entrevistas sintéticas.', evidence: [] });
  return { project, t1: t1.id };
}

test('AC-060 el informe enlaza cada interpretación con segmentos, seudónimo y marca temporal, e incluye límites y casos negativos (REQ-120, REQ-121)', async ({ page, request }, info) => {
  const { project, t1 } = await seed(request, uniqueTitle('Informe', info.project.name));
  await page.goto(`/#/p/${project.id}/informe`);
  await expect(page.getByText(R.empty.reports)).toBeVisible();
  await page.getByRole('button', { name: R.generate }).click();
  await expect(page.getByTestId('report-notice')).toHaveText(R.generated(1));

  const view = page.getByTestId('report-view');
  const interp = view.getByTestId('report-section-interpretation');
  await expect(interp).toContainText('El temor al fraude orienta prácticas de seguridad.');
  await expect(interp.locator('q')).toHaveText('Me da miedo un fraude');
  await expect(interp.getByRole('link', { name: 'P01, 00:13, v1', exact: true })).toBeVisible();
  await expect(interp.getByRole('link', { name: `${R.open}: P01, 00:13, v1` })).toHaveAttribute('href', `#/p/${project.id}/analisis/codificacion/${t1}`);
  await expect(view.getByTestId('report-section-negative_case')).toContainText('P02, 00:21, v1');
  await expect(view.getByTestId('report-section-limit')).toContainText('Solo dos entrevistas sintéticas.');
  await expect(view.getByTestId('report-section-alternative_explanation')).toContainText(R.empty.section.alternative_explanation);
  // La cita lleva al índice de segmentos con el texto completo.
  await interp.getByRole('link', { name: 'P01, 00:13, v1', exact: true }).click();
  await expect(page.locator('.evidence-index li:focus')).toContainText('Me da miedo un fraude, por eso cambio la contraseña.');
  await expectNoSeriousAxeViolations(page);
  await expectNoHorizontalOverflow(page);

  // Descargas en Markdown y HTML.
  const md = await request.get(await view.getByRole('link', { name: R.downloadMd }).getAttribute('href') ?? '');
  expect(await md.text()).toContain('## Casos negativos');
  const html = await request.get(await view.getByRole('link', { name: R.downloadHtml }).getAttribute('href') ?? '');
  expect(await html.text()).toContain('<html lang="es">');

  // Lista de apoyo: registrar dónde se informa un ítem.
  await page.getByRole('link', { name: es.reporting.link }).click();
  await expect(page.getByRole('heading', { level: 1, name: es.reporting.heading })).toBeVisible();
  const row = page.locator('li.checklist-item[data-key="coreq-29"]');
  await row.getByLabel(es.reporting.statusLabel('29', 'Citas presentadas e identificadas')).selectOption('reported');
  await row.getByLabel(es.reporting.locationLabel('29', 'Citas presentadas e identificadas')).fill('Resultados, tabla 2');
  await row.getByRole('button', { name: es.reporting.saveLabel('29') }).click();
  await expect(page.locator('li.checklist-item[data-key="coreq-29"]')).toHaveAttribute('data-status', 'reported');
  await expect(page.getByTestId('checklist-coreq-progress')).toHaveText(es.reporting.progress(1, 0, 32));
  await expectNoSeriousAxeViolations(page);
  await expectNoHorizontalOverflow(page);

  // Una segunda generación crea la versión 2 y conserva la 1.
  await page.getByRole('link', { name: es.reporting.back }).click();
  await page.getByRole('button', { name: R.generate }).click();
  await expect(page.getByTestId('report-notice')).toHaveText(R.generated(2));
  await expect(page.getByTestId('report-versions').locator('li')).toHaveCount(2);
  await page.getByRole('button', { name: R.show(1) }).click();
  await expect(page.getByRole('heading', { name: R.viewing(1) })).toBeFocused();
  await deleteProjectViaApi(request, project);
});

test('AC-061 exportar el proyecto a JSON e importarlo desde el tablero crea un proyecto nuevo (REQ-124)', async ({ page, request }, info) => {
  const { project } = await seed(request, uniqueTitle('Exportar', info.project.name));
  await page.goto(`/#/p/${project.id}/informe`);
  const link = page.getByRole('link', { name: es.exchange.projectJson });
  const download = page.waitForEvent('download');
  await link.click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^proyecto-exportar-.*\.json$/);
  const path = await file.path();

  await page.goto('/#/');
  await page.getByLabel(es.exchange.importLabel).setInputFiles(path);
  const status = page.getByTestId('import-status');
  await expect(status).toContainText(es.exchange.imported(project.title, 0).split(' (')[0]!);
  await status.getByRole('link', { name: es.exchange.open(project.title) }).click();
  await expect(page.locator('.project-title')).toHaveText(project.title);
  const importedId = /#\/p\/([0-9a-f-]{36})\//.exec(page.url())![1]!;
  expect(importedId).not.toBe(project.id);
  await page.goto(`/#/p/${importedId}/analisis/interpretaciones`);
  await expect(page.getByTestId('interpretations-negative_case')).toContainText('Prefiero ir a la sucursal');
  await expectNoSeriousAxeViolations(page);

  // Un archivo que no es una exportación se rechaza sin crear nada.
  await page.goto('/#/');
  await page.getByLabel(es.exchange.importLabel).setInputFiles({ name: 'otro.json', mimeType: 'application/json', buffer: Buffer.from('{"format":"otra-cosa"}') });
  await expect(page.getByRole('alert')).toContainText('no es una exportación válida');
  await deleteProjectViaApi(request, { id: importedId, title: project.title });
  await deleteProjectViaApi(request, project);
});
