import { useEffect, useState } from 'react';
import { es } from '../../../i18n/es.ts';
import type { AiStatusDto, MemoTarget } from '../../../shared/analysis.ts';
import { api } from '../../api.ts';

/** Nota obligatoria junto a cualquier conteo (REQ-108). */
export function CountNote({ id }: { id?: string }) {
  return <p className="hint count-note" id={id} data-testid="count-note">{es.analysis.countNote}</p>;
}

export function useAiStatus(): AiStatusDto | null {
  const [status, setStatus] = useState<AiStatusDto | null>(null);
  useEffect(() => {
    let cancelled = false;
    api.aiStatus().then((s) => { if (!cancelled) setStatus(s); }).catch(() => undefined);
    return () => { cancelled = true; };
  }, []);
  return status;
}

/** Aviso del proveedor de IA activo; si es remoto, advierte qué se envía (REQ-113). */
export function AiNotice({ status }: { status: AiStatusDto | null }) {
  if (!status) return null;
  const t = es.analysis.ai;
  if (status.kind === 'remote') return <p className="ai-notice warning-box" role="note" data-testid="ai-notice" data-kind="remote">{t.remote(status.provider, status.model)}</p>;
  return <p className="ai-notice note" data-testid="ai-notice" data-kind={status.kind}>{status.kind === 'demo' ? t.demo : t.off}</p>;
}

/** Formulario breve de memo con destino fijo (segmento, código…) o elegido por la persona. */
export function MemoForm({ projectId, targetType, targetId, idPrefix, onSaved }: {
  projectId: string; targetType: MemoTarget; targetId: string | null; idPrefix: string; onSaved: () => Promise<void> | void;
}) {
  const t = es.analysis.memos;
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const ready = Boolean(title.trim()) && (targetType === 'project' || Boolean(targetId));
  return (
    <form
      className="fields-form memo-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        try {
          await api.createMemo(projectId, { title: title.trim(), body: body.trim(), targetType, targetId });
          setTitle('');
          setBody('');
          await onSaved();
        } catch (err) {
          setError(es.common.errorPrefix + (err as Error).message);
        }
      }}
    >
      <div className="field-row">
        <label htmlFor={`${idPrefix}-title`}>{t.title}</label>
        <input id={`${idPrefix}-title`} value={title} maxLength={120} required onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="field-row">
        <label htmlFor={`${idPrefix}-body`}>{t.body}</label>
        <textarea id={`${idPrefix}-body`} rows={3} value={body} maxLength={4000} onChange={(e) => setBody(e.target.value)} />
      </div>
      <div className="form-actions"><button type="submit" disabled={!ready} aria-describedby={!ready ? `${idPrefix}-needs` : undefined}>{t.create}</button></div>
      {!ready && <p className="hint" id={`${idPrefix}-needs`}>{targetType !== 'project' && !targetId ? t.needsTarget : t.needsTitle}</p>}
      {error && <p role="alert" className="error">{error}</p>}
    </form>
  );
}

export const shortText = (s: string, n = 90) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
