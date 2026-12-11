import { describe, expect, it } from 'vitest';
import { formatFromFilename, parsePlain, parseSrt, parseTime, parseTranscript, parseVtt, segmentsToText } from '../../src/shared/transcript.ts';
import { formatClock, looksLikeFullName } from '../../src/shared/session.ts';

describe('marcas temporales (REQ-093)', () => {
  it('interpreta horas, minutos, segundos y milésimas con punto o coma', () => {
    expect(parseTime('00:00:01.500')).toBe(1500);
    expect(parseTime('01:02:03,004')).toBe(3_723_004);
    expect(parseTime('02:03')).toBe(123_000);
    expect(parseTime('2:03.4')).toBe(123_400);
    expect(parseTime('00:61')).toBeNull();
    expect(parseTime('abc')).toBeNull();
  });
  it('formatea el reloj', () => {
    expect(formatClock(65_000)).toBe('01:05');
    expect(formatClock(3_723_004)).toBe('1:02:03');
  });
});

describe('AC-042 importación VTT y SRT conserva marcas temporales y hablantes (REQ-094, REQ-093)', () => {
  it('AC-042 VTT: etiquetas de voz, prefijo «Hablante:», notas y cabecera', () => {
    const vtt = [
      'WEBVTT - entrevista sintética', '',
      'NOTE esto es un comentario', '',
      '1', '00:00:01.000 --> 00:00:04.250 align:start', '<v Investigadora>¿Podría contarme cómo usa la banca en línea?</v>', '',
      '00:00:04.500 --> 00:00:09.000', '<v.loud P03>Pues la uso poco,', 'casi siempre con ayuda.', '',
      '00:10.000 --> 00:12.000', 'Investigadora: ¿Con ayuda de quién?', '',
      '00:00:12.500 --> 00:00:15.000', '<v P03>De mi hija.</v>', '<v Investigadora>Entiendo.</v>',
    ].join('\r\n');
    const { segments, warnings } = parseVtt(vtt);
    expect(warnings).toEqual([]);
    expect(segments).toEqual([
      { startMs: 1000, endMs: 4250, speaker: 'Investigadora', text: '¿Podría contarme cómo usa la banca en línea?' },
      { startMs: 4500, endMs: 9000, speaker: 'P03', text: 'Pues la uso poco, casi siempre con ayuda.' },
      { startMs: 10_000, endMs: 12_000, speaker: 'Investigadora', text: '¿Con ayuda de quién?' },
      { startMs: 12_500, endMs: 15_000, speaker: 'P03', text: 'De mi hija.' },
      { startMs: 12_500, endMs: 15_000, speaker: 'Investigadora', text: 'Entiendo.' },
    ]);
  });

  it('AC-042 SRT: índices, comas en milésimas, varias líneas y hablantes', () => {
    const srt = String.fromCharCode(0xfeff) + '1\n00:00:01,000 --> 00:00:03,500\nP03: Me cuesta encontrar\nlos menús.\n\n2\n00:00:04,000 --> 00:00:06,000\n[Investigadora] ¿Qué menús?\n\n3\n00:00:07,000 --> 00:00:08,000\nSin hablante indicado.\n\n4\nmarca rota\ntexto\n';
    const { segments, warnings } = parseSrt(srt);
    expect(segments).toEqual([
      { startMs: 1000, endMs: 3500, speaker: 'P03', text: 'Me cuesta encontrar los menús.' },
      { startMs: 4000, endMs: 6000, speaker: 'Investigadora', text: '¿Qué menús?' },
      { startMs: 7000, endMs: 8000, speaker: null, text: 'Sin hablante indicado.' },
    ]);
    expect(warnings).toHaveLength(1);
  });

  it('AC-042 el formato sale de la extensión y se rechazan otros', () => {
    expect(formatFromFilename('e1.VTT')).toBe('vtt');
    expect(formatFromFilename('e1.srt')).toBe('srt');
    expect(formatFromFilename('notas.markdown')).toBe('md');
    expect(() => formatFromFilename('audio.mp3')).toThrow(/Formato no admitido/);
  });
});

describe('texto plano y Markdown (REQ-094)', () => {
  it('marcas opcionales y hablantes; las líneas sin marca continúan el segmento', () => {
    const txt = '[00:00:05] Investigadora: ¿Cómo empezó?\n(01:10) P03: Hace dos años.\nSeguía con dudas.\n\nUn párrafo sin hablante.';
    expect(parsePlain(txt).segments).toEqual([
      { startMs: 5000, endMs: null, speaker: 'Investigadora', text: '¿Cómo empezó?' },
      { startMs: 70_000, endMs: null, speaker: 'P03', text: 'Hace dos años. Seguía con dudas.' },
      { startMs: null, endMs: null, speaker: null, text: 'Un párrafo sin hablante.' },
    ]);
  });
  it('Markdown: ignora títulos y quita negritas y viñetas', () => {
    const md = '# Entrevista P03\n\n**Investigadora:** ¿Cómo empezó?\n\n- **P03:** Hace dos años.';
    expect(parseTranscript(md, 'md').segments).toEqual([
      { startMs: null, endMs: null, speaker: 'Investigadora', text: '¿Cómo empezó?' },
      { startMs: null, endMs: null, speaker: 'P03', text: 'Hace dos años.' },
    ]);
  });
  it('ida y vuelta entre segmentos y texto editable', () => {
    const segs = [{ startMs: 5000, endMs: null, speaker: 'P03', text: 'Hola.' }, { startMs: null, endMs: null, speaker: null, text: 'Sigue.' }];
    expect(parsePlain(segmentsToText(segs, formatClock)).segments).toEqual(segs);
  });
});

describe('REQ-091 forma de nombre completo', () => {
  it.each([['Ana Rivera', true], ['María de la Cruz', true], ['José Luis Pérez', true], ['P03', false], ['Participante A', false], ['Lirio', false], ['Persona Siete', false], ['ana rivera', false]])(
    'REQ-091 «%s» → %s',
    (text, expected) => expect(looksLikeFullName(text)).toBe(expected),
  );
});
