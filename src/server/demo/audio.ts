/**
 * Audio sintético de demostración (REQ-140, D-042).
 *
 * No hay un TTS local instalado (D-008), así que el audio es un archivo de prueba sin voz humana:
 * un tono suave durante cada turno de la transcripción (más agudo para quien entrevista) y
 * silencio entre turnos. Sirve para probar el reproductor y el salto a la marca temporal de cada
 * segmento; la transcripción correspondiente se escribió a mano.
 */

export interface ToneTurn { startMs: number; endMs: number; interviewer: boolean }

const SAMPLE_RATE = 8000;

/** WAV PCM de 8 bits, mono, 8 kHz. Determinista: los mismos turnos producen los mismos bytes. */
export function toneWav(turns: ToneTurn[], totalMs: number): Buffer {
  const samples = Math.ceil((totalMs / 1000) * SAMPLE_RATE);
  const data = Buffer.alloc(samples, 128);
  const fade = SAMPLE_RATE * 0.05;
  for (const t of turns) {
    const from = Math.floor((t.startMs / 1000) * SAMPLE_RATE);
    const to = Math.min(samples, Math.floor((t.endMs / 1000) * SAMPLE_RATE));
    const freq = t.interviewer ? 440 : 330;
    for (let i = from; i < to; i++) {
      const envelope = Math.min(1, (i - from) / fade, (to - i) / fade);
      data[i] = 128 + Math.round(40 * envelope * Math.sin((2 * Math.PI * freq * (i - from)) / SAMPLE_RATE));
    }
  }
  const header = Buffer.alloc(44);
  header.write('RIFF', 0, 'ascii');
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8, 'ascii');
  header.write('fmt ', 12, 'ascii');
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(SAMPLE_RATE, 24);
  header.writeUInt32LE(SAMPLE_RATE, 28);
  header.writeUInt16LE(1, 32);
  header.writeUInt16LE(8, 34);
  header.write('data', 36, 'ascii');
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}
