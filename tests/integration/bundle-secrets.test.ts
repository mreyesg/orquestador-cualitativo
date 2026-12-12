import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';

const SENTINEL = 'sk-centinela-no-debe-aparecer-7f3a9c';
const outDir = mkdtempSync(join(tmpdir(), 'orq-bundle-'));
afterAll(() => rmSync(outDir, { recursive: true, force: true }));

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : [p];
  });
}

describe('secretos fuera del cliente (REQ-114)', () => {
  it('AC-055 la clave de IA no aparece en el bundle del cliente aunque esté en el entorno de compilación', () => {
    execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', outDir, '--emptyOutDir', '--logLevel', 'error'], {
      env: { ...process.env, AI_PROVIDER: 'anthropic', AI_API_KEY: SENTINEL, VITE_AI_API_KEY: undefined },
      stdio: 'pipe',
    });
    const built = files(outDir);
    expect(built.some((f) => f.endsWith('.js'))).toBe(true);
    for (const f of built) {
      const text = readFileSync(f, 'utf8');
      expect(text, f).not.toContain(SENTINEL);
      expect(text, f).not.toMatch(/AI_API_KEY|@anthropic-ai\/sdk/);
    }
  }, 180_000);
});
