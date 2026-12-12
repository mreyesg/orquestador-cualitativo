import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> };
const REQUIRED = ['dev', 'typecheck', 'lint', 'test', 'e2e', 'screenshots', 'acceptance', 'seed:demo'];

function run(script: string, env: NodeJS.ProcessEnv = {}) {
  return spawnSync(`npm run --silent ${script}`, { shell: true, encoding: 'utf8', timeout: 180_000, env: { ...process.env, ...env } });
}

describe('AC-001 scripts npm del proyecto', () => {
  it('AC-001 todos los scripts de CLAUDE.md están definidos', () => {
    for (const s of REQUIRED) expect(pkg.scripts[s], s).toBeTruthy();
  });

  // e2e, screenshots y acceptance no se ejecutan aquí porque acceptance invoca a Vitest (sería circular);
  // su código de salida se verifica en la verificación de cierre de hito (ver docs/decisions.md).
  it.each(['typecheck', 'lint'])('AC-001 npm run %s termina con código 0', (script) => {
    const r = run(script);
    expect(r.status, `${r.stdout}\n${r.stderr}`).toBe(0);
  }, 180_000);

  // Se siembra en una carpeta temporal: la prueba nunca toca data/ de la persona usuaria.
  it('AC-001 REQ-142 npm run seed:demo termina con código 0 y es idempotente', () => {
    const DATA_DIR = mkdtempSync(join(tmpdir(), 'orq-seed-'));
    try {
      const first = run('seed:demo', { DATA_DIR });
      expect(first.status, `${first.stdout}\n${first.stderr}`).toBe(0);
      expect(first.stdout).toMatch(/Proyecto de demostración creado/);
      const second = run('seed:demo', { DATA_DIR });
      expect(second.status, `${second.stdout}\n${second.stderr}`).toBe(0);
      expect(second.stdout).toMatch(/ya existe/);
    } finally {
      rmSync(DATA_DIR, { recursive: true, force: true });
    }
  }, 180_000);
});
