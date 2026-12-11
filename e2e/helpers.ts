import AxeBuilder from '@axe-core/playwright';
import { expect, type APIRequestContext, type Page } from '@playwright/test';

/** REQ-045: sin violaciones axe serious o critical. */
export async function expectNoSeriousAxeViolations(page: Page) {
  const results = await new AxeBuilder({ page }).analyze();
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
