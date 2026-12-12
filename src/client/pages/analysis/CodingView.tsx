import { useEffect, useRef, useState } from 'react';
import { es } from '../../../i18n/es.ts';
import type { ProjectDetail } from '../../../shared/api.ts';
import type { CodeDto, CodingDto, SuggestionDto } from '../../../shared/analysis.ts';
import { formatClock } from '../../../shared/session.ts';
import { api } from '../../api.ts';
import { href } from '../../router.ts';
import { fmtDate } from '../guide/useGuide.ts';
import { AiNotice, MemoForm, shortText, useAiStatus } from './common.tsx';

/** Codificación de una transcripción (REQ-100 a REQ-102): audio sincronizado, códigos y sugerencias de IA revisables. */
export function CodingView({ project, transcriptId, after }: { project: ProjectDetail; transcriptId: string; after: () => Promise<void> }) {
  const [coding, setCoding] = useState<CodingDto | null>(null);
  const [codes, setCodes] = useState<CodeDto[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const aiStatus = useAiStatus();
  const t = es.analysis.coding;

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.coding(project.id, transcriptId), api.analysis(project.id)])
      .then(([c, a]) => { if (!cancelled) { setCoding(c); setCodes(a.codes); } })
      .catch((e: unknown) => { if (!cancelled) setError((e as Error).message); });
    return () => { cancelled = true; };
  }, [project.id, transcriptId]);

  if (error && !coding) return <p role="alert" className="error">{es.common.errorPrefix + error}</p>;
  if (!coding) return <p>{es.common.loading}</p>;
  const tr = coding.transcript;
  const who = tr.pseudonym ?? es.analysis.overview.unlinked;
  const active = codes.filter((c) => !c.retiredAt && !c.mergedIntoId);
  const codeById = new Map(codes.map((c) => [c.id, c]));

  const reload = async () => {
    const [c, a] = await Promise.all([api.coding(project.id, transcriptId), api.analysis(project.id)]);
    setCoding(c);
    setCodes(a.codes);
    await after();
  };
  /** Ejecuta una acción y muestra su resultado junto al área que la produjo. */
  const run = async (area: Area, fn: () => Promise<string | null>) => {
    setError(null);
    setNotice(null);
    try {
      const ok = await fn();
      await reload();
      if (ok) setNotice({ area, text: ok, error: false });
    } catch (e) {
      setNotice({ area, text: es.common.errorPrefix + (e as Error).message, error: true });
    }
  };
  const noticeFor = (area: Area) => <AreaNotice notice={notice?.area === area ? notice : null} testId={`notice-${area}`} />;
  const playFrom = (ms: number) => {
    const a = audio.current;
    if (!a) return;
    a.currentTime = ms / 1000;
    void a.play().catch(() => undefined);
  };
  const toggle = (id: string, on: boolean) => setSelected(on ? [...selected, id] : selected.filter((x) => x !== id));
  const pending = coding.suggestions.filter((s) => s.status === 'suggested');
  const decided = coding.suggestions.filter((s) => s.status !== 'suggested');

  return (
    <>
      <a className="back-link" href={href.section(project.id, 'analisis')}>← {t.back}</a>
      <h1>{t.heading(who)}</h1>
      <p className="hint">{t.version(tr.version.versionNumber)} <a href={href.transcript(project.id, tr.id)}>{es.transcripts.view.versionsHeading}</a></p>
      {coding.olderVersionApplications > 0 && <p className="note" data-testid="older-applications">{t.olderApplications(coding.olderVersionApplications)}</p>}

      <section aria-labelledby="coding-audio-heading">
        <h2 id="coding-audio-heading">{t.audioHeading}</h2>
        {tr.mediaFileId ? (
          <audio ref={audio} controls preload="metadata" src={api.mediaUrl(project.id, tr.mediaFileId)} aria-label={t.audioHeading} data-testid="coding-audio" />
        ) : <p className="empty">{t.noAudio}</p>}
      </section>

      <section aria-labelledby="coding-toolbar-heading" className="coding-toolbar">
        <h2 id="coding-toolbar-heading">{t.toolbarHeading}</h2>
        <p className="hint" role="status" data-testid="selection-count">{selected.length ? t.selected(selected.length) : t.selectHint}</p>
        <ApplyForm codes={active} disabled={selected.length === 0} onApply={(codeId) => run('toolbar', async () => {
          const r = await api.applyCode(project.id, codeId, selected);
          const label = codeById.get(codeId)?.label ?? '';
          setSelected([]);
          return r.added === 0 ? t.alreadyApplied : t.applied(label, r.added);
        })} onCreate={(label) => run('toolbar', async () => {
          const c = await api.createCode(project.id, { label });
          const r = await api.applyCode(project.id, c.id, selected);
          setSelected([]);
          return t.applied(c.label, r.added);
        })} />
        {noticeFor('toolbar')}
      </section>

      <section aria-labelledby="coding-segments-heading">
        <h2 id="coding-segments-heading" className="visually-hidden">{es.transcripts.listHeading}</h2>
        {noticeFor('segments')}
        <table className="segments coding-segments" data-testid="coding-segments">
          <thead><tr>{Object.values(t.columns).map((c) => <th key={c} scope="col">{c}</th>)}</tr></thead>
          <tbody>
            {tr.segments.map((s) => {
              const apps = coding.applications.filter((a) => a.segmentId === s.id);
              return (
                <tr key={s.id} data-segment={s.position} className={selected.includes(s.id) ? 'is-selected' : undefined}>
                  <td data-label={t.columns.select} className="select-cell">
                    <label className="select-target">
                      <input type="checkbox" aria-label={t.selectSegment(s.position)} checked={selected.includes(s.id)} onChange={(e) => toggle(s.id, e.target.checked)} />
                    </label>
                  </td>
                  <td data-label={t.columns.time} className="clock">
                    {s.startMs === null ? '—' : tr.mediaFileId ? (
                      <button type="button" className="link-button" aria-label={t.play(formatClock(s.startMs))} onClick={() => playFrom(s.startMs!)}>{formatClock(s.startMs)}</button>
                    ) : formatClock(s.startMs)}
                  </td>
                  <td data-label={t.columns.speaker} className="speaker-cell">{s.speaker ?? <span className="hint">{es.transcripts.view.noSpeaker}</span>}</td>
                  <td data-label={t.columns.text} className="text-cell">
                    <p className="segment-text">{s.text}</p>
                    {apps.length > 0 && (
                      <ul className="code-chips">
                        {apps.map((a) => {
                          const c = codeById.get(a.codeId);
                          const label = c?.label ?? '';
                          const inactive = Boolean(c?.retiredAt || c?.mergedIntoId);
                          return (
                            <li key={a.id} className={`code-chip origin-${a.origin}${inactive ? ' is-inactive' : ''}`} data-origin={a.origin}>
                              <span>{label}</span>
                              {a.origin !== 'human' && <span className="chip-origin">{es.analysis.origins[a.origin]}</span>}
                              {a.origin === 'human' && <span className="visually-hidden">{es.analysis.origins.human}</span>}
                              {inactive && <span className="chip-origin">{t.retiredCode}</span>}
                              <button type="button" className="chip-remove" aria-label={t.remove(label)} onClick={() => run('segments', async () => { await api.removeApplication(project.id, a.id); return t.removed(label, s.position); })}>×</button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>

      <section aria-labelledby="segment-memo-heading">
        <h2 id="segment-memo-heading">{t.memoHeading}</h2>
        {selected.length === 1 ? (
          <MemoForm key={selected[0]} projectId={project.id} targetType="segment" targetId={selected[0]!} idPrefix="segment-memo" onSaved={async () => { setNotice({ area: 'memo', text: t.memoSaved, error: false }); await after(); }} />
        ) : <p className="hint">{t.memoHint}</p>}
        {noticeFor('memo')}
      </section>

      <section aria-labelledby="ai-suggestions-heading" className="ai-panel">
        <h2 id="ai-suggestions-heading">{es.analysis.ai.heading}</h2>
        <AiNotice status={aiStatus} />
        <p className="hint">{es.analysis.ai.intro}</p>
        <RequestButton enabled={aiStatus?.enabled ?? false} onRequest={() => run('ai', async () => es.analysis.ai.requested((await api.requestSuggestions(project.id, transcriptId)).length))} />
        {noticeFor('ai')}
        <h3>{es.analysis.ai.pendingHeading}</h3>
        {pending.length === 0 ? <p className="empty">{es.analysis.ai.noPending}</p> : (
          <ul className="suggestions" data-testid="ai-suggestions">
            {pending.map((s) => (
              <SuggestionCard key={s.id} s={s} hasAudio={Boolean(tr.mediaFileId)} playFrom={playFrom} onDecide={(body) => run('ai', async () => {
                await api.decideSuggestion(project.id, s.id, body);
                const ai = es.analysis.ai;
                if (body.decision === 'reject') return ai.rejectedDone(s.payload.label);
                if (body.decision === 'modify') return ai.modifiedDone(body.label, body.segmentIds.length);
                return ai.acceptedDone(s.payload.label, s.payload.segmentIds.length);
              })} />
            ))}
          </ul>
        )}
        {decided.length > 0 && (
          <details className="decided-suggestions">
            <summary>{es.analysis.ai.decidedHeading(decided.length)}</summary>
            <ul>
              {decided.map((s) => (
                <li key={s.id} data-status={s.status}>
                  <strong>{s.payload.label}</strong> · {es.analysis.ai.statuses[s.status]}
                  {s.finalPayload && s.finalPayload.label !== s.payload.label && <> · {es.analysis.ai.finalLabel(s.finalPayload.label)}</>}
                  <span className="hint"> · {es.analysis.ai.provenance(s.provider, s.model, fmtDate(s.decidedAt ?? s.createdAt))}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </section>
    </>
  );
}

type Area = 'toolbar' | 'segments' | 'memo' | 'ai';
type Notice = { area: Area; text: string; error: boolean };

/** Región viva por área: el resultado aparece junto al control que lo produjo. */
function AreaNotice({ notice, testId }: { notice: Notice | null; testId: string }) {
  return (
    <div role="status" aria-live="polite" data-testid={testId}>
      {notice && <p className={notice.error ? 'error' : 'success'}>{notice.text}</p>}
    </div>
  );
}

function RequestButton({ enabled, onRequest }: { enabled: boolean; onRequest: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <div className="form-actions">
      <button type="button" disabled={!enabled || busy} aria-describedby={!enabled ? 'ai-unavailable' : undefined} onClick={async () => { setBusy(true); try { await onRequest(); } finally { setBusy(false); } }}>
        {busy ? es.analysis.ai.requesting : es.analysis.ai.request}
      </button>
      {!enabled && <span className="hint" id="ai-unavailable">{es.analysis.ai.unavailableHint}</span>}
    </div>
  );
}

function ApplyForm({ codes, disabled, onApply, onCreate }: { codes: CodeDto[]; disabled: boolean; onApply: (codeId: string) => Promise<void>; onCreate: (label: string) => Promise<void> }) {
  const t = es.analysis.coding;
  const [codeId, setCodeId] = useState('');
  const [label, setLabel] = useState('');
  return (
    <div className="apply-forms">
      <form className="inline-form" onSubmit={async (e) => { e.preventDefault(); await onApply(codeId); }}>
        <label htmlFor="apply-code">{t.chooseCode}</label>
        <div className="inline-controls">
          <select id="apply-code" value={codeId} onChange={(e) => setCodeId(e.target.value)}>
            <option value="">{t.chooseCodePlaceholder}</option>
            {codes.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
          </select>
          <button type="submit" disabled={disabled || !codeId} aria-describedby={disabled || !codeId ? 'apply-code-hint' : undefined}>{t.apply}</button>
        </div>
      </form>
      <form className="inline-form" onSubmit={async (e) => { e.preventDefault(); await onCreate(label.trim()); setLabel(''); }}>
        <label htmlFor="apply-new-code">{t.newCode}</label>
        <div className="inline-controls">
          <input id="apply-new-code" value={label} maxLength={120} onChange={(e) => setLabel(e.target.value)} />
          <button type="submit" disabled={disabled || !label.trim()} aria-describedby={disabled || !label.trim() ? 'apply-code-hint' : undefined}>{t.createAndApply}</button>
        </div>
      </form>
      {(disabled || !codeId || !label.trim()) && <p className="hint" id="apply-code-hint">{disabled ? t.applyNeedsSelection : t.applyNeedsCode}</p>}
    </div>
  );
}

function SuggestionCard({ s, hasAudio, playFrom, onDecide }: {
  s: SuggestionDto; hasAudio: boolean; playFrom: (ms: number) => void;
  onDecide: (body: Parameters<typeof api.decideSuggestion>[2]) => Promise<void>;
}) {
  const t = es.analysis.ai;
  const [editing, setEditing] = useState(false);
  const [label, setLabel] = useState(s.payload.label);
  const [definition, setDefinition] = useState(s.payload.definition);
  const [keep, setKeep] = useState<string[]>(s.payload.segmentIds);
  const p = `sugg-${s.id}`;
  return (
    <li className="ai-suggestion" data-status={s.status} aria-labelledby={`${p}-label`}>
      <p className="ai-badge">{t.badge}</p>
      <h4 id={`${p}-label`}>{s.payload.label}</h4>
      <p className="hint">{t.provenance(s.provider, s.model, fmtDate(s.createdAt))}</p>
      {s.payload.definition && <p>{s.payload.definition}</p>}
      {s.payload.rationale && <p><span className="hint">{t.rationale}:</span> {s.payload.rationale}</p>}
      <p className="hint">{t.evidence}:</p>
      <ul className="evidence">
        {s.evidence.map((e) => (
          <li key={e.segmentId}>
            {e.startMs !== null && (hasAudio
              ? <button type="button" className="link-button clock" aria-label={es.analysis.coding.play(formatClock(e.startMs))} onClick={() => playFrom(e.startMs!)}>{formatClock(e.startMs)}</button>
              : <span className="clock">{formatClock(e.startMs)}</span>)}{' '}
            {shortText(e.text, 160)}
          </li>
        ))}
      </ul>
      {!editing ? (
        <div className="form-actions">
          <button type="button" aria-label={t.acceptLabel(s.payload.label)} onClick={() => onDecide({ decision: 'accept' })}>{t.accept}</button>
          <button type="button" className="secondary" onClick={() => setEditing(true)}>{t.edit}</button>
          <button type="button" className="danger-outline" aria-label={t.rejectLabel(s.payload.label)} onClick={() => onDecide({ decision: 'reject' })}>{t.reject}</button>
        </div>
      ) : (
        <form className="fields-form" aria-label={t.modifyHeading} onSubmit={async (e) => { e.preventDefault(); await onDecide({ decision: 'modify', label: label.trim(), definition: definition.trim(), segmentIds: keep }); }}>
          <div className="field-row">
            <label htmlFor={`${p}-edit-label`}>{es.analysis.codebook.newLabel}</label>
            <input id={`${p}-edit-label`} value={label} maxLength={120} required onChange={(e) => setLabel(e.target.value)} />
          </div>
          <div className="field-row">
            <label htmlFor={`${p}-edit-def`}>{es.analysis.codebook.newDefinition}</label>
            <textarea id={`${p}-edit-def`} rows={2} value={definition} maxLength={2000} onChange={(e) => setDefinition(e.target.value)} />
          </div>
          <fieldset>
            <legend>{t.keepSegments}</legend>
            {s.evidence.map((e) => (
              <label key={e.segmentId} className="radio">
                <input type="checkbox" checked={keep.includes(e.segmentId)} onChange={(ev) => setKeep(ev.target.checked ? [...keep, e.segmentId] : keep.filter((x) => x !== e.segmentId))} />
                <span>{e.startMs !== null ? `${formatClock(e.startMs)} · ` : ''}{shortText(e.text, 120)}</span>
              </label>
            ))}
          </fieldset>
          <div className="form-actions">
            <button type="submit" disabled={!label.trim() || keep.length === 0} aria-describedby={!label.trim() || keep.length === 0 ? `${p}-needs` : undefined}>{t.saveModified}</button>
            <button type="button" className="secondary" onClick={() => setEditing(false)}>{es.analysis.matrix.cancel}</button>
          </div>
          {(!label.trim() || keep.length === 0) && <p className="hint" id={`${p}-needs`}>{t.modifyNeeds}</p>}
        </form>
      )}
    </li>
  );
}
