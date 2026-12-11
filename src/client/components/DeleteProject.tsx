import { useState } from 'react';
import { es } from '../../i18n/es.ts';

/** Borrar un proyecto exige escribir su título (REQ-134). */
export function DeleteProject({ title, onDelete }: { title: string; onDelete: (confirmTitle: string) => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const t = es.deleteProject;

  if (!open) {
    return (
      <button type="button" className="danger-outline" onClick={() => setOpen(true)}>
        {t.open}
      </button>
    );
  }
  return (
    <form
      className="delete-form"
      aria-labelledby="delete-heading"
      onSubmit={async (e) => {
        e.preventDefault();
        try {
          await onDelete(typed);
        } catch (err) {
          setError(es.common.errorPrefix + (err as Error).message);
        }
      }}
    >
      <h3 id="delete-heading">{t.heading}</h3>
      <p>{t.warning}</p>
      <label htmlFor="delete-confirm">{t.confirmLabel(title)}</label>
      <input id="delete-confirm" value={typed} autoComplete="off" onChange={(e) => setTyped(e.target.value)} />
      <div className="form-actions">
        <button type="submit" className="danger" disabled={typed !== title}>{t.confirm}</button>
        <button type="button" className="secondary" onClick={() => { setOpen(false); setTyped(''); }}>{es.common.cancel}</button>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
    </form>
  );
}
