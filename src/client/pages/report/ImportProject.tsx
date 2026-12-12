import { useState } from 'react';
import { es } from '../../../i18n/es.ts';
import type { ProjectImportResult } from '../../../shared/exchange.ts';
import { api } from '../../api.ts';
import { href } from '../../router.ts';

/** Importa un proyecto desde un JSON exportado (REQ-124). Siempre crea un proyecto nuevo. */
export function ImportProject({ onChanged }: { onChanged: () => Promise<void> }) {
  const t = es.exchange;
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ProjectImportResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  return (
    <section aria-labelledby="import-project-heading" className="import-project">
      <h2 id="import-project-heading">{t.importHeading}</h2>
      <p className="hint" id="import-project-hint">{t.importIntro}</p>
      <label htmlFor="import-project-file">{t.importLabel}</label>
      <input
        id="import-project-file"
        type="file"
        accept="application/json,.json"
        aria-describedby="import-project-hint"
        disabled={busy}
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (!file) return;
          setError(null);
          setResult(null);
          let data: unknown;
          try { data = JSON.parse(await file.text()); } catch { setError(t.invalidJson); return; }
          setBusy(true);
          try {
            const r = await api.importProject(data);
            setResult(r);
            await onChanged();
          } catch (err) {
            setError(es.common.errorPrefix + (err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      />
      <div role="status" data-testid="import-status">
        {busy && <p>{t.importing}</p>}
        {result && (
          <p className="success">
            {t.imported(result.title, result.rows)} <a href={href.section(result.projectId, 'diseno')}>{t.open(result.title)}</a>
          </p>
        )}
      </div>
      {error && <p role="alert" className="error">{error}</p>}
    </section>
  );
}
