import { useEffect, useState } from 'react';
import { es } from '../../../i18n/es.ts';
import type { ProjectDetail } from '../../../shared/api.ts';
import type { InterpretationDto, InterpretationKind, InterpretationStatus, SearchResultDto, SegmentRef } from '../../../shared/analysis.ts';
import { formatClock } from '../../../shared/session.ts';
import { api } from '../../api.ts';
import { href } from '../../router.ts';
import { shortText } from './common.tsx';

const KINDS: InterpretationKind[] = ['interpretation', 'alternative_explanation', 'negative_case', 'limit'];
type Draft = { ref: SegmentRef; quote: string };

/** Interpretaciones provisionales, explicaciones alternativas, casos negativos y límites (REQ-106, REQ-107). */
export function Interpretations({ project, after }: { project: ProjectDetail; after: () => Promise<void> }) {
  const [items, setItems] = useState<InterpretationDto[] | null>(null);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [error, setError] = useState<string | null>(null);
  const t = es.analysis.interpretations;

  useEffect(() => {
    let cancelled = false;
    api.analysis(project.id).then((a) => { if (!cancelled) setItems(a.interpretations); }).catch((e: unknown) => { if (!cancelled) setError((e as Error).message); });
    return () => { cancelled = true; };
  }, [project.id]);

  if (error && !items) return <p role="alert" className="error">{es.common.errorPrefix + error}</p>;
  if (!items) return <p>{es.common.loading}</p>;
  const reload = async () => { setItems((await api.analysis(project.id)).interpretations); await after(); };

  return (
    <>
      <a className="back-link" href={href.section(project.id, 'analisis')}>← {t.back}</a>
      <h1>{t.heading}</h1>
      <p className="hint">{t.intro}</p>
      <Search projectId={project.id} onCite={(ref) => { if (!drafts.some((d) => d.ref.segmentId === ref.segmentId)) setDrafts([...drafts, { ref, quote: ref.text }]); }} />
      <NewEntry projectId={project.id} drafts={drafts} setDrafts={setDrafts} onSaved={reload} />
      {KINDS.map((k) => {
        const list = items.filter((i) => i.kind === k);
        return (
          <section key={k} aria-labelledby={`kind-${k}-heading`}>
            <h2 id={`kind-${k}-heading`}>{t.kinds[k]}</h2>
            {list.length === 0 ? <p className="empty">{t.empty}</p> : (
              <ul className="interpretations" data-testid={`interpretations-${k}`}>
                {list.map((i) => <Entry key={`${i.id}-${i.updatedAt}`} projectId={project.id} item={i} onChanged={reload} />)}
              </ul>
            )}
          </section>
        );
      })}
    </>
  );
}

const clockOf = (ms: number | null) => (ms === null ? es.analysis.interpretations.noTime : formatClock(ms));

function Search({ projectId, onCite }: { projectId: string; onCite: (ref: SegmentRef) => void }) {
  const t = es.analysis.interpretations;
  const [q, setQ] = useState('');
  const [uncoded, setUncoded] = useState(false);
  const [result, setResult] = useState<SearchResultDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <section aria-labelledby="search-heading">
      <h2 id="search-heading">{t.searchHeading}</h2>
      <form
        className="inline-form"
        role="search"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          try { setResult(await api.searchSegments(projectId, q, uncoded)); } catch (err) { setError(es.common.errorPrefix + (err as Error).message); }
        }}
      >
        <label htmlFor="segment-search">{t.searchLabel}</label>
        <div className="inline-controls">
          <input id="segment-search" type="search" value={q} maxLength={200} onChange={(e) => setQ(e.target.value)} />
          <button type="submit">{t.search}</button>
        </div>
        <label className="radio"><input type="checkbox" checked={uncoded} onChange={(e) => setUncoded(e.target.checked)} /><span>{t.uncodedOnly}</span></label>
      </form>
      {error && <p role="alert" className="error">{error}</p>}
      {result && (
        <>
          <p role="status">{result.segments.length === 0 ? t.noResults : t.results(result.segments.length, result.truncated)}</p>
          <ul className="search-results" data-testid="search-results">
            {result.segments.map((s) => {
              const who = s.pseudonym ?? es.analysis.overview.unlinked;
              return (
                <li key={s.segmentId}>
                  <p><strong>{who}</strong> · <a href={href.coding(projectId, s.transcriptId)} className="clock">{clockOf(s.startMs)}</a> · {s.text}</p>
                  <button type="button" className="secondary" aria-label={t.citeLabel(who, clockOf(s.startMs))} onClick={() => onCite(s)}>{t.cite}</button>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}

function NewEntry({ projectId, drafts, setDrafts, onSaved }: { projectId: string; drafts: Draft[]; setDrafts: (d: Draft[]) => void; onSaved: () => Promise<void> }) {
  const t = es.analysis.interpretations;
  const [kind, setKind] = useState<InterpretationKind>('interpretation');
  const [text, setText] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <section aria-labelledby="new-entry-heading">
      <h2 id="new-entry-heading">{t.newHeading}</h2>
      <form
        className="fields-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          setMessage(null);
          try {
            await api.createInterpretation(projectId, { kind, text: text.trim(), evidence: drafts.map((d) => ({ segmentId: d.ref.segmentId, quote: d.quote.trim() })) });
            setText('');
            setDrafts([]);
            setMessage(t.created);
            await onSaved();
          } catch (err) {
            setError(es.common.errorPrefix + (err as Error).message);
          }
        }}
      >
        <div className="field-row">
          <label htmlFor="entry-kind">{t.kind}</label>
          <select id="entry-kind" value={kind} onChange={(e) => setKind(e.target.value as InterpretationKind)}>
            {KINDS.map((k) => <option key={k} value={k}>{t.kinds[k]}</option>)}
          </select>
        </div>
        <div className="field-row">
          <label htmlFor="entry-text">{t.text}</label>
          <textarea id="entry-text" rows={3} value={text} maxLength={4000} required onChange={(e) => setText(e.target.value)} />
        </div>
        <fieldset>
          <legend>{t.evidence}</legend>
          <p className="hint">{t.evidenceHint}</p>
          <ol className="quote-drafts">
            {drafts.map((d, i) => {
              const who = d.ref.pseudonym ?? es.analysis.overview.unlinked;
              return (
                <li key={d.ref.segmentId}>
                  <label htmlFor={`quote-${i}`}>{t.quote(who, clockOf(d.ref.startMs))}</label>
                  <textarea id={`quote-${i}`} rows={2} value={d.quote} maxLength={1000} onChange={(e) => setDrafts(drafts.map((x, k) => (k === i ? { ...x, quote: e.target.value } : x)))} />
                  <button type="button" className="link-button" onClick={() => setDrafts(drafts.filter((_, k) => k !== i))}>{t.removeQuote}</button>
                </li>
              );
            })}
          </ol>
        </fieldset>
        <div className="form-actions"><button type="submit" disabled={text.trim().length < 3 || drafts.some((d) => !d.quote.trim())} aria-describedby={text.trim().length < 3 ? 'entry-needs' : undefined}>{t.create}</button></div>
        {text.trim().length < 3 && <p className="hint" id="entry-needs">{t.createNeeds}</p>}
        {message && <p role="status" className="success">{message}</p>}
        {error && <p role="alert" className="error">{error}</p>}
      </form>
    </section>
  );
}

function Entry({ projectId, item, onChanged }: { projectId: string; item: InterpretationDto; onChanged: () => Promise<void> }) {
  const t = es.analysis.interpretations;
  const [text, setText] = useState(item.text);
  const [reason, setReason] = useState('');
  const [status, setStatus] = useState<InterpretationStatus>(item.status);
  const [error, setError] = useState<string | null>(null);
  const p = `entry-${item.id}`;
  const update = async (patch: { status?: InterpretationStatus; text?: string }) => {
    setError(null);
    try { await api.updateInterpretation(projectId, item.id, { ...patch, reason: reason.trim() || null }); await onChanged(); } catch (e) { setError(es.common.errorPrefix + (e as Error).message); }
  };
  const reasonField = (
    <>
      <label htmlFor={`${p}-reason`}>{t.reasonLabel}</label>
      <input id={`${p}-reason`} value={reason} maxLength={2000} onChange={(e) => setReason(e.target.value)} />
    </>
  );
  return (
    <li className={`interpretation status-${item.status}`} data-status={item.status}>
      <p>{item.text} <span className="badge">{t.statuses[item.status]}</span></p>
      {item.evidence.length > 0 && (
        <ul className="quotes">
          {item.evidence.map((e) => (
            <li key={e.segmentId}>
              <blockquote>{e.quote ?? e.text}</blockquote>
              <p className="hint">{e.pseudonym ?? es.analysis.overview.unlinked} · <a href={href.coding(projectId, e.transcriptId)} className="clock">{clockOf(e.startMs)}</a> · v{e.versionNumber}{e.quote && e.quote !== e.text ? ` · ${shortText(e.text, 80)}` : ''}</p>
            </li>
          ))}
        </ul>
      )}
      <details className="entry-edit">
        <summary>{t.changeStatus} · {t.editText}</summary>
        <div className="fields-form">
          <div className="field-row">{reasonField}</div>
          <div className="field-row">
            <label htmlFor={`${p}-status`}>{t.statusLabel(shortText(item.text, 60))}</label>
            <div className="inline-controls">
              <select id={`${p}-status`} value={status} onChange={(e) => setStatus(e.target.value as InterpretationStatus)}>
                {(['provisional', 'revised', 'discarded'] as const).map((s) => <option key={s} value={s}>{t.statuses[s]}</option>)}
              </select>
              <button type="button" disabled={status === item.status} onClick={() => void update({ status })}>{t.changeStatus}</button>
            </div>
          </div>
          <div className="field-row">
            <label htmlFor={`${p}-text`}>{t.text}</label>
            <textarea id={`${p}-text`} rows={3} value={text} maxLength={4000} onChange={(e) => setText(e.target.value)} />
            <div className="form-actions">
              <button type="button" disabled={text.trim().length < 3 || text.trim() === item.text} onClick={() => void update({ text: text.trim() })}>{t.saveText}</button>
            </div>
          </div>
        </div>
      </details>
      {error && <p role="alert" className="error">{error}</p>}
    </li>
  );
}
