import { useEffect, useState } from 'react';
import { es } from '../../../i18n/es.ts';
import type { PertinenceDto, ProjectDetail } from '../../../shared/api.ts';
import { PertinenceAnswers, QUESTION_KEYS, type QuestionKey } from '../../../shared/pertinence.ts';
import { api } from '../../api.ts';
import { useHelpLevel } from '../../helpLevel.tsx';
import { SourceList } from '../../components/HelpPanel.tsx';

type Draft = Partial<Record<QuestionKey, string>>;

/** Evaluación de pertinencia con reglas explícitas (REQ-050 a REQ-052). */
export function Pertinence({ project, after }: { project: ProjectDetail; after: () => Promise<void> }) {
  const { level } = useHelpLevel();
  const [list, setList] = useState<PertinenceDto[] | null>(null);
  const [draft, setDraft] = useState<Draft>({});
  const [error, setError] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  const t = es.pertinence;

  useEffect(() => {
    let cancelled = false;
    api.pertinence(project.id).then((l) => {
      if (cancelled) return;
      setList(l);
      if (l[0]) setDraft((d) => (Object.keys(d).length ? d : { ...l[0]!.answers }));
    }).catch((e: unknown) => { if (!cancelled) setError((e as Error).message); });
    return () => { cancelled = true; };
  }, [project.id, version]);

  const complete = QUESTION_KEYS.every((k) => draft[k]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await api.assess(project.id, PertinenceAnswers.parse(draft));
      setVersion((v) => v + 1);
      await after();
    } catch (err) {
      setError(es.common.errorPrefix + (err as Error).message);
    }
  };
  const latest = list?.[0];

  return (
    <>
      <h1>{t.heading}</h1>
      <p>{t.intro}</p>
      <form className="pertinence-form" onSubmit={submit}>
        {QUESTION_KEYS.map((k) => {
          const q = t.questions[k];
          return (
            <fieldset key={k} data-question={k}>
              <legend>{q.label}</legend>
              {level === 'guided' && <p className="hint">{q.explain}</p>}
              <div className="radio-group">
                {[...Object.entries(q.options), ['unsure', t.unsure] as const].map(([value, label]) => (
                  <label key={value} className="radio">
                    <input type="radio" name={k} value={value} checked={draft[k] === value} onChange={() => setDraft({ ...draft, [k]: value })} />
                    {label}
                  </label>
                ))}
              </div>
            </fieldset>
          );
        })}
        <div className="form-actions">
          <button type="submit" disabled={!complete} aria-describedby={complete ? undefined : 'pertinence-incomplete'}>{t.submit}</button>
          {!complete && <span id="pertinence-incomplete" className="hint">{t.incomplete}</span>}
        </div>
      </form>
      {error && <p role="alert" className="error">{error}</p>}
      {latest && <Result project={project} a={latest} onDecided={async () => { setVersion((v) => v + 1); await after(); }} />}
    </>
  );
}

function Result({ project, a, onDecided }: { project: ProjectDetail; a: PertinenceDto; onDecided: () => Promise<void> }) {
  const t = es.pertinence;
  const [proceeding, setProceeding] = useState(false);
  const [justification, setJustification] = useState('');
  const [error, setError] = useState<string | null>(null);
  const r = t.results[a.outcome.result];
  const decide = async (decision: 'follow' | 'proceed_against') => {
    setError(null);
    try {
      await api.decidePertinence(project.id, a.id, decision, decision === 'proceed_against' ? justification : undefined);
      setProceeding(false);
      await onDecided();
    } catch (err) {
      setError(es.common.errorPrefix + (err as Error).message);
    }
  };
  const list = (heading: string, items: string[], id: string) =>
    items.length > 0 && (
      <>
        <h3 id={id}>{heading}</h3>
        <ul aria-labelledby={id}>{items.map((x) => <li key={x}>{x}</li>)}</ul>
      </>
    );

  return (
    <section aria-labelledby="result-heading" className="result" data-result={a.outcome.result}>
      <h2 id="result-heading">{t.resultHeading}: {r.label}</h2>
      <p>{r.body}</p>
      {list(t.reasonsHeading, a.outcome.reasons.map((c) => t.reasons[c as keyof typeof t.reasons]), 'reasons-h')}
      <SourceList ids={['kallio2016']} />
      {list(t.missingHeading, a.outcome.missing.map((k) => t.questions[k as QuestionKey].label), 'missing-h')}
      {list(t.alternativesHeading, a.outcome.alternatives.map((c) => t.alternatives[c as keyof typeof t.alternatives]), 'alt-h')}
      {list(t.limitsHeading, a.outcome.limits.map((c) => t.limits[c as keyof typeof t.limits]), 'limits-h')}
      {(a.outcome.alternatives.length > 0 || a.outcome.limits.length > 0) && <p className="hint">{t.projectCriterion}</p>}
      <p className="hint">{t.rulesNote(a.outcome.rulesVersion)}</p>

      <h3>{t.decisionHeading}</h3>
      {a.decision !== 'pending' ? (
        <p data-testid="pertinence-decision">
          {t.decided[a.decision]} {a.justification && <q>{a.justification}</q>}
        </p>
      ) : (
        <>
          <p>{t.decisionIntro}</p>
          <div className="form-actions">
            <button type="button" onClick={() => void decide('follow')}>{t.follow}</button>
            {a.outcome.result !== 'appropriate' && (
              <button type="button" className="secondary" onClick={() => setProceeding(true)}>{t.proceed}</button>
            )}
          </div>
          {proceeding && (
            <div className="justification">
              <label htmlFor="justification">{t.justificationLabel}</label>
              <textarea id="justification" rows={3} value={justification} onChange={(e) => setJustification(e.target.value)} />
              <div className="form-actions">
                <button type="button" disabled={justification.trim().length < 10} onClick={() => void decide('proceed_against')}>{t.proceed}</button>
                <button type="button" className="secondary" onClick={() => setProceeding(false)}>{es.common.cancel}</button>
              </div>
            </div>
          )}
        </>
      )}
      {error && <p role="alert" className="error">{error}</p>}
    </section>
  );
}
