import { afterEach, describe, expect, it } from 'vitest';
import type { AuditEventDto, GuideVersionDto, PilotDto, ProjectDetail, ProtocolDto, TemplateDto } from '../../src/shared/api.ts';
import { DRAFT_MARKER } from '../../src/shared/protocol.ts';
import { makeTestApp } from '../helpers.ts';

let t: ReturnType<typeof makeTestApp>;
afterEach(async () => t?.close());

const item = (text: string, itemType = 'main') => ({ text, itemType, researchQuestionId: null, objectiveId: null, expectedEvidence: null, languageNotes: null, estimatedMinutes: null });

async function setup() {
  t = makeTestApp();
  const p = (await t.app.inject({ method: 'POST', url: '/api/projects', payload: { title: 'Proyecto sintético' } })).json() as ProjectDetail;
  const v1 = (await t.app.inject({
    method: 'POST', url: `/api/projects/${p.id}/guide/versions`,
    payload: { items: [item('¿Podría contarme sobre su trabajo?', 'opening'), item('¿Usa la banca en línea?'), item('¿Hay algo más que quiera añadir?', 'closing')] },
  })).json() as GuideVersionDto;
  return { p, v1 };
}
const audit = async (id: string) => (await t.app.inject({ method: 'GET', url: `/api/projects/${id}/audit` })).json() as AuditEventDto[];

describe('protocolo y setting (REQ-080)', () => {
  it('cada guardado crea una versión nueva; la anterior se conserva; los campos vacíos no se guardan', async () => {
    const { p } = await setup();
    expect(((await t.app.inject({ method: 'GET', url: `/api/projects/${p.id}/protocol` })).json() as ProtocolDto).current).toBeNull();
    const content = { fields: { modality: 'Videollamada', privacy: 'Sala cerrada', backup: '' }, artifacts: [{ name: 'Línea de tiempo', purpose: 'Recordar trámites', instructions: 'Dibujar' }] };
    const r1 = await t.app.inject({ method: 'POST', url: `/api/projects/${p.id}/protocol`, payload: { content } });
    expect(r1.statusCode, r1.body).toBe(201);
    const first = (r1.json() as ProtocolDto).current!;
    expect(first.content.fields).toEqual({ modality: 'Videollamada', privacy: 'Sala cerrada' });
    expect(first.content.artifacts).toHaveLength(1);

    const r2 = (await t.app.inject({ method: 'POST', url: `/api/projects/${p.id}/protocol`, payload: { content: { ...content, fields: { modality: 'Presencial' } }, changeReason: 'Cambio de modalidad' } })).json() as ProtocolDto;
    expect(r2.versions.map((v) => v.versionNumber)).toEqual([2, 1]);
    expect(r2.current!.content.fields.modality).toBe('Presencial');
    const stored = t.db.prepare('SELECT content FROM instrument_versions WHERE id = ?').get(first.id) as { content: string };
    expect(JSON.parse(stored.content).fields.modality).toBe('Videollamada');
    expect((await audit(p.id)).filter((e) => e.action === 'protocol.version_saved')).toHaveLength(2);
  });

  it('rechaza claves de protocolo desconocidas', async () => {
    const { p } = await setup();
    const r = await t.app.inject({ method: 'POST', url: `/api/projects/${p.id}/protocol`, payload: { content: { fields: { diagnosis: 'x' }, artifacts: [] } } });
    expect(r.statusCode).toBe(400);
  });
});

describe('plantillas de consentimiento y manejo de datos (REQ-081)', () => {
  it('ofrecen un borrador inicial marcado; al guardar se versionan y la marca de borrador nunca se pierde', async () => {
    const { p } = await setup();
    for (const kind of ['consent_template', 'data_management_template']) {
      const empty = (await t.app.inject({ method: 'GET', url: `/api/projects/${p.id}/templates/${kind}` })).json() as TemplateDto;
      expect(empty.current).toBeNull();
      expect(empty.defaultText.startsWith(DRAFT_MARKER)).toBe(true);
      expect(empty.defaultText).toContain('[completar');

      // Aunque la persona borre la marca, el documento guardado sigue marcado como borrador.
      const saved = (await t.app.inject({ method: 'POST', url: `/api/projects/${p.id}/templates/${kind}`, payload: { text: 'Texto sin marca' } })).json() as TemplateDto;
      expect(saved.current!.text.startsWith(DRAFT_MARKER)).toBe(true);
      expect(saved.current!.text).toContain('Texto sin marca');
      const again = (await t.app.inject({ method: 'POST', url: `/api/projects/${p.id}/templates/${kind}`, payload: { text: saved.current!.text + '\nOtra línea' } })).json() as TemplateDto;
      expect(again.versions).toHaveLength(2);
      expect(again.current!.text.split(DRAFT_MARKER)).toHaveLength(2); // una sola marca
    }
    expect((await t.app.inject({ method: 'GET', url: `/api/projects/${p.id}/templates/otra` })).statusCode).toBe(400);
  });
});

describe('pilotaje (REQ-082)', () => {
  it('registra observaciones, las edita con bitácora y una revisión crea una versión nueva con la pilotada intacta', async () => {
    const { p, v1 } = await setup();
    const created = await t.app.inject({
      method: 'POST', url: `/api/projects/${p.id}/pilots`,
      payload: { label: 'Piloto 1', conductedOn: '2026-12-11', guideVersionId: v1.id, actualMinutes: 52, observations: { clarity: 'La pregunta 2 se respondió con sí/no', duration: '', technical_issues: 'Eco en el audio' } },
    });
    expect(created.statusCode, created.body).toBe(201);
    const pilot = created.json() as PilotDto;
    expect(pilot.observations).toEqual({ clarity: 'La pregunta 2 se respondió con sí/no', technical_issues: 'Eco en el audio' });
    expect(pilot.guideVersionNumber).toBe(1);

    const upd = (await t.app.inject({ method: 'PATCH', url: `/api/projects/${p.id}/pilots/${pilot.id}`, payload: { observations: { ...pilot.observations, resulting_revisions: 'Abrir la pregunta 2' } } })).json() as PilotDto;
    expect(upd.observations.resulting_revisions).toBe('Abrir la pregunta 2');

    const rev = await t.app.inject({
      method: 'POST', url: `/api/projects/${p.id}/pilots/${pilot.id}/revision`,
      payload: { items: [item('¿Podría contarme sobre su trabajo?', 'opening'), item('¿Cómo usa la banca en línea?'), item('¿Hay algo más que quiera añadir?', 'closing')], changeReason: 'Abrir la pregunta 2' },
    });
    expect(rev.statusCode, rev.body).toBe(201);
    const { pilot: after, version } = rev.json() as { pilot: PilotDto; version: GuideVersionDto };
    expect(version).toMatchObject({ origin: 'pilot_revision', parentVersionId: v1.id, versionNumber: 2 });
    expect(version.changeReason).toContain('Piloto 1');
    expect(after.revisionVersionNumber).toBe(2);
    const original = (await t.app.inject({ method: 'GET', url: `/api/projects/${p.id}/guide/versions/${v1.id}` })).json() as GuideVersionDto;
    expect(original.items[1]!.text).toBe('¿Usa la banca en línea?');

    // Un pilotaje genera una sola versión revisada.
    const twice = await t.app.inject({ method: 'POST', url: `/api/projects/${p.id}/pilots/${pilot.id}/revision`, payload: { items: [item('x?')], changeReason: 'otra vez' } });
    expect(twice.statusCode).toBe(409);

    const actions = (await audit(p.id)).map((e) => e.action);
    expect(actions).toEqual(expect.arrayContaining(['pilot.recorded', 'pilot.updated', 'pilot.revision_created']));
  });

  it('no acepta una versión de guía de otro proyecto', async () => {
    const { v1 } = await setup();
    const other = (await t.app.inject({ method: 'POST', url: '/api/projects', payload: { title: 'Otro' } })).json() as ProjectDetail;
    const r = await t.app.inject({ method: 'POST', url: `/api/projects/${other.id}/pilots`, payload: { label: 'P', conductedOn: null, guideVersionId: v1.id, actualMinutes: null, observations: {} } });
    expect(r.statusCode).toBe(404);
  });
});
