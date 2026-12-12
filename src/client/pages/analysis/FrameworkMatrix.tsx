import { useEffect, useRef, useState } from 'react';
import { es } from '../../../i18n/es.ts';
import type { ProjectDetail } from '../../../shared/api.ts';
import type { AnalysisDto, CategoryDto, SearchResultDto } from '../../../shared/analysis.ts';
import { formatClock } from '../../../shared/session.ts';
import { api } from '../../api.ts';
import { href } from '../../router.ts';
import { shortText } from './common.tsx';

type Editing = { participantId: string; categoryId: string };

/** Matriz Framework participante × categoría (REQ-105): cada celda resume y enlaza sus segmentos de origen. */
export function FrameworkMatrix({ project, after }: { project: ProjectDetail; after: () => Promise<void> }) {
  const [data, setData] = useState<AnalysisDto | null>(null);
  const [segments, setSegments] = useState<SearchResultDto['segments']>([]);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [saved, setSaved] = useState<Editing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const t = es.analysis.matrix;

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.analysis(project.id), api.searchSegments(project.id, '', false)])
      .then(([a, s]) => { if (!cancelled) { setData(a); setSegments(s.segments); } })
      .catch((e: unknown) => { if (!cancelled) setError((e as Error).message); });
    return () => { cancelled = true; };
  }, [project.id]);

  if (error && !data) return <p role="alert" className="error">{es.common.errorPrefix + error}</p>;
  if (!data) return <p>{es.common.loading}</p>;
  const cell = (pid: string, cid: string) => data.cells.find((c) => c.participantId === pid && c.categoryId === cid);
  const pseudonym = (pid: string) => data.participants.find((p) => p.id === pid)?.pseudonym ?? '';
  const category = (cid: string) => data.categories.find((c) => c.id === cid)!;
  /** Devuelve el foco al botón de la celda, que queda junto a su confirmación. */
  const focusEdit = (e: Editing) => requestAnimationFrame(() => document.getElementById(`edit-${e.participantId}-${e.categoryId}`)?.focus());

  return (
    <>
      <a className="back-link" href={href.section(project.id, 'analisis')}>← {t.back}</a>
      <h1>{t.heading}</h1>
      <p className="hint">{t.intro}</p>
      {data.participants.length === 0 || data.categories.length === 0 ? <p className="empty">{t.needs}</p> : (
        <table className="framework-matrix" data-testid="framework-matrix">
          <thead>
            <tr>
              <th scope="col">{t.participant}</th>
              {data.categories.map((c) => (
                <th key={c.id} scope="col">{c.label} <span className={`badge kind-${c.kind}`}>{es.analysis.kinds[c.kind]}</span></th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.participants.map((p) => (
              <tr key={p.id}>
                <th scope="row">{p.pseudonym}</th>
                {data.categories.map((c) => {
                  const x = cell(p.id, c.id);
                  return (
                    <td key={c.id} data-label={`${c.label} · ${es.analysis.kinds[c.kind]}`} className="matrix-cell" data-testid={`cell-${p.pseudonym}-${c.label}`}>
                      {x?.summary ? <p>{x.summary}</p> : <p className="empty">{t.emptyCell}</p>}
                      {x && x.segments.length > 0 && (
                        <ul className="cell-sources" aria-label={t.sources}>
                          {x.segments.map((s) => {
                            const clock = s.startMs === null ? es.analysis.interpretations.noTime : formatClock(s.startMs);
                            return (
                              <li key={s.segmentId}>
                                <a href={href.coding(project.id, s.transcriptId)} aria-label={t.openSegment(p.pseudonym, clock)}><span className="clock">{clock}</span></a>{' '}
                                <q>{shortText(s.text, 120)}</q>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                      <button type="button" id={`edit-${p.id}-${c.id}`} className="link-button" aria-label={t.editCell(p.pseudonym, c.label)} onClick={() => { setSaved(null); setEditing({ participantId: p.id, categoryId: c.id }); }}>{t.edit}</button>
                      <div role="status">{saved?.participantId === p.id && saved.categoryId === c.id && <p className="success">{t.saved}</p>}</div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {editing && (
        <CellForm
          key={`${editing.participantId}-${editing.categoryId}`}
          who={pseudonym(editing.participantId)}
          category={category(editing.categoryId)}
          initial={cell(editing.participantId, editing.categoryId)}
          segments={segments.filter((s) => s.participantId === editing.participantId)}
          onCancel={() => { const e = editing; setEditing(null); focusEdit(e); }}
          onSave={async (summary, segmentIds) => {
            await api.saveCell(project.id, { ...editing, summary, segmentIds });
            setData(await api.analysis(project.id));
            const e = editing;
            setEditing(null);
            setSaved(e);
            focusEdit(e);
            await after();
          }}
        />
      )}
    </>
  );
}

function CellForm({ who, category, initial, segments, onSave, onCancel }: {
  who: string; category: CategoryDto; initial: AnalysisDto['cells'][number] | undefined; segments: SearchResultDto['segments'];
  onSave: (summary: string, segmentIds: string[]) => Promise<void>; onCancel: () => void;
}) {
  const t = es.analysis.matrix;
  const [summary, setSummary] = useState(initial?.summary ?? '');
  const [chosen, setChosen] = useState<string[]>(initial?.segments.map((s) => s.segmentId) ?? []);
  const [showAll, setShowAll] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.scrollIntoView({ block: 'start' });
    heading.current?.focus();
  }, []);
  const inCategory = segments.filter((s) => s.codeIds.some((id) => category.codeIds.includes(id)) || chosen.includes(s.segmentId));
  const list = showAll ? segments : inCategory;
  return (
    <form
      className="fields-form cell-form"
      aria-labelledby="cell-form-heading"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        try { await onSave(summary.trim(), chosen); } catch (err) { setError(es.common.errorPrefix + (err as Error).message); }
      }}
    >
      <h2 id="cell-form-heading" ref={heading} tabIndex={-1}>{t.formHeading(who, category.label)}</h2>
      <div className="field-row">
        <label htmlFor="cell-summary">{t.summary}</label>
        <textarea id="cell-summary" rows={3} value={summary} maxLength={4000} onChange={(e) => setSummary(e.target.value)} />
      </div>
      <fieldset>
        <legend>{t.candidates}</legend>
        <p className="hint">{t.candidatesHint(category.label)}</p>
        <label className="radio"><input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /><span>{t.showAll}</span></label>
        {list.length === 0 ? <p className="empty">{t.noCandidates}</p> : list.map((s) => (
          <label key={s.segmentId} className="radio">
            <input type="checkbox" checked={chosen.includes(s.segmentId)} onChange={(e) => setChosen(e.target.checked ? [...chosen, s.segmentId] : chosen.filter((x) => x !== s.segmentId))} />
            <span>{s.startMs !== null && <span className="clock">{formatClock(s.startMs)}</span>} {shortText(s.text, 160)}</span>
          </label>
        ))}
      </fieldset>
      <div className="form-actions">
        <button type="submit" disabled={!summary.trim() && chosen.length === 0}>{t.save}</button>
        <button type="button" className="secondary" onClick={onCancel}>{t.cancel}</button>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
    </form>
  );
}
