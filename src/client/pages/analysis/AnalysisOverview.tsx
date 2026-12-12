import { useCallback, useEffect, useState } from 'react';
import { es } from '../../../i18n/es.ts';
import type { ProjectDetail } from '../../../shared/api.ts';
import type { AnalysisDto, CategoryDto, CategoryKind, CodeDto, MemoDto, MemoTarget } from '../../../shared/analysis.ts';
import { api } from '../../api.ts';
import { href } from '../../router.ts';
import { fmtDate } from '../guide/useGuide.ts';
import { AiNotice, CountNote, MemoForm, useAiStatus } from './common.tsx';

/** Vista general del análisis (REQ-101, REQ-103, REQ-104, REQ-108): transcripciones, libro de códigos, categorías y memos. */
export function AnalysisOverview({ project, after }: { project: ProjectDetail; after: () => Promise<void> }) {
  const [data, setData] = useState<AnalysisDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const aiStatus = useAiStatus();
  const load = useCallback(async () => {
    try {
      setData(await api.analysis(project.id));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [project.id]);
  useEffect(() => {
    let cancelled = false;
    api.analysis(project.id).then((d) => { if (!cancelled) setData(d); }).catch((e: unknown) => { if (!cancelled) setError((e as Error).message); });
    return () => { cancelled = true; };
  }, [project.id]);

  if (error && !data) return <p role="alert" className="error">{es.common.errorPrefix + error}</p>;
  if (!data) return <p>{es.common.loading}</p>;
  const refresh = async () => { await load(); await after(); };
  const t = es.analysis;

  return (
    <>
      <AiNotice status={aiStatus} />
      <section aria-labelledby="analysis-transcripts-heading">
        <h2 id="analysis-transcripts-heading">{t.overview.transcriptsHeading}</h2>
        {data.transcripts.length === 0 ? <p className="empty">{t.overview.transcriptsEmpty}</p> : (
          <>
            <table className="analysis-transcripts" data-testid="analysis-transcripts">
              <thead><tr>{Object.values(t.overview.columns).map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
              <tbody>
                {data.transcripts.map((tr) => {
                  const who = tr.pseudonym ?? t.overview.unlinked;
                  return (
                    <tr key={tr.id}>
                      <td data-label={t.overview.columns.participant}><a href={href.coding(project.id, tr.id)}>{t.overview.code(who)}</a></td>
                      <td data-label={t.overview.columns.version}>v{tr.latestVersionNumber}</td>
                      <td data-label={t.overview.columns.coded}>{t.overview.coded(tr.codedSegmentCount, tr.segmentCount)}</td>
                      <td data-label={t.overview.columns.pending}>{tr.pendingSuggestions}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </>
        )}
      </section>

      <section aria-labelledby="analysis-links-heading">
        <h2 id="analysis-links-heading">{t.overview.linksHeading}</h2>
        <ul className="doc-links">
          <li><a href={href.section(project.id, 'analisis', 'marco')}>{t.overview.matrixLink}</a></li>
          <li><a href={href.section(project.id, 'analisis', 'interpretaciones')}>{t.overview.interpretationsLink}</a></li>
        </ul>
      </section>

      <Codebook projectId={project.id} codes={data.codes} categories={data.categories} onChanged={refresh} />
      <Categories projectId={project.id} data={data} onChanged={refresh} />
      <Memos projectId={project.id} data={data} onChanged={refresh} />
    </>
  );
}

function Codebook({ projectId, codes, categories, onChanged }: { projectId: string; codes: CodeDto[]; categories: CategoryDto[]; onChanged: () => Promise<void> }) {
  const t = es.analysis.codebook;
  const [label, setLabel] = useState('');
  const [definition, setDefinition] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const active = codes.filter((c) => !c.retiredAt && !c.mergedIntoId);
  const inactive = codes.filter((c) => c.retiredAt || c.mergedIntoId);
  const catLabel = (id: string) => categories.find((c) => c.id === id)?.label ?? '';
  const codeLabel = (id: string | null) => codes.find((c) => c.id === id)?.label ?? '';
  const run = async (fn: () => Promise<unknown>, ok: string | null = null) => {
    setError(null);
    setMessage(null);
    try { await fn(); setMessage(ok); await onChanged(); } catch (e) { setError(es.common.errorPrefix + (e as Error).message); }
  };
  return (
    <section aria-labelledby="codebook-heading">
      <h2 id="codebook-heading">{t.heading}</h2>
      <form
        className="inline-form code-create"
        onSubmit={async (e) => {
          e.preventDefault();
          const l = label.trim();
          await run(async () => { await api.createCode(projectId, { label: l, definition: definition.trim() || null }); setLabel(''); setDefinition(''); }, t.created(l));
        }}
      >
        <div className="field-row">
          <label htmlFor="code-new-label">{t.newLabel}</label>
          <input id="code-new-label" value={label} maxLength={120} required onChange={(e) => setLabel(e.target.value)} />
        </div>
        <div className="field-row">
          <label htmlFor="code-new-definition">{t.newDefinition}</label>
          <textarea id="code-new-definition" rows={2} value={definition} maxLength={4000} onChange={(e) => setDefinition(e.target.value)} />
        </div>
        <div className="form-actions"><button type="submit" disabled={!label.trim()} aria-describedby={!label.trim() ? 'code-new-needs' : undefined}>{t.create}</button></div>
        {!label.trim() && <p className="hint" id="code-new-needs">{t.needsLabel}</p>}
      </form>
      {message && <p role="status" className="success">{message}</p>}
      {error && <p role="alert" className="error">{error}</p>}
      {active.length === 0 ? <p className="empty">{t.empty}</p> : (
        <>
          <table className="codebook" data-testid="codebook">
            <thead><tr>{Object.values(t.columns).map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
            <tbody>
              {active.map((c) => (
                <tr key={c.id} data-code={c.label}>
                  <td data-label={t.columns.code}><strong>{c.label}</strong></td>
                  <td data-label={t.columns.origin}><span className={`badge origin-${c.origin}`} title={es.analysis.originHint[c.origin]}>{es.analysis.origins[c.origin]}</span></td>
                  <td data-label={t.columns.definition}>{c.definition ?? '—'}</td>
                  <td data-label={t.columns.segments}>{c.segmentCount}</td>
                  <td data-label={t.columns.participants}>{c.participantCount}</td>
                  <td data-label={t.columns.categories}>{c.categoryIds.map(catLabel).join(', ') || t.noCategory}</td>
                  <td className="actions-cell"><ManageCode code={c} others={active.filter((o) => o.id !== c.id)} run={run} projectId={projectId} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <CountNote />
        </>
      )}
      {inactive.length > 0 && (
        <details className="inactive-codes">
          <summary>{t.inactiveHeading(inactive.length)}</summary>
          <ul>
            {inactive.map((c) => <li key={c.id}>{c.label} · <span className="hint">{c.mergedIntoId ? t.mergedInto(codeLabel(c.mergedIntoId)) : t.retired}</span></li>)}
          </ul>
        </details>
      )}
    </section>
  );
}

function ManageCode({ code, others, run, projectId }: { code: CodeDto; others: CodeDto[]; run: (fn: () => Promise<unknown>, ok?: string | null) => Promise<void>; projectId: string }) {
  const t = es.analysis.codebook;
  const [target, setTarget] = useState('');
  const [reason, setReason] = useState('');
  const p = `manage-${code.id}`;
  return (
    <details className="manage-code">
      <summary aria-label={t.manage(code.label)}>{t.manageSummary}</summary>
      <div className="manage-body">
        <label htmlFor={`${p}-reason`}>{t.reason}</label>
        <input id={`${p}-reason`} value={reason} maxLength={2000} onChange={(e) => setReason(e.target.value)} />
        {others.length > 0 && (
          <>
            <label htmlFor={`${p}-target`}>{t.mergeInto}</label>
            <select id={`${p}-target`} value={target} onChange={(e) => setTarget(e.target.value)}>
              <option value="">{t.mergeChoose}</option>
              {others.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
            <p className="hint">{t.mergeHint}</p>
            <button type="button" className="secondary" disabled={!target} onClick={() => run(() => api.mergeCode(projectId, code.id, target, reason.trim() || null))}>{t.merge}</button>
          </>
        )}
        <p className="hint">{t.retireHint}</p>
        <button type="button" className="danger-outline" onClick={() => run(() => api.retireCode(projectId, code.id, reason.trim() || null))}>{t.retire}</button>
      </div>
    </details>
  );
}

function Categories({ projectId, data, onChanged }: { projectId: string; data: AnalysisDto; onChanged: () => Promise<void> }) {
  const t = es.analysis.categories;
  const [kind, setKind] = useState<CategoryKind>('deductive');
  const [itemId, setItemId] = useState('');
  const [label, setLabel] = useState('');
  const [definition, setDefinition] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const activeCodes = data.codes.filter((c) => !c.retiredAt && !c.mergedIntoId);
  return (
    <section aria-labelledby="categories-heading">
      <h2 id="categories-heading">{t.heading}</h2>
      <p className="hint">{t.intro}</p>
      {data.categories.length === 0 ? <p className="empty">{t.empty}</p> : (
        <ul className="category-list" data-testid="categories">
          {data.categories.map((c) => (
            <li key={c.id} className="category" data-kind={c.kind}>
              <p><strong>{c.label}</strong> <span className={`badge kind-${c.kind}`} title={es.analysis.kindHints[c.kind]}>{es.analysis.kinds[c.kind]}</span></p>
              {c.sourceGuideItemText && <p className="hint">{t.guideSource(c.sourceGuideItemText)}</p>}
              {c.definition && <p>{c.definition}</p>}
              <p><span className="hint">{t.codes}:</span> {c.codeIds.map((id) => data.codes.find((x) => x.id === id)?.label).filter(Boolean).join(', ') || <span className="hint">{t.noCodes}</span>}</p>
              {activeCodes.length > 0 && <CategoryCodes key={c.codeIds.join()} projectId={projectId} category={c} codes={activeCodes} onChanged={onChanged} />}
            </li>
          ))}
        </ul>
      )}
      <form
        className="fields-form"
        aria-labelledby="category-new-heading"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          setMessage(null);
          const l = label.trim();
          try {
            await api.createCategory(projectId, { label: l, definition: definition.trim() || null, kind, sourceGuideItemId: kind === 'deductive' && itemId ? itemId : null });
            setLabel(''); setDefinition(''); setItemId('');
            setMessage(t.created(l));
            await onChanged();
          } catch (err) {
            setError(es.common.errorPrefix + (err as Error).message);
          }
        }}
      >
        <h3 id="category-new-heading">{t.newHeading}</h3>
        <fieldset>
          <legend>{t.kindLegend}</legend>
          <div className="radio-group">
            {(['deductive', 'emergent'] as const).map((k) => (
              <label key={k} className="radio">
                <input type="radio" name="category-kind" value={k} checked={kind === k} onChange={() => setKind(k)} />
                <span>{es.analysis.kinds[k]} <span className="hint">· {es.analysis.kindHints[k]}</span></span>
              </label>
            ))}
          </div>
        </fieldset>
        {kind === 'deductive' && (data.guideItems.length > 0 ? (
          <div className="field-row">
            <label htmlFor="category-guide-item">{t.fromGuide}</label>
            <select
              id="category-guide-item"
              value={itemId}
              onChange={(e) => {
                setItemId(e.target.value);
                const text = data.guideItems.find((i) => i.id === e.target.value)?.text;
                if (text && !label.trim()) setLabel(text.replace(/^¿|\?$/g, '').slice(0, 120));
              }}
            >
              <option value="">{t.fromGuideNone}</option>
              {data.guideItems.map((i) => <option key={i.id} value={i.id}>{i.position}. {i.text}</option>)}
            </select>
          </div>
        ) : <p className="hint">{t.noGuide}</p>)}
        <div className="field-row">
          <label htmlFor="category-label">{t.label}</label>
          <input id="category-label" value={label} maxLength={120} required onChange={(e) => setLabel(e.target.value)} />
        </div>
        <div className="field-row">
          <label htmlFor="category-definition">{t.definition}</label>
          <textarea id="category-definition" rows={2} value={definition} maxLength={4000} onChange={(e) => setDefinition(e.target.value)} />
        </div>
        <div className="form-actions"><button type="submit" disabled={!label.trim()} aria-describedby={!label.trim() ? 'category-needs' : undefined}>{t.create}</button></div>
        {!label.trim() && <p className="hint" id="category-needs">{t.needsLabel}</p>}
        {message && <p role="status" className="success">{message}</p>}
        {error && <p role="alert" className="error">{error}</p>}
      </form>
    </section>
  );
}

function CategoryCodes({ projectId, category, codes, onChanged }: { projectId: string; category: CategoryDto; codes: CodeDto[]; onChanged: () => Promise<void> }) {
  const t = es.analysis.categories;
  const [chosen, setChosen] = useState<string[]>(category.codeIds);
  const [error, setError] = useState<string | null>(null);
  return (
    <details className="category-codes">
      <summary aria-label={t.editCodes(category.label)}>{t.editCodesSummary}</summary>
      <fieldset>
        <legend className="visually-hidden">{t.editCodes(category.label)}</legend>
        {codes.map((c) => (
          <label key={c.id} className="radio">
            <input type="checkbox" checked={chosen.includes(c.id)} onChange={(e) => setChosen(e.target.checked ? [...chosen, c.id] : chosen.filter((x) => x !== c.id))} />
            <span>{c.label}</span>
          </label>
        ))}
      </fieldset>
      <button type="button" onClick={async () => {
        setError(null);
        try { await api.setCategoryCodes(projectId, category.id, chosen); await onChanged(); } catch (e) { setError(es.common.errorPrefix + (e as Error).message); }
      }}>{t.saveCodes}</button>
      {error && <p role="alert" className="error">{error}</p>}
    </details>
  );
}

function Memos({ projectId, data, onChanged }: { projectId: string; data: AnalysisDto; onChanged: () => Promise<void> }) {
  const t = es.analysis.memos;
  const [targetType, setTargetType] = useState<Exclude<MemoTarget, 'segment'>>('project');
  const [targetId, setTargetId] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const options: Record<Exclude<MemoTarget, 'segment' | 'project'>, { id: string; label: string }[]> = {
    code: data.codes.filter((c) => !c.retiredAt && !c.mergedIntoId).map((c) => ({ id: c.id, label: c.label })),
    category: data.categories.map((c) => ({ id: c.id, label: c.label })),
    participant: data.participants.map((p) => ({ id: p.id, label: p.pseudonym })),
  };
  return (
    <section aria-labelledby="memos-heading">
      <h2 id="memos-heading">{t.heading}</h2>
      <p className="hint">{t.intro}</p>
      {data.memos.length === 0 ? <p className="empty">{t.empty}</p> : (
        <ul className="memo-list" data-testid="memos">
          {data.memos.map((m) => <MemoItem key={`${m.id}-${m.updatedAt}`} projectId={projectId} memo={m} onChanged={onChanged} />)}
        </ul>
      )}
      <h3>{t.newHeading}</h3>
      <div className="memo-target">
        <div className="field-row">
          <label htmlFor="memo-target-type">{t.targetType}</label>
          <select id="memo-target-type" value={targetType} onChange={(e) => { setTargetType(e.target.value as typeof targetType); setTargetId(''); }}>
            {(['project', 'code', 'category', 'participant'] as const).map((k) => <option key={k} value={k}>{t.targets[k]}</option>)}
          </select>
        </div>
        {targetType !== 'project' && (
          <div className="field-row">
            <label htmlFor="memo-target">{t.target}</label>
            <select id="memo-target" value={targetId} onChange={(e) => setTargetId(e.target.value)}>
              <option value="">{t.chooseTarget}</option>
              {options[targetType].map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
            </select>
          </div>
        )}
      </div>
      <MemoForm projectId={projectId} targetType={targetType} targetId={targetType === 'project' ? null : targetId || null} idPrefix="memo-new" onSaved={async () => { setMessage(t.created); await onChanged(); }} />
      {message && <p role="status" className="success">{message}</p>}
    </section>
  );
}

function MemoItem({ projectId, memo, onChanged }: { projectId: string; memo: MemoDto; onChanged: () => Promise<void> }) {
  const t = es.analysis.memos;
  const [body, setBody] = useState(memo.body);
  const [error, setError] = useState<string | null>(null);
  return (
    <li className="memo">
      <p><strong>{memo.title}</strong> <span className="hint">· {t.linkedTo(t.targets[memo.targetType], memo.targetLabel)} · {t.updated(fmtDate(memo.updatedAt))}</span></p>
      {memo.body && <p className="memo-body">{memo.body}</p>}
      <details>
        <summary aria-label={t.edit(memo.title)}>{t.editSummary}</summary>
        <label htmlFor={`memo-edit-${memo.id}`} className="visually-hidden">{t.body}</label>
        <textarea id={`memo-edit-${memo.id}`} rows={3} value={body} maxLength={4000} onChange={(e) => setBody(e.target.value)} />
        <button type="button" disabled={body.trim() === memo.body} onClick={async () => {
          setError(null);
          try { await api.updateMemo(projectId, memo.id, { body: body.trim() }); await onChanged(); } catch (e) { setError(es.common.errorPrefix + (e as Error).message); }
        }}>{t.save}</button>
        {error && <p role="alert" className="error">{error}</p>}
      </details>
    </li>
  );
}
