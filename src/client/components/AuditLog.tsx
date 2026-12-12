import { es } from '../../i18n/es.ts';
import type { AuditEventDto } from '../../shared/api.ts';
import { formatClock } from '../../shared/session.ts';

const fmt = (iso: string) => new Date(iso).toLocaleString('es', { dateStyle: 'short', timeStyle: 'medium' });

function detail(e: AuditEventDto): string {
  const d = e.details as Record<string, unknown>;
  if (e.action === 'dossier.field_updated') {
    const key = d.field as keyof typeof es.fields;
    const to = d.to as { status: keyof typeof es.fieldStatus } | undefined;
    return `${es.fields[key]?.label ?? String(d.field)} → ${to ? es.fieldStatus[to.status] : ''}`;
  }
  const D = es.sections.informe.details;
  const decisions = es.review.decisions as Record<string, string>;
  switch (e.action) {
    case 'guide.version_created':
      return D.version(Number(d.versionNumber), es.sections.guia.origin[String(d.origin)] ?? String(d.origin), Number(d.items));
    case 'guide.imported': {
      const x = d.extracted as { researchQuestions: number; objectives: number };
      return D.imported(Number(d.items), x.researchQuestions, x.objectives);
    }
    case 'guide.review_created':
      return D.review(Number(d.changes));
    case 'guide.change_decided': {
      const kind = es.review.kinds[d.changeKind as keyof typeof es.review.kinds] ?? String(d.changeKind);
      const text = (d.final ?? d.proposed ?? d.original) as string | null;
      return `${kind} → ${decisions[String(d.decision)] ?? String(d.decision)}${text ? ` · ${text}` : ''}`;
    }
    case 'guide.review_applied':
      return D.applied(Number(d.accepted), Number(d.modified), Number(d.rejected));
    case 'protocol.version_saved': {
      const kind = String(d.kind);
      const label = kind === 'protocol' ? es.protocolDocs.links.setting : kind === 'consent_template' ? es.protocolDocs.links.consentimiento : es.protocolDocs.links.manejo;
      return `${label} · v${Number(d.versionNumber)}`;
    }
    case 'pilot.recorded':
    case 'pilot.updated':
      return String(d.label);
    case 'pilot.revision_created':
      return `${String(d.label)} · v${Number(d.baseVersionNumber)} → v${Number(d.newVersionNumber)}`;
    case 'consent.recorded': {
      const S = es.sessions;
      return `${String(d.pseudonym)} · ${S.consentSummary(S.consentStatuses[d.consentStatus as keyof typeof S.consentStatuses], S.recordingStatuses[d.recordingPermission as keyof typeof S.recordingStatuses])}`;
    }
    case 'session.marker_added':
      return `${String(d.pseudonym)} · ${es.session.kinds[d.kind as keyof typeof es.session.kinds]} · ${formatClock(Number(d.timeMs))}`;
    case 'transcript.imported':
      return String(d.filename);
    case 'transcript.transcribed_local':
      return String(d.engine);
    case 'transcript.corrected':
      return `v${Number(d.fromVersion)} → v${Number(d.toVersion)} · ${String(d.reason)}`;
    case 'code.created':
    case 'code.unapplied':
      return String(d.label);
    case 'code.applied':
      return `${String(d.label)} · ${Number(d.segments)} seg.`;
    case 'code.merged':
      return `${String(d.label)} → ${String(d.into)}${d.reason ? ` · ${String(d.reason)}` : ''}`;
    case 'code.retired':
      return `${String(d.label)}${d.reason ? ` · ${String(d.reason)}` : ''}`;
    case 'ai.suggestions_created':
      return `${Number(d.count)} · ${String(d.provider)}${d.model ? ` · ${String(d.model)}` : ''}`;
    case 'ai.suggestion_accepted':
    case 'ai.suggestion_rejected':
      return String(d.label);
    case 'ai.suggestion_modified':
      return `${String(d.label)} → ${String(d.finalLabel)}`;
    case 'category.created':
      return `${String(d.label)} · ${es.analysis.kinds[d.kind as keyof typeof es.analysis.kinds] ?? String(d.kind)}`;
    case 'category.codes_changed':
      return String(d.label);
    case 'matrix.cell_saved':
      return `${String(d.participant)} × ${String(d.category)}`;
    case 'interpretation.created':
    case 'interpretation.updated': {
      const I = es.analysis.interpretations;
      const kind = I.kinds[d.kind as keyof typeof I.kinds] ?? String(d.kind);
      return d.to ? `${kind} · ${I.statuses[d.to as keyof typeof I.statuses] ?? String(d.to)}` : kind;
    }
    case 'pertinence.assessed':
    case 'pertinence.followed':
    case 'pertinence.proceeded_against': {
      const r = es.pertinence.results[d.result as keyof typeof es.pertinence.results]?.label ?? String(d.result);
      return typeof d.justification === 'string' && d.justification ? `${r} · ${d.justification}` : r;
    }
  }
  if (typeof d.pseudonym === 'string') return d.pseudonym;
  if (typeof d.text === 'string') return d.text;
  if (typeof d.title === 'string') return d.title;
  if (d.title && typeof d.title === 'object') {
    const t = d.title as { from: string; to: string };
    return `${t.from} → ${t.to}`;
  }
  return '';
}

export function AuditLog({ events }: { events: AuditEventDto[] }) {
  if (events.length === 0) return <p className="empty">{es.sections.informe.auditEmpty}</p>;
  const c = es.sections.informe.columns;
  return (
    <table className="audit-table">
      <thead>
        <tr>
          <th scope="col">{c.when}</th>
          <th scope="col">{c.actor}</th>
          <th scope="col">{c.action}</th>
          <th scope="col">{c.detail}</th>
        </tr>
      </thead>
      <tbody>
        {events.map((e) => (
          <tr key={e.id} data-action={e.action}>
            <td data-label={c.when}>{fmt(e.occurredAt)}</td>
            <td data-label={c.actor}>{es.actors[e.actor]}</td>
            <td data-label={c.action}>{es.auditActions[e.action] ?? e.action}</td>
            <td data-label={c.detail}>{detail(e)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
