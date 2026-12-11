import { useEffect, useState } from 'react';
import { es } from '../../../i18n/es.ts';
import type { ProjectDetail, ProtocolDto } from '../../../shared/api.ts';
import { PROTOCOL_FIELD_KEYS, type ElicitationArtifact, type ProtocolContent, type ProtocolFieldKey } from '../../../shared/protocol.ts';
import { api } from '../../api.ts';
import { useHelpLevel } from '../../helpLevel.tsx';
import { fmtDate } from '../guide/useGuide.ts';
import { VersionList } from './VersionList.tsx';

/** Protocolo y setting (REQ-080). Cada guardado crea una versión nueva. */
export function ProtocolSetting({ project, after }: { project: ProjectDetail; after: () => Promise<void> }) {
  const [doc, setDoc] = useState<ProtocolDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    api.protocol(project.id).then((d) => { if (!cancelled) setDoc(d); }).catch((e: unknown) => { if (!cancelled) setError((e as Error).message); });
    return () => { cancelled = true; };
  }, [project.id]);
  if (error) return <p role="alert" className="error">{es.common.errorPrefix + error}</p>;
  if (!doc) return <p>{es.common.loading}</p>;
  // Sin key por versión: al guardar, el formulario ya contiene lo guardado y conserva el mensaje de confirmación.
  return <SettingForm project={project} doc={doc} onSaved={async (d) => { setDoc(d); await after(); }} />;
}

function SettingForm({ project, doc, onSaved }: { project: ProjectDetail; doc: ProtocolDto; onSaved: (d: ProtocolDto) => Promise<void> }) {
  const t = es.protocolDocs.setting;
  const { level } = useHelpLevel();
  const dossier = (k: string) => project.fields.find((f) => f.key === k)?.value ?? null;
  const fromDossier: Partial<Record<ProtocolFieldKey, string | null>> = { modality: dossier('context_and_modality'), duration: dossier('available_duration') };
  const [fields, setFields] = useState<Partial<Record<ProtocolFieldKey, string>>>(() => doc.current?.content.fields ?? {});
  const [artifacts, setArtifacts] = useState<ElicitationArtifact[]>(() => doc.current?.content.artifacts ?? []);
  const [reason, setReason] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const setArtifact = (i: number, patch: Partial<ElicitationArtifact>) => setArtifacts(artifacts.map((a, k) => (k === i ? { ...a, ...patch } : a)));
  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setError(null);
    if (artifacts.some((a) => !a.name.trim())) return setError(t.artifactNameRequired);
    const content: ProtocolContent = { fields, artifacts: artifacts.map((a) => ({ ...a, name: a.name.trim() })) };
    try {
      const d = await api.saveProtocol(project.id, content, reason);
      setMessage(es.protocolDocs.saved(d.current!.versionNumber));
      await onSaved(d);
    } catch (err) {
      setError(es.common.errorPrefix + (err as Error).message);
    }
  };

  return (
    <>
      <h1>{t.heading}</h1>
      <p>{t.intro}</p>
      <form onSubmit={save} className="protocol-form">
        <div className="protocol-fields">
          {PROTOCOL_FIELD_KEYS.map((k) => {
            const id = `protocol-${k}`;
            const hint = fromDossier[k];
            return (
              <div key={k} className="field-row" data-protocol-field={k}>
                <label htmlFor={id}>{t.fields[k].label}</label>
                {level !== 'expert' && <p className="hint" id={`${id}-hint`}>{t.fields[k].hint}</p>}
                {hint && <p className="hint">{t.fromDossier(hint)}</p>}
                <textarea id={id} rows={2} value={fields[k] ?? ''} aria-describedby={level !== 'expert' ? `${id}-hint` : undefined} onChange={(e) => setFields({ ...fields, [k]: e.target.value })} />
              </div>
            );
          })}
        </div>

        <section aria-labelledby="artifacts-heading">
          <h2 id="artifacts-heading">{t.artifactsHeading}</h2>
          <p className="note">{t.artifactsIntro}</p>
          {artifacts.length === 0 && <p className="empty">{t.artifactsEmpty}</p>}
          <ol className="artifacts">
            {artifacts.map((a, i) => (
              <li key={i} className="artifact">
                <label>
                  {t.artifactName(i + 1)}
                  <input value={a.name} onChange={(e) => setArtifact(i, { name: e.target.value })} />
                </label>
                <label>
                  {t.artifactPurpose(i + 1)}
                  <textarea rows={2} value={a.purpose} onChange={(e) => setArtifact(i, { purpose: e.target.value })} />
                </label>
                <label>
                  {t.artifactInstructions(i + 1)}
                  <textarea rows={2} value={a.instructions} onChange={(e) => setArtifact(i, { instructions: e.target.value })} />
                </label>
                <button type="button" className="secondary" onClick={() => setArtifacts(artifacts.filter((_, k) => k !== i))}>{t.removeArtifact(i + 1)}</button>
              </li>
            ))}
          </ol>
          <button type="button" className="secondary" onClick={() => setArtifacts([...artifacts, { name: '', purpose: '', instructions: '' }])}>{t.addArtifact}</button>
        </section>

        <div className="inline-form">
          <label htmlFor="protocol-reason">{es.protocolDocs.reasonLabel}</label>
          <input id="protocol-reason" value={reason} onChange={(e) => setReason(e.target.value)} />
        </div>
        <div className="form-actions">
          <button type="submit">{t.save}</button>
        </div>
        {message && <p role="status" className="success">{message}</p>}
        {error && <p role="alert" className="error">{error}</p>}
      </form>
      <VersionList versions={doc.versions} fmt={fmtDate} />
    </>
  );
}
