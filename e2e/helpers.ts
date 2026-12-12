import AxeBuilder from '@axe-core/playwright';
import { expect, type APIRequestContext, type Page } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

/**
 * REQ-045: sin violaciones axe serious o critical. Con `reportPath`, guarda además todas las
 * violaciones (de cualquier severidad) en artifacts/axe/<reportPath>.json para revisarlas.
 */
export async function expectNoSeriousAxeViolations(page: Page, reportPath?: string) {
  const results = await new AxeBuilder({ page }).analyze();
  if (reportPath) {
    const file = join('artifacts', 'axe', `${reportPath}.json`);
    mkdirSync(dirname(file), { recursive: true });
    const violations = results.violations.map((v) => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.map((n) => n.target.join(' ')) }));
    writeFileSync(file, JSON.stringify({ url: page.url().replace(/[0-9a-f-]{36}/, ':id'), axeVersion: results.testEngine.version, passes: results.passes.length, violations }, null, 2) + '\n');
  }
  const serious = results.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => `${v.id}: ${v.help} → ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
}

/** REQ-045: sin desbordamiento horizontal. */
export async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

export async function createProjectViaApi(request: APIRequestContext, title: string): Promise<{ id: string; title: string }> {
  const res = await request.post('/api/projects', { data: { title } });
  expect(res.status()).toBe(201);
  return (await res.json()) as { id: string; title: string };
}

export async function deleteProjectViaApi(request: APIRequestContext, p: { id: string; title: string }) {
  await request.delete(`/api/projects/${p.id}`, { data: { confirmTitle: p.title } });
}

export const uniqueTitle = (prefix: string, project: string) => `${prefix} ${project} ${Date.now().toString(36)}`;
