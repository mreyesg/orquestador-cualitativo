import { useState } from 'react';
import { es } from '../../i18n/es.ts';
import type { DossierFieldDto } from '../../shared/api.ts';
import { FieldStatus, type DossierFieldKey } from '../../shared/dossier.ts';
import { useHelpLevel } from '../helpLevel.tsx';

type Draft = Record<string, { value: string; status: FieldStatus }>;
const toDraft = (fields: DossierFieldDto[]): Draft =>
  Object.fromEntries(fields.map((f) => [f.key, { value: f.value ?? '', status: f.status }]));

/** Edita un subconjunto de campos del expediente, cada uno con su estado visible (REQ-031). */
export function FieldsForm({
  fields, keys, onSave, formId,
}: {
  fields: DossierFieldDto[];
  keys: DossierFieldKey[];
  onSave: (changed: { key: DossierFieldKey; value: string | null; status: FieldStatus }[]) => Promise<void>;
  formId: string;
}) {
  const shown = keys.map((k) => fields.find((f) => f.key === k)).filter((f): f is DossierFieldDto => !!f);
  const [draft, setDraft] = useState<Draft>(() => toDraft(shown));
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { level } = useHelpLevel();

  const changed = shown.filter((f) => {
    const d = draft[f.key]!;
    return d.value !== (f.value ?? '') || d.status !== f.status;
  });

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!changed.length) return setMessage(es.common.noChanges);
    setBusy(true);
    try {
      await onSave(changed.map((f) => ({ key: f.key, value: draft[f.key]!.value || null, status: draft[f.key]!.status })));
      setMessage(es.common.saved);
    } catch (err) {
      setMessage(es.common.errorPrefix + (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="fields-form" onSubmit={submit} aria-labelledby={`${formId}-heading`}>
      {shown.map((f) => {
        const d = draft[f.key]!;
        const text = es.fields[f.key];
        const id = `${formId}-${f.key}`;
        return (
          <div className="field-row" key={f.key} data-field={f.key}>
            <label htmlFor={id}>{text.label}</label>
            {level !== 'expert' && <span className="hint" id={`${id}-hint`}>{text.hint}</span>}
            <div className="field-controls">
              <textarea
                id={id}
                rows={2}
                value={d.value}
                aria-describedby={level !== 'expert' ? `${id}-hint` : undefined}
                onChange={(e) => setDraft({ ...draft, [f.key]: { ...d, value: e.target.value } })}
              />
              <select
                aria-label={es.statusLabel(text.label)}
                value={d.status}
                className={`status status-${d.status}`}
                onChange={(e) => setDraft({ ...draft, [f.key]: { ...d, status: e.target.value as FieldStatus } })}
              >
                {FieldStatus.options.map((s) => (
                  <option key={s} value={s}>{es.fieldStatus[s]}</option>
                ))}
              </select>
            </div>
          </div>
        );
      })}
      <div className="form-actions">
        <button type="submit" disabled={busy}>{busy ? es.common.saving : es.common.save}</button>
        <span role="status" className="form-message">{message}</span>
      </div>
    </form>
  );
}
