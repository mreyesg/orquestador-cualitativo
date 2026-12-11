import { afterEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import type { AuditEventDto, GuideDto, ImportResult, ProjectDetail, ReviewDto, GuideVersionDto } from '../../src/shared/api.ts';
import { makeTestApp } from '../helpers.ts';

let t: ReturnType<typeof makeTestApp>;
afterEach(async () => t?.close());

const MD = readFileSync('tests/fixtures/drafts/borrador.md', 'utf8');
const EXPECTED_ITEMS = 8;

async function project() {
  return (await t.app.inject({ method: 'POST', url: '/api/projects', payload: { title: 'Proyecto sintético' } })).json() as ProjectDetail;
}

async function importPayload(id: string, payload: object) {
  const res = await t.app.inject({ method: 'POST', url: `/api/projects/${id}/guide/import`, payload });
  expect(res.statusCode, res.body).toBe(201);
  return res.json() as ImportResult;
}

function checkExtraction(r: ImportResult) {
  expect(r.version.origin).toBe('imported');
  expect(r.version.items).toHaveLength(EXPECTED_ITEMS);
  expect(r.version.items[1]!.text).toBe('¿Usa usted la banca en línea?');
  // Lo extraído queda «pendiente» hasta que la persona lo confirme (REQ-062).
  expect(r.extracted.researchQuestions.map((q) => q.status)).toEqual(['pending', 'pending']);
  expect(r.extracted.objectives).toHaveLength(1);
  expect(r.extracted.fields.sort()).toEqual(['available_duration', 'context_and_modality', 'population', 'sensitive_topics']);
}

describe('importación de borradores (REQ-061, REQ-062)', () => {
  it('AC-025 importa texto pegado', async () => {
    t = makeTestApp();
    const p = await project();
    const r = await importPayload(p.id, { text: MD });
    checkExtraction(r);
    expect(r.version.sourceText).toBe(MD);
    const detail = (await t.app.inject({ method: 'GET', url: `/api/projects/${p.id}` })).json() as ProjectDetail;
    expect(detail.fields.find((f) => f.key === 'population')).toMatchObject({ status: 'pending', value: expect.stringContaining('30 a 70 años') });
    expect(detail.fields.find((f) => f.key === 'available_duration')?.value).toBe('45 minutos.');
  });

  it.each(['borrador.md', 'borrador.txt', 'borrador.docx'])('AC-025 importa %s', async (file) => {
    t = makeTestApp();
    const p = await project();
    const fileBase64 = readFileSync(`tests/fixtures/drafts/${file}`).toString('base64');
    const r = await importPayload(p.id, { filename: file, fileBase64 });
    checkExtraction(r);
    expect(r.version.sourceFilename).toBe(file);
  });

  it('AC-025 rechaza formatos no admitidos y borradores sin preguntas', async () => {
    t = makeTestApp();
    const p = await project();
    const pdf = await t.app.inject({ method: 'POST', url: `/api/projects/${p.id}/guide/import`, payload: { filename: 'x.pdf', fileBase64: 'AAAA' } });
    expect(pdf.statusCode).toBe(400);
    expect(pdf.body).toMatch(/Formato no admitido/);
    const empty = await t.app.inject({ method: 'POST', url: `/api/projects/${p.id}/guide/import`, payload: { text: 'Notas sueltas sin preguntas.' } });
    expect(empty.statusCode).toBe(400);
  });

  it('no sobrescribe campos ya confirmados ni duplica preguntas de investigación', async () => {
    t = makeTestApp();
    const p = await project();
    await t.app.inject({ method: 'PUT', url: `/api/projects/${p.id}/fields`, payload: { fields: [{ key: 'population', value: 'Definida por mí', status: 'confirmed' }] } });
    await importPayload(p.id, { text: MD });
    const second = await importPayload(p.id, { text: MD });
    expect(second.extracted.researchQuestions).toHaveLength(0);
    const detail = (await t.app.inject({ method: 'GET', url: `/api/projects/${p.id}` })).json() as ProjectDetail;
    expect(detail.fields.find((f) => f.key === 'population')).toMatchObject({ value: 'Definida por mí', status: 'confirmed' });
    expect(detail.researchQuestions).toHaveLength(2);
  });
});

describe('revisión con cambios individuales (REQ-065, REQ-066)', () => {
  it('cada cambio se decide por separado; la versión revisada es nueva y el original permanece intacto', async () => {
    t = makeTestApp();
    const p = await project();
    const { version: imported } = await importPayload(p.id, { text: MD });
    const review = (await t.app.inject({ method: 'POST', url: `/api/projects/${p.id}/guide/versions/${imported.id}/review` })).json() as ReviewDto;
    expect(review.changes.length).toBeGreaterThan(0);

    // No se puede aplicar con decisiones pendientes.
    expect((await t.app.inject({ method: 'POST', url: `/api/projects/${p.id}/guide/reviews/${review.id}/apply` })).statusCode).toBe(409);

    for (const c of review.changes) {
      const payload = c.proposedText
        ? { decision: c.changeKind === 'delete' ? 'rejected' : 'accepted' }
        : c.changeKind === 'add'
          ? { decision: 'rejected' }
          : { decision: 'modified', finalText: `¿Cómo describiría ${c.position}?` };
      const res = await t.app.inject({ method: 'PATCH', url: `/api/projects/${p.id}/guide/changes/${c.id}`, payload });
      expect(res.statusCode, res.body).toBe(200);
    }
    const applied = await t.app.inject({ method: 'POST', url: `/api/projects/${p.id}/guide/reviews/${review.id}/apply` });
    expect(applied.statusCode, applied.body).toBe(201);
    const revised = applied.json() as GuideVersionDto;
    expect(revised).toMatchObject({ origin: 'revised', parentVersionId: imported.id, versionNumber: 2 });

    const original = (await t.app.inject({ method: 'GET', url: `/api/projects/${p.id}/guide/versions/${imported.id}` })).json() as GuideVersionDto;
    expect(original.items.map((i) => i.text)).toEqual(imported.items.map((i) => i.text));
    expect(original.sourceText).toBe(MD);

    const guide = (await t.app.inject({ method: 'GET', url: `/api/projects/${p.id}/guide` })).json() as GuideDto;
    expect(guide.versions.map((v) => v.versionNumber)).toEqual([2, 1]);
    const audit = (await t.app.inject({ method: 'GET', url: `/api/projects/${p.id}/audit` })).json() as AuditEventDto[];
    expect(audit.filter((e) => e.action === 'guide.change_decided')).toHaveLength(review.changes.length);
    expect(audit.some((e) => e.action === 'guide.review_applied')).toBe(true);

    // Una revisión aplicada ya no admite decisiones nuevas.
    const late = await t.app.inject({ method: 'PATCH', url: `/api/projects/${p.id}/guide/changes/${review.changes[0]!.id}`, payload: { decision: 'rejected' } });
    expect(late.statusCode).toBe(409);
  });

  it('aceptar un cambio sin redacción propuesta exige editarlo', async () => {
    t = makeTestApp();
    const p = await project();
    const { version } = await importPayload(p.id, { text: MD });
    const review = (await t.app.inject({ method: 'POST', url: `/api/projects/${p.id}/guide/versions/${version.id}/review` })).json() as ReviewDto;
    const closed = review.changes.find((c) => c.detectors.includes('closed') && c.proposedText === null)!;
    const res = await t.app.inject({ method: 'PATCH', url: `/api/projects/${p.id}/guide/changes/${closed.id}`, payload: { decision: 'accepted' } });
    expect(res.statusCode).toBe(400);
  });

  it('crear desde cero guarda versiones con vínculos y rechaza vínculos ajenos al proyecto', async () => {
    t = makeTestApp();
    const p = await project();
    const rq = (await t.app.inject({ method: 'POST', url: `/api/projects/${p.id}/research-questions`, payload: { text: '¿Cómo…?' } })).json() as { id: string };
    const item = { text: '¿Cómo vive los trámites en línea?', itemType: 'main', researchQuestionId: rq.id, objectiveId: null, expectedEvidence: 'Relatos', languageNotes: null, estimatedMinutes: 8 };
    const v1 = await t.app.inject({ method: 'POST', url: `/api/projects/${p.id}/guide/versions`, payload: { items: [item] } });
    expect(v1.statusCode).toBe(201);
    expect((v1.json() as GuideVersionDto).origin).toBe('created');
    const bad = await t.app.inject({ method: 'POST', url: `/api/projects/${p.id}/guide/versions`, payload: { items: [{ ...item, researchQuestionId: '00000000-0000-4000-8000-000000000000' }] } });
    expect(bad.statusCode).toBe(400);
    const matrix = (await t.app.inject({ method: 'GET', url: `/api/projects/${p.id}/guide/versions/${(v1.json() as GuideVersionDto).id}/matrix` })).json() as { uncoveredQuestionIds: string[] };
    expect(matrix.uncoveredQuestionIds).toEqual([]);
  });
});
