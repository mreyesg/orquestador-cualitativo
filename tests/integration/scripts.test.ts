import { describe, expect, it } from 'vitest';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const pkg = JSON.parse(readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> };
const REQUIRED = ['dev', 'typecheck', 'lint', 'test', 'e2e', 'screenshots', 'acceptance', 'seed:demo'];

function run(script: string) {
  return spawnSync(`npm run --silent ${script}`, { shell: true, encoding: 'utf8', timeout: 180_000 });
}

describe('AC-001 scripts npm del proyecto', () => {
  it('AC-001 todos los scripts de CLAUDE.md están definidos', () => {
    for (const s of REQUIRED) expect(pkg.scripts[s], s).toBeTruthy();
  });

  // e2e, screenshots y acceptance no se ejecutan aquí porque acceptance invoca a Vitest (sería circular);
  // su código de salida se verifica en la verificación de cierre de hito (ver docs/decisions.md).
  it.each(['typecheck', 'lint', 'seed:demo'])('AC-001 npm run %s termina con código 0', (script) => {
    const r = run(script);
    expect(r.status, `${r.stdout}\n${r.stderr}`).toBe(0);
  }, 180_000);
});
