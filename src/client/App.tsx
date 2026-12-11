import { useEffect, useState } from 'react';
import { es } from '../i18n/es.ts';
import { HealthResponse } from '../shared/dossier.ts';

type Health = { state: 'checking' } | { state: 'ok'; schemaVersion: number } | { state: 'error' };

export function App() {
  const [health, setHealth] = useState<Health>({ state: 'checking' });

  useEffect(() => {
    let cancelled = false;
    fetch('/api/health')
      .then((r) => r.json())
      .then((json: unknown) => {
        const parsed = HealthResponse.parse(json);
        if (!cancelled) setHealth({ state: 'ok', schemaVersion: parsed.schemaVersion });
      })
      .catch(() => {
        if (!cancelled) setHealth({ state: 'error' });
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <>
      <div className="prototype-notice" role="note">
        {es.prototypeNotice}
      </div>
      <header className="app-header">
        <h1>{es.app.name}</h1>
      </header>
      <main className="app-main">
        <p className="tagline">{es.app.tagline}</p>
        <section aria-labelledby="status-heading">
          <h2 id="status-heading">{es.status.heading}</h2>
          <p data-testid="health" aria-live="polite">
            {health.state === 'checking' && es.status.checking}
            {health.state === 'ok' && es.status.ok(health.schemaVersion)}
            {health.state === 'error' && es.status.error}
          </p>
        </section>
        <section aria-labelledby="stage-heading">
          <h2 id="stage-heading">{es.buildStage.heading}</h2>
          <p>{es.buildStage.body}</p>
        </section>
      </main>
    </>
  );
}
