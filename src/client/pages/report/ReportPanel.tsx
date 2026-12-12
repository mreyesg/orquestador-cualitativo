import { useEffect, useRef, useState } from 'react';
import { es } from '../../../i18n/es.ts';
import type { ProjectDetail } from '../../../shared/api.ts';
import { CSV_TABLES } from '../../../shared/exchange.ts';
import { evidenceIndex, evidenceLabel, methodLines, type EvidenceRef, type ReportDto, type ReportModel, type ReportSummaryDto } from '../../../shared/report.ts';
import { api } from '../../api.ts';
import { href } from '../../router.ts';
import { fmtDate } from '../guide/useGuide.ts';

/** Informe generado con evidencia enlazada (REQ-120, REQ-121): versiones, vista y descargas. */
export function ReportPanel({ project, after }: { project: ProjectDetail; after: () => Promise<void> }) {
  const t = es.report;
  const [list, setList] = useState<ReportSummaryDto[] | null>(null);
  const [current, setCurrent] = useState<ReportDto | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error: boolean } | null>(null);
  const viewHeading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const l = await api.reports(project.id);
      const latest = l[0] ? await api.report(project.id, l[0].id) : null;
      if (!cancelled) { setList(l); setCurrent(latest); }
    })().catch((e: unknown) => { if (!cancelled) setNotice({ text: es.common.errorPrefix + (e as Error).message, error: true }); });
    return () => { cancelled = true; };
  }, [project.id]);

  const generate = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const r = await api.generateReport(project.id);
      setList(await api.reports(project.id));
      setCurrent(r);
      setNotice({ text: t.generated(r.versionNumber), error: false });
      await after();
    } catch (e) {
      setNotice({ text: es.common.errorPrefix + (e as Error).message, error: true });
    } finally {
      setBusy(false);
    }
  };
  const show = async (id: string) => {
    setCurrent(await api.report(project.id, id));
    requestAnimationFrame(() => viewHeading.current?.focus());
  };

  return (
    <>
      <section aria-labelledby="report-heading">
        <h2 id="report-heading">{t.heading}</h2>
        <p className="hint">{t.intro}</p>
        <div className="form-actions">
          <button type="button" onClick={generate} disabled={busy}>{busy ? t.generating : t.generate}</button>
        </div>
        <div role="status" data-testid="report-notice">{notice && <p className={notice.error ? 'error' : 'success'}>{notice.text}</p>}</div>
        {list === null ? <p>{es.common.loading}</p> : list.length === 0 ? <p className="empty">{t.empty.reports}</p> : (
          <>
            {list.length > 1 && <h3>{t.versionsHeading}</h3>}
            <ul className="report-versions" data-testid="report-versions">
              {list.map((r) => (
                <li key={r.id} aria-current={current?.id === r.id ? 'true' : undefined}>
                  {current?.id === r.id ? <strong>{t.versionLabel(r.versionNumber, fmtDate(r.createdAt))}</strong>
                    : <button type="button" className="link-button" aria-label={t.show(r.versionNumber)} onClick={() => void show(r.id)}>{t.versionLabel(r.versionNumber, fmtDate(r.createdAt))}</button>}
                </li>
              ))}
            </ul>
          </>
        )}
        <p><a href={href.section(project.id, 'informe', 'lista')}>{es.reporting.link}</a> <span className="hint">· {es.reporting.linkHint}</span></p>
      </section>
      {current && (
        <section aria-labelledby="report-view-heading" className="report-view" data-testid="report-view">
          <h2 id="report-view-heading" ref={viewHeading} tabIndex={-1}>{t.viewing(current.versionNumber)}</h2>
          <div className="form-actions">
            <a className="button-link secondary" href={api.reportDownloadUrl(project.id, current.id, 'md')} download>{t.downloadMd}</a>
            <a className="button-link secondary" href={api.reportDownloadUrl(project.id, current.id, 'html')} download>{t.downloadHtml}</a>
          </div>
          <ReportView model={current.model} />
        </section>
      )}
      <ExportPanel projectId={project.id} />
    </>
  );
}

function Evidence({ list, projectId }: { list: EvidenceRef[]; projectId: string }) {
  if (list.length === 0) return <p className="hint">{es.report.noEvidence}</p>;
  return (
    <ul className="evidence">
      {list.map((e) => (
        <li key={e.anchor}>
          {e.quote && <><q>{e.quote}</q> — </>}
          <a href={`#${e.anchor}`} onClick={(ev) => { ev.preventDefault(); document.getElementById(e.anchor)?.focus(); }}>{evidenceLabel(e)}</a>
          {' · '}
          <a href={href.coding(projectId, e.transcriptId)} aria-label={`${es.report.open}: ${evidenceLabel(e)}`}>{es.report.open}</a>
        </li>
      ))}
    </ul>
  );
}

const H = ({ id, children }: { id: string; children: string }) => <h3 id={id} tabIndex={-1}>{children}</h3>;

const TOC = (m: ReportModel): [string, string][] => {
  const h = es.report.headings;
  return [
    ['rv-context', h.context], ['rv-method', h.method], ['rv-codebook', h.codebook], ['rv-categories', h.categories], ['rv-matrix', h.matrix],
    ...m.sections.map((s): [string, string] => [`rv-${s.kind}`, es.report.sectionHeadings[s.kind]]),
    ['rv-decisions', h.decisions], ['rv-ai', h.ai], ['rv-checklist', h.checklist], ['rv-evidence', h.evidence], ['rv-references', es.report.referencesHeading],
  ];
};

/** Vista del informe en la app. Las citas llevan al índice de segmentos y a la vista de codificación. */
export function ReportView({ model: m }: { model: ReportModel }) {
  const t = es.report;
  return (
    <article className="report" aria-label={m.projectTitle}>
      <p className="hint">{t.subtitle(m.versionNumber, fmtDate(m.generatedAt))}</p>
      <p className="note" role="note">{t.notice}</p>
      <nav aria-label={t.tocHeading} className="report-toc">
        <ul>
          {TOC(m).map(([id, label]) => (
            <li key={id}><a href={`#${id}`} onClick={(ev) => { ev.preventDefault(); const el = document.getElementById(id); el?.scrollIntoView(); el?.focus(); }}>{label}</a></li>
          ))}
        </ul>
      </nav>

      <H id="rv-context">{t.headings.context}</H>
      {m.context.length === 0 ? <p className="empty">{t.empty.context}</p> : (
        <dl className="report-context">
          {m.context.map((c) => <div key={c.label}><dt>{c.label}</dt><dd>{c.value}{c.pending && <span className="hint"> ({t.pendingField})</span>}</dd></div>)}
        </dl>
      )}
      <h4>{t.headings.questions}</h4>
      {m.researchQuestions.length ? <ol>{m.researchQuestions.map((q) => <li key={q}>{q}</li>)}</ol> : <p className="empty">{t.empty.questions}</p>}
      {m.objectives.length > 0 && <><h4>{t.headings.objectives}</h4><ol>{m.objectives.map((q) => <li key={q}>{q}</li>)}</ol></>}

      <H id="rv-method">{t.headings.method}</H>
      <ul>{methodLines(m).map((l) => <li key={l}>{l}</li>)}</ul>

      <H id="rv-codebook">{t.headings.codebook}</H>
      <p className="hint">{t.countsNote}</p>
      {m.codebook.length === 0 ? <p className="empty">{t.empty.codebook}</p> : (
        <ul>{m.codebook.map((c) => <li key={c.label}><strong>{c.label}</strong> <span className={`badge origin-${c.origin}`}>{es.analysis.origins[c.origin]}</span>{c.definition && `: ${c.definition}`}{c.categories.length > 0 && ` — ${t.inCategories(c.categories.join(', '))}`}</li>)}</ul>
      )}

      <H id="rv-categories">{t.headings.categories}</H>
      {m.categories.length === 0 ? <p className="empty">{t.empty.categories}</p> : (
        <ul>{m.categories.map((c) => <li key={c.label}><strong>{c.label}</strong> <span className={`badge kind-${c.kind}`}>{es.analysis.kinds[c.kind]}</span>{c.guideItem && ` — ${t.fromGuide(c.guideItem)}`}{c.codes.length > 0 && ` — ${t.codes(c.codes.join(', '))}`}</li>)}</ul>
      )}

      <H id="rv-matrix">{t.headings.matrix}</H>
      {m.matrix.length === 0 ? <p className="empty">{t.empty.matrix}</p> : m.matrix.map((cat) => (
        <div key={cat.category}>
          <h4>{cat.category}</h4>
          <ul>{cat.rows.map((r) => <li key={r.pseudonym}><strong>{r.pseudonym}:</strong> {r.summary || t.noSummary}<Evidence list={r.evidence} projectId={m.projectId} /></li>)}</ul>
        </div>
      ))}

      {m.sections.map((s) => (
        <div key={s.kind} data-testid={`report-section-${s.kind}`}>
          <H id={`rv-${s.kind}`}>{t.sectionHeadings[s.kind]}</H>
          <p className="hint">{t.sectionIntro[s.kind]}</p>
          {s.entries.length === 0 ? <p className="empty">{t.empty.section[s.kind]}</p> : (
            <ul className="report-entries">
              {s.entries.map((e, i) => (
                <li key={i}>
                  <p>{e.text} <span className="badge">{es.analysis.interpretations.statuses[e.status]}</span></p>
                  <Evidence list={e.evidence} projectId={m.projectId} />
                </li>
              ))}
            </ul>
          )}
        </div>
      ))}

      <H id="rv-decisions">{t.headings.decisions}</H>
      {m.decisions.length === 0 ? <p className="empty">{t.empty.decisions}</p> : (
        <ul className="report-decisions">{m.decisions.map((d, i) => <li key={i}><time dateTime={d.date}>{fmtDate(d.date)}</time> · {d.text}</li>)}</ul>
      )}

      <H id="rv-ai">{t.headings.ai}</H>
      <p className="hint">{t.aiIntro}</p>
      {m.aiSuggestions.length === 0 ? <p className="empty">{t.empty.ai}</p> : (
        <ul>{m.aiSuggestions.map((a, i) => <li key={i}>{a.label} · {es.analysis.ai.statuses[a.status]}{a.finalLabel && ` · ${es.analysis.ai.finalLabel(a.finalLabel)}`} · <span className="hint">{a.provider}{a.model && ` (${a.model})`}</span></li>)}</ul>
      )}

      <H id="rv-checklist">{t.headings.checklist}</H>
      <p className="hint">{t.checklistIntro}</p>
      {(['coreq', 'srqr'] as const).map((g) => {
        const rows = m.checklist.filter((c) => c.guideline === g && c.status !== 'unknown');
        return (
          <div key={g}>
            <h4>{es.reporting.guidelines[g]}</h4>
            <p className="hint">{es.reporting.progress(rows.filter((r) => r.status === 'reported').length, rows.filter((r) => r.status === 'not_applicable').length, m.checklist.filter((c) => c.guideline === g).length)}</p>
            {rows.length > 0 && <ul>{rows.map((c) => <li key={c.number}>{es.reporting.number(g, c.number)}. {c.label} · {es.reporting.statuses[c.status]}{c.location && ` · ${c.location}`}</li>)}</ul>}
          </div>
        );
      })}

      <H id="rv-evidence">{t.headings.evidence}</H>
      <p className="hint">{t.evidenceIntro}</p>
      <ul className="evidence-index">
        {evidenceIndex(m).map((e) => (
          <li key={e.anchor} id={e.anchor} tabIndex={-1}><strong>{evidenceLabel(e)}</strong>{e.speaker && ` · ${e.speaker}`}: {e.text}</li>
        ))}
      </ul>

      <H id="rv-references">{t.referencesHeading}</H>
      <ul className="report-references">{t.references.map((x) => <li key={x}>{x}</li>)}</ul>
    </article>
  );
}

function ExportPanel({ projectId }: { projectId: string }) {
  const t = es.exchange;
  return (
    <section aria-labelledby="export-heading">
      <h2 id="export-heading">{t.heading}</h2>
      <p className="hint">{t.intro}</p>
      <ul className="doc-links export-links">
        <li><a href={api.exportProjectUrl(projectId)} download>{t.projectJson}</a> <span className="hint">· {t.projectJsonHint}</span></li>
        <li><a href={api.exportAuditUrl(projectId, 'csv')} download>{t.auditCsv}</a></li>
        <li><a href={api.exportAuditUrl(projectId, 'json')} download>{t.auditJson}</a></li>
      </ul>
      <h3>{t.csvHeading}</h3>
      <ul className="doc-links export-links">
        {CSV_TABLES.map((k) => <li key={k}><a href={api.exportCsvUrl(projectId, k)} download>{t.csv[k]}</a></li>)}
      </ul>
      <p className="hint">{t.schemaLink}</p>
    </section>
  );
}
