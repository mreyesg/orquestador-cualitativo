import { useCallback, useEffect, useState } from 'react';
import { es } from '../i18n/es.ts';
import { HelpLevel } from '../shared/dossier.ts';
import { useHelpLevel } from './helpLevel.tsx';
import type { ProjectSummary } from '../shared/api.ts';
import { api } from './api.ts';
import { SECTIONS, helpKeyFor, href, useRoute } from './router.ts';
import { Dashboard } from './pages/Dashboard.tsx';
import { ProjectPage } from './pages/ProjectPage.tsx';
import { HelpPanel } from './components/HelpPanel.tsx';

const HELP_KEY = 'orq.helpOpen';
const LAST_PROJECT = 'orq.lastProject';

export function App() {
  const route = useRoute();
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [helpOpen, setHelpOpen] = useState(() => localStorage.getItem(HELP_KEY) !== 'closed');

  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api
      .listProjects()
      .then((list) => {
        if (cancelled) return;
        setProjects(list);
        setLoadError(false);
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });
    return () => {
      cancelled = true;
    };
    // También al volver al tablero, para que los indicadores estén al día.
  }, [version, route.name]);

  const refresh = useCallback(async () => {
    setVersion((v) => v + 1);
  }, []);

  useEffect(() => {
    if (route.name === 'section') localStorage.setItem(LAST_PROJECT, route.projectId);
  }, [route]);

  const toggleHelp = (open: boolean) => {
    setHelpOpen(open);
    localStorage.setItem(HELP_KEY, open ? 'open' : 'closed');
  };

  // Proyecto activo para la navegación: el de la ruta, si no el último abierto, si no el más reciente.
  const lastId = localStorage.getItem(LAST_PROJECT);
  const active =
    route.name === 'section'
      ? projects?.find((p) => p.id === route.projectId)
      : projects?.find((p) => p.id === lastId) ?? projects?.[0];
  const helpKey = helpKeyFor(route);
  const { level, setLevel } = useHelpLevel();

  return (
    <>
      {/* El router usa el hash: el enlace mueve el foco sin cambiar la ruta. */}
      <a
        className="skip-link"
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('main')?.focus();
        }}
      >
        {es.app.skipToContent}
      </a>
      {/* El aviso va dentro de la cabecera (región banner) para que axe lo encuentre en una región. */}
      <header>
        <div className="prototype-notice" role="note">{es.prototypeNotice}</div>
        <div className="app-header">
          <a className="app-name" href={href.dashboard()}>{es.app.name}</a>
          <div className="header-tools">
            <label className="level-select">
              {es.helpLevel.label}
              <select value={level} onChange={(e) => setLevel(e.target.value as HelpLevel)}>
                {HelpLevel.options.map((l) => <option key={l} value={l}>{es.helpLevel.levels[l]}</option>)}
              </select>
            </label>
            {!helpOpen && (
              <button type="button" className="link-button" onClick={() => toggleHelp(true)}>{es.help.open}</button>
            )}
          </div>
        </div>
      </header>
      <nav className="app-nav" aria-label={es.nav.label}>
        <ul>
          <li>
            <a href={href.dashboard()} aria-current={route.name === 'dashboard' ? 'page' : undefined}>{es.nav.projects}</a>
          </li>
          {active &&
            SECTIONS.map((s) => (
              <li key={s}>
                <a href={href.section(active.id, s)} aria-current={route.name === 'section' && route.section === s ? (route.sub ? 'location' : 'page') : undefined}>
                  {es.nav.sections[s]}
                </a>
              </li>
            ))}
        </ul>
        <p className="nav-context">{active ? es.nav.activeProject(active.title) : es.nav.noProject}</p>
      </nav>
      <div className={helpOpen ? 'layout with-help' : 'layout'}>
        <main id="main" tabIndex={-1}>
          {loadError && <p role="alert" className="error">{es.status.error}</p>}
          {route.name === 'dashboard' ? (
            <Dashboard projects={projects} onChanged={refresh} />
          ) : (
            <ProjectPage key={route.projectId} projectId={route.projectId} section={route.section} sub={route.sub} itemId={route.itemId} onChanged={refresh} />
          )}
        </main>
        {helpOpen && <HelpPanel helpKey={helpKey} onClose={() => toggleHelp(false)} />}
      </div>
    </>
  );
}
