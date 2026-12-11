import { useEffect, useRef, useState } from 'react';
import { es } from '../../../i18n/es.ts';
import type { GuideVersionDto, ProjectDetail } from '../../../shared/api.ts';
import { formatClock, type MarkerKind, type SessionDto } from '../../../shared/session.ts';
import { api } from '../../api.ts';
import { href } from '../../router.ts';
import { useHelpLevel } from '../../helpLevel.tsx';
import { fmtDate } from '../guide/useGuide.ts';

type RecState = 'idle' | 'recording' | 'paused' | 'saving';

const toBase64 = (blob: Blob) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(r.error ?? new Error('No se pudo leer el audio'));
    r.readAsDataURL(blob);
  });

const canUseMic = () => typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';

/** Espacio de sesión (REQ-090): guía y progreso, grabación o importación, marcas y notas, pausa y cierre con resumen pendiente. */
export function SessionWorkspace({ project, sessionId, after }: { project: ProjectDetail; sessionId: string; after: () => Promise<void> }) {
  const [session, setSession] = useState<SessionDto | null>(null);
  const [guide, setGuide] = useState<GuideVersionDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Cronómetro: tiempo acumulado según el servidor y el instante local en que se recibió.
  const [clock, setClock] = useState({ elapsed: 0, at: 0, running: false });
  const [now, setNow] = useState(0);
  const [rec, setRec] = useState<RecState>('idle');
  const [recMessage, setRecMessage] = useState<string | null>(null);
  const recorder = useRef<{ mr: MediaRecorder; stream: MediaStream; chunks: Blob[]; startedAt: number } | null>(null);
  const t = es.session;

  const accept = (s: SessionDto) => {
    const at = performance.now();
    setClock({ elapsed: s.elapsedMs, at, running: s.status === 'in_progress' });
    setNow(at);
    setSession(s);
  };

  useEffect(() => {
    let cancelled = false;
    api.session(project.id, sessionId)
      .then(async (s) => {
        const g = s.guideVersionId ? await api.version(project.id, s.guideVersionId) : null;
        if (cancelled) return;
        const at = performance.now();
        setClock({ elapsed: s.elapsedMs, at, running: s.status === 'in_progress' });
        setNow(at);
        setGuide(g);
        setSession(s);
      })
      .catch((e: unknown) => { if (!cancelled) setError((e as Error).message); });
    return () => { cancelled = true; };
  }, [project.id, sessionId]);

  const running = session?.status === 'in_progress';
  useEffect(() => {
    if (!running) return;
    const id = window.setInterval(() => setNow(performance.now()), 500);
    return () => window.clearInterval(id);
  }, [running]);

  // Si se abandona la página con una grabación activa, se detiene el micrófono.
  useEffect(() => () => { recorder.current?.stream.getTracks().forEach((tr) => tr.stop()); }, []);

  if (error && !session) return <p role="alert" className="error">{es.common.errorPrefix + error}</p>;
  if (!session) return <p>{es.common.loading}</p>;

  /** Tiempo de sesión en el momento de una acción (manejadores de eventos). */
  const nowMs = () => Math.round(clock.elapsed + (clock.running ? performance.now() - clock.at : 0));
  const displayMs = Math.max(0, Math.round(clock.elapsed + (clock.running ? now - clock.at : 0)));
  const active = session.status === 'in_progress' || session.status === 'paused';
  const run = async (fn: () => Promise<SessionDto>) => {
    setError(null);
    try {
      accept(await fn());
      await after();
    } catch (e) {
      setError((e as Error).message);
      // Vuelve al estado del servidor si un cambio optimista no se guardó.
      await api.session(project.id, sessionId).then(accept, () => undefined);
    }
  };

  const startRecording = async () => {
    setRecMessage(null);
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg'].find((m) => MediaRecorder.isTypeSupported(m));
      const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
      const chunks: Blob[] = [];
      mr.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
      mr.start(1000);
      recorder.current = { mr, stream, chunks, startedAt: nowMs() };
      setRec(session.status === 'paused' ? 'paused' : 'recording');
      if (session.status === 'paused') mr.pause();
    } catch (e) {
      setError(t.micError((e as Error).message));
    }
  };

  /** Detiene la grabación y la guarda como audio de la sesión. */
  const stopAndSave = async () => {
    const r = recorder.current;
    if (!r) return;
    setRec('saving');
    const stopped = new Promise<void>((resolve) => { r.mr.onstop = () => resolve(); });
    r.mr.stop();
    await stopped;
    r.stream.getTracks().forEach((tr) => tr.stop());
    recorder.current = null;
    const blob = new Blob(r.chunks, { type: r.mr.mimeType || 'audio/webm' });
    try {
      accept(await api.addMedia(project.id, sessionId, {
        origin: 'recorded', mimeType: blob.type || 'audio/webm', durationMs: Math.max(0, nowMs() - r.startedAt), dataBase64: await toBase64(blob),
      }));
      setRecMessage(t.recordingSaved);
      await after();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setRec('idle');
    }
  };

  const sessionAction = async (action: 'start' | 'pause' | 'resume') => {
    if (action === 'pause' && recorder.current?.mr.state === 'recording') { recorder.current.mr.pause(); setRec('paused'); }
    if (action === 'resume' && recorder.current?.mr.state === 'paused') { recorder.current.mr.resume(); setRec('recording'); }
    await run(() => api.sessionAction(project.id, sessionId, action));
  };

  const close = async () => {
    if (recorder.current) await stopAndSave();
    await run(() => api.closeSession(project.id, sessionId));
  };

  const addMarker = (kind: MarkerKind, text: string) => run(() => api.addMarker(project.id, sessionId, { kind, text, timeMs: nowMs() }));

  const recordDisabledReason = !session.canRecord ? t.recordingBlocked : !active ? (session.status === 'planned' ? t.recordingNeedsStart : null) : !canUseMic() ? t.noMic : null;
  const covered = new Set(session.coveredItems);

  return (
    <>
      <a className="back-link" href={href.section(project.id, 'sesiones')}>← {t.back}</a>
      <h1>{t.heading(session.pseudonym)}</h1>

      <section className="session-bar" aria-label={t.status}>
        <p><strong>{t.status}:</strong> <span data-testid="session-status">{es.sessions.statuses[session.status]}</span></p>
        <p><strong>{t.clock}:</strong> <span data-testid="session-clock" className="clock">{formatClock(displayMs)}</span></p>
        <div className="form-actions">
          {session.status === 'planned' && <button type="button" onClick={() => void sessionAction('start')}>{t.start}</button>}
          {session.status === 'in_progress' && <button type="button" onClick={() => void sessionAction('pause')}>{t.pause}</button>}
          {session.status === 'paused' && <button type="button" onClick={() => void sessionAction('resume')}>{t.resume}</button>}
          {active && <button type="button" className="secondary" aria-describedby="close-hint" onClick={() => void close()} disabled={rec === 'saving'}>{t.close}</button>}
        </div>
        {active && <p className="hint" id="close-hint">{t.closeHint}</p>}
        {session.status === 'planned' && <p className="hint">{t.plannedHint}</p>}
        {error && <p role="alert" className="error">{es.common.errorPrefix + error}</p>}
      </section>

      <section aria-labelledby="recording-heading">
        <h2 id="recording-heading">{t.recordingHeading}</h2>
        <p className="hint">{t.localOnly}</p>
        {session.status !== 'closed' && (
          <div className="form-actions">
            {rec === 'idle' ? (
              <button type="button" onClick={() => void startRecording()} disabled={recordDisabledReason !== null} aria-describedby={recordDisabledReason ? 'record-reason' : undefined}>{t.record}</button>
            ) : (
              <>
                <span role="status" className="rec-indicator" data-testid="rec-state">{rec === 'saving' ? t.savingRecording : rec === 'paused' ? t.recordingPaused : t.recording}</span>
                <button type="button" onClick={() => void stopAndSave()} disabled={rec === 'saving'}>{t.stopRecording}</button>
              </>
            )}
            {recMessage && rec === 'idle' && <span role="status" className="form-message">{recMessage}</span>}
          </div>
        )}
        {recordDisabledReason && session.status !== 'closed' && (
          <p className="note" id="record-reason" data-testid="record-reason">
            {recordDisabledReason}
            {!session.canRecord && <> <a href={href.section(project.id, 'sesiones')}>{t.goToConsent}</a></>}
          </p>
        )}
        <AudioImport disabled={!session.canRecord} onImport={(file, dataBase64) => run(() => api.addMedia(project.id, sessionId, { origin: 'imported', mimeType: file.type || 'application/octet-stream', filename: file.name, dataBase64 }))} />

        <h3 className="help-subhead">{t.audioHeading}</h3>
        {session.media.length === 0 ? <p className="empty">{t.noAudio}</p> : (
          <ul className="media-list">
            {session.media.map((m, i) => (
              <li key={m.id} data-testid="media-item">
                <span>{t.audioItem(t.origins[m.origin], fmtDate(m.createdAt), m.originalFilename)}</span>
                <audio controls preload="metadata" src={api.mediaUrl(project.id, m.id)} aria-label={t.player(i + 1)} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="markers-heading">
        <h2 id="markers-heading">{t.markersHeading}</h2>
        {active ? (
          <>
            <p className="hint">{t.markersIntro}</p>
            <div className="form-actions"><button type="button" onClick={() => void addMarker('marker', '')}>{t.addMarker}</button></div>
            <div className="marker-forms">
              <MarkerForm id="marker-note" label={t.noteLabel} submit={t.addNote} onAdd={(text) => addMarker('note', text)} />
              <MarkerForm id="marker-question" label={t.questionLabel} hint={t.questionHint} submit={t.addQuestion} onAdd={(text) => addMarker('question_asked', text)} />
              <MarkerForm id="marker-incident" label={t.incidentLabel} submit={t.addIncident} onAdd={(text) => addMarker('incident', text)} />
            </div>
          </>
        ) : session.status === 'planned' ? <p className="hint">{t.plannedHint}</p> : null}
        {session.markers.length === 0 ? <p className="empty">{t.markersEmpty}</p> : (
          <ol className="markers" data-testid="markers">
            {session.markers.map((m) => (
              <li key={m.id} data-kind={m.kind}>
                <span className="clock">{formatClock(m.timeMs)}</span> <span className="badge">{t.kinds[m.kind]}</span> {m.text}
              </li>
            ))}
          </ol>
        )}
      </section>

      <section aria-labelledby="session-guide-heading">
        <h2 id="session-guide-heading">{guide ? t.guideHeading(guide.versionNumber) : t.guideTitle}</h2>
        {!guide ? <p className="empty">{t.guideNone}</p> : (
          <>
            <p className="hint">{session.status === 'closed' ? t.guideClosed : t.guideNote}</p>
            <p role="status" data-testid="guide-progress">{t.progress(guide.items.filter((i) => covered.has(i.id)).length, guide.items.length)}</p>
            <ol className="guide-checklist">
              {guide.items.map((item, i) => (
                <li key={item.id}>
                  <label className="radio">
                    <input type="checkbox" checked={covered.has(item.id)} aria-label={t.covered(i + 1)} disabled={session.status === 'closed'}
                      onChange={(e) => {
                        const next = e.target.checked ? [...covered, item.id] : [...covered].filter((x) => x !== item.id);
                        setSession({ ...session, coveredItems: next }); // optimista; el servidor confirma
                        void run(() => api.updateSession(project.id, sessionId, { coveredItems: next }));
                      }} />
                    <span>{item.text}</span>
                  </label>
                </li>
              ))}
            </ol>
          </>
        )}
      </section>

      <ContextForm key={`${session.contextNotes ?? ''}|${session.incidents ?? ''}`} session={session} onSave={(contextNotes, incidents) => run(() => api.updateSession(project.id, sessionId, { contextNotes, incidents }))} />

      {session.status === 'closed' && (
        <SummaryForm key={session.summaryStatus} session={session} onConfirm={(summary) => run(() => api.confirmSummary(project.id, sessionId, summary))} toTranscripts={href.section(project.id, 'datos')} />
      )}
    </>
  );
}

function MarkerForm({ id, label, hint, submit, onAdd }: { id: string; label: string; hint?: string; submit: string; onAdd: (text: string) => Promise<void> }) {
  const [text, setText] = useState('');
  const { level } = useHelpLevel();
  const showHint = hint && level !== 'expert';
  return (
    <form className="inline-form" onSubmit={async (e) => { e.preventDefault(); await onAdd(text.trim()); setText(''); }}>
      <label htmlFor={id}>{label}</label>
      {showHint && <p className="hint" id={`${id}-hint`}>{hint}</p>}
      <div className="inline-controls">
        <input id={id} value={text} maxLength={5000} aria-describedby={showHint ? `${id}-hint` : undefined} onChange={(e) => setText(e.target.value)} />
        <button type="submit" disabled={!text.trim()}>{submit}</button>
      </div>
    </form>
  );
}

function AudioImport({ disabled, onImport }: { disabled: boolean; onImport: (file: File, dataBase64: string) => Promise<void> }) {
  const t = es.session;
  const [busy, setBusy] = useState(false);
  return (
    <div className="inline-form">
      <label htmlFor="audio-import">{t.importAudio}</label>
      <p className="hint" id="audio-import-hint">{t.importHint}</p>
      <input id="audio-import" type="file" accept="audio/webm,audio/ogg,audio/mpeg,audio/mp4,audio/wav,.webm,.ogg,.mp3,.m4a,.wav" disabled={disabled || busy} aria-describedby={disabled ? 'audio-import-hint record-reason' : 'audio-import-hint'}
        onChange={async (e) => {
          const input = e.currentTarget;
          const file = input.files?.[0];
          if (!file) return;
          setBusy(true);
          try { await onImport(file, await toBase64(file)); } finally { setBusy(false); input.value = ''; }
        }} />
      {busy && <span role="status">{t.importing}</span>}
    </div>
  );
}

function ContextForm({ session, onSave }: { session: SessionDto; onSave: (contextNotes: string, incidents: string) => Promise<void> }) {
  const t = es.session;
  const { level } = useHelpLevel();
  const [context, setContext] = useState(session.contextNotes ?? '');
  const [incidents, setIncidents] = useState(session.incidents ?? '');
  const dirty = context !== (session.contextNotes ?? '') || incidents !== (session.incidents ?? '');
  return (
    <section aria-labelledby="context-heading">
      <h2 id="context-heading">{t.contextHeading}</h2>
      <form className="fields-form" onSubmit={async (e) => { e.preventDefault(); await onSave(context, incidents); }}>
        <div className="field-row">
          <label htmlFor="session-context">{t.contextLabel}</label>
          {level !== 'expert' && <p className="hint" id="session-context-hint">{t.contextHint}</p>}
          <textarea id="session-context" rows={3} value={context} aria-describedby={level !== 'expert' ? 'session-context-hint' : undefined} onChange={(e) => setContext(e.target.value)} />
        </div>
        <div className="field-row">
          <label htmlFor="session-incidents">{t.incidentsLabel}</label>
          {level !== 'expert' && <p className="hint" id="session-incidents-hint">{t.incidentsHint}</p>}
          <textarea id="session-incidents" rows={3} value={incidents} aria-describedby={level !== 'expert' ? 'session-incidents-hint' : undefined} onChange={(e) => setIncidents(e.target.value)} />
        </div>
        <div className="form-actions"><button type="submit" disabled={!dirty}>{t.saveContext}</button></div>
      </form>
    </section>
  );
}

function SummaryForm({ session, onConfirm, toTranscripts }: { session: SessionDto; onConfirm: (summary: string) => Promise<void>; toTranscripts: string }) {
  const t = es.session;
  const [text, setText] = useState(session.summary ?? '');
  const pending = session.summaryStatus === 'pending';
  return (
    <section aria-labelledby="summary-heading" className="session-summary">
      <h2 id="summary-heading">{t.summaryHeading}</h2>
      <p className={pending ? 'note has-pending' : 'note'} data-testid="summary-status">{pending ? t.summaryPending : t.summaryConfirmed}</p>
      <form className="fields-form" onSubmit={async (e) => { e.preventDefault(); await onConfirm(text.trim()); }}>
        <div className="field-row">
          <label htmlFor="session-summary">{t.summaryLabel}</label>
          <textarea id="session-summary" rows={12} value={text} onChange={(e) => setText(e.target.value)} />
        </div>
        <div className="form-actions">
          <button type="submit" disabled={!text.trim() || (!pending && text.trim() === (session.summary ?? ''))}>{t.confirmSummary}</button>
          <a href={toTranscripts}>{t.toTranscripts}</a>
        </div>
      </form>
    </section>
  );
}
