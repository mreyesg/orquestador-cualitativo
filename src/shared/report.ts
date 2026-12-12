import { z } from 'zod';
import { es } from '../i18n/es.ts';
import { CodeOrigin, CategoryKind, InterpretationKind, InterpretationStatus } from './analysis.ts';
import { AiSuggestionStatus } from './dossier.ts';

/**
 * Informe generado (REQ-120, REQ-121). Se guarda como una instantánea estructurada en `reports.content`;
 * la app lo muestra con React y lo exporta en Markdown y HTML con los renderizadores de este archivo.
 */

// ---------- lista de verificación (REQ-122) ----------

export const Guideline = z.enum(['coreq', 'srqr']);
export type Guideline = z.infer<typeof Guideline>;
export const ChecklistStatus = z.enum(['unknown', 'reported', 'not_applicable', 'pending']);
export type ChecklistStatus = z.infer<typeof ChecklistStatus>;

export const ChecklistItemDto = z.object({
  guideline: Guideline, key: z.string(), number: z.number().int(), domain: z.string(), label: z.string(),
  status: ChecklistStatus, location: z.string(), updatedAt: z.string().nullable(),
});
export type ChecklistItemDto = z.infer<typeof ChecklistItemDto>;
export const ChecklistInput = z.object({ status: ChecklistStatus, location: z.string().trim().max(500) }).strict();
export const ChecklistParams = z.object({ id: z.string().uuid(), guideline: Guideline, itemKey: z.string().regex(/^(coreq|srqr)-\d{2}$/) });

/** Ítems de cada lista, con nombres resumidos con palabras propias (ver es.reporting y D-041). */
export function checklistItems(g: Guideline): { key: string; number: number; domain: string; label: string }[] {
  return es.reporting.items[g].flatMap((d) => d.items.map((label) => ({ domain: d.domain, label }))).map((x, i) => ({
    key: `${g}-${String(i + 1).padStart(2, '0')}`, number: i + 1, domain: x.domain, label: x.label,
  }));
}

// ---------- modelo del informe ----------

export const EvidenceRef = z.object({
  anchor: z.string(), segmentId: z.string(), transcriptId: z.string(), pseudonym: z.string(), clock: z.string().nullable(),
  versionNumber: z.number().int(), speaker: z.string().nullable(), text: z.string(), quote: z.string().nullable(),
});
export type EvidenceRef = z.infer<typeof EvidenceRef>;

const Entry = z.object({ text: z.string(), status: InterpretationStatus, evidence: z.array(EvidenceRef) });

export const ReportModel = z.object({
  format: z.literal('informe/1'),
  projectId: z.string(),
  projectTitle: z.string(),
  versionNumber: z.number().int(),
  generatedAt: z.string(),
  context: z.array(z.object({ label: z.string(), value: z.string(), pending: z.boolean() })),
  researchQuestions: z.array(z.string()),
  objectives: z.array(z.string()),
  method: z.object({
    guideVersion: z.number().int().nullable(),
    participants: z.array(z.string()),
    transcripts: z.array(z.object({ pseudonym: z.string(), versionNumber: z.number().int() })),
    aiProviders: z.array(z.string()),
  }),
  codebook: z.array(z.object({ label: z.string(), definition: z.string().nullable(), origin: CodeOrigin, categories: z.array(z.string()) })),
  categories: z.array(z.object({ label: z.string(), kind: CategoryKind, definition: z.string().nullable(), guideItem: z.string().nullable(), codes: z.array(z.string()) })),
  matrix: z.array(z.object({ category: z.string(), rows: z.array(z.object({ pseudonym: z.string(), summary: z.string(), evidence: z.array(EvidenceRef) })) })),
  sections: z.array(z.object({ kind: InterpretationKind, entries: z.array(Entry) })),
  decisions: z.array(z.object({ date: z.string(), text: z.string() })),
  aiSuggestions: z.array(z.object({ label: z.string(), status: AiSuggestionStatus, finalLabel: z.string().nullable(), provider: z.string(), model: z.string().nullable() })),
  checklist: z.array(z.object({ guideline: Guideline, number: z.number().int(), label: z.string(), status: ChecklistStatus, location: z.string() })),
});
export type ReportModel = z.infer<typeof ReportModel>;

export const ReportSummaryDto = z.object({ id: z.string(), versionNumber: z.number().int(), title: z.string(), createdAt: z.string() });
export type ReportSummaryDto = z.infer<typeof ReportSummaryDto>;
export const ReportDto = ReportSummaryDto.extend({ model: ReportModel });
export type ReportDto = z.infer<typeof ReportDto>;

export const SECTION_ORDER: InterpretationKind[] = ['interpretation', 'alternative_explanation', 'negative_case', 'limit'];

export const evidenceLabel = (e: EvidenceRef) =>
  `${e.pseudonym}, ${e.clock ?? es.analysis.interpretations.noTime}, ${es.report.versionShort(e.versionNumber)}`;

// ---------- Markdown ----------

const mdEscape = (s: string) => s.replace(/([\\`*_[\]#<>|])/g, '\\$1');
const mdBlock = (s: string) => mdEscape(s).replace(/\r?\n/g, '  \n');

export function reportToMarkdown(m: ReportModel): string {
  const r = es.report;
  const out: string[] = [];
  const evid = (list: EvidenceRef[]) => list.map((e) => `  - ${e.quote ? `«${mdEscape(e.quote)}» — ` : ''}[${mdEscape(evidenceLabel(e))}](#${e.anchor})`);
  out.push(`# ${mdEscape(m.projectTitle)}`, '', `*${r.subtitle(m.versionNumber, fmt(m.generatedAt))}*`, '', `> ${r.notice}`, '');
  out.push(`## ${r.headings.context}`, '');
  if (m.context.length === 0) out.push(r.empty.context, '');
  for (const c of m.context) out.push(`- **${mdEscape(c.label)}:** ${mdBlock(c.value)}${c.pending ? ` *(${r.pendingField})*` : ''}`);
  out.push('', `### ${r.headings.questions}`, '', ...(m.researchQuestions.length ? m.researchQuestions.map((q, i) => `${i + 1}. ${mdEscape(q)}`) : [r.empty.questions]), '');
  if (m.objectives.length) out.push(`### ${r.headings.objectives}`, '', ...m.objectives.map((q, i) => `${i + 1}. ${mdEscape(q)}`), '');
  out.push(`## ${r.headings.method}`, '', ...methodLines(m).map((l) => `- ${mdEscape(l)}`), '');
  out.push(`## ${r.headings.codebook}`, '', r.countsNote, '');
  if (m.codebook.length === 0) out.push(r.empty.codebook, '');
  for (const c of m.codebook) out.push(`- **${mdEscape(c.label)}** (${es.analysis.origins[c.origin]})${c.definition ? `: ${mdEscape(c.definition)}` : ''}${c.categories.length ? ` — ${r.inCategories(c.categories.join(', '))}` : ''}`);
  out.push('', `## ${r.headings.categories}`, '');
  if (m.categories.length === 0) out.push(r.empty.categories, '');
  for (const c of m.categories) out.push(`- **${mdEscape(c.label)}** (${es.analysis.kinds[c.kind]})${c.guideItem ? ` — ${mdEscape(r.fromGuide(c.guideItem))}` : ''}${c.codes.length ? ` — ${r.codes(c.codes.join(', '))}` : ''}`);
  out.push('', `## ${r.headings.matrix}`, '');
  if (m.matrix.length === 0) out.push(r.empty.matrix, '');
  for (const cat of m.matrix) {
    out.push(`### ${mdEscape(cat.category)}`, '');
    for (const row of cat.rows) out.push(`- **${mdEscape(row.pseudonym)}:** ${mdBlock(row.summary || r.noSummary)}`, ...evid(row.evidence));
    out.push('');
  }
  for (const s of m.sections) {
    out.push(`## ${r.sectionHeadings[s.kind]}`, '', r.sectionIntro[s.kind], '');
    if (s.entries.length === 0) out.push(r.empty.section[s.kind], '');
    for (const e of s.entries) {
      out.push(`- ${mdBlock(e.text)} *(${es.analysis.interpretations.statuses[e.status]})*`);
      out.push(...(e.evidence.length ? evid(e.evidence) : [`  - ${r.noEvidence}`]));
    }
    out.push('');
  }
  out.push(`## ${r.headings.decisions}`, '');
  if (m.decisions.length === 0) out.push(r.empty.decisions, '');
  for (const d of m.decisions) out.push(`- ${fmt(d.date)} · ${mdEscape(d.text)}`);
  out.push('', `## ${r.headings.ai}`, '', r.aiIntro, '');
  if (m.aiSuggestions.length === 0) out.push(r.empty.ai, '');
  for (const a of m.aiSuggestions) out.push(`- ${mdEscape(a.label)} · ${es.analysis.ai.statuses[a.status]}${a.finalLabel ? ` · ${mdEscape(es.analysis.ai.finalLabel(a.finalLabel))}` : ''} · ${mdEscape(a.provider)}${a.model ? ` (${mdEscape(a.model)})` : ''}`);
  out.push('', `## ${r.headings.checklist}`, '', r.checklistIntro, '');
  for (const g of ['coreq', 'srqr'] as const) {
    out.push(`### ${es.reporting.guidelines[g]}`, '', `| # | ${r.checklistCols.item} | ${r.checklistCols.status} | ${r.checklistCols.location} |`, '|---|---|---|---|');
    for (const c of m.checklist.filter((x) => x.guideline === g)) out.push(`| ${es.reporting.number(g, c.number)} | ${mdEscape(c.label)} | ${es.reporting.statuses[c.status]} | ${mdEscape(c.location) || '—'} |`);
    out.push('');
  }
  out.push(`## ${r.headings.evidence}`, '', r.evidenceIntro, '');
  for (const e of evidenceIndex(m)) out.push(`<a id="${e.anchor}"></a>`, `- **${mdEscape(evidenceLabel(e))}**${e.speaker ? ` · ${mdEscape(e.speaker)}` : ''}: ${mdBlock(e.text)}`);
  out.push('', `## ${r.referencesHeading}`, '', ...r.references.map((x) => `- ${mdEscape(x)}`), '');
  return out.join('\n');
}

// ---------- HTML ----------

const h = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const hBlock = (s: string) => h(s).replace(/\r?\n/g, '<br>');

export function reportToHtml(m: ReportModel): string {
  const r = es.report;
  const evid = (list: EvidenceRef[]) => list.length === 0 ? '' : `<ul class="evidence">${list.map((e) => `<li>${e.quote ? `<q>${h(e.quote)}</q> — ` : ''}<a href="#${h(e.anchor)}">${h(evidenceLabel(e))}</a></li>`).join('')}</ul>`;
  const sec = (id: string, title: string, body: string) => `<section aria-labelledby="${id}"><h2 id="${id}">${h(title)}</h2>${body}</section>`;
  const list = (items: string[], empty: string) => (items.length ? `<ul>${items.map((i) => `<li>${i}</li>`).join('')}</ul>` : `<p class="empty">${h(empty)}</p>`);
  const parts: string[] = [];
  parts.push(`<header><h1>${h(m.projectTitle)}</h1><p class="meta">${h(r.subtitle(m.versionNumber, fmt(m.generatedAt)))}</p><p class="notice" role="note">${h(r.notice)}</p></header>`);
  parts.push(sec('r-context', r.headings.context,
    list(m.context.map((c) => `<strong>${h(c.label)}:</strong> ${hBlock(c.value)}${c.pending ? ` <em>(${h(r.pendingField)})</em>` : ''}`), r.empty.context) +
    `<h3>${h(r.headings.questions)}</h3>` + (m.researchQuestions.length ? `<ol>${m.researchQuestions.map((q) => `<li>${h(q)}</li>`).join('')}</ol>` : `<p class="empty">${h(r.empty.questions)}</p>`) +
    (m.objectives.length ? `<h3>${h(r.headings.objectives)}</h3><ol>${m.objectives.map((q) => `<li>${h(q)}</li>`).join('')}</ol>` : '')));
  parts.push(sec('r-method', r.headings.method, list(methodLines(m).map(h), '')));
  parts.push(sec('r-codebook', r.headings.codebook, `<p class="note">${h(r.countsNote)}</p>` +
    list(m.codebook.map((c) => `<strong>${h(c.label)}</strong> <span class="badge">${h(es.analysis.origins[c.origin])}</span>${c.definition ? `: ${h(c.definition)}` : ''}${c.categories.length ? ` — ${h(r.inCategories(c.categories.join(', ')))}` : ''}`), r.empty.codebook)));
  parts.push(sec('r-categories', r.headings.categories,
    list(m.categories.map((c) => `<strong>${h(c.label)}</strong> <span class="badge">${h(es.analysis.kinds[c.kind])}</span>${c.guideItem ? ` — ${h(r.fromGuide(c.guideItem))}` : ''}${c.codes.length ? ` — ${h(r.codes(c.codes.join(', ')))}` : ''}`), r.empty.categories)));
  parts.push(sec('r-matrix', r.headings.matrix, m.matrix.length === 0 ? `<p class="empty">${h(r.empty.matrix)}</p>` :
    m.matrix.map((cat) => `<h3>${h(cat.category)}</h3><ul>${cat.rows.map((row) => `<li><strong>${h(row.pseudonym)}:</strong> ${hBlock(row.summary || r.noSummary)}${evid(row.evidence)}</li>`).join('')}</ul>`).join('')));
  for (const s of m.sections) {
    parts.push(sec(`r-${s.kind}`, r.sectionHeadings[s.kind], `<p class="hint">${h(r.sectionIntro[s.kind])}</p>` +
      list(s.entries.map((e) => `${hBlock(e.text)} <span class="badge">${h(es.analysis.interpretations.statuses[e.status])}</span>${e.evidence.length ? evid(e.evidence) : `<p class="hint">${h(r.noEvidence)}</p>`}`), r.empty.section[s.kind])));
  }
  parts.push(sec('r-decisions', r.headings.decisions, list(m.decisions.map((d) => `<time datetime="${h(d.date)}">${h(fmt(d.date))}</time> · ${h(d.text)}`), r.empty.decisions)));
  parts.push(sec('r-ai', r.headings.ai, `<p class="hint">${h(r.aiIntro)}</p>` +
    list(m.aiSuggestions.map((a) => `${h(a.label)} · ${h(es.analysis.ai.statuses[a.status])}${a.finalLabel ? ` · ${h(es.analysis.ai.finalLabel(a.finalLabel))}` : ''} · ${h(a.provider)}${a.model ? ` (${h(a.model)})` : ''}`), r.empty.ai)));
  parts.push(sec('r-checklist', r.headings.checklist, `<p class="hint">${h(r.checklistIntro)}</p>` + (['coreq', 'srqr'] as const).map((g) =>
    `<h3>${h(es.reporting.guidelines[g])}</h3><table><thead><tr><th scope="col">#</th><th scope="col">${h(r.checklistCols.item)}</th><th scope="col">${h(r.checklistCols.status)}</th><th scope="col">${h(r.checklistCols.location)}</th></tr></thead><tbody>` +
    m.checklist.filter((x) => x.guideline === g).map((c) => `<tr><td>${es.reporting.number(g, c.number)}</td><td>${h(c.label)}</td><td>${h(es.reporting.statuses[c.status])}</td><td>${h(c.location) || '—'}</td></tr>`).join('') + '</tbody></table>').join('')));
  parts.push(sec('r-evidence', r.headings.evidence, `<p class="hint">${h(r.evidenceIntro)}</p><ul class="evidence-index">${evidenceIndex(m).map((e) => `<li id="${h(e.anchor)}"><strong>${h(evidenceLabel(e))}</strong>${e.speaker ? ` · ${h(e.speaker)}` : ''}: ${hBlock(e.text)}</li>`).join('')}</ul>`));
  parts.push(sec('r-references', r.referencesHeading, `<ul>${r.references.map((x) => `<li>${h(x)}</li>`).join('')}</ul>`));
  const css = 'body{font-family:system-ui,sans-serif;line-height:1.5;max-width:52rem;margin:2rem auto;padding:0 1rem;color:#1d1d1f}h1{margin-bottom:.2rem}.meta,.hint{color:#555}.notice{background:#fff4d6;border:1px solid #e0c36a;padding:.5rem .75rem}.badge{border:1px solid #bbb;border-radius:3px;padding:0 .3rem;font-size:.85em;color:#444;white-space:nowrap}.empty{font-style:italic;color:#555}table{border-collapse:collapse;width:100%}th,td{border:1px solid #ccc;padding:.3rem .4rem;text-align:left;vertical-align:top}q{quotes:"«" "»"}.evidence{font-size:.95em}.evidence-index li:target{background:#eef3fb}';
  return `<!DOCTYPE html>\n<html lang="es">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${h(m.projectTitle)} · ${h(r.versionShort(m.versionNumber))}</title>\n<style>${css}</style>\n</head>\n<body>\n<main>\n${parts.join('\n')}\n</main>\n</body>\n</html>\n`;
}

// ---------- utilidades ----------

export function methodLines(m: ReportModel): string[] {
  const r = es.report.method;
  return [
    m.method.guideVersion === null ? r.noGuide : r.guide(m.method.guideVersion),
    m.method.participants.length ? r.participants(m.method.participants.join(', ')) : r.noParticipants,
    m.method.transcripts.length ? r.transcripts(m.method.transcripts.map((t) => `${t.pseudonym} (${es.report.versionShort(t.versionNumber)})`).join(', ')) : r.noTranscripts,
    r.strategy,
    m.method.aiProviders.length ? r.ai(m.method.aiProviders.join(', ')) : r.noAi,
  ];
}

/** Todos los segmentos citados, una vez cada uno, en orden de aparición. */
export function evidenceIndex(m: ReportModel): EvidenceRef[] {
  const seen = new Map<string, EvidenceRef>();
  const add = (list: EvidenceRef[]) => list.forEach((e) => { if (!seen.has(e.anchor)) seen.set(e.anchor, e); });
  m.matrix.forEach((c) => c.rows.forEach((r) => add(r.evidence)));
  m.sections.forEach((s) => s.entries.forEach((e) => add(e.evidence)));
  return [...seen.values()];
}

const fmt = (iso: string) => `${iso.slice(0, 16).replace('T', ' ')} UTC`;
