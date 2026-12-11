import { es, helpContent, type HelpKey } from '../../i18n/es.ts';
import { getSource } from '../../methodology/library.ts';
import { useHelpLevel } from '../helpLevel.tsx';

export function SourceList({ ids }: { ids: string[] }) {
  return (
    <ul className="sources" aria-label={es.help.source}>
      {ids.map((id) => {
        const s = getSource(id);
        const status = s.status === 'verified' ? es.help.verified : s.status === 'partially_verified' ? es.help.partiallyVerified : es.help.pendingVerification;
        return (
          <li key={id} data-source-id={id}>
            <span className="source-label">{es.help.source}:</span> {s.short} · DOI {s.doi} · <em>{status}</em>
          </li>
        );
      })}
    </ul>
  );
}

/** Panel de ayuda metodológica. El nivel cambia la cantidad de texto, nunca las funciones (REQ-042). */
export function HelpPanel({ helpKey, onClose }: { helpKey: HelpKey; onClose: () => void }) {
  const { level } = useHelpLevel();
  const content = helpContent[helpKey];
  return (
    <aside className="help-panel" aria-labelledby="help-heading" data-help-level={level}>
      <div className="help-head">
        <h2 id="help-heading">{es.help.heading}</h2>
        <button type="button" className="link-button" onClick={onClose}>
          {es.help.close}
        </button>
      </div>
      <p data-testid="help-body">{content[level].body}</p>
      {level === 'guided' && content.guided.questions.length > 0 && (
        <>
          <h3 className="help-subhead">{es.help.socratic}</h3>
          <ul className="socratic">
            {content.guided.questions.map((q) => (
              <li key={q}>{q}</li>
            ))}
          </ul>
        </>
      )}
      <SourceList ids={content.sourceIds} />
    </aside>
  );
}
