import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { AuditEventDto, GuideVersionDto, ProjectDetail } from '../../src/shared/api.ts';
import type { ParticipantDto, SessionDto } from '../../src/shared/session.ts';
import type { ProviderDto, TranscriptDto, TranscriptSummaryDto } from '../../src/shared/transcript.ts';
import { createLocalWhisper, createProviders, type Runner } from '../../src/server/transcription/index.ts';
import { makeTestApp } from '../helpers.ts';

let t: ReturnType<typeof makeTestApp>;
afterEach(async () => t?.close());

const item = (text: string, itemType = 'main') => ({ text, itemType, researchQuestionId: null, objectiveId: null, expectedEvidence: null, languageNotes: null, estimatedMinutes: null });
const AUDIO = Buffer.from('audio sintético de prueba, sin voz humana').toString('base64');

async function setup(transcription?: Parameters<typeof makeTestApp>[1]) {
  t = makeTestApp(undefined, transcription);
  const p = (await t.app.inject({ method: 'POST', url: '/api/projects', payload: { title: 'Proyecto sintético' } })).json() as ProjectDetail;
  const v1 = (await t.app.inject({ method: 'POST', url: `/api/projects/${p.id}/guide/versions`, payload: { items: [item('¿Podría contarme sobre su trabajo?', 'opening'), item('¿Usa la banca en línea?')] } })).json() as GuideVersionDto;
  return { p, v1 };
}
const post = async (url: string, payload: object) => t.app.inject({ method: 'POST', url, payload });
const audit = async (id: string) => ((await t.app.inject({ method: 'GET', url: `/api/projects/${id}/audit` })).json() as AuditEventDto[]).map((e) => e.action);

async function participant(pid: string, pseudonym = 'P03') {
  const r = await post(`/api/projects/${pid}/participants`, { pseudonym });
  expect(r.statusCode, r.body).toBe(201);
  return r.json() as ParticipantDto;
}
const consent = (pid: string, partId: string, consentStatus: string, recordingPermission: string) =>
  post(`/api/projects/${pid}/participants/${partId}/consent`, { consentStatus, recordingPermission });

describe('participantes con seudónimo (REQ-091)', () => {
  it('REQ-091 una entrada con forma de nombre completo pide confirmación; con ella se acepta', async () => {
    const { p } = await setup();
    const r = await post(`/api/projects/${p.id}/participants`, { pseudonym: 'Ana Rivera' });
    expect(r.statusCode).toBe(400);
    expect(r.body).toMatch(/forma de nombre completo/);
    expect((await post(`/api/projects/${p.id}/participants`, { pseudonym: 'Ana Rivera', confirmPseudonym: true })).statusCode).toBe(201);
    expect((await post(`/api/projects/${p.id}/participants`, { pseudonym: 'ana rivera' })).statusCode).toBe(409);
  });

  it('REQ-091 en el proyecto de demostración se rechaza aunque se confirme', async () => {
    const { p } = await setup();
    t.db.prepare('UPDATE projects SET is_demo = 1 WHERE id = ?').run(p.id);
    const r = await post(`/api/projects/${p.id}/participants`, { pseudonym: 'Ana Rivera', confirmPseudonym: true });
    expect(r.statusCode).toBe(400);
    expect(r.body).toMatch(/demostración/);
    expect((await post(`/api/projects/${p.id}/participants`, { pseudonym: 'P01' })).statusCode).toBe(201);
  });

  it('REQ-090 el consentimiento es un historial de solo anexado', async () => {
    const { p } = await setup();
    const part = await participant(p.id);
    expect(part.consent).toBeNull();
    await consent(p.id, part.id, 'confirmed', 'pending');
    const after = (await consent(p.id, part.id, 'confirmed', 'granted')).json() as ParticipantDto;
    expect(after.consent).toMatchObject({ consentStatus: 'confirmed', recordingPermission: 'granted' });
    expect(after.consentHistory.map((c) => c.recordingPermission)).toEqual(['granted', 'pending']);
    expect(() => t.db.prepare("UPDATE consent_records SET consent_status = 'withdrawn'").run()).toThrow(/solo anexado/);
    expect((await audit(p.id)).filter((a) => a === 'consent.recorded')).toHaveLength(2);
  });
});

describe('sesión (REQ-090)', () => {
  it('AC-040 sin consentimiento y permiso de grabación confirmados el servidor rechaza el audio', async () => {
    const { p } = await setup();
    const part = await participant(p.id);
    const s = (await post(`/api/projects/${p.id}/sessions`, { participantId: part.id })).json() as SessionDto;
    expect(s.canRecord).toBe(false);
    await post(`/api/projects/${p.id}/sessions/${s.id}/actions`, { action: 'start' });
    const media = { origin: 'recorded', mimeType: 'audio/webm;codecs=opus', dataBase64: AUDIO };
    expect((await post(`/api/projects/${p.id}/sessions/${s.id}/media`, media)).statusCode).toBe(409);
    await consent(p.id, part.id, 'confirmed', 'denied');
    expect((await post(`/api/projects/${p.id}/sessions/${s.id}/media`, media)).statusCode).toBe(409);
    await consent(p.id, part.id, 'confirmed', 'granted');
    const ok = await post(`/api/projects/${p.id}/sessions/${s.id}/media`, media);
    expect(ok.statusCode, ok.body).toBe(201);
    const withMedia = ok.json() as SessionDto;
    expect(withMedia.canRecord).toBe(true);
    expect(withMedia.media).toHaveLength(1);
    expect(withMedia.media[0]).toMatchObject({ origin: 'recorded', mimeType: 'audio/webm', synthetic: true });
    // El permiso retirado vuelve a bloquear.
    await consent(p.id, part.id, 'withdrawn', 'granted');
    expect((await post(`/api/projects/${p.id}/sessions/${s.id}/media`, media)).statusCode).toBe(409);
    // El audio vive dentro de data/projects/<id>/media y se sirve con rangos.
    const file = t.db.prepare('SELECT relative_path FROM media_files').get() as { relative_path: string };
    expect(file.relative_path).toMatch(/^media\/[0-9a-f-]{36}\.webm$/);
    expect(existsSync(join(t.dataDir, 'projects', p.id, file.relative_path))).toBe(true);
    const range = await t.app.inject({ method: 'GET', url: `/api/projects/${p.id}/media/${withMedia.media[0]!.id}`, headers: { range: 'bytes=0-4' } });
    expect(range.statusCode).toBe(206);
    expect(range.body).toBe('audio');
    expect(range.headers['content-type']).toBe('audio/webm');
  });

  it('REQ-090 inicio, pausa, reanudación, marcas, progreso de la guía y cierre con resumen pendiente', async () => {
    const { p, v1 } = await setup();
    const part = await participant(p.id);
    const s = (await post(`/api/projects/${p.id}/sessions`, { participantId: part.id })).json() as SessionDto;
    expect(s).toMatchObject({ status: 'planned', guideVersionId: v1.id, guideVersionNumber: 1 });
    expect((await post(`/api/projects/${p.id}/sessions/${s.id}/markers`, { timeMs: 0, kind: 'marker', text: '' })).statusCode).toBe(409);
    expect((await post(`/api/projects/${p.id}/sessions/${s.id}/actions`, { action: 'pause' })).statusCode).toBe(409);
    await post(`/api/projects/${p.id}/sessions/${s.id}/actions`, { action: 'start' });
    await post(`/api/projects/${p.id}/sessions/${s.id}/markers`, { timeMs: 1000, kind: 'marker', text: '' });
    await post(`/api/projects/${p.id}/sessions/${s.id}/markers`, { timeMs: 2000, kind: 'note', text: 'Muestra el teléfono' });
    await post(`/api/projects/${p.id}/sessions/${s.id}/markers`, { timeMs: 3000, kind: 'question_asked', text: '¿Quién le ayudó?' });
    expect((await post(`/api/projects/${p.id}/sessions/${s.id}/markers`, { timeMs: 3000, kind: 'note', text: '' })).statusCode).toBe(400);
    const paused = (await post(`/api/projects/${p.id}/sessions/${s.id}/actions`, { action: 'pause' })).json() as SessionDto;
    expect(paused.status).toBe('paused');
    await post(`/api/projects/${p.id}/sessions/${s.id}/markers`, { timeMs: 3500, kind: 'incident', text: 'Interrupción breve' });
    await post(`/api/projects/${p.id}/sessions/${s.id}/actions`, { action: 'resume' });
    const patched = await t.app.inject({ method: 'PATCH', url: `/api/projects/${p.id}/sessions/${s.id}`, payload: { contextNotes: 'Sala tranquila', coveredItems: [v1.items[0]!.id] } });
    expect(patched.statusCode, patched.body).toBe(200);
    const bad = await t.app.inject({ method: 'PATCH', url: `/api/projects/${p.id}/sessions/${s.id}`, payload: { coveredItems: [p.id] } });
    expect(bad.statusCode).toBe(400);
    const closed = (await post(`/api/projects/${p.id}/sessions/${s.id}/close`, {})).json() as SessionDto;
    expect(closed).toMatchObject({ status: 'closed', summaryStatus: 'pending' });
    expect(closed.markers.map((m) => m.kind)).toEqual(['marker', 'note', 'question_asked', 'incident']);
    expect(closed.summary).toMatch(/Pendiente de revisión/);
    expect(closed.summary).toMatch(/abordadas: 1 de 2/);
    expect(closed.summary).toMatch(/\[00:03\] ¿Quién le ayudó\?/);
    expect((await post(`/api/projects/${p.id}/sessions/${s.id}/markers`, { timeMs: 9000, kind: 'marker', text: '' })).statusCode).toBe(409);
    const confirmed = (await post(`/api/projects/${p.id}/sessions/${s.id}/summary`, { summary: 'Resumen revisado.' })).json() as SessionDto;
    expect(confirmed).toMatchObject({ summaryStatus: 'confirmed', summary: 'Resumen revisado.' });
    expect(await audit(p.id)).toEqual(expect.arrayContaining([
      'session.created', 'session.started', 'session.paused', 'session.resumed', 'session.marker_added', 'session.updated', 'session.closed', 'session.summary_drafted', 'session.summary_confirmed',
    ]));
  });

  it('REQ-132 los identificadores de audio se validan y no salen del proyecto', async () => {
    const { p } = await setup();
    expect((await t.app.inject({ method: 'GET', url: `/api/projects/${p.id}/media/..%2F..%2Fapp.sqlite` })).statusCode).toBe(400);
    expect((await t.app.inject({ method: 'GET', url: `/api/projects/${p.id}/media/${p.id}` })).statusCode).toBe(404);
  });
});

describe('transcripciones (REQ-092 a REQ-094)', () => {
  it('AC-043 corregir una transcripción crea una versión nueva; la anterior se conserva', async () => {
    const { p } = await setup();
    const part = await participant(p.id);
    const r = await post(`/api/projects/${p.id}/transcripts`, { participantId: part.id, text: '[00:05] Investigadora: ¿Cómo empezó?\n\n[00:09] P03: Hace dos anos.' });
    expect(r.statusCode, r.body).toBe(201);
    const v1 = r.json() as TranscriptDto;
    expect(v1.version).toMatchObject({ versionNumber: 1, origin: 'manual' });
    expect(v1.pseudonym).toBe('P03');
    const segments = v1.segments.map(({ startMs, endMs, speaker, text }) => ({ startMs, endMs, speaker, text: text.replace('anos', 'años') }));
    const noReason = await post(`/api/projects/${p.id}/transcripts/${v1.id}/versions`, { baseVersionId: v1.version.id, segments, changeReason: '' });
    expect(noReason.statusCode).toBe(400);
    const v2 = (await post(`/api/projects/${p.id}/transcripts/${v1.id}/versions`, { baseVersionId: v1.version.id, segments, changeReason: 'Ortografía' })).json() as TranscriptDto;
    expect(v2.version).toMatchObject({ versionNumber: 2, origin: 'correction', parentVersionId: v1.version.id, changeReason: 'Ortografía' });
    expect(v2.segments[1]!.text).toBe('Hace dos años.');
    expect(v2.segments[1]!.startMs).toBe(9000);
    const old = (await t.app.inject({ method: 'GET', url: `/api/projects/${p.id}/transcripts/${v1.id}?version=${v1.version.id}` })).json() as TranscriptDto;
    expect(old.segments[1]!.text).toBe('Hace dos anos.');
    // Corregir sobre una versión que ya no es la última se rechaza: nunca se pisa en silencio.
    expect((await post(`/api/projects/${p.id}/transcripts/${v1.id}/versions`, { baseVersionId: v1.version.id, segments, changeReason: 'Otra' })).statusCode).toBe(409);
    // Sin cambios no se crea versión.
    expect((await post(`/api/projects/${p.id}/transcripts/${v1.id}/versions`, { baseVersionId: v2.version.id, segments, changeReason: 'Nada' })).statusCode).toBe(400);
    expect(() => t.db.prepare("UPDATE transcript_segments SET text = 'x'").run()).toThrow(/no se sobrescribe/);
    const list = (await t.app.inject({ method: 'GET', url: `/api/projects/${p.id}/transcripts` })).json() as TranscriptSummaryDto[];
    expect(list[0]).toMatchObject({ versionCount: 2, latest: { versionNumber: 2 } });
    expect(await audit(p.id)).toEqual(expect.arrayContaining(['transcript.created', 'transcript.corrected']));
  });

  it('AC-042 importar VTT y SRT por la API conserva tiempos, hablantes y formato de origen; vincula el audio de la sesión', async () => {
    const { p } = await setup();
    const part = await participant(p.id);
    await consent(p.id, part.id, 'confirmed', 'granted');
    const s = (await post(`/api/projects/${p.id}/sessions`, { participantId: part.id })).json() as SessionDto;
    const withAudio = (await post(`/api/projects/${p.id}/sessions/${s.id}/media`, { origin: 'imported', mimeType: 'audio/wav', filename: 'e.wav', dataBase64: AUDIO })).json() as SessionDto;
    const vtt = (await post(`/api/projects/${p.id}/transcripts/import`, {
      mediaFileId: withAudio.media[0]!.id, filename: 'e.vtt', text: 'WEBVTT\n\n00:00:01.000 --> 00:00:02.000\n<v P03>Hola.',
    })).json() as TranscriptDto;
    expect(vtt).toMatchObject({ sessionId: s.id, participantId: part.id, mediaFileId: withAudio.media[0]!.id, version: { origin: 'imported', sourceFormat: 'vtt' } });
    expect(vtt.segments[0]).toMatchObject({ startMs: 1000, endMs: 2000, speaker: 'P03', text: 'Hola.' });
    const srt = (await post(`/api/projects/${p.id}/transcripts/import`, { filename: 'e.srt', text: '1\n00:00:03,000 --> 00:00:04,000\nP03: Adiós.' })).json() as TranscriptDto;
    expect(srt.segments[0]).toMatchObject({ startMs: 3000, endMs: 4000, speaker: 'P03' });
    expect((await post(`/api/projects/${p.id}/transcripts/import`, { filename: 'e.docx', text: 'x' })).statusCode).toBe(400);
    expect((await post(`/api/projects/${p.id}/transcripts/import`, { filename: 'vacio.vtt', text: 'WEBVTT\n' })).statusCode).toBe(400);
  });

  it('AC-044 local_whisper no disponible: se informa y el flujo manual sigue funcionando', async () => {
    const calls: string[] = [];
    const run: Runner = async (cmd, args) => { calls.push([cmd, ...args].join(' ')); return { code: 1, stdout: '', stderr: "ModuleNotFoundError: No module named 'faster_whisper'" }; };
    const { p } = await setup(createProviders(createLocalWhisper({ run, env: {} })));
    const providers = (await t.app.inject({ method: 'GET', url: '/api/transcription/providers' })).json() as ProviderDto[];
    expect(providers).toEqual([
      { id: 'manual', available: true, status: 'always', engine: null },
      { id: 'local_whisper', available: false, status: 'not_installed', engine: null },
      { id: 'remote', available: false, status: 'disabled', engine: null },
    ]);
    expect(calls[0]).toMatch(/import faster_whisper/);
    const part = await participant(p.id);
    await consent(p.id, part.id, 'confirmed', 'granted');
    const s = (await post(`/api/projects/${p.id}/sessions`, { participantId: part.id })).json() as SessionDto;
    const m = (await post(`/api/projects/${p.id}/sessions/${s.id}/media`, { origin: 'imported', mimeType: 'audio/wav', dataBase64: AUDIO })).json() as SessionDto;
    const local = await post(`/api/projects/${p.id}/transcripts/local`, { mediaFileId: m.media[0]!.id });
    expect(local.statusCode).toBe(409);
    expect(local.body).toMatch(/manual/);
    expect((await post(`/api/projects/${p.id}/transcripts`, { mediaFileId: m.media[0]!.id, text: 'P03: Hola.' })).statusCode).toBe(201);
  });

  it('AC-044 local_whisper detectado: transcribe en local y guarda una versión de origen local_whisper', async () => {
    const run: Runner = async (_cmd, args) =>
      args[0] === '-c'
        ? { code: 0, stdout: '', stderr: '' }
        : { code: 0, stdout: JSON.stringify([{ start: 0.5, end: 2.25, text: ' Hola. ' }, { start: 3, end: 4, text: '' }]), stderr: '' };
    const { p } = await setup(createProviders(createLocalWhisper({ run, env: {} })));
    const providers = (await t.app.inject({ method: 'GET', url: '/api/transcription/providers' })).json() as ProviderDto[];
    expect(providers[1]).toEqual({ id: 'local_whisper', available: true, status: 'detected', engine: 'faster-whisper' });
    const part = await participant(p.id);
    await consent(p.id, part.id, 'confirmed', 'granted');
    const s = (await post(`/api/projects/${p.id}/sessions`, { participantId: part.id })).json() as SessionDto;
    const m = (await post(`/api/projects/${p.id}/sessions/${s.id}/media`, { origin: 'imported', mimeType: 'audio/wav', dataBase64: AUDIO })).json() as SessionDto;
    const r = await post(`/api/projects/${p.id}/transcripts/local`, { mediaFileId: m.media[0]!.id });
    expect(r.statusCode, r.body).toBe(201);
    const tr = r.json() as TranscriptDto;
    expect(tr.version.origin).toBe('local_whisper');
    expect(tr.segments).toEqual([expect.objectContaining({ startMs: 500, endMs: 2250, speaker: null, text: 'Hola.' })]);
    expect(await audit(p.id)).toContain('transcript.transcribed_local');
  });
});
