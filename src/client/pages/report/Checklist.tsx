import { useEffect, useRef, useState } from 'react';
import { es } from '../../../i18n/es.ts';
import type { ProjectDetail } from '../../../shared/api.ts';
import { ChecklistStatus, type ChecklistItemDto, type Guideline } from '../../../shared/report.ts';
import { api } from '../../api.ts';
import { href } from '../../router.ts';

/** Lista de apoyo al informe COREQ y SRQR (REQ-122): la persona indica dónde informa cada ítem. */
export function Checklist({ project, after }: { project: ProjectDetail; after: () => Promise<void> }) {
  const t = es.reporting;
  const [items, setItems] = useState<ChecklistItemDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.checklist(project.id).then((l) => { if (!cancelled) setItems(l); }).catch((e: unknown) => { if (!cancelled) setError((e as Error).message); });
    return () => { cancelled = true; };
  }, [project.id]);

  if (error && !items) return <p role="alert" className="error">{es.common.errorPrefix + error}</p>;
  if (!items) return <p>{es.common.loading}</p>;
  const replace = (saved: ChecklistItemDto) => setItems((prev) => (prev ?? []).map((i) => (i.key === saved.key ? saved : i)));

  return (
    <>
      <a className="back-link" href={href.section(project.id, 'informe')}>← {t.back}</a>
      <h1>{t.heading}</h1>
      <p>{t.intro}</p>
      <p className="note">{t.wordingNote}</p>
      {(['coreq', 'srqr'] as const).map((g) => <GuidelineList key={g} guideline={g} items={items.filter((i) => i.guideline === g)} projectId={project.id} onSaved={async (s) => { replace(s); await after(); }} />)}
    </>
  );
}

function GuidelineList({ guideline, items, projectId, onSaved }: { guideline: Guideline; items: ChecklistItemDto[]; projectId: string; onSaved: (s: ChecklistItemDto) => Promise<void> }) {
  const t = es.reporting;
  const domains = [...new Set(items.map((i) => i.domain))];
  const reported = items.filter((i) => i.status === 'reported').length;
  const na = items.filter((i) => i.status === 'not_applicable').length;
  return (
    <section aria-labelledby={`${guideline}-heading`} data-testid={`checklist-${guideline}`}>
      <h2 id={`${guideline}-heading`}>{t.guidelines[guideline]}</h2>
      <p className="hint" data-testid={`checklist-${guideline}-progress`}>{t.progress(reported, na, items.length)}</p>
      {domains.map((d) => <Domain key={d} domain={d} items={items.filter((i) => i.domain === d)} projectId={projectId} onSaved={onSaved} />)}
    </section>
  );
}

/** Cada apartado se puede plegar; empieza abierto mientras tenga ítems sin revisar. */
function Domain({ domain, items, projectId, onSaved }: { domain: string; items: ChecklistItemDto[]; projectId: string; onSaved: (s: ChecklistItemDto) => Promise<void> }) {
  const [open, setOpen] = useState(() => items.some((i) => i.status === 'unknown' || i.status === 'pending'));
  const done = items.filter((i) => i.status === 'reported' || i.status === 'not_applicable').length;
  return (
    <details className="checklist-domain" open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary><h3>{domain}</h3> <span className="hint">({done}/{items.length})</span></summary>
      <ul className="checklist">
        {items.map((i) => <ChecklistRow key={i.key} item={i} projectId={projectId} onSaved={onSaved} />)}
      </ul>
    </details>
  );
}

function ChecklistRow({ item, projectId, onSaved }: { item: ChecklistItemDto; projectId: string; onSaved: (s: ChecklistItemDto) => Promise<void> }) {
  const t = es.reporting;
  const n = t.number(item.guideline, item.number);
  const [status, setStatus] = useState(item.status);
  const [location, setLocation] = useState(item.location);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const statusRef = useRef<HTMLParagraphElement>(null);
  const p = `cl-${item.key}`;
  const dirty = status !== item.status || location.trim() !== item.location;
  return (
    <li className="checklist-item" data-key={item.key} data-status={item.status}>
      <p className="checklist-label"><span className="checklist-num">{n}.</span> {item.label}</p>
      <form
        className="checklist-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setNotice(null);
          setError(null);
          // El botón no se deshabilita para no perder el foco; sin cambios, solo se avisa.
          if (!dirty) { setNotice(t.noChanges); return; }
          try {
            const saved = await api.saveChecklistItem(projectId, item.guideline, item.key, { status, location: location.trim() });
            await onSaved(saved);
            setNotice(t.saved(n));
          } catch (err) {
            setError(es.common.errorPrefix + (err as Error).message);
          }
        }}
      >
        <div className="field-row">
          <label htmlFor={`${p}-status`} className="visually-hidden">{t.statusLabel(n, item.label)}</label>
          <select id={`${p}-status`} value={status} onChange={(e) => setStatus(e.target.value as ChecklistStatus)}>
            {ChecklistStatus.options.map((s) => <option key={s} value={s}>{t.statuses[s]}</option>)}
          </select>
        </div>
        <div className="field-row checklist-location">
          <label htmlFor={`${p}-location`}><span aria-hidden="true">{t.locationShort}</span><span className="visually-hidden">{t.locationLabel(n, item.label)}</span></label>
          <input id={`${p}-location`} value={location} maxLength={500} placeholder={t.locationHint} aria-describedby={`${p}-hint`} onChange={(e) => setLocation(e.target.value)} />
          <span className="visually-hidden" id={`${p}-hint`}>{t.locationHint}</span>
        </div>
        <button type="submit" className="secondary" aria-label={t.saveLabel(n)}>{t.save}</button>
      </form>
      <p role="status" ref={statusRef} className={notice ? 'success' : 'visually-hidden'}>{notice}</p>
      {error && <p role="alert" className="error">{error}</p>}
    </li>
  );
}
