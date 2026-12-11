import { es } from '../../i18n/es.ts';
import type { ProjectSummary } from '../../shared/api.ts';

export function IndicatorText({ p }: { p: ProjectSummary }) {
  return (
    <span className={`indicator indicator-${p.indicator.level}`}>
      <strong>{es.indicator.levels[p.indicator.level]}</strong> · {es.indicator.resolved(p.indicator.resolved, p.indicator.total)}
    </span>
  );
}

export function AiText({ p }: { p: ProjectSummary }) {
  return <span className="ai-indicator">{p.aiTotal === 0 ? es.ai.none : es.ai.summary(p.aiPending, p.aiTotal)}</span>;
}

export function PendingText({ p }: { p: ProjectSummary }) {
  return <span className={p.pendingDecisions > 0 ? 'pending-indicator has-pending' : 'pending-indicator'}>{es.pending.count(p.pendingDecisions)}</span>;
}
