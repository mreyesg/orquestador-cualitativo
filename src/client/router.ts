import { useEffect, useState } from 'react';
import type { SectionKey } from '../i18n/es.ts';

export const SECTIONS: SectionKey[] = ['diseno', 'guia', 'protocolo', 'sesiones', 'datos', 'analisis', 'informe'];

export type Route = { name: 'dashboard' } | { name: 'section'; projectId: string; section: SectionKey };

export function parseHash(hash: string): Route {
  const m = /^#\/p\/([0-9a-f-]{36})\/([a-z]+)$/i.exec(hash);
  if (m && SECTIONS.includes(m[2] as SectionKey)) return { name: 'section', projectId: m[1]!, section: m[2] as SectionKey };
  return { name: 'dashboard' };
}

export const href = {
  dashboard: () => '#/',
  section: (projectId: string, section: SectionKey) => `#/p/${projectId}/${section}`,
};

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseHash(window.location.hash));
  useEffect(() => {
    const onChange = () => setRoute(parseHash(window.location.hash));
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}
