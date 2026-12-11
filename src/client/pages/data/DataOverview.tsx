import { useEffect, useState } from 'react';
import { es } from '../../../i18n/es.ts';
import type { ProjectDetail } from '../../../shared/api.ts';
import type { MediaDto, ParticipantDto, SessionSummaryDto } from '../../../shared/session.ts';
import type { ProviderDto, TranscriptSummaryDto } from '../../../shared/transcript.ts';
import { api } from '../../api.ts';
import { href } from '../../router.ts';
import { useHelpLevel } from '../../helpLevel.tsx';
import { fmtDate } from '../guide/useGuide.ts';

export const WARNINGS_KEY = 'orq.importWarnings.';

interface Links { sessionId: string | null; participantId: string | null; mediaFileId: string | null }

/** Datos (REQ-092, REQ-094): proveedores de transcripción, transcripción manual, importación y lista. */
export function DataOverview({ project, after }: { project: ProjectDetail; after: () => Promise<void> }) {
  const [data, setData] = useState<{ providers: ProviderDto[]; transcripts: TranscriptSummaryDto[]; sessions: SessionSummaryDto[]; participants: ParticipantDto[]; media: MediaDto[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    Promise.all([api.providers(), api.transcripts(project.id), api.sessions(project.id), api.participants(project.id), api.media(project.id)])
      .then(([providers, transcripts, sessions, participants, media]) => { if (!cancelled) setData({ providers, transcripts, sessions, participants, media }); })
      .catch((e: unknown) => { if (!cancelled) setError((e as Error).message); });
    return () => { cancelled = true; };
  }, [project.id]);

  if (error) return <p role="alert" className="error">{es.common.errorPrefix + error}</p>;
  if (!data) return <p>{es.common.loading}</p>;
  const t = es.transcripts;
  const local = data.providers.find((p) => p.id === 'local_whisper');
  const created = async (id: string) => { await after(); window.location.hash = href.transcript(project.id, id); };

  return (
    <>
      <section aria-labelledby="transcripts-heading">
        <h2 id="transcripts-heading">{t.listHeading}</h2>
        {data.transcripts.length === 0 ? <p className="empty">{t.empty}</p> : (
          <ul className="transcript-list">
            {data.transcripts.map((tr) => (
              <li key={tr.id} data-testid="transcript-item">
                <a href={href.transcript(project.id, tr.id)}>
                  {t.item(tr.pseudonym ?? t.unlinked, tr.latest.versionNumber, t.origins[tr.latest.origin], tr.latest.segmentCount)}
                </a>
                <span className="hint"> · {fmtDate(tr.createdAt)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="providers-heading">
        <h2 id="providers-heading">{t.providersHeading}</h2>
        <dl className="providers" data-testid="providers">
          {data.providers.map((p) => (
            <div key={p.id} data-provider={p.id} data-available={p.available}>
              <dt>{t.providers[p.id].label}</dt>
              <dd>{providerText(p)}</dd>
            </div>
          ))}
        </dl>
      </section>

      <NewTranscript project={project} sessions={data.sessions} participants={data.participants} media={data.media} localAvailable={!!local?.available} onCreated={created} />
    </>
  );
}

function providerText(p: ProviderDto): string {
  const t = es.transcripts.providers;
  switch (p.id) {
    case 'manual': return t.manual.always;
    case 'local_whisper': return p.available ? t.local_whisper.detected(p.engine ?? 'Whisper') : t.local_whisper.not_installed;
    case 'remote': return t.remote.disabled;
  }
}

function NewTranscript({ project, sessions, participants, media, localAvailable, onCreated }: {
  project: ProjectDetail; sessions: SessionSummaryDto[]; participants: ParticipantDto[]; media: MediaDto[]; localAvailable: boolean; onCreated: (id: string) => Promise<void>;
}) {
  const t = es.transcripts;
  const { level } = useHelpLevel();
  const [link, setLink] = useState(sessions[0] ? `s:${sessions[0].id}` : '');
  const sessionId = link.startsWith('s:') ? link.slice(2) : null;
  const participantId = link.startsWith('p:') ? link.slice(2) : null;
  const audios = media.filter((m) => (sessionId ? m.sessionId === sessionId : false));
  // null = sin elegir: se propone el audio más reciente de la sesión vinculada.
  const [mediaFileId, setMediaFileId] = useState<string | null>(null);
  const effectiveMedia = mediaFileId === null ? (audios.at(-1)?.id ?? '') : audios.some((m) => m.id === mediaFileId) ? mediaFileId : '';
  const links: Links = { sessionId, participantId, mediaFileId: effectiveMedia || null };
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async (fn: () => Promise<{ id: string; warnings: string[] }>, label: string) => {
    setError(null);
    setBusy(label);
    try {
      const r = await fn();
      // Los avisos de la importación se muestran una vez en la vista de la transcripción.
      if (r.warnings.length) sessionStorage.setItem(`${WARNINGS_KEY}${r.id}`, JSON.stringify(r.warnings));
      await onCreated(r.id);
    } catch (err) { setError(es.common.errorPrefix + (err as Error).message); } finally { setBusy(null); }
  };

  return (
    <section aria-labelledby="new-transcript-heading">
      <h2 id="new-transcript-heading">{t.newHeading}</h2>
      <div className="consent-grid">
        <div className="field-row">
          <label htmlFor="transcript-link">{t.linkLabel}</label>
          <select id="transcript-link" value={link} onChange={(e) => { setLink(e.target.value); setMediaFileId(null); }}>
            <option value="">{t.linkNone}</option>
            {sessions.map((s) => <option key={s.id} value={`s:${s.id}`}>{t.linkSession(s.pseudonym, fmtDate(s.startedAt ?? s.createdAt))}</option>)}
            {participants.map((p) => <option key={p.id} value={`p:${p.id}`}>{t.linkParticipant(p.pseudonym)}</option>)}
          </select>
        </div>
        <div className="field-row">
          <label htmlFor="transcript-audio">{t.audioLabel}</label>
          <select id="transcript-audio" value={effectiveMedia} disabled={audios.length === 0} onChange={(e) => setMediaFileId(e.target.value)}>
            <option value="">{t.audioNone}</option>
            {audios.map((m, i) => <option key={m.id} value={m.id}>{t.audioOption(i + 1, es.session.origins[m.origin], fmtDate(m.createdAt))}</option>)}
          </select>
        </div>
      </div>

      <form className="fields-form" onSubmit={(e) => { e.preventDefault(); void submit(() => api.createManualTranscript(project.id, { ...links, text }), 'manual'); }}>
        <h3 className="help-subhead">{t.manualHeading}</h3>
        <div className="field-row">
          <label htmlFor="transcript-text">{t.manualLabel}</label>
          {level !== 'expert' && <p className="hint" id="transcript-text-hint">{t.manualHint}</p>}
          <textarea id="transcript-text" rows={8} value={text} aria-describedby={level !== 'expert' ? 'transcript-text-hint' : undefined} onChange={(e) => setText(e.target.value)} />
        </div>
        <div className="form-actions"><button type="submit" disabled={!text.trim() || busy !== null}>{t.createManual}</button></div>
      </form>

      <div className="inline-form">
        <h3 className="help-subhead">{t.importHeading}</h3>
        <label htmlFor="transcript-file">{t.importLabel}</label>
        {level !== 'expert' && <p className="hint" id="transcript-file-hint">{t.importHint}</p>}
        <input id="transcript-file" type="file" accept=".txt,.md,.markdown,.vtt,.srt,text/plain,text/markdown,text/vtt" disabled={busy !== null} aria-describedby={level !== 'expert' ? 'transcript-file-hint' : undefined}
          onChange={async (e) => {
            const input = e.currentTarget;
            const file = input.files?.[0];
            if (!file) return;
            const content = await file.text();
            await submit(() => api.importTranscript(project.id, { ...links, filename: file.name, text: content }), 'import');
            input.value = '';
          }} />
      </div>

      {localAvailable && (
        <div className="inline-form">
          <h3 className="help-subhead">{t.localHeading}</h3>
          <div className="form-actions">
            <button type="button" disabled={!effectiveMedia || busy !== null} aria-describedby={!effectiveMedia ? 'local-need-audio' : undefined}
              onClick={() => void submit(() => api.localTranscript(project.id, { ...links, mediaFileId: effectiveMedia }), 'local')}>{t.localAction}</button>
            {busy === 'local' && <span role="status">{t.localRunning}</span>}
          </div>
          {!effectiveMedia && <p className="hint" id="local-need-audio">{t.needAudio}</p>}
        </div>
      )}
      {error && <p role="alert" className="error">{error}</p>}
    </section>
  );
}
