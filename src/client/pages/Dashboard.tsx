import { useState } from 'react';
import { es } from '../../i18n/es.ts';
import type { ProjectSummary } from '../../shared/api.ts';
import { EntryPoint } from '../../shared/dossier.ts';
import { useHelpLevel } from '../helpLevel.tsx';
import { api } from '../api.ts';
import { href } from '../router.ts';
import { AiText, IndicatorText, PendingText } from '../components/Indicators.tsx';
import { ImportProject } from './report/ImportProject.tsx';

const fmt = (iso: string) => new Date(iso).toLocaleString('es', { dateStyle: 'medium', timeStyle: 'short' });

/** Tablero de proyectos: primera pantalla (REQ-043). */
export function Dashboard({ projects, onChanged }: { projects: ProjectSummary[] | null; onChanged: () => Promise<void> }) {
  const [title, setTitle] = useState('');
  const [entry, setEntry] = useState<EntryPoint>('from_scratch');
  const { level } = useHelpLevel();
  const [error, setError] = useState<string | null>(null);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const p = await api.createProject(title, entry);
      setTitle('');
      await onChanged();
      window.location.hash = href.section(p.id, 'inicio');
    } catch (err) {
      setError(es.common.errorPrefix + (err as Error).message);
    }
  };

  return (
    <>
      <h1>{es.dashboard.heading}</h1>
      <form className="inline-form create-form" onSubmit={create}>
        <label htmlFor="new-project-title">{es.dashboard.createLabel}</label>
        <div className="inline-controls">
          <input id="new-project-title" value={title} required aria-describedby="new-project-hint" onChange={(e) => setTitle(e.target.value)} />
          <button type="submit">{es.dashboard.createButton}</button>
        </div>
        <span className="hint" id="new-project-hint">{es.dashboard.createHint}</span>
        <fieldset className="entry-points">
          <legend>{es.dashboard.entryLegend}</legend>
          {EntryPoint.options.map((ep) => (
            <label key={ep} className="radio">
              <input type="radio" name="entry-point" value={ep} checked={entry === ep} onChange={() => setEntry(ep)} />
              <span>
                {es.entryPoints[ep].label}
                {level !== 'expert' && <span className="hint block">{es.entryPoints[ep].hint}</span>}
              </span>
            </label>
          ))}
        </fieldset>
      </form>
      {error && <p role="alert" className="error">{error}</p>}

      {projects === null ? (
        <p>{es.common.loading}</p>
      ) : projects.length === 0 ? (
        <p className="empty">{es.dashboard.empty}</p>
      ) : (
        <>
          <table className="project-table">
            <thead>
              <tr>
                <th scope="col">{es.dashboard.columns.title}</th>
                <th scope="col">{es.dashboard.columns.indicator}</th>
                <th scope="col">{es.dashboard.columns.ai}</th>
                <th scope="col">{es.dashboard.columns.pending}</th>
                <th scope="col">{es.dashboard.columns.updated}</th>
              </tr>
            </thead>
            <tbody>
              {projects.map((p) => (
                <tr key={p.id} data-project-id={p.id}>
                  <th scope="row" data-label={es.dashboard.columns.title}>
                    <a href={href.section(p.id, 'diseno')} aria-label={es.dashboard.open(p.title)}>{p.title}</a>
                  </th>
                  <td data-label={es.dashboard.columns.indicator}><IndicatorText p={p} /></td>
                  <td data-label={es.dashboard.columns.ai}><AiText p={p} /></td>
                  <td data-label={es.dashboard.columns.pending}><PendingText p={p} /></td>
                  <td data-label={es.dashboard.columns.updated}>{fmt(p.updatedAt)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="hint">{es.indicator.note}</p>
        </>
      )}
      <ImportProject onChanged={onChanged} />
    </>
  );
}
