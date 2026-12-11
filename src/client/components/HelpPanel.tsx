import { es, helpContent, type HelpKey } from '../../i18n/es.ts';
import { getSource } from '../../methodology/library.ts';

export function HelpPanel({ helpKey, onClose }: { helpKey: HelpKey; onClose: () => void }) {
  const content = helpContent[helpKey];
  return (
    <aside className="help-panel" aria-labelledby="help-heading">
      <div className="help-head">
        <h2 id="help-heading">{es.help.heading}</h2>
        <button type="button" className="link-button" onClick={onClose}>
          {es.help.close}
        </button>
      </div>
      <p>{content.body}</p>
      <ul className="sources" aria-label={es.help.source}>
        {content.sourceIds.map((id) => {
          const s = getSource(id);
          return (
            <li key={id} data-source-id={id}>
              <span className="source-label">{es.help.source}:</span> {s.short} · DOI {s.doi} ·{' '}
              <em>{s.status === 'verified' ? es.help.verified : es.help.pendingVerification}</em>
            </li>
          );
        })}
      </ul>
    </aside>
  );
}
