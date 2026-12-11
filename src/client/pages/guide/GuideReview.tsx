import { useEffect, useState } from 'react';
import { es } from '../../../i18n/es.ts';
import type { ChangeDto, ProjectDetail, ReviewDto } from '../../../shared/api.ts';
import { REVIEW_CRITERIA } from '../../../methodology/review-criteria.ts';
import { library } from '../../../methodology/library.ts';
import { api } from '../../api.ts';
import { href } from '../../router.ts';
import { useHelpLevel } from '../../helpLevel.tsx';
import { SourceList } from '../../components/HelpPanel.tsx';
import { useGuide } from './useGuide.ts';

/** Revisión pregunta por pregunta con vista lado a lado (REQ-063 a REQ-067). */
export function GuideReview({ project, after }: { project: ProjectDetail; after: () => Promise<void> }) {
  const { guide } = useGuide(project.id);
  const [review, setReview] = useState<ReviewDto | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const current = guide?.current ?? null;
  const t = es.review;

  useEffect(() => {
    if (!current) return;
    let cancelled = false;
    api.latestReview(project.id, current.id).then((r) => { if (!cancelled) setReview(r); }).catch((e: unknown) => { if (!cancelled) setError((e as Error).message); });
    return () => { cancelled = true; };
  }, [project.id, current]);

  if (!guide) return <p>{es.common.loading}</p>;
  if (!current) {
    return (
      <>
        <h1>{t.heading}</h1>
        <p className="empty">{t.noVersion}</p>
        <a href={href.section(project.id, 'guia')}>{es.common.back}</a>
      </>
    );
  }
  if (review === undefined) return <p>{es.common.loading}</p>;

  const generate = async () => {
    try {
      setReview(await api.createReview(project.id, current.id));
      await after();
    } catch (e) {
      setError(es.common.errorPrefix + (e as Error).message);
    }
  };
  const replace = (c: ChangeDto) => {
    if (!review) return;
    setReview({ ...review, changes: review.changes.map((x) => (x.id === c.id ? c : x)) });
    void after(); // el contador de decisiones pendientes se recalcula en el servidor
  };
  const pending = review?.changes.filter((c) => c.decision === 'pending').length ?? 0;
  const apply = async () => {
    if (!review) return;
    try {
      await api.applyReview(project.id, review.id);
      await after();
      window.location.hash = href.section(project.id, 'guia');
    } catch (e) {
      setError(es.common.errorPrefix + (e as Error).message);
    }
  };

  return (
    <>
      <h1>{t.of(current.versionNumber)}</h1>
      <p className="note" data-testid="review-scope">{t.scope}</p>
      {!review ? (
        <div className="form-actions">
          <button type="button" onClick={() => void generate()}>{t.generate}</button>
        </div>
      ) : (
        <>
          <Diagnosis review={review} />
          <Criteria />
          <section aria-labelledby="changes-heading">
            <h2 id="changes-heading">{t.changesHeading}</h2>
            {review.changes.length === 0 && <p className="empty">{t.noChanges}</p>}
            <ol className="changes">
              {review.changes.map((c) => (
                <ChangeCard key={c.id} project={project} change={c} locked={!!review.appliedVersionId} onDecided={replace} onError={setError} />
              ))}
            </ol>
            <p role="status" className="pending-status">{t.pendingCount(pending)}</p>
            <div className="form-actions">
              <button type="button" disabled={pending > 0 || !!review.appliedVersionId} onClick={() => void apply()}>{t.apply}</button>
            </div>
          </section>
        </>
      )}
      {error && <p role="alert" className="error">{error}</p>}
    </>
  );
}

function Diagnosis({ review }: { review: ReviewDto }) {
  const d = review.diagnosis;
  const t = es.review.diag;
  return (
    <section aria-labelledby="diag-heading">
      <h2 id="diag-heading">{es.review.diagnosisHeading}</h2>
      <ul className="diagnosis">
        <li>{t.items(d.itemCount)}</li>
        <li>{t.kept(d.keptItems)}</li>
        {(['double', 'closed', 'leading', 'long'] as const).filter((k) => d.flagged[k] > 0).map((k) => <li key={k}>{t.flagged(es.guide.risks[k], d.flagged[k])}</li>)}
        {d.duplicates > 0 && <li>{t.duplicates(d.duplicates)}</li>}
        {d.orderIssues > 0 && <li>{t.order(d.orderIssues)}</li>}
        <li>{t.uncovered(d.uncoveredQuestions)}</li>
        {d.unlinkedItems > 0 && <li>{t.unlinked(d.unlinkedItems)}</li>}
        <li>{t.duration(d.estimatedMinutes, d.availableMinutes)}</li>
        {d.exceedsAvailable && <li className="warning">{t.exceeds}</li>}
        {d.mainWithoutFollowUp > 0 && <li>{t.followUps(d.mainWithoutFollowUp)}</li>}
        {d.sensitiveTopicsDeclared && <li>{t.sensitive}</li>}
        <li>{t.risksPending}</li>
      </ul>
    </section>
  );
}

function Criteria() {
  const { level } = useHelpLevel();
  const sources = [...new Set(REVIEW_CRITERIA.flatMap((c) => c.sourceIds))];
  return (
    <details className="criteria" open={level === 'guided'}>
      <summary>{es.review.criteriaHeading}</summary>
      <ul>
        {REVIEW_CRITERIA.map((c) => (
          <li key={c.id} data-criterion={c.id}>
            <strong>{es.criteria[c.id]!.label}.</strong> {es.criteria[c.id]!.body}{' '}
            <span className="hint">({c.detector ? es.review.criteriaSupport.detector : es.review.criteriaSupport.human})</span>
            <CriterionSources ids={c.sourceIds} pending={!!c.sourcePending} />
          </li>
        ))}
      </ul>
      <SourceList ids={sources} />
    </details>
  );
}

function ChangeCard({ project, change: c, locked, onDecided, onError }: { project: ProjectDetail; change: ChangeDto; locked: boolean; onDecided: (c: ChangeDto) => void; onError: (m: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(c.finalText ?? c.proposedText ?? c.originalText ?? '');
  const t = es.review;
  const needsText = ['revise', 'split', 'add'].includes(c.changeKind);
  const decide = async (decision: 'accepted' | 'modified' | 'rejected') => {
    try {
      onDecided(await api.decideChange(project.id, c.id, decision, decision === 'modified' ? text : undefined));
      setEditing(false);
    } catch (e) {
      onError(es.common.errorPrefix + (e as Error).message);
    }
  };
  const rq = project.researchQuestions.find((q) => q.id === c.researchQuestionId);
  const proposal = c.changeKind === 'delete' ? '—' : c.changeKind === 'move' ? t.target[c.targetPosition ?? 'end'] : c.proposedText;
  const headingId = `change-${c.id}`;

  return (
    <li className={`change change-${c.decision}`} data-change-kind={c.changeKind} data-decision={c.decision} aria-labelledby={headingId}>
      <h3 id={headingId}>
        {t.kinds[c.changeKind]} <span className={`badge decision-${c.decision}`}>{t.decisions[c.decision]}</span>
      </h3>
      <ul className="rationale">
        {c.detectors.map((d) => {
          const criterion = REVIEW_CRITERIA.find((x) => x.detector === d);
          return (
            <li key={d}>
              {t.detectors[d]} {criterion && <CriterionSources ids={criterion.sourceIds} pending={!!criterion.sourcePending} />}
            </li>
          );
        })}
      </ul>
      <div className="diff">
        <div className="diff-col diff-original">
          <h4>{c.changeKind === 'add' ? t.reason : t.original}</h4>
          <p>{c.changeKind === 'add' ? t.gapFor(rq?.text ?? '') + (rq?.status === 'pending' ? t.rqPending : '') : c.originalText}</p>
        </div>
        <div className="diff-col diff-proposal">
          <h4>{t.proposal}</h4>
          {proposal ? <p className="pre-line">{proposal}</p> : <p className="empty">{t.noProposal}</p>}
          {c.decision === 'modified' && c.finalText && <p className="final pre-line"><strong>{t.finalLabel}:</strong> {c.finalText}</p>}
        </div>
      </div>
      {!locked && (
        <>
          <div className="form-actions">
            <button type="button" disabled={needsText && !c.proposedText} onClick={() => void decide('accepted')}>{t.accept}</button>
            {needsText && <button type="button" className="secondary" onClick={() => setEditing(true)}>{t.editBtn}</button>}
            <button type="button" className="secondary" onClick={() => void decide('rejected')}>{t.reject}</button>
          </div>
          {editing && (
            <div className="edit-change">
              <label htmlFor={`final-${c.id}`}>{t.finalLabel}</label>
              <textarea id={`final-${c.id}`} rows={3} value={text} onChange={(e) => setText(e.target.value)} />
              <div className="form-actions">
                <button type="button" disabled={!text.trim()} onClick={() => void decide('modified')}>{t.saveEdit}</button>
                <button type="button" className="secondary" onClick={() => setEditing(false)}>{es.common.cancel}</button>
              </div>
            </div>
          )}
        </>
      )}
    </li>
  );
}

/** Fuentes de un criterio o detector, en línea (REQ-011). */
function CriterionSources({ ids, pending }: { ids: string[]; pending: boolean }) {
  const shorts = ids.map((id) => library.sources.find((x) => x.id === id)?.short ?? id);
  return (
    <span className="criterion-sources" data-criterion-sources={ids.join(' ')}>
      {shorts.length > 0 && <> · {es.help.source}: {shorts.join('; ')}</>}
      {pending && <> · <em>{es.review.sourcePending}</em></>}
    </span>
  );
}
