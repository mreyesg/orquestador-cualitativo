import { es } from '../../i18n/es.ts';
import type { GuideVersionDto } from '../../shared/api.ts';
import { diffItems, type DiffRow } from '../../shared/guide.ts';

/** Diff consultable entre dos versiones de la guía (REQ-082). */
export function VersionDiff({ before, after }: { before: GuideVersionDto; after: GuideVersionDto }) {
  const t = es.protocolDocs.diff;
  const rows = diffItems(before.items.map((i) => i.text), after.items.map((i) => i.text));
  const count = (k: string) => rows.filter((r) => r.kind === k).length;
  const headingId = `diff-${before.id}-${after.id}`;
  return (
    <section aria-labelledby={headingId} className="version-diff">
      <h3 id={headingId}>{t.heading(before.versionNumber, after.versionNumber)}</h3>
      <p className="hint" data-testid="diff-summary">{t.summary(count('changed'), count('removed'), count('added'))}</p>
      <DiffTable rows={rows.filter((r) => r.kind !== 'same')} />
      {count('same') > 0 && (
        <details className="diff-same">
          <summary>{t.sameHidden(count('same'))}</summary>
          <DiffTable rows={rows.filter((r) => r.kind === 'same')} />
        </details>
      )}
    </section>
  );
}

function DiffTable({ rows }: { rows: DiffRow[] }) {
  const t = es.protocolDocs.diff;
  if (rows.length === 0) return null;
  return (
    <table>
      <thead>
        <tr>
          <th scope="col">{t.before}</th>
          <th scope="col">{t.after}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r, k) => (
          <tr key={k} data-diff-kind={r.kind} className={`diff-${r.kind}`}>
            <td data-label={t.before}>{r.before ?? '—'}</td>
            <td data-label={t.after}>
              {r.after ?? '—'}
              {r.kind !== 'same' && <span className="badge diff-kind">{t.kinds[r.kind]}</span>}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
