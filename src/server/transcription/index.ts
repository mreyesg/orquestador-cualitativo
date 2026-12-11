import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { ProviderDto, ProviderId, TranscriptSegment } from '../../shared/transcript.ts';

/**
 * REQ-092. Proveedores de transcripción.
 * - manual: siempre disponible; la persona investigadora escribe o pega el texto.
 * - local_whisper: faster-whisper (Python) o whisper.cpp, detectados en tiempo de ejecución. Todo en local.
 * - remote: solo el esqueleto. Desactivado: el prototipo no envía audio fuera del equipo.
 */
export interface TranscriptionProvider {
  id: ProviderId;
  status(): Promise<ProviderDto>;
}

export interface LocalWhisperProvider extends TranscriptionProvider {
  id: 'local_whisper';
  transcribe(audioPath: string): Promise<TranscriptSegment[]>;
}

export interface RunResult { code: number | null; stdout: string; stderr: string }
export type Runner = (cmd: string, args: string[], timeoutMs: number) => Promise<RunResult>;

export const runCommand: Runner = (cmd, args, timeoutMs) =>
  new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let child;
    try {
      child = spawn(cmd, args, { windowsHide: true, timeout: timeoutMs });
    } catch (e) {
      resolve({ code: null, stdout, stderr: (e as Error).message });
      return;
    }
    child.stdout.on('data', (d: Buffer) => (stdout += d.toString('utf8')));
    child.stderr.on('data', (d: Buffer) => (stderr += d.toString('utf8')));
    child.on('error', (e) => resolve({ code: null, stdout, stderr: e.message }));
    child.on('close', (code) => resolve({ code, stdout, stderr }));
  });

export const manualProvider: TranscriptionProvider = {
  id: 'manual',
  status: async () => ({ id: 'manual', available: true, status: 'always', engine: null }),
};

export const remoteProvider: TranscriptionProvider = {
  id: 'remote',
  // Esqueleto sin implementación: requeriría activación explícita, un proveedor elegido por la persona
  // usuaria y una clave en el servidor (D-031). Nunca se activa por defecto.
  status: async () => ({ id: 'remote', available: false, status: 'disabled', engine: null }),
};

const SCRIPT = fileURLToPath(new URL('./faster_whisper_transcribe.py', import.meta.url));

export interface LocalWhisperOptions {
  run?: Runner;
  env?: NodeJS.ProcessEnv;
  /** Ruta del script Python de faster-whisper (inyectable en pruebas). */
  script?: string;
}

/** Detecta faster-whisper (import en Python) o un binario whisper.cpp indicado en WHISPER_CPP_BIN. La detección se cachea. */
export function createLocalWhisper({ run = runCommand, env = process.env, script = SCRIPT }: LocalWhisperOptions = {}): LocalWhisperProvider {
  const python = env.PYTHON ?? (process.platform === 'win32' ? 'python' : 'python3');
  const model = env.WHISPER_MODEL ?? 'small';
  let detected: Promise<'faster-whisper' | 'whisper.cpp' | null> | null = null;

  const detect = () =>
    (detected ??= (async () => {
      if (env.LOCAL_WHISPER === 'off') return null;
      const py = await run(python, ['-c', 'import faster_whisper'], 15_000);
      if (py.code === 0) return 'faster-whisper' as const;
      const bin = env.WHISPER_CPP_BIN;
      if (bin && existsSync(bin)) return 'whisper.cpp' as const;
      return null;
    })());

  return {
    id: 'local_whisper',
    async status() {
      const engine = await detect();
      return { id: 'local_whisper', available: engine !== null, status: engine ? 'detected' : 'not_installed', engine };
    },
    async transcribe(audioPath) {
      const engine = await detect();
      if (engine === null) throw new ProviderUnavailableError();
      if (engine === 'whisper.cpp') return transcribeWhisperCpp(run, env.WHISPER_CPP_BIN!, env.WHISPER_CPP_MODEL, audioPath);
      const r = await run(python, ['-I', script, audioPath, model], 60 * 60 * 1000);
      if (r.code !== 0) throw new Error(`faster-whisper falló: ${r.stderr.trim().split('\n').pop() ?? 'sin detalle'}`);
      return parseSegmentsJson(r.stdout);
    },
  };
}

async function transcribeWhisperCpp(run: Runner, bin: string, modelPath: string | undefined, audioPath: string): Promise<TranscriptSegment[]> {
  if (!modelPath) throw new Error('Falta WHISPER_CPP_MODEL con la ruta del modelo de whisper.cpp');
  const dir = await mkdtemp(join(tmpdir(), 'whispercpp-'));
  try {
    const base = join(dir, 'out');
    const r = await run(bin, ['-m', modelPath, '-f', audioPath, '-l', 'auto', '-oj', '-of', base, '-np'], 60 * 60 * 1000);
    if (r.code !== 0) throw new Error(`whisper.cpp falló: ${r.stderr.trim().split('\n').pop() ?? 'sin detalle'}`);
    const json = JSON.parse(await readFile(`${base}.json`, 'utf8')) as { transcription?: { offsets: { from: number; to: number }; text: string }[] };
    return (json.transcription ?? [])
      .map((s) => ({ startMs: s.offsets.from, endMs: s.offsets.to, speaker: null, text: s.text.trim() }))
      .filter((s) => s.text);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Salida del script: JSON con [{start, end, text}] en segundos. La transcripción automática no identifica hablantes. */
export function parseSegmentsJson(stdout: string): TranscriptSegment[] {
  const rows = JSON.parse(stdout) as { start: number; end: number; text: string }[];
  return rows
    .map((s) => ({ startMs: Math.round(s.start * 1000), endMs: Math.round(s.end * 1000), speaker: null, text: String(s.text).trim() }))
    .filter((s) => s.text);
}

export class ProviderUnavailableError extends Error {
  readonly statusCode = 409;
  constructor() {
    super('La transcripción local no está disponible en este equipo. Usa la transcripción manual o importa un archivo.');
    this.name = 'ProviderUnavailableError';
  }
}

export interface TranscriptionProviders {
  localWhisper: LocalWhisperProvider;
  list(): Promise<ProviderDto[]>;
}

export function createProviders(localWhisper: LocalWhisperProvider = createLocalWhisper()): TranscriptionProviders {
  return {
    localWhisper,
    list: () => Promise.all([manualProvider.status(), localWhisper.status(), remoteProvider.status()]),
  };
}
