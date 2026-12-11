import { useState } from 'react';
import { es } from '../../i18n/es.ts';
import type { ListItemDto } from '../../shared/api.ts';
import { FieldStatus } from '../../shared/dossier.ts';

/** Lista editable de preguntas de investigación u objetivos, con estado por elemento. */
export function ListEditor({
  items, newLabel, emptyText, idPrefix, onAdd, onUpdate, onRemove,
}: {
  items: ListItemDto[];
  newLabel: string;
  emptyText: string;
  idPrefix: string;
  onAdd: (text: string) => Promise<void>;
  onUpdate: (id: string, patch: { text?: string; status?: FieldStatus }) => Promise<void>;
  onRemove: (id: string) => Promise<void>;
}) {
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<void>) => {
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(es.common.errorPrefix + (e as Error).message);
    }
  };

  return (
    <div className="list-editor">
      {items.length === 0 ? (
        <p className="empty">{emptyText}</p>
      ) : (
        <ol>
          {items.map((item, i) => (
            <ListRow key={item.id} item={item} n={i + 1} onUpdate={(p) => run(() => onUpdate(item.id, p))} onRemove={() => run(() => onRemove(item.id))} />
          ))}
        </ol>
      )}
      <form
        className="inline-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!text.trim()) return;
          void run(async () => {
            await onAdd(text.trim());
            setText('');
          });
        }}
      >
        <label htmlFor={`${idPrefix}-new`}>{newLabel}</label>
        <div className="inline-controls">
          <input id={`${idPrefix}-new`} value={text} onChange={(e) => setText(e.target.value)} />
          <button type="submit">{es.common.add}</button>
        </div>
      </form>
      {error && <p role="alert" className="error">{error}</p>}
    </div>
  );
}

function ListRow({ item, n, onUpdate, onRemove }: { item: ListItemDto; n: number; onUpdate: (p: { text?: string; status?: FieldStatus }) => Promise<void>; onRemove: () => Promise<void> }) {
  const [text, setText] = useState(item.text);
  const label = es.sections.diseno.itemLabel(n);
  return (
    <li className="list-row">
      <div className="list-row-controls">
      <textarea
        rows={2}
        aria-label={label}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          if (text.trim() && text !== item.text) void onUpdate({ text: text.trim() });
        }}
      />
      <select aria-label={es.statusLabel(label)} value={item.status} className={`status status-${item.status}`} onChange={(e) => void onUpdate({ status: e.target.value as FieldStatus })}>
        {FieldStatus.options.map((s) => (
          <option key={s} value={s}>{es.fieldStatus[s]}</option>
        ))}
      </select>
      <button type="button" className="secondary" onClick={() => void onRemove()}>{es.common.remove}</button>
      </div>
    </li>
  );
}
