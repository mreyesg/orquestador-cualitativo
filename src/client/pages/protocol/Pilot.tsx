import { useEffect, useState } from 'react';
import { es } from '../../../i18n/es.ts';
import type { GuideVersionDto, GuideVersionSummary, PilotDto, ProjectDetail } from '../../../shared/api.ts';
import { PILOT_OBSERVATION_KEYS, type PilotInput, type PilotObservationKey } from '../../../shared/protocol.ts';
import { api } from '../../api.ts';
import { href } from '../../router.ts';
import { useHelpLevel } from '../../helpLevel.tsx';
import { VersionDiff } from '../../components/VersionDiff.tsx';
import { ItemsForm } from '../guide/GuideEditor.tsx';
import { useGuide } from '../guide/useGuide.ts';

type Draft = Omit<PilotInput, 'actualMinutes'> & { actualMinutes: string };

/** Pilotaje (REQ-082): observaciones por sesión piloto y revisión de la guía como versión nueva. */
export function Pilot({ project, after }: { project: ProjectDetail; after: () => Promise<void> }) {
  const { guide, reload } = useGuide(project.id);
  const [pilots, setPilots] = useState<PilotDto[] | null>(null);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const t = es.protocolDocs.pilot;
  useEffect(() => {
    let cancelled = false;
    api.pilots(project.id).then((l) => { if (!cancelled) setPilots(l); }).catch((e: unknown) => { if (!cancelled) setError((e as Error).message); });
    return () => { cancelled = true; };
  }, [project.id, version]);

  if (error) return <p role="alert" className="error">{es.common.errorPrefix + error}</p>;
  if (!guide || !pilots) return <p>{es.common.loading}</p>;
  const changed = async () => { setVersion((v) => v + 1); reload(); await after(); };

  return (
    <>
      <h1>{t.heading}</h1>
      <p>{t.intro}</p>
      {!guide.current ? (
        <>
          <p className="empty">{t.needGuide}</p>
          <a className="button-link" href={href.section(project.id, 'guia')}>{t.toGuide}</a>
        </>
      ) : (
        <section aria-labelledby="pilot-new-heading">
          <h2 id="pilot-new-heading">{t.newHeading}</h2>
          <PilotForm
            key={pilots.length}
            idPrefix="pilot-new"
            versions={guide.versions}
            initial={{ label: '', conductedOn: null, guideVersionId: guide.current.id, actualMinutes: '', observations: {} }}
            submitLabel={t.create}
            onSubmit={async (d) => { await api.createPilot(project.id, d); await changed(); }}
          />
        </section>
      )}

      <section aria-labelledby="pilot-list-heading">
        <h2 id="pilot-list-heading">{t.listHeading}</h2>
        {pilots.length === 0 && <p className="empty">{t.empty}</p>}
        {pilots.map((p) => <PilotCard key={p.id} project={project} pilot={p} versions={guide.versions} onChanged={changed} />)}
      </section>
    </>
  );
}

function PilotForm({ idPrefix, versions, initial, submitLabel, lockVersion, onSubmit }: {
  idPrefix: string; versions: GuideVersionSummary[]; initial: Draft; submitLabel: string; lockVersion?: boolean; onSubmit: (d: PilotInput) => Promise<void>;
}) {
  const t = es.protocolDocs.pilot;
  const { level } = useHelpLevel();
  const [d, setD] = useState<Draft>(initial);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const setObs = (k: PilotObservationKey, v: string) => setD({ ...d, observations: { ...d.observations, [k]: v } });
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setMessage(null);
    setError(null);
    try {
      await onSubmit({ ...d, label: d.label.trim(), conductedOn: d.conductedOn || null, actualMinutes: d.actualMinutes === '' ? null : Number(d.actualMinutes) });
      setMessage(es.common.saved);
    } catch (err) {
      setError(es.common.errorPrefix + (err as Error).message);
    }
  };
  return (
    <form onSubmit={submit} className="pilot-form">
      <div className="editor-grid">
        <label>
          {t.label}
          <input value={d.label} required maxLength={200} aria-describedby={`${idPrefix}-label-hint`} onChange={(e) => setD({ ...d, label: e.target.value })} />
          <span className="hint" id={`${idPrefix}-label-hint`}>{t.labelHint}</span>
        </label>
        <label>
          {t.date}
          <input type="date" value={d.conductedOn ?? ''} onChange={(e) => setD({ ...d, conductedOn: e.target.value || null })} />
        </label>
        <label>
          {t.version}
          <select value={d.guideVersionId} disabled={lockVersion} onChange={(e) => setD({ ...d, guideVersionId: e.target.value })}>
            {versions.map((v) => <option key={v.id} value={v.id}>{`v${v.versionNumber}`}</option>)}
          </select>
        </label>
        <label>
          {t.minutes}
          <input type="number" min={0} max={1000} value={d.actualMinutes} onChange={(e) => setD({ ...d, actualMinutes: e.target.value })} />
        </label>
      </div>
      {PILOT_OBSERVATION_KEYS.map((k) => {
        const id = `${idPrefix}-${k}`;
        return (
          <div key={k} className="field-row" data-observation={k}>
            <label htmlFor={id}>{t.observations[k].label}</label>
            {level !== 'expert' && <p className="hint" id={`${id}-hint`}>{t.observations[k].hint}</p>}
            <textarea id={id} rows={2} value={d.observations[k] ?? ''} aria-describedby={level !== 'expert' ? `${id}-hint` : undefined} onChange={(e) => setObs(k, e.target.value)} />
          </div>
        );
      })}
      <div className="form-actions">
        <button type="submit" disabled={!d.label.trim()}>{submitLabel}</button>
      </div>
      {message && <p role="status" className="success">{message}</p>}
      {error && <p role="alert" className="error">{error}</p>}
    </form>
  );
}

function PilotCard({ project, pilot: p, versions, onChanged }: { project: ProjectDetail; pilot: PilotDto; versions: GuideVersionSummary[]; onChanged: () => Promise<void> }) {
  const t = es.protocolDocs.pilot;
  const [base, setBase] = useState<GuideVersionDto | null>(null);
  const [revised, setRevised] = useState<GuideVersionDto | null>(null);
  const [revising, setRevising] = useState(false);
  useEffect(() => {
    let cancelled = false;
    api.version(project.id, p.guideVersionId).then((v) => { if (!cancelled) setBase(v); }).catch(() => {});
    if (p.revisionVersionId) api.version(project.id, p.revisionVersionId).then((v) => { if (!cancelled) setRevised(v); }).catch(() => {});
    return () => { cancelled = true; };
  }, [project.id, p.guideVersionId, p.revisionVersionId]);
  const headingId = `pilot-${p.id}`;
  const filled = PILOT_OBSERVATION_KEYS.filter((k) => p.observations[k]);

  return (
    <article className="pilot" aria-labelledby={headingId} data-pilot-label={p.label}>
      <h3 id={headingId}>{t.summary(p.label, p.guideVersionNumber, p.conductedOn)}</h3>
      {filled.length === 0 ? (
        <p className="empty">{t.noObservations}</p>
      ) : (
        <dl className="pilot-observations">
          {filled.map((k) => (
            <div key={k}>
              <dt>{t.observations[k].label}</dt>
              <dd>{p.observations[k]}</dd>
            </div>
          ))}
        </dl>
      )}
      <details>
        <summary>{t.editSummary}</summary>
        <PilotForm
          idPrefix={`pilot-${p.id}`}
          versions={versions}
          lockVersion
          initial={{ label: p.label, conductedOn: p.conductedOn, guideVersionId: p.guideVersionId, actualMinutes: p.actualMinutes === null ? '' : String(p.actualMinutes), observations: p.observations }}
          submitLabel={t.update}
          onSubmit={async ({ guideVersionId: _g, ...patch }) => { await api.updatePilot(project.id, p.id, patch); await onChanged(); }}
        />
      </details>

      {p.revisionVersionNumber !== null ? (
        <>
          <p className="success" data-testid="pilot-revised">{t.revisedTo(p.revisionVersionNumber)}</p>
          {base && revised && <VersionDiff before={base} after={revised} />}
        </>
      ) : !revising ? (
        <div className="form-actions">
          <button type="button" onClick={() => setRevising(true)} disabled={!base}>{t.reviseHeading}</button>
        </div>
      ) : (
        base && (
          <div className="pilot-revision">
            <p>{t.reviseIntro(base.versionNumber)}</p>
            <ItemsForm
              project={project}
              base={base}
              idPrefix={`rev-${p.id}`}
              heading={t.reviseHeading}
              reasonLabel={t.reviseReason}
              reasonRequired
              submitLabel={t.reviseSubmit}
              onSubmit={async (items, reason) => {
                await api.pilotRevision(project.id, p.id, items, reason);
                setRevising(false);
                await onChanged();
              }}
            />
          </div>
        )
      )}
    </article>
  );
}
