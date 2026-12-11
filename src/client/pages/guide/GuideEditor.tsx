import { useState } from 'react';
import { es } from '../../../i18n/es.ts';
import type { GuideVersionDto, ProjectDetail } from '../../../shared/api.ts';
import { detectRisks, GuideItemType, type GuideItemInput } from '../../../shared/guide.ts';
import { api } from '../../api.ts';
import { href } from '../../router.ts';
import { RiskBadges } from '../../components/RiskBadges.tsx';
import { useGuide } from './useGuide.ts';

type Row = GuideItemInput & { key: number };
let nextKey = 1;
const blank = (itemType: GuideItemInput['itemType'] = 'main'): Row => ({
  key: nextKey++, text: '', itemType, researchQuestionId: null, objectiveId: null, expectedEvidence: null, languageNotes: null, estimatedMinutes: null,
});
const fromVersion = (v: GuideVersionDto | null): Row[] =>
  v ? v.items.map(({ id: _id, position: _p, ...rest }) => ({ ...rest, key: nextKey++ })) : [blank('opening')];

/** Construir la guía desde el expediente (REQ-060). Guardar crea una versión nueva. */
export function GuideEditor({ project, after }: { project: ProjectDetail; after: () => Promise<void> }) {
  const { guide } = useGuide(project.id);
  if (!guide) return <p>{es.common.loading}</p>;
  return <Editor key={guide.current?.id ?? 'new'} project={project} base={guide.current} nextNumber={(guide.versions[0]?.versionNumber ?? 0) + 1} after={after} />;
}

function Editor({ project, base, nextNumber, after }: { project: ProjectDetail; base: GuideVersionDto | null; nextNumber: number; after: () => Promise<void> }) {
  const t = es.editor;
  const field = (k: string) => project.fields.find((f) => f.key === k)?.value;
  const save = async (items: GuideItemInput[], reason: string) => {
    await api.saveVersion(project.id, items, reason, base?.id ?? null);
    await after();
    window.location.hash = href.section(project.id, 'guia');
  };

  return (
    <>
      <h1>{t.heading}</h1>
      <section aria-labelledby="ctx-heading" className="context-panel">
        <h2 id="ctx-heading">{t.contextHeading}</h2>
        <dl className="context-list">
          {(['problem', 'purpose', 'population', 'context_and_modality', 'available_duration'] as const).map((k) => (
            <div key={k}>
              <dt>{es.fields[k].label}</dt>
              <dd>{field(k) ?? <span className="empty">{t.contextEmpty}</span>}</dd>
            </div>
          ))}
        </dl>
        <h3>{t.rqsHeading}</h3>
        {project.researchQuestions.length === 0 ? (
          <p className="empty">{es.sections.diseno.questionsEmpty}</p>
        ) : (
          <ol>{project.researchQuestions.map((q) => <li key={q.id}>{q.text}</li>)}</ol>
        )}
      </section>

      <ItemsForm project={project} base={base} idPrefix="edit" heading={t.itemsHeading} reasonLabel={t.changeReason} reasonRequired={false} submitLabel={t.saveVersion(nextNumber)} onSubmit={save} />
    </>
  );
}

/** Lista editable de preguntas. La usan el editor de la guía y la revisión desde el pilotaje (REQ-082). */
export function ItemsForm({ project, base, idPrefix, heading, reasonLabel, reasonRequired, submitLabel, onSubmit }: {
  project: ProjectDetail; base: GuideVersionDto | null; idPrefix: string; heading: string; reasonLabel: string; reasonRequired: boolean; submitLabel: string;
  onSubmit: (items: GuideItemInput[], reason: string) => Promise<void>;
}) {
  const [rows, setRows] = useState<Row[]>(() => fromVersion(base));
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = es.editor;
  const update = (key: number, patch: Partial<Row>) => setRows(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const move = (i: number, d: -1 | 1) => {
    const next = [...rows];
    const [r] = next.splice(i, 1);
    next.splice(i + d, 0, r!);
    setRows(next);
  };
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    const items = rows.filter((r) => r.text.trim()).map(({ key: _k, ...r }) => ({ ...r, text: r.text.trim() }));
    if (!items.length) return setError(t.needOne);
    setError(null);
    setBusy(true);
    try {
      await onSubmit(items, reason);
    } catch (err) {
      setError(es.common.errorPrefix + (err as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={save} aria-labelledby={`${idPrefix}-items-heading`}>
      <h2 id={`${idPrefix}-items-heading`}>{heading}</h2>
      {rows.length === 0 && <p className="empty">{t.empty}</p>}
      <ol className="editor-items">
        {rows.map((r, i) => {
          const id = `${idPrefix}-item-${r.key}`;
          return (
            <li key={r.key} className="editor-item" data-item-index={i + 1}>
              <label htmlFor={`${id}-text`}>{t.itemText(i + 1)}</label>
              <textarea id={`${id}-text`} rows={2} value={r.text} onChange={(e) => update(r.key, { text: e.target.value })} />
              {r.text.trim() && <RiskBadges risks={detectRisks(r.text)} />}
              <div className="editor-grid">
                <label>
                  {t.itemType}
                  <select value={r.itemType} onChange={(e) => update(r.key, { itemType: e.target.value as Row['itemType'] })}>
                    {GuideItemType.options.map((o) => <option key={o} value={o}>{es.guide.itemTypes[o]}</option>)}
                  </select>
                </label>
                <label>
                  {t.linkRq}
                  <select value={r.researchQuestionId ?? ''} onChange={(e) => update(r.key, { researchQuestionId: e.target.value || null })}>
                    <option value="">{t.none}</option>
                    {project.researchQuestions.map((q, k) => <option key={q.id} value={q.id}>{`${k + 1}. ${q.text}`}</option>)}
                  </select>
                </label>
                <label>
                  {t.linkObjective}
                  <select value={r.objectiveId ?? ''} onChange={(e) => update(r.key, { objectiveId: e.target.value || null })}>
                    <option value="">{t.none}</option>
                    {project.objectives.map((o, k) => <option key={o.id} value={o.id}>{`${k + 1}. ${o.text}`}</option>)}
                  </select>
                </label>
                <label>
                  {t.minutes}
                  <input type="number" min={0} max={240} value={r.estimatedMinutes ?? ''} onChange={(e) => update(r.key, { estimatedMinutes: e.target.value === '' ? null : Number(e.target.value) })} />
                </label>
                <label>
                  {t.expectedEvidence}
                  <input value={r.expectedEvidence ?? ''} onChange={(e) => update(r.key, { expectedEvidence: e.target.value || null })} />
                </label>
                <label>
                  {t.languageNotes}
                  <input value={r.languageNotes ?? ''} onChange={(e) => update(r.key, { languageNotes: e.target.value || null })} />
                </label>
              </div>
              <div className="item-actions">
                <button type="button" className="secondary" disabled={i === 0} onClick={() => move(i, -1)}>{t.moveUp}</button>
                <button type="button" className="secondary" disabled={i === rows.length - 1} onClick={() => move(i, 1)}>{t.moveDown}</button>
                <button type="button" className="secondary" onClick={() => setRows(rows.filter((x) => x.key !== r.key))}>{t.remove}</button>
              </div>
            </li>
          );
        })}
      </ol>
      <button type="button" className="secondary" onClick={() => setRows([...rows, blank()])}>{t.addItem}</button>
      <div className="inline-form">
        <label htmlFor={`${idPrefix}-change-reason`}>{reasonLabel}</label>
        <input id={`${idPrefix}-change-reason`} value={reason} required={reasonRequired} onChange={(e) => setReason(e.target.value)} />
      </div>
      <div className="form-actions">
        <button type="submit" disabled={busy}>{submitLabel}</button>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
    </form>
  );
}
