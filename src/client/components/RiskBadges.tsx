import { es } from '../../i18n/es.ts';
import type { RiskFlag } from '../../shared/guide.ts';

export function RiskBadges({ risks }: { risks: RiskFlag[] }) {
  if (risks.length === 0) return <span className="badge badge-ok">{es.guide.noRisks}</span>;
  return (
    <span className="risk-badges" aria-label={es.guide.risksLabel}>
      {risks.map((r) => (
        <span key={r} className="badge badge-risk" data-risk={r}>{es.guide.risks[r]}</span>
      ))}
    </span>
  );
}
