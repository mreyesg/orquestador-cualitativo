import { expect, test } from '@playwright/test';
import { es } from '../src/i18n/es.ts';
import { DRAFT_MARKER } from '../src/shared/protocol.ts';
import { createProjectViaApi, deleteProjectViaApi, expectNoHorizontalOverflow, expectNoSeriousAxeViolations, uniqueTitle } from './helpers.ts';

const item = (text: string, itemType = 'main') => ({ text, itemType, researchQuestionId: null, objectiveId: null, expectedEvidence: null, languageNotes: null, estimatedMinutes: null });

test('AC-030 protocolo, setting, consentimiento editable y pilotaje se guardan; una revisión de pilotaje crea nueva versión con diff', async ({ page, request }, info) => {
  const project = await createProjectViaApi(request, uniqueTitle('Protocolo', info.project.name));
  const res = await request.post(`/api/projects/${project.id}/guide/versions`, {
    data: { items: [item('¿Podría contarme sobre su trabajo?', 'opening'), item('¿Usa usted la banca en línea?'), item('¿Hay algo más que quiera añadir?', 'closing')] },
  });
  expect(res.status()).toBe(201);
  const P = es.protocolDocs;

  // REQ-080 · Protocolo y setting, con artefacto de elicitación; cada guardado es una versión.
  await page.goto(`/#/p/${project.id}/protocolo`);
  await page.getByRole('link', { name: P.links.setting }).click();
  await expect(page.getByRole('heading', { level: 1, name: P.setting.heading })).toBeVisible();
  await page.getByLabel(P.setting.fields.modality.label, { exact: true }).fill('Videollamada desde un espacio privado');
  await page.getByLabel(P.setting.fields.privacy.label, { exact: true }).fill('Auriculares y puerta cerrada');
  await page.getByRole('button', { name: P.setting.addArtifact }).click();
  await page.getByLabel(P.setting.artifactName(1)).fill('Línea de tiempo de trámites');
  await page.getByLabel(P.setting.artifactPurpose(1)).fill('Ayudar a recordar trámites recientes');
  await expect(page.getByText(P.setting.artifactsIntro)).toBeVisible();
  await page.getByRole('button', { name: P.setting.save }).click();
  await expect(page.getByRole('status')).toHaveText(P.saved(1));
  await page.getByLabel(P.setting.fields.recording.label, { exact: true }).fill('Grabadora local con permiso separado');
  await page.getByRole('button', { name: P.setting.save }).click();
  await expect(page.getByRole('status')).toHaveText(P.saved(2));
  await page.reload();
  await expect(page.getByLabel(P.setting.fields.modality.label, { exact: true })).toHaveValue('Videollamada desde un espacio privado');
  await expect(page.getByLabel(P.setting.artifactName(1))).toHaveValue('Línea de tiempo de trámites');
  await expect(page.locator('ul.doc-versions li')).toHaveCount(2);
  await expectNoHorizontalOverflow(page);

  // REQ-081 · Plantillas editables, marcadas como borrador para revisión institucional.
  for (const [sub, kind] of [['consentimiento', 'consent_template'], ['manejo', 'data_management_template']] as const) {
    await page.goto(`/#/p/${project.id}/protocolo/${sub}`);
    await expect(page.getByRole('heading', { level: 1, name: P.templates[kind].heading })).toBeVisible();
    await expect(page.getByTestId('draft-banner')).toHaveText(P.templates.draftBanner);
    const text = page.getByLabel(P.templates.textLabel);
    await expect(text).toHaveValue(new RegExp(`^${DRAFT_MARKER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
    const edited = (await text.inputValue()).replace(/\[completar[^\]]*\]/,'Estudio sintético sobre trámites digitales');
    await text.fill(edited);
    await page.getByRole('button', { name: P.templates.save }).click();
    await expect(page.getByRole('status')).toHaveText(P.saved(1));
    await page.reload();
    await expect(page.getByLabel(P.templates.textLabel)).toHaveValue(/Estudio sintético sobre trámites digitales/);
    await expect(page.getByTestId('draft-banner')).toBeVisible();
  }

  // REQ-082 · Pilotaje: observaciones y revisión de la guía como versión nueva con diff.
  await page.goto(`/#/p/${project.id}/protocolo/pilotaje`);
  const form = page.locator('section[aria-labelledby="pilot-new-heading"]');
  await form.getByLabel(P.pilot.label).fill('Piloto 1');
  await form.getByLabel(P.pilot.minutes).fill('52');
  await form.getByLabel(P.pilot.observations.clarity.label, { exact: true }).fill('La pregunta 2 se respondió con sí o no.');
  await form.getByLabel(P.pilot.observations.resulting_revisions.label, { exact: true }).fill('Abrir la pregunta 2.');
  await form.getByRole('button', { name: P.pilot.create }).click();
  const card = page.locator('article.pilot[data-pilot-label="Piloto 1"]');
  await expect(card).toContainText('La pregunta 2 se respondió con sí o no.');

  await card.getByRole('button', { name: P.pilot.reviseHeading }).click();
  await card.getByLabel(es.editor.itemText(2)).fill('¿Cómo usa usted la banca en línea?');
  await card.getByLabel(P.pilot.reviseReason).fill('Abrir la pregunta 2 tras el pilotaje');
  await card.getByRole('button', { name: P.pilot.reviseSubmit }).click();
  await expect(card.getByTestId('pilot-revised')).toHaveText(P.pilot.revisedTo(2));
  const diff = card.locator('.version-diff');
  await expect(diff.getByRole('heading', { name: P.diff.heading(1, 2) })).toBeVisible();
  await expect(diff.getByTestId('diff-summary')).toHaveText(P.diff.summary(1, 0, 0));
  const changed = diff.locator('tr[data-diff-kind="changed"]');
  await expect(changed).toContainText('¿Usa usted la banca en línea?');
  await expect(changed).toContainText('¿Cómo usa usted la banca en línea?');
  await expectNoHorizontalOverflow(page);
  await expectNoSeriousAxeViolations(page);

  // El diff también se consulta desde la guía; la versión pilotada sigue intacta.
  await page.goto(`/#/p/${project.id}/guia`);
  await expect(page.getByRole('heading', { level: 2, name: es.sections.guia.itemsHeading(2) })).toBeVisible();
  await expect(page.locator('table.versions-table')).toContainText(es.sections.guia.origin.pilot_revision!);
  await page.getByText(P.diff.show(1)).click();
  await expect(page.locator('.parent-diff tr[data-diff-kind="changed"]')).toContainText('¿Usa usted la banca en línea?');
  await page.getByLabel(es.sections.guia.versionLabel).selectOption({ index: 1 });
  await expect(page.locator('ol.guide-items')).toContainText('¿Usa usted la banca en línea?');

  const actions = ((await (await request.get(`/api/projects/${project.id}/audit`)).json()) as { action: string }[]).map((e) => e.action);
  expect(actions.filter((a) => a === 'protocol.version_saved')).toHaveLength(4);
  expect(actions).toEqual(expect.arrayContaining(['pilot.recorded', 'pilot.revision_created']));
  await deleteProjectViaApi(request, project);
});
