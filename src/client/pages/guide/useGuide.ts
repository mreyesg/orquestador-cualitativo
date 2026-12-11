import { useEffect, useState } from 'react';
import type { GuideDto } from '../../../shared/api.ts';
import { api } from '../../api.ts';

/** Carga la guía del proyecto; `reload` fuerza una nueva lectura. */
export function useGuide(projectId: string) {
  const [guide, setGuide] = useState<GuideDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let cancelled = false;
    api.guide(projectId).then((g) => { if (!cancelled) setGuide(g); }).catch((e: unknown) => { if (!cancelled) setError((e as Error).message); });
    return () => { cancelled = true; };
  }, [projectId, version]);
  return { guide, error, reload: () => setVersion((v) => v + 1) };
}

export const fmtDate = (iso: string) => new Date(iso).toLocaleString('es', { dateStyle: 'short', timeStyle: 'short' });
