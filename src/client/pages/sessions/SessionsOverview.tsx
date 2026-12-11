import { useEffect, useState } from 'react';
import { es } from '../../../i18n/es.ts';
import type { GuideVersionSummary, ProjectDetail, TemplateDto } from '../../../shared/api.ts';
import { canRecord, looksLikeFullName, type ConsentStatus, type ParticipantDto, type RecordingPermission, type SessionSummaryDto } from '../../../shared/session.ts';
import { api } from '../../api.ts';
import { href } from '../../router.ts';
import { useHelpLevel } from '../../helpLevel.tsx';
import { fmtDate, useGuide } from '../guide/useGuide.ts';

/** Participantes con seudónimo, su consentimiento y la lista de sesiones (REQ-090, REQ-091). */
export function SessionsOverview({ project, after }: { project: ProjectDetail; after: () => Promise<void> }) {
  const [participants, setParticipants] = useState<ParticipantDto[] | null>(null);
  const [sessions, setSessions] = useState<SessionSummaryDto[] | null>(null);
  const [consentTemplate, setConsentTemplate] = useState<TemplateDto | null>(null);
  const { guide } = useGuide(project.id);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    Promise.all([api.participants(project.id), api.sessions(project.id), api.template(project.id, 'consent_template')])
      .then(([p, s, c]) => { if (!cancelled) { setParticipants(p); setSessions(s); setConsentTemplate(c); } })
      .catch((e: unknown) => { if (!cancelled) setError((e as Error).message); });
    return () => { cancelled = true; };
  }, [project.id, version]);

  if (error) return <p role="alert" className="error">{es.common.errorPrefix + error}</p>;
  if (!participants || !sessions || !guide) return <p>{es.common.loading}</p>;
  const changed = async () => { setVersion((v) => v + 1); await after(); };
  const t = es.sessions;

  return (
    <>
      <section aria-labelledby="participants-heading">
        <h2 id="participants-heading">{t.participantsHeading}</h2>
        <p className="note">{t.participantsIntro}</p>
        <ParticipantForm key={participants.length} onCreate={async (pseudonym, notes, confirmPseudonym) => {
          await api.createParticipant(project.id, { pseudonym, ...(notes.trim() ? { notes } : {}), ...(confirmPseudonym ? { confirmPseudonym } : {}) });
          await changed();
        }} />
        {participants.length === 0 ? (
          <p className="empty">{t.participantsEmpty}</p>
        ) : (
          <ul className="participants">
            {participants.map((p) => (
              <ParticipantCard key={p.id} project={project} participant={p} consentVersions={consentTemplate?.versions ?? []} onChanged={changed} />
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="sessions-heading">
        <h2 id="sessions-heading">{t.sessionsHeading}</h2>
        {sessions.length === 0 ? (
          <p className="empty">{t.sessionsEmpty}</p>
        ) : (
          <ul className="session-list">
            {sessions.map((s) => (
              <li key={s.id} data-testid="session-item">
                <a href={href.session(project.id, s.id)}>{t.open(s.pseudonym)}</a>
                <span className="hint">{fmtDate(s.startedAt ?? s.createdAt)}</span>
                <span className="badge">{t.statuses[s.status]}</span>
                {s.status === 'closed' && <span className={s.summaryStatus === 'pending' ? 'badge has-pending' : 'badge'}>{t.summaryStatuses[s.summaryStatus]}</span>}
                {s.guideVersionNumber !== null && <span className="hint">{t.guideShort(s.guideVersionNumber)}</span>}
              </li>
            ))}
          </ul>
        )}
        {participants.length === 0 ? (
          <p className="empty">{t.needParticipant}</p>
        ) : (
          <NewSessionForm participants={participants} versions={guide.versions} currentVersionId={guide.current?.id ?? null} onCreate={async (participantId, guideVersionId, modality) => {
            const s = await api.createSession(project.id, { participantId, guideVersionId, ...(modality.trim() ? { modality } : {}) });
            await after();
            window.location.hash = href.session(project.id, s.id);
          }} />
        )}
      </section>
    </>
  );
}

function ParticipantForm({ onCreate }: { onCreate: (pseudonym: string, notes: string, confirm: boolean) => Promise<void> }) {
  const t = es.sessions;
  const { level } = useHelpLevel();
  const [pseudonym, setPseudonym] = useState('');
  const [notes, setNotes] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fullName = looksLikeFullName(pseudonym);
  return (
    <form
      className="participant-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        try { await onCreate(pseudonym.trim(), notes, fullName && confirm); } catch (err) { setError(es.common.errorPrefix + (err as Error).message); }
      }}
    >
      <div className="field-row">
        <label htmlFor="participant-pseudonym">{t.pseudonym}</label>
        {level !== 'expert' && <p className="hint" id="participant-pseudonym-hint">{t.pseudonymHint}</p>}
        <input id="participant-pseudonym" value={pseudonym} maxLength={80} required autoComplete="off"
          aria-describedby={[level !== 'expert' ? 'participant-pseudonym-hint' : '', fullName ? 'participant-fullname' : ''].filter(Boolean).join(' ') || undefined}
          onChange={(e) => { setPseudonym(e.target.value); setConfirm(false); }} />
      </div>
      {fullName && (
        <div className="name-warning" id="participant-fullname" role="alert">
          <p>{t.fullNameWarning}</p>
          <label className="radio"><input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} /> {t.confirmPseudonym}</label>
        </div>
      )}
      <div className="field-row">
        <label htmlFor="participant-notes">{t.notes}</label>
        {level !== 'expert' && <p className="hint" id="participant-notes-hint">{t.notesHint}</p>}
        <input id="participant-notes" value={notes} maxLength={5000} aria-describedby={level !== 'expert' ? 'participant-notes-hint' : undefined} onChange={(e) => setNotes(e.target.value)} />
      </div>
      <div className="form-actions">
        <button type="submit" disabled={!pseudonym.trim() || (fullName && !confirm)}>{t.add}</button>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
    </form>
  );
}

function ParticipantCard({ project, participant: p, consentVersions, onChanged }: {
  project: ProjectDetail; participant: ParticipantDto; consentVersions: { id: string; versionNumber: number }[]; onChanged: () => Promise<void>;
}) {
  const t = es.sessions;
  const c = p.consent;
  const recordable = canRecord(c);
  return (
    <li className="participant" data-testid="participant" data-pseudonym={p.pseudonym}>
      <p className="participant-head">
        <strong>{p.pseudonym}</strong>
        <span className={recordable ? 'badge ok' : 'badge'}>{recordable ? t.canRecord : t.cannotRecord}</span>
      </p>
      {p.notes && <p className="hint">{p.notes}</p>}
      <p data-testid="consent-summary">{c ? t.consentSummary(t.consentStatuses[c.consentStatus], t.recordingStatuses[c.recordingPermission]) : t.consentNone}</p>
      <details>
        <summary>{t.editConsent(p.pseudonym)}</summary>
        <ConsentForm project={project} participant={p} consentVersions={consentVersions} onChanged={onChanged} />
        {p.consentHistory.length > 0 && (
          <>
            <h3 className="help-subhead">{t.consentHistory(p.consentHistory.length)}</h3>
            <ul className="doc-versions">
              {p.consentHistory.map((h) => (
                <li key={h.id}>
                  {t.consentHistoryItem(fmtDate(h.recordedAt), t.consentStatuses[h.consentStatus], t.recordingStatuses[h.recordingPermission])}
                  {h.consentVersionNumber !== null && ` · v${h.consentVersionNumber}`}
                  {h.notes && ` · ${h.notes}`}
                </li>
              ))}
            </ul>
          </>
        )}
      </details>
    </li>
  );
}

function ConsentForm({ project, participant: p, consentVersions, onChanged }: {
  project: ProjectDetail; participant: ParticipantDto; consentVersions: { id: string; versionNumber: number }[]; onChanged: () => Promise<void>;
}) {
  const t = es.sessions;
  const [consentStatus, setConsentStatus] = useState<ConsentStatus>(p.consent?.consentStatus ?? 'pending');
  const [recordingPermission, setRecordingPermission] = useState<RecordingPermission>(p.consent?.recordingPermission ?? 'pending');
  const [versionId, setVersionId] = useState(p.consent?.consentVersionId ?? '');
  const [notes, setNotes] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const id = `consent-${p.id}`;
  return (
    <form
      className="consent-form"
      onSubmit={async (e) => {
        e.preventDefault();
        setMessage(null);
        setError(null);
        try {
          await api.recordConsent(project.id, p.id, { consentStatus, recordingPermission, consentVersionId: versionId || null, ...(notes.trim() ? { notes } : {}) });
          setMessage(t.consentSaved);
          setNotes('');
          await onChanged();
        } catch (err) {
          setError(es.common.errorPrefix + (err as Error).message);
        }
      }}
    >
      <p className="hint">{t.consentIntro}</p>
      <div className="consent-grid">
        <div className="field-row">
          <label htmlFor={`${id}-status`}>{t.consentStatus}</label>
          <select id={`${id}-status`} value={consentStatus} onChange={(e) => setConsentStatus(e.target.value as ConsentStatus)}>
            {(Object.keys(t.consentStatuses) as ConsentStatus[]).map((k) => <option key={k} value={k}>{t.consentStatuses[k]}</option>)}
          </select>
        </div>
        <div className="field-row">
          <label htmlFor={`${id}-recording`}>{t.recordingPermission}</label>
          <select id={`${id}-recording`} value={recordingPermission} onChange={(e) => setRecordingPermission(e.target.value as RecordingPermission)}>
            {(Object.keys(t.recordingStatuses) as RecordingPermission[]).map((k) => <option key={k} value={k}>{t.recordingStatuses[k]}</option>)}
          </select>
        </div>
        <div className="field-row">
          <label htmlFor={`${id}-version`}>{t.consentVersion}</label>
          <select id={`${id}-version`} value={versionId} onChange={(e) => setVersionId(e.target.value)}>
            <option value="">{t.noConsentVersion}</option>
            {consentVersions.map((v) => <option key={v.id} value={v.id}>{es.sessions.guideVersionItem(v.versionNumber)}</option>)}
          </select>
        </div>
      </div>
      <div className="field-row">
        <label htmlFor={`${id}-notes`}>{t.consentNotes}</label>
        <input id={`${id}-notes`} value={notes} maxLength={5000} onChange={(e) => setNotes(e.target.value)} />
      </div>
      <div className="form-actions">
        <button type="submit">{t.saveConsent}</button>
        {message && <span role="status" className="form-message">{message}</span>}
      </div>
      {error && <p role="alert" className="error">{error}</p>}
    </form>
  );
}

function NewSessionForm({ participants, versions, currentVersionId, onCreate }: {
  participants: ParticipantDto[]; versions: GuideVersionSummary[]; currentVersionId: string | null; onCreate: (participantId: string, guideVersionId: string | null, modality: string) => Promise<void>;
}) {
  const t = es.sessions;
  const [participantId, setParticipantId] = useState(participants[0]!.id);
  const [guideVersionId, setGuideVersionId] = useState(currentVersionId ?? '');
  const [modality, setModality] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="new-session"
      aria-labelledby="new-session-heading"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        try { await onCreate(participantId, guideVersionId || null, modality); } catch (err) { setError(es.common.errorPrefix + (err as Error).message); }
      }}
    >
      <h3 id="new-session-heading" className="help-subhead">{t.newSession}</h3>
      <div className="consent-grid">
        <div className="field-row">
          <label htmlFor="session-participant">{t.participant}</label>
          <select id="session-participant" value={participantId} onChange={(e) => setParticipantId(e.target.value)}>
            {participants.map((p) => <option key={p.id} value={p.id}>{p.pseudonym}</option>)}
          </select>
        </div>
        <div className="field-row">
          <label htmlFor="session-guide">{t.guideVersion}</label>
          <select id="session-guide" value={guideVersionId} onChange={(e) => setGuideVersionId(e.target.value)}>
            <option value="">{t.noGuide}</option>
            {versions.map((v) => <option key={v.id} value={v.id}>{t.guideVersionItem(v.versionNumber)}</option>)}
          </select>
        </div>
        <div className="field-row">
          <label htmlFor="session-modality">{t.modality}</label>
          <input id="session-modality" value={modality} maxLength={200} onChange={(e) => setModality(e.target.value)} />
        </div>
      </div>
      <div className="form-actions"><button type="submit">{t.createSession}</button></div>
      {error && <p role="alert" className="error">{error}</p>}
    </form>
  );
}
