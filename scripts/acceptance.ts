/**
 * npm run acceptance [-- --through N]
 *
 * Lee tests/acceptance.json, ejecuta las pruebas referenciadas en el campo `test`
 * (Vitest para rutas tests/**, Playwright para rutas e2e/**), y actualiza `status`
 * y `last_verified`. Una prueba cuenta para un AC si su nombre completo contiene el id del AC.
 *
 * Sale con código 1 si algún AC referenciado falla, si un AC `skipped` no tiene motivo,
 * o (con --through N) si queda algún AC de los hitos 0..N sin estado passing/skipped.
 */
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

type Status = 'pending' | 'passing' | 'failing' | 'skipped';
interface AcEntry {
  id: string;
  milestone: number;
  description: string;
  type: 'unit' | 'integration' | 'e2e' | 'manual';
  requirements: string[];
  test: string;
  status: Status;
  skip_reason: string;
  last_verified: string;
}
interface AcFile { tests: AcEntry[]; [k: string]: unknown }
type Outcome = 'passed' | 'failed' | 'skipped';
interface Result { file: string; name: string; outcome: Outcome }

const ACCEPTANCE = 'tests/acceptance.json';
const args = process.argv.slice(2);
const throughIdx = args.indexOf('--through');
const through = throughIdx >= 0 ? Number(args[throughIdx + 1]) : undefined;

const norm = (p: string) => p.replace(/\\/g, '/').replace(/^\.\//, '');
const data = JSON.parse(readFileSync(ACCEPTANCE, 'utf8')) as AcFile;
const referenced = data.tests.filter((t) => t.test.trim() !== '' && t.type !== 'manual');
const files = [...new Set(referenced.map((t) => norm(t.test.split('::')[0]!.trim())))];
const missing = files.filter((f) => !existsSync(f));
const vitestFiles = files.filter((f) => !f.startsWith('e2e/') && !missing.includes(f));
const pwFiles = files.filter((f) => f.startsWith('e2e/') && !missing.includes(f));
const tmp = mkdtempSync(join(tmpdir(), 'acceptance-'));
const results: Result[] = [];

if (vitestFiles.length) {
  const out = join(tmp, 'vitest.json');
  spawnSync(['npx vitest run --reporter=json', `--outputFile="${out}"`, ...vitestFiles].join(' '), { shell: true, stdio: 'inherit' });
  if (existsSync(out)) {
    const json = JSON.parse(readFileSync(out, 'utf8')) as {
      testResults: { name: string; assertionResults: { fullName: string; status: string }[] }[];
    };
    for (const f of json.testResults) {
      for (const a of f.assertionResults) {
        const outcome: Outcome = a.status === 'passed' ? 'passed' : a.status === 'failed' ? 'failed' : 'skipped';
        results.push({ file: norm(f.name.slice(process.cwd().length + 1)), name: a.fullName, outcome });
      }
    }
  }
}

if (pwFiles.length) {
  const out = join(tmp, 'playwright.json');
  spawnSync(['npx playwright test --reporter=json', ...pwFiles].join(' '), {
    shell: true,
    stdio: ['ignore', 'ignore', 'inherit'],
    env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_NAME: out },
  });
  if (existsSync(out)) {
    interface Spec { title: string; file: string; tests: { status: string; projectName: string }[] }
    interface Suite { title: string; specs?: Spec[]; suites?: Suite[] }
    const json = JSON.parse(readFileSync(out, 'utf8')) as { suites: Suite[] };
    const walk = (s: Suite, prefix: string[]) => {
      for (const spec of s.specs ?? []) {
        for (const t of spec.tests) {
          const outcome: Outcome = t.status === 'expected' || t.status === 'flaky' ? 'passed' : t.status === 'skipped' ? 'skipped' : 'failed';
          results.push({ file: norm(join('e2e', spec.file)), name: [...prefix, spec.title, `[${t.projectName}]`].join(' '), outcome });
        }
      }
      for (const child of s.suites ?? []) walk(child, [...prefix, child.title].filter(Boolean));
    };
    for (const s of json.suites) walk(s, []);
  }
}

const today = new Date().toISOString();
const problems: string[] = [];
for (const entry of data.tests) {
  if (entry.status === 'skipped' && !entry.skip_reason.trim()) problems.push(`${entry.id}: skipped sin skip_reason`);
  if (!referenced.includes(entry)) continue;
  const file = norm(entry.test.split('::')[0]!.trim());
  if (missing.includes(file)) {
    entry.status = 'failing';
    problems.push(`${entry.id}: no existe ${file}`);
    continue;
  }
  const matches = results.filter((r) => r.file === file && r.name.includes(entry.id));
  if (matches.length === 0) {
    entry.status = 'failing';
    problems.push(`${entry.id}: ninguna prueba en ${file} incluye "${entry.id}" en su nombre`);
    continue;
  }
  if (matches.some((m) => m.outcome === 'failed')) {
    entry.status = 'failing';
    problems.push(`${entry.id}: falla — ${matches.filter((m) => m.outcome === 'failed').map((m) => m.name).join('; ')}`);
  } else if (matches.every((m) => m.outcome === 'skipped')) {
    entry.status = 'skipped';
    if (!entry.skip_reason.trim()) problems.push(`${entry.id}: skipped sin skip_reason`);
  } else {
    entry.status = 'passing';
  }
  entry.last_verified = today;
}

if (through !== undefined) {
  for (const e of data.tests) {
    if (e.milestone <= through && e.status !== 'passing' && e.status !== 'skipped') {
      problems.push(`${e.id} (hito ${e.milestone}): estado ${e.status}`);
    }
  }
}

writeFileSync(ACCEPTANCE, JSON.stringify(data, null, 2) + '\n');

const counts = data.tests.reduce<Record<string, number>>((acc, t) => ((acc[t.status] = (acc[t.status] ?? 0) + 1), acc), {});
console.log('\nAceptación:', JSON.stringify(counts));
for (const e of data.tests.filter((t) => referenced.includes(t))) console.log(`  ${e.id} [hito ${e.milestone}] ${e.status}`);
if (problems.length) {
  console.error('\nProblemas:\n  ' + problems.join('\n  '));
  process.exit(1);
}
