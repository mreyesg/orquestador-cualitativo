import { useState } from 'react';
import { es } from '../../../i18n/es.ts';
import type { ImportResult, ProjectDetail } from '../../../shared/api.ts';
import { api } from '../../api.ts';
import { href } from '../../router.ts';
import { FieldsForm } from '../../components/FieldsForm.tsx';
import { ListEditor } from '../../components/ListEditor.tsx';

async function toBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/** Importar un borrador (REQ-061, REQ-062): texto pegado, .md, .txt o .docx. */
export function GuideImport({ project, after }: { project: ProjectDetail; after: () => Promise<void> }) {
  const [text, setText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const t = es.importer;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const body = file ? { filename: file.name, fileBase64: await toBase64(file) } : { text };
      const imported = await api.importDraft(project.id, body);
      // Recargar antes de mostrar: el formulario de campos extraídos se inicializa con los valores del proyecto.
      await after();
      setResult(imported);
    } catch (err) {
      setError(es.common.errorPrefix + (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const toReview = async () => {
    if (!result) return;
    try {
      await api.createReview(project.id, result.version.id);
      window.location.hash = href.section(project.id, 'guia', 'revision');
    } catch (err) {
      setError(es.common.errorPrefix + (err as Error).message);
    }
  };

  if (result) {
    const ex = result.extracted;
    const rqIds = new Set(ex.researchQuestions.map((q) => q.id));
    const objIds = new Set(ex.objectives.map((o) => o.id));
    const nothing = !ex.fields.length && !rqIds.size && !objIds.size;
    const list = (kind: 'research-questions' | 'objectives') => ({
      onAdd: async (txt: string) => { await api.addItem(project.id, kind, txt); await after(); },
      onUpdate: async (id: string, patch: object) => { await api.updateItem(project.id, kind, id, patch); await after(); },
      onRemove: async (id: string) => { await api.deleteItem(project.id, kind, id); await after(); },
    });
    return (
      <>
        <h1>{t.heading}</h1>
        <p role="status" className="success">{t.resultHeading(result.version.versionNumber, result.version.items.length)}</p>
        <section aria-labelledby="extracted-heading">
          <h2 id="extracted-heading">{t.extractedHeading}</h2>
          {nothing ? <p className="empty">{t.extractedNone}</p> : <p>{t.extractedIntro}</p>}
          {ex.fields.length > 0 && (
            <FieldsForm formId="extracted" fields={project.fields} keys={ex.fields} onSave={async (changed) => { await api.setFields(project.id, changed); await after(); }} />
          )}
          {rqIds.size > 0 && (
            <>
              <h3>{t.rqsExtracted}</h3>
              <ListEditor items={project.researchQuestions.filter((q) => rqIds.has(q.id))} newLabel={es.sections.diseno.questionLabel} emptyText="" idPrefix="ex-rq" {...list('research-questions')} />
            </>
          )}
          {objIds.size > 0 && (
            <>
              <h3>{t.objectivesExtracted}</h3>
              <ListEditor items={project.objectives.filter((o) => objIds.has(o.id))} newLabel={es.sections.diseno.objectiveLabel} emptyText="" idPrefix="ex-obj" {...list('objectives')} />
            </>
          )}
        </section>
        <div className="form-actions">
          <button type="button" onClick={() => void toReview()}>{t.toReview}</button>
        </div>
        {error && <p role="alert" className="error">{error}</p>}
      </>
    );
  }

  return (
    <>
      <h1>{t.heading}</h1>
      <p>{t.intro}</p>
      <form className="import-form" onSubmit={submit}>
        <label htmlFor="draft-text">{t.pasteLabel}</label>
        <textarea id="draft-text" rows={10} value={text} disabled={!!file} onChange={(e) => setText(e.target.value)} />
        <label htmlFor="draft-file">{t.fileLabel}</label>
        <input id="draft-file" type="file" accept=".md,.txt,.docx" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
        <div className="form-actions">
          <button type="submit" disabled={busy || (!file && !text.trim())}>{busy ? t.importing : t.submit}</button>
        </div>
      </form>
      {error && <p role="alert" className="error">{error}</p>}
    </>
  );
}
