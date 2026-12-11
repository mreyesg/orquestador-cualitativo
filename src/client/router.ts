import { useEffect, useState } from 'react';
import type { HelpKey, SectionKey } from '../i18n/es.ts';

export const SECTIONS: SectionKey[] = ['diseno', 'guia', 'protocolo', 'sesiones', 'datos', 'analisis', 'informe'];
export type PageKey = SectionKey | 'inicio';
const SUBS: Partial<Record<PageKey, string[]>> = { diseno: ['pertinencia'], guia: ['editar', 'importar', 'revision', 'matriz'], protocolo: ['setting', 'consentimiento', 'manejo', 'pilotaje'] };

export type Route = { name: 'dashboard' } | { name: 'section'; projectId: string; section: PageKey; sub: string | null };

export function parseHash(hash: string): Route {
  const m = /^#\/p\/([0-9a-f-]{36})\/([a-z]+)(?:\/([a-z]+))?$/i.exec(hash);
  if (!m) return { name: 'dashboard' };
  const section = m[2] as PageKey;
  if (section !== 'inicio' && !SECTIONS.includes(section as SectionKey)) return { name: 'dashboard' };
  const sub = m[3] ?? null;
  if (sub && !SUBS[section]?.includes(sub)) return { name: 'dashboard' };
  return { name: 'section', projectId: m[1]!, section, sub };
}

export const href = {
  dashboard: () => '#/',
  section: (projectId: string, section: PageKey, sub?: string) => `#/p/${projectId}/${section}${sub ? `/${sub}` : ''}`,
  /** Ruta de destino declarada por el cartucho, p. ej. «guia/importar». */
  landing: (projectId: string, landing: string) => `#/p/${projectId}/${landing}`,
};

export function helpKeyFor(route: Route): HelpKey {
  if (route.name === 'dashboard') return 'dashboard';
  if (route.sub) return route.sub as HelpKey;
  return route.section;
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(window.location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}
