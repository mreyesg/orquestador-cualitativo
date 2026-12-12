import { useEffect, useRef, useState } from 'react';
import { es } from '../../../i18n/es.ts';
import type { ProjectDetail } from '../../../shared/api.ts';
import { formatClock } from '../../../shared/session.ts';
import type { SegmentDto, TranscriptDto } from '../../../shared/transcript.ts';
import { api } from '../../api.ts';
import { href } from '../../router.ts';
import { fmtDate } from '../guide/useGuide.ts';
import { WARNINGS_KEY } from './DataOverview.tsx';

/** Vista de una transcripción (REQ-093): segmentos con tiempo y hablante, vínculo al audio, versiones y corrección versionada. */
export function TranscriptView({ project, transcriptId, after }: { project: ProjectDetail; transcriptId: string; after: () => Promise<void> }) {
  const [versionId, setVersionId] = useState<string | null>(null);
  const [tr, setTr] = useState<TranscriptDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [warnings] = useState<string[]>(() => {
    const raw = sessionStorage.getItem(`${WARNINGS_KEY}${transcriptId}`);
    return raw ? (JSON.parse(raw) as string[]) : [];
  });
  const audio = useRef<HTMLAudioElement>(null);
  const t = es.transcripts.view;

  useEffect(() => { sessionStorage.removeItem(`${WARNINGS_KEY}${transcriptId}`); }, [transcriptId]);
  useEffect(() => {
    let cancelled = false;
    api.transcript(project.id, transcriptId, versionId ?? undefined)
      .then((d) => { if (!cancelled) setTr(d); })
      .catch((e: unknown) => { if (!cancelled) setError((e as Error).message); });
    return () => { cancelled = true; };
  }, [project.id, transcriptId, versionId]);

  if (error && !tr) return <p role="alert" className="error">{es.common.errorPrefix + error}</p>;
  if (!tr) return <p>{es.common.loading}</p>;
  const latest = tr.versions[0]!;
  const isLatest = tr.version.id === latest.id;
  const origins = es.transcripts.origins;

  const playFrom = (ms: number) => {
    const a = audio.current;
    if (!a) return;
    a.currentTime = ms / 1000;
    void a.play().catch(() => undefined);
  };

  return (
    <>
      <a className="back-link" href={href.section(project.id, 'datos')}>← {t.back}</a>
      <h1>{t.heading(tr.pseudonym ?? es.transcripts.unlinked)}</h1>
      {tr.sessionId && <p><a href={href.session(project.id, tr.sessionId)}>{es.sessions.open(tr.pseudonym ?? '')}</a></p>}
      {warnings.length > 0 && (
        <div className="note" role="status">
          <p>{es.transcripts.importWarnings}</p>
          <ul>{warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
        </div>
      )}

      <section aria-labelledby="transcript-versions-heading">
        <h2 id="transcript-versions-heading">{t.versionsHeading}</h2>
        <ul className="doc-versions" data-testid="transcript-versions">
          {tr.versions.map((v) => (
            <li key={v.id}>
              {v.id === tr.version.id ? (
                <span>{t.versionItem(v.versionNumber, origins[v.origin], fmtDate(v.createdAt), v.changeReason)} <span className="hint">{t.current}</span></span>
              ) : (
                <button type="button" className="link-button" onClick={() => { setMessage(null); setVersionId(v.id); }}>
                  <span className="visually-hidden">{t.viewing(v.versionNumber)}: </span>
                  {t.versionItem(v.versionNumber, origins[v.origin], fmtDate(v.createdAt), v.changeReason)}
                </button>
              )}
            </li>
          ))}
        </ul>
        {!isLatest && (
          <p className="note" data-testid="old-version">
            {t.oldVersion(tr.version.versionNumber, latest.versionNumber)}{' '}
            <button type="button" className="link-button" onClick={() => setVersionId(latest.id)}>{t.toLatest}</button>
          </p>
        )}
        {message && <p role="status" className="success">{message}</p>}
      </section>

      <section aria-labelledby="transcript-audio-heading">
        <h2 id="transcript-audio-heading">{t.audioHeading}</h2>
        {tr.mediaFileId ? (
          <audio ref={audio} controls preload="metadata" src={api.mediaUrl(project.id, tr.mediaFileId)} aria-label={t.audioHeading} />
        ) : <p className="empty">{t.noAudio}</p>}
      </section>

      <section aria-labelledby="segments-heading">
        <h2 id="segments-heading" className="visually-hidden">{es.transcripts.listHeading}</h2>
        <table className="segments" data-testid="segments">
          <thead><tr><th scope="col">{t.columns.time}</th><th scope="col">{t.columns.speaker}</th><th scope="col">{t.columns.text}</th></tr></thead>
          <tbody>
            {tr.segments.map((s) => (
              <tr key={s.id}>
                <td data-label={t.columns.time} className="clock">
                  {s.startMs === null ? '—' : tr.mediaFileId ? (
                    <button type="button" className="link-button" aria-label={t.play(formatClock(s.startMs))} onClick={() => playFrom(s.startMs!)}>{formatClock(s.startMs)}</button>
                  ) : formatClock(s.startMs)}
                </td>
                <td data-label={t.columns.speaker}>{s.speaker ?? <span className="hint">{t.noSpeaker}</span>}</td>
                <td data-label={t.columns.text}>{s.text}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {isLatest && (
        <CorrectionForm key={tr.version.id} segments={tr.segments} onSave={async (segments, changeReason) => {
          const d = await api.correctTranscript(project.id, transcriptId, { baseVersionId: tr.version.id, segments, changeReason });
          setTr(d);
          setVersionId(d.version.id);
          setMessage(t.saved(d.version.versionNumber));
          await after();
        }} />
      )}
    </>
  );
}

type Editable = Pick<SegmentDto, 'startMs' | 'endMs' | 'speaker' | 'text'>;

function CorrectionForm({ segments, onSave }: { segments: SegmentDto[]; onSave: (s: Editable[], reason: string) => Promise<void> }) {
  const t = es.transcripts.view;
  const [rows, setRows] = useState<Editable[]>(() => segments.map(({ startMs, endMs, speaker, text }) => ({ startMs, endMs, speaker, text })));
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const changed = rows.some((r, i) => r.text.trim() !== segments[i]!.text || (r.speaker?.trim() || null) !== segments[i]!.speaker);
  const set = (i: number, patch: Partial<Editable>) => setRows(rows.map((r, k) => (k === i ? { ...r, ...patch } : r)));
  return (
    <details className="correction">
      <summary>{t.correctHeading}</summary>
      <form
        className="fields-form"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          try {
            await onSave(rows.map((r) => ({ ...r, speaker: r.speaker?.trim() || null, text: r.text.trim() })), reason.trim());
          } catch (err) {
            setError(es.common.errorPrefix + (err as Error).message);
          }
        }}
      >
        <p className="hint">{t.correctIntro}</p>
        <ol className="correction-rows">
          {rows.map((r, i) => (
            <li key={i} className="correction-row">
              <span className="clock">{r.startMs === null ? '—' : formatClock(r.startMs)}</span>
              <label className="visually-hidden" htmlFor={`seg-speaker-${i}`}>{t.segmentSpeaker(i + 1)}</label>
              <input id={`seg-speaker-${i}`} value={r.speaker ?? ''} maxLength={80} placeholder={t.columns.speaker} onChange={(e) => set(i, { speaker: e.target.value })} />
              <label className="visually-hidden" htmlFor={`seg-text-${i}`}>{t.segmentText(i + 1)}</label>
              <textarea id={`seg-text-${i}`} rows={2} value={r.text} onChange={(e) => set(i, { text: e.target.value })} />
            </li>
          ))}
        </ol>
        <div className="field-row">
          <label htmlFor="correction-reason">{t.reason}</label>
          <input id="correction-reason" value={reason} maxLength={2000} required onChange={(e) => setReason(e.target.value)} />
        </div>
        <div className="form-actions">
          <button type="submit" disabled={!changed || reason.trim().length < 3 || rows.some((r) => !r.text.trim())} aria-describedby={!changed ? 'correction-no-edits' : undefined}>{t.saveCorrection}</button>
          {!changed && <span className="hint" id="correction-no-edits">{t.noEdits}</span>}
        </div>
        {error && <p role="alert" className="error">{error}</p>}
      </form>
    </details>
  );
}
