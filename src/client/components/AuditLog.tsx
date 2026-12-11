import { es } from '../../i18n/es.ts';
import type { AuditEventDto } from '../../shared/api.ts';

const fmt = (iso: string) => new Date(iso).toLocaleString('es', { dateStyle: 'short', timeStyle: 'medium' });

function detail(e: AuditEventDto): string {
  const d = e.details as Record<string, unknown>;
  if (e.action === 'dossier.field_updated') {
    const key = d.field as keyof typeof es.fields;
    const to = d.to as { status: keyof typeof es.fieldStatus } | undefined;
    return `${es.fields[key]?.label ?? String(d.field)} → ${to ? es.fieldStatus[to.status] : ''}`;
  }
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
