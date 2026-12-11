import { useEffect, useState } from 'react';
import type { z } from 'zod';
import { es } from '../../../i18n/es.ts';
import type { AlignmentDto, ProjectDetail } from '../../../shared/api.ts';
import { parseMinutes } from '../../../shared/guide.ts';
import { api } from '../../api.ts';
import { href } from '../../router.ts';
import { RiskBadges } from '../../components/RiskBadges.tsx';
import { useGuide } from './useGuide.ts';

/** Matriz pregunta–investigación–evidencia (REQ-070, REQ-071). */
export function GuideMatrix({ project }: { project: ProjectDetail }) {
  const { guide } = useGuide(project.id);
  const [matrix, setMatrix] = useState<z.infer<typeof AlignmentDto> | null>(null);
  const current = guide?.current ?? null;
  const t = es.matrix;

  useEffect(() => {
    if (!current) return;
    let cancelled = false;
    api.matrix(project.id, current.id).then((m) => { if (!cancelled) setMatrix(m); }).catch(() => {});
    return () => { cancelled = true; };
  }, [project.id, current]);

  if (!guide) return <p>{es.common.loading}</p>;
  if (!current) return (<><h1>{t.heading}</h1><p className="empty">{es.review.noVersion}</p><a href={href.section(project.id, 'guia')}>{es.common.back}</a></>);
  if (!matrix) return <p>{es.common.loading}</p>;

  const rqIndex = new Map(project.researchQuestions.map((q, i) => [q.id, { n: i + 1, text: q.text }]));
  const objText = new Map(project.objectives.map((o) => [o.id, o.text]));
  const available = parseMinutes(project.fields.find((f) => f.key === 'available_duration')?.value ?? null);
  const c = t.columns;

  return (
    <>
      <h1>{t.heading}</h1>
      <p className="hint">{t.of(current.versionNumber)}</p>
      <section aria-labelledby="uncovered-heading" className="uncovered">
        <h2 id="uncovered-heading">{t.uncoveredHeading}</h2>
        {project.researchQuestions.length === 0 ? (
          <p className="empty">{t.noRqs}</p>
        ) : matrix.uncoveredQuestionIds.length === 0 ? (
          <p>{t.uncoveredNone}</p>
        ) : (
          <ul className="warning-list" data-testid="uncovered">
            {matrix.uncoveredQuestionIds.map((id) => <li key={id}>{`${rqIndex.get(id)?.n ?? '?'}. ${rqIndex.get(id)?.text ?? ''}`}</li>)}
          </ul>
        )}
      </section>
      <table className="matrix-table">
        <thead>
          <tr>
            <th scope="col">{c.n}</th>
            <th scope="col">{c.question}</th>
            <th scope="col">{c.type}</th>
            <th scope="col">{c.rq}</th>
            <th scope="col">{c.evidence}</th>
            <th scope="col">{c.risks}</th>
            <th scope="col">{c.notes}</th>
            <th scope="col">{c.minutes}</th>
          </tr>
        </thead>
        <tbody>
          {matrix.rows.map((r) => {
            const rq = r.researchQuestionId ? rqIndex.get(r.researchQuestionId) : undefined;
            const obj = r.objectiveId ? objText.get(r.objectiveId) : undefined;
            return (
              <tr key={r.id}>
                <td data-label={c.n}>{r.position}</td>
                <th scope="row" data-label={c.question}>{r.text}</th>
                <td data-label={c.type}>{es.guide.itemTypes[r.itemType]}</td>
                <td data-label={c.rq}>
                  {rq && `${rq.n}. ${rq.text}`}
                  {obj && <div>{t.objectivePrefix}{obj}</div>}
                  {!rq && !obj && <span className="empty">{t.unlinked}</span>}
                </td>
                <td data-label={c.evidence}>{r.expectedEvidence ?? ''}</td>
                <td data-label={c.risks}><RiskBadges risks={r.risks} /></td>
                <td data-label={c.notes}>{r.languageNotes ?? ''}</td>
                <td data-label={c.minutes}>{r.minutes}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p>{t.total(matrix.estimatedMinutes, available)}</p>
      <p className="hint">{t.estimateNote}</p>
    </>
  );
}
