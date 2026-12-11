import { useEffect, useState } from 'react';
import { es } from '../../../i18n/es.ts';
import type { ProjectDetail } from '../../../shared/api.ts';
import type { CartridgeSummary } from '../../../shared/cartridge.ts';
import { api } from '../../api.ts';
import { href } from '../../router.ts';
import { FieldsForm } from '../../components/FieldsForm.tsx';
import { ListEditor } from '../../components/ListEditor.tsx';

/** Contexto mínimo según el punto de entrada (REQ-040, REQ-041). Nada aquí es obligatorio. */
export function Onboarding({ project, after }: { project: ProjectDetail; after: () => Promise<void> }) {
  const [cartridges, setCartridges] = useState<CartridgeSummary[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    api.cartridges().then((c) => { if (!cancelled) setCartridges(c); }).catch(() => { if (!cancelled) setCartridges([]); });
    return () => { cancelled = true; };
  }, []);
  if (!cartridges) return <p>{es.common.loading}</p>;

  const entryId = project.entryPoint ?? 'from_scratch';
  const entry = cartridges.flatMap((c) => c.entryPoints).find((e) => e.id === entryId);
  if (!entry) return <p className="error">{es.onboarding.notAvailable}</p>;
  const t = es.onboarding;

  return (
    <>
      <h1>{t.heading}</h1>
      <p>{t.intro(es.entryPoints[entryId].label)}</p>
      {entry.minimalFields.length > 0 && (
        <section aria-labelledby="min-fields-heading">
          <h2 id="min-fields-heading" className="visually-hidden">{t.heading}</h2>
          <FieldsForm formId="onboarding" fields={project.fields} keys={entry.minimalFields} onSave={async (changed) => { await api.setFields(project.id, changed); await after(); }} />
        </section>
      )}
      {entry.needsResearchQuestions && (
        <section aria-labelledby="onb-rq-heading">
          <h2 id="onb-rq-heading">{t.questionsHeading}</h2>
          <ListEditor
            items={project.researchQuestions}
            newLabel={es.sections.diseno.questionLabel}
            emptyText={es.sections.diseno.questionsEmpty}
            idPrefix="onb-rq"
            onAdd={async (text) => { await api.addItem(project.id, 'research-questions', text); await after(); }}
            onUpdate={async (id, patch) => { await api.updateItem(project.id, 'research-questions', id, patch); await after(); }}
            onRemove={async (id) => { await api.deleteItem(project.id, 'research-questions', id); await after(); }}
          />
        </section>
      )}
      {entry.landing !== 'diseno/pertinencia' && (
        <section aria-labelledby="onb-review-heading">
          <h2 id="onb-review-heading">{t.reviewHeading}</h2>
          <p>{t.reviewBody}</p>
          <a href={href.section(project.id, 'diseno', 'pertinencia')}>{t.reviewLink}</a>
        </section>
      )}
      <p className="form-actions">
        <a className="button-link" href={href.landing(project.id, entry.landing)}>{t.continueLink}</a>
      </p>
    </>
  );
}
