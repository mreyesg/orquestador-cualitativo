/**
 * Proyecto sintético de demostración (REQ-140 a REQ-142, D-042).
 *
 * Se construye a través de la API (`app.inject`), con las mismas validaciones y la misma bitácora
 * que produce la interfaz. Todo el contenido es inventado; los textos están en `demo/project/`.
 * Las sugerencias de IA salen siempre del proveedor de demostración: el seed nunca envía datos
 * fuera del equipo.
 */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { FastifyInstance } from 'fastify';
import type { Db } from '../db/index.ts';
import type { GuideVersionDto, ImportResult, ProjectDetail, ReviewDto } from '../../shared/api.ts';
import type { CategoryDto, CodeDto, InterpretationDto, SuggestionDto } from '../../shared/analysis.ts';
import type { PertinenceDto, PilotDto } from '../../shared/api.ts';
import type { ParticipantDto, SessionDto } from '../../shared/session.ts';
import type { TranscriptDto } from '../../shared/transcript.ts';
import { isInterviewerSpeaker } from '../../shared/analysis.ts';
import { parseVtt } from '../../shared/transcript.ts';
import { toneWav } from './audio.ts';

export const DEMO_TITLE = 'Servicios digitales en la vida adulta (demostración)';

export interface SeedResult { projectId: string; created: boolean; replaced: boolean }

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

class SeedError extends Error {}

export function findDemoProject(db: Db): { id: string; title: string } | null {
  return (db.prepare('SELECT id, title FROM projects WHERE is_demo = 1 ORDER BY created_at LIMIT 1').get() as { id: string; title: string } | undefined) ?? null;
}

/**
 * Crea el proyecto de demostración si no existe. Con `reset`, borra el proyecto de demostración
 * existente (y solo ese) y lo vuelve a crear. Nunca toca otros proyectos.
 */
export async function seedDemo(app: FastifyInstance, db: Db, opts: { reset?: boolean; contentDir?: string } = {}): Promise<SeedResult> {
  const existing = findDemoProject(db);
  if (existing && !opts.reset) return { projectId: existing.id, created: false, replaced: false };

  const call = async <T>(method: Method, url: string, payload?: object): Promise<T> => {
    const r = await app.inject({ method, url, ...(payload ? { payload } : {}) });
    if (r.statusCode >= 300) throw new SeedError(`${method} ${url} → ${r.statusCode}: ${r.body}`);
    return (r.body ? r.json() : undefined) as T;
  };
  if (existing) await call('DELETE', `/api/projects/${existing.id}`, { confirmTitle: existing.title });

  const dir = opts.contentDir ?? resolve('demo/project');
  const text = (f: string) => readFileSync(join(dir, f), 'utf8');

  // ---------- expediente y diseño ----------
  const p = await call<ProjectDetail>('POST', '/api/projects', { title: DEMO_TITLE, entryPoint: 'import_guide' });
  db.prepare('UPDATE projects SET is_demo = 1 WHERE id = ?').run(p.id);
  const api = `/api/projects/${p.id}`;

  // El borrador importado completa preguntas, objetivo y algunos campos con estado «pendiente».
  const imported = await call<ImportResult>('POST', `${api}/guide/import`, { text: text('guia-borrador.md'), filename: 'guia-borrador.md' });
  await call('PUT', `${api}/fields`, {
    fields: [
      { key: 'problem', value: 'Muchos trámites cotidianos pasaron a canales digitales; interesa cómo los viven las personas adultas que no se consideran expertas (planteamiento ficticio de demostración).', status: 'confirmed' },
      { key: 'purpose', value: 'Comprender cómo personas adultas describen y usan servicios digitales cotidianos, y con qué apoyos.', status: 'confirmed' },
      { key: 'perspective', value: 'Interpretativa; atención a cómo las personas se describen y a lo que relatan hacer.', status: 'pending' },
      { key: 'design', value: 'Entrevistas semiestructuradas individuales; análisis con matriz Framework.', status: 'confirmed' },
      { key: 'sample', value: 'Cinco participantes ficticios (P01 a P05), datos inventados para la demostración.', status: 'confirmed' },
      { key: 'recruitment', value: null, status: 'not_applicable' },
      { key: 'authorization_status', value: null, status: 'unknown' },
    ],
  });
  await call('POST', `${api}/objectives`, { text: 'Identificar los apoyos con que las personas aprendieron a usar servicios digitales.' });

  const pert = await call<PertinenceDto>('POST', `${api}/pertinence`, {
    knowledgeType: 'experiences_meanings', claims: 'understand_perspectives', contextImportance: 'high', needExplore: 'yes',
    needQuantification: 'no', participantAccess: 'feasible', resources: 'limited',
  });
  await call('POST', `${api}/pertinence/${pert.id}/decision`, { decision: 'follow' });

  // ---------- guía: revisión del borrador con cambios aceptados, editados y rechazados ----------
  const review = await call<ReviewDto>('POST', `${api}/guide/versions/${imported.version.id}/review`);
  const decided = { accepted: 0, modified: 0, rejected: 0 };
  // Reescrituras decididas por la «persona investigadora» de la demostración para cada pregunta señalada.
  const rewrites: [RegExp, string][] = [
    [/banca en línea\?$/, 'Cuénteme cómo usa la banca en línea en su día a día.'],
    [/^¿No cree/, '¿Cómo describiría su experiencia con los trámites en línea?'],
  ];
  for (const c of review.changes) {
    let payload: { decision: 'accepted' | 'modified' | 'rejected'; finalText?: string };
    const rewrite = rewrites.find(([re]) => re.test(c.originalText ?? ''));
    if (rewrite) payload = { decision: 'modified', finalText: rewrite[1] };
    else if (c.proposedText && c.changeKind !== 'delete') payload = { decision: 'accepted' };
    // Cambios sin redacción propuesta (p. ej. la pregunta de cierre o huecos de cobertura): se mantienen como están.
    else payload = { decision: 'rejected' };
    await call('PATCH', `${api}/guide/changes/${c.id}`, payload);
    decided[payload.decision]++;
  }
  if (!decided.accepted || !decided.modified || !decided.rejected) throw new SeedError(`La revisión de la guía no produjo los tres tipos de decisión: ${JSON.stringify(decided)}`);
  const revised = await call<GuideVersionDto>('POST', `${api}/guide/reviews/${review.id}/apply`);

  // ---------- protocolo, plantillas y pilotaje ----------
  await call('POST', `${api}/protocol`, {
    content: {
      fields: {
        modality: 'Presencial en un espacio tranquilo o por videollamada, según prefiera cada persona.',
        privacy: 'Sala sin terceros; en videollamada, la persona elige un lugar donde pueda hablar con libertad.',
        recording: 'Solo con permiso de grabación; si se deniega, notas de campo ampliadas tras la sesión.',
        duration: '45 minutos, con pausa si la persona la pide.',
      },
      artifacts: [{ name: 'Línea de tiempo de trámites', purpose: 'Ayudar a recordar trámites recientes.', instructions: 'La persona marca en una línea los trámites del último mes.' }],
    },
  });
  await call('POST', `${api}/templates/consent_template`, { text: 'Borrador sintético de consentimiento para la demostración. Debe revisarlo el comité o la instancia que corresponda.' });
  const pilot = await call<PilotDto>('POST', `${api}/pilots`, {
    label: 'Piloto 1', conductedOn: null, guideVersionId: revised.id, actualMinutes: 52,
    observations: { clarity: 'La pregunta sobre preocupaciones se entendió como pregunta sobre salud.', duration: 'Se pasó de 45 a 52 minutos.' },
  });
  const pilotItems = revised.items.map((i) => ({
    text: /preocupa/i.test(i.text) ? '¿Qué le preocupa cuando usa servicios digitales para pagos o trámites?' : i.text,
    itemType: i.itemType, researchQuestionId: i.researchQuestionId, objectiveId: i.objectiveId,
    expectedEvidence: i.expectedEvidence, languageNotes: i.languageNotes, estimatedMinutes: i.estimatedMinutes,
  }));
  const { version: guide } = await call<{ version: GuideVersionDto }>('POST', `${api}/pilots/${pilot.id}/revision`, { items: pilotItems, changeReason: 'Precisar la pregunta sobre preocupaciones tras el piloto' });

  // ---------- participantes, consentimiento y sesiones ----------
  const participants: Record<string, ParticipantDto> = {};
  for (const ps of ['P01', 'P02', 'P03', 'P04', 'P05']) {
    participants[ps] = await call<ParticipantDto>('POST', `${api}/participants`, { pseudonym: ps, notes: 'Participante ficticio.' });
    const denied = ps === 'P04';
    await call('POST', `${api}/participants/${participants[ps].id}/consent`, {
      consentStatus: 'confirmed', recordingPermission: denied ? 'denied' : 'granted',
      ...(denied ? { notes: 'Acepta participar sin grabación; se toman notas.' } : {}),
    });
  }
  const sessions: Record<string, SessionDto> = {};
  for (const ps of Object.keys(participants)) {
    const s = await call<SessionDto>('POST', `${api}/sessions`, { participantId: participants[ps]!.id, guideVersionId: guide.id, modality: ps === 'P03' ? 'Presencial' : 'Videollamada' });
    await call('POST', `${api}/sessions/${s.id}/actions`, { action: 'start' });
    sessions[ps] = s;
  }

  // P01: audio de prueba sin voz, sincronizado con su transcripción.
  const p01Vtt = text('p01.vtt');
  const turns = parseVtt(p01Vtt).segments.map((s) => ({ startMs: s.startMs ?? 0, endMs: s.endMs ?? 0, interviewer: isInterviewerSpeaker(s.speaker) }));
  const totalMs = Math.max(...turns.map((t) => t.endMs)) + 1000;
  const s1 = sessions.P01!;
  await call('POST', `${api}/sessions/${s1.id}/markers`, { timeMs: 15_000, kind: 'question_asked', text: '¿Cómo aprendió a hacerlo?', guideItemId: guide.items[4]?.id ?? null });
  await call('POST', `${api}/sessions/${s1.id}/markers`, { timeMs: 36_000, kind: 'note', text: 'Menciona a una vecina que perdió dinero; volver sobre este tramo.' });
  const withAudio = await call<SessionDto>('POST', `${api}/sessions/${s1.id}/media`, {
    origin: 'imported', mimeType: 'audio/wav', filename: 'p01-audio-sintetico-sin-voz.wav', durationMs: totalMs,
    dataBase64: toneWav(turns, totalMs).toString('base64'),
  });
  await call('PATCH', `${api}/sessions/${s1.id}`, { contextNotes: 'Audio de prueba sin voz humana: tonos en los turnos de la transcripción.' });
  await call('PATCH', `${api}/sessions/${sessions.P04!.id}`, { incidents: 'Sin grabación por decisión de la persona; transcripción hecha a partir de notas.' });
  for (const ps of Object.keys(sessions)) {
    await call('POST', `${api}/sessions/${sessions[ps]!.id}/close`);
    if (ps !== 'P05') await call('POST', `${api}/sessions/${sessions[ps]!.id}/summary`, { summary: `Resumen revisado de la sesión de ${ps} (sintético).` });
  }

  // ---------- transcripciones ----------
  const tr: Record<string, TranscriptDto> = {};
  tr.P01 = await call<TranscriptDto>('POST', `${api}/transcripts/import`, { sessionId: s1.id, mediaFileId: withAudio.media[0]!.id, filename: 'p01.vtt', text: p01Vtt });
  for (const ps of ['P02', 'P03', 'P05']) {
    tr[ps] = await call<TranscriptDto>('POST', `${api}/transcripts/import`, { sessionId: sessions[ps]!.id, filename: `${ps.toLowerCase()}.vtt`, text: text(`${ps.toLowerCase()}.vtt`) });
  }
  tr.P04 = await call<TranscriptDto>('POST', `${api}/transcripts`, { sessionId: sessions.P04!.id, text: text('p04-notas.txt') });
  // Corrección versionada: la versión 1 se conserva.
  const p03 = tr.P03!;
  tr.P03 = await call<TranscriptDto>('POST', `${api}/transcripts/${p03.id}/versions`, {
    baseVersionId: p03.version.id,
    segments: p03.segments.map((s) => ({ startMs: s.startMs, endMs: s.endMs, speaker: s.speaker, text: s.text.replace('ofisina', 'oficina') })),
    changeReason: 'Ortografía',
  });

  const seg = (ps: string, includes: string) => {
    const s = tr[ps]!.segments.find((x) => x.text.includes(includes));
    if (!s) throw new SeedError(`No hay un segmento de ${ps} con «${includes}»`);
    return s.id;
  };

  // ---------- sugerencias de IA: una aceptada, una modificada, una rechazada; el resto, por revisar ----------
  const sugg = await call<SuggestionDto[]>('POST', `${api}/ai/suggestions`, { transcriptId: tr.P01.id });
  const byLabel = (l: string) => {
    const s = sugg.find((x) => x.payload.label === l);
    if (!s) throw new SeedError(`El proveedor de demostración no sugirió «${l}»`);
    return s;
  };
  await call('POST', `${api}/ai/suggestions/${byLabel('Apoyo de otras personas').id}/decision`, { decision: 'accept' });
  await call('POST', `${api}/ai/suggestions/${byLabel('Menciones de seguridad, fraude y contraseñas').id}/decision`, {
    decision: 'modify', label: 'Temor al fraude expresado',
    definition: 'Fragmentos en que la persona expresa temor a fraudes o estafas y lo que hace por ello.',
    segmentIds: [seg('P01', 'fraude')],
  });
  await call('POST', `${api}/ai/suggestions/${byLabel('Rutinas de uso').id}/decision`, { decision: 'reject', reason: 'Prefiero nombrar lo que relatan hacer con regularidad, no la idea de rutina; lo recoge el código «Uso frecuente descrito».' });

  // ---------- libro de códigos ----------
  const codes = Object.fromEntries((await call<{ codes: CodeDto[] }>('GET', `${api}/analysis`)).codes.map((c) => [c.label, c]));
  const newCode = async (label: string, definition: string) => (codes[label] = await call<CodeDto>('POST', `${api}/codes`, { label, definition }));
  await newCode('Se describe como poco hábil', 'La persona se describe como poco hábil con la tecnología. Recoge lo que dice; no evalúa su habilidad.');
  await newCode('Uso frecuente descrito', 'La persona relata trámites o pagos digitales que hace con regularidad.');
  await newCode('Aprendizaje sin ayuda', 'La persona relata que aprendió por su cuenta, sin que nadie le enseñara.');
  await newCode('Barreras de conexión o del sistema', 'Falta de señal, sistemas que no funcionan u otras condiciones que obligan a otra vía.');
  await newCode('Atención en persona', 'La persona recurre o prefiere acudir a una oficina o sucursal.');
  const apply = (label: string, segmentIds: string[]) => call('POST', `${api}/code-applications`, { codeId: codes[label]!.id, segmentIds });
  await apply('Apoyo de otras personas', [seg('P02', 'Mi hija me ayudó'), seg('P03', 'Mi esposo me ayuda'), seg('P04', 'compañera del trabajo')]);
  await apply('Se describe como poco hábil', [seg('P02', 'no soy de tecnología'), seg('P04', 'no me considero buena')]);
  await apply('Uso frecuente descrito', [seg('P01', 'Pago la factura'), seg('P02', 'transferencia del alquiler'), seg('P04', 'Renové el pasaporte')]);
  await apply('Aprendizaje sin ayuda', [seg('P05', 'Nadie me enseñó')]);
  await apply('Barreras de conexión o del sistema', [seg('P03', 'poca señal'), seg('P03', 'hacer fila')]);
  await apply('Atención en persona', [seg('P01', 'sucursal'), seg('P03', 'en persona')]);

  // ---------- categorías deductivas (desde la guía) y emergentes ----------
  const item = (re: RegExp) => {
    const i = guide.items.find((x) => re.test(x.text));
    if (!i) throw new SeedError(`La guía no tiene un ítem que cumpla ${re}`);
    return i.id;
  };
  const category = async (label: string, kind: 'deductive' | 'emergent', codeLabels: string[], sourceGuideItemId?: string, definition?: string) => {
    const c = await call<CategoryDto>('POST', `${api}/categories`, { label, kind, definition: definition ?? null, ...(sourceGuideItemId ? { sourceGuideItemId } : {}) });
    await call('PUT', `${api}/categories/${c.id}/codes`, { codeIds: codeLabels.map((l) => codes[l]!.id) });
    return c;
  };
  const learning = await category('Cómo aprendieron', 'deductive', ['Apoyo de otras personas', 'Aprendizaje sin ayuda'], item(/aprendió/i));
  const worries = await category('Preocupaciones al usar servicios digitales', 'deductive', ['Temor al fraude expresado'], item(/preocupa/i));
  const gap = await category('Distancia entre cómo se describen y lo que relatan hacer', 'emergent', ['Se describe como poco hábil', 'Uso frecuente descrito'], undefined,
    'Surgió al leer las entrevistas: se refiere a lo que las personas dicen de sí mismas y a lo que relatan, no a su habilidad.');
  const context = await category('Condiciones del entorno', 'emergent', ['Barreras de conexión o del sistema', 'Atención en persona']);

  // ---------- matriz Framework ----------
  const cell = (ps: string, cat: CategoryDto, summary: string, segmentIds: string[]) =>
    call('PUT', `${api}/matrix/cells`, { participantId: participants[ps]!.id, categoryId: cat.id, summary, segmentIds });
  await cell('P01', learning, 'Su nieto le enseñó; todavía le pide ayuda cuando cambia la pantalla.', [seg('P01', 'Mi nieto')]);
  await cell('P02', learning, 'Su hija le instaló la aplicación; lo demás lo aprendió sola.', [seg('P02', 'Mi hija me ayudó')]);
  await cell('P03', learning, 'Su esposo le ayuda con los formularios largos.', [seg('P03', 'Mi esposo me ayuda')]);
  await cell('P04', learning, 'Una compañera le indicó dónde estaba el formulario.', [seg('P04', 'compañera del trabajo')]);
  await cell('P05', learning, 'Aprendió solo, con videos y probando.', [seg('P05', 'Nadie me enseñó')]);
  await cell('P02', gap, 'Dice no ser «de tecnología» y relata transferencias semanales.', [seg('P02', 'no soy de tecnología'), seg('P02', 'transferencia del alquiler')]);
  await cell('P04', gap, 'No se considera buena con esto y renovó el pasaporte en línea.', [seg('P04', 'no me considero buena'), seg('P04', 'Renové el pasaporte')]);
  await cell('P01', worries, 'Dice que le da miedo un fraude tras lo que le pasó a una vecina.', [seg('P01', 'fraude')]);
  await cell('P03', context, 'Poca señal y un sistema sin sus datos llevan a P03 a la oficina.', [seg('P03', 'poca señal'), seg('P03', 'hacer fila')]);

  // ---------- memos ----------
  await call('POST', `${api}/memos`, { title: 'Reflexividad', body: 'Esperaba encontrar rechazo a lo digital; en mi primera lectura aparece sobre todo uso cotidiano con apoyos. Vigilar que esa expectativa no oriente la codificación.', targetType: 'project' });
  await call('POST', `${api}/memos`, { title: 'Autodescripción', body: '¿Cómo influye la situación de entrevista en cómo se describen? Ver explicación alternativa.', targetType: 'category', targetId: gap.id });
  await call('POST', `${api}/memos`, { title: 'P04 sin grabación', body: 'Los fragmentos de P04 son notas reconstruidas tras la sesión, no palabras textuales; no tienen marca temporal.', targetType: 'participant', targetId: participants.P04!.id });

  // ---------- interpretaciones, alternativa, caso negativo y límites ----------
  const interp = (kind: string, textValue: string, evidence: { segmentId: string; quote: string }[]) =>
    call<InterpretationDto>('POST', `${api}/interpretations`, { kind, text: textValue, evidence });
  const help = await interp('interpretation', 'La ayuda de un familiar aparece al comenzar a usar los servicios (P01, P02).', [
    { segmentId: seg('P01', 'Mi nieto'), quote: 'Mi nieto me enseñó la primera vez' },
    { segmentId: seg('P02', 'Mi hija me ayudó'), quote: 'Mi hija me ayudó a instalar la aplicación' },
  ]);
  await call('PATCH', `${api}/interpretations/${help.id}`, {
    text: 'La ayuda de otra persona aparece en varios relatos con formas distintas: al empezar (P01, P02) y, en P01, de forma continuada cuando cambia la pantalla.',
    status: 'revised', reason: 'P01 sigue pidiendo ayuda; P03 y P04 la describen para tareas concretas (ver la matriz).',
  });
  await interp('interpretation', 'Algunas personas se describen como poco hábiles con la tecnología mientras relatan trámites en línea que hacen por su cuenta. La lectura se refiere a cómo se describen, no a su habilidad.', [
    { segmentId: seg('P02', 'no soy de tecnología'), quote: 'Yo no soy de tecnología' },
    { segmentId: seg('P02', 'transferencia del alquiler'), quote: 'Hice la transferencia del alquiler desde el celular, como cada semana' },
    { segmentId: seg('P04', 'no me considero buena'), quote: 'no me considero buena con esto' },
  ]);
  await interp('alternative_explanation', 'Que se describan como poco hábiles puede responder a la situación de entrevista (cortesía, ideas sobre la edad) más que a cómo se describen en otros contextos.', []);
  await interp('negative_case', 'P05 aprendió sin ayuda y prefiere la vía digital incluso para trámites grandes; no encaja con la lectura provisional sobre la ayuda al comenzar y contrasta con P01, que prefiere la sucursal para trámites grandes.', [
    { segmentId: seg('P05', 'Nadie me enseñó'), quote: 'Nadie me enseñó. Aprendí solo' },
    { segmentId: seg('P05', 'prefiero hacerlo todo en línea'), quote: 'prefiero hacerlo todo en línea' },
  ]);
  const age = await interp('interpretation', 'La preferencia por la oficina se explica por la edad.', [{ segmentId: seg('P01', 'sucursal'), quote: 'prefiero ir a la sucursal' }]);
  await call('PATCH', `${api}/interpretations/${age.id}`, { status: 'discarded', reason: 'Los datos no dan base para atribuirlo a la edad; P03 lo vincula a la falta de señal.' });
  await interp('limit', 'Cinco entrevistas sintéticas de un contexto ficticio. Los datos son inventados con fines de demostración y no permiten conclusiones sobre ninguna población.', []);
  await interp('limit', 'Los fragmentos de P04 son notas reconstruidas tras la sesión, no citas literales; no tienen marca temporal.', [{ segmentId: seg('P04', 'Renové el pasaporte'), quote: 'Renové el pasaporte por internet' }]);

  // ---------- lista COREQ/SRQR e informe ----------
  await call('PUT', `${api}/checklist/coreq/coreq-29`, { status: 'reported', location: 'Informe, sección Interpretaciones' });
  await call('PUT', `${api}/checklist/coreq/coreq-12`, { status: 'reported', location: 'Informe, sección Método' });
  await call('PUT', `${api}/checklist/coreq/coreq-19`, { status: 'reported', location: 'Informe, sección Límites (P04 sin grabación)' });
  await call('PUT', `${api}/checklist/coreq/coreq-17`, { status: 'pending', location: '' });
  await call('PUT', `${api}/checklist/srqr/srqr-21`, { status: 'reported', location: 'Informe: sin financiación (datos sintéticos)' });
  await call('POST', `${api}/reports`);

  return { projectId: p.id, created: true, replaced: !!existing };
}
