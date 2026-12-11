import { useEffect, useState } from 'react';
import { es } from '../../../i18n/es.ts';
import type { ProjectDetail, TemplateDto } from '../../../shared/api.ts';
import type { TemplateKind } from '../../../shared/protocol.ts';
import { api } from '../../api.ts';
import { fmtDate } from '../guide/useGuide.ts';
import { VersionList } from './VersionList.tsx';

/** Plantillas editables de consentimiento y manejo de datos (REQ-081), siempre marcadas como borrador. */
export function TemplateEditor({ project, kind, after }: { project: ProjectDetail; kind: TemplateKind; after: () => Promise<void> }) {
  const [doc, setDoc] = useState<TemplateDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    api.template(project.id, kind).then((d) => { if (!cancelled) setDoc(d); }).catch((e: unknown) => { if (!cancelled) setError((e as Error).message); });
    return () => { cancelled = true; };
  }, [project.id, kind]);
  if (error) return <p role="alert" className="error">{es.common.errorPrefix + error}</p>;
  if (!doc || doc.kind !== kind) return <p>{es.common.loading}</p>;
  return <Form key={kind} project={project} doc={doc} onSaved={async (d) => { setDoc(d); await after(); }} />;
}

function Form({ project, doc, onSaved }: { project: ProjectDetail; doc: TemplateDto; onSaved: (d: TemplateDto) => Promise<void> }) {
  const t = es.protocolDocs.templates;
  const [text, setText] = useState(doc.current?.text ?? doc.defaultText);
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const id = `template-${doc.kind}`;
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setError(null);
    try {
      const d = await api.saveTemplate(project.id, doc.kind, text, reason);
      setText(d.current!.text); // el servidor antepone la marca de borrador si faltaba
      setMessage(es.protocolDocs.saved(d.current!.versionNumber));
      await onSaved(d);
    } catch (err) {
      setError(es.common.errorPrefix + (err as Error).message);
    }
  };
  return (
    <>
      <h1>{t[doc.kind].heading}</h1>
      <p className="note draft-banner" data-testid="draft-banner">{t.draftBanner}</p>
      <p>{t[doc.kind].intro}</p>
      {!doc.current && <p className="hint">{t.usingDefault}</p>}
      <form onSubmit={save}>
        <label htmlFor={id}>{t.textLabel}</label>
        <textarea id={id} className="template-text" rows={24} value={text} onChange={(e) => setText(e.target.value)} />
        <div className="inline-form">
          <label htmlFor={`${id}-reason`}>{es.protocolDocs.reasonLabel}</label>
          <input id={`${id}-reason`} value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <div className="form-actions">
          <button type="submit" disabled={!text.trim()}>{t.save}</button>
        </div>
        {message && <p role="status" className="success">{message}</p>}
        {error && <p role="alert" className="error">{error}</p>}
      </form>
      <VersionList versions={doc.versions} fmt={fmtDate} />
    </>
  );
}
