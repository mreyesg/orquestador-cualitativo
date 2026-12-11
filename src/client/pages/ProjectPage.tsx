import { useEffect, useState } from 'react';
import { es, type SectionKey } from '../../i18n/es.ts';
import type { AuditEventDto, ListKind, ProjectDetail } from '../../shared/api.ts';
import type { DossierFieldKey } from '../../shared/dossier.ts';
import { api } from '../api.ts';
import { href } from '../router.ts';
import { FieldsForm } from '../components/FieldsForm.tsx';
import { ListEditor } from '../components/ListEditor.tsx';
import { AuditLog } from '../components/AuditLog.tsx';
import { DeleteProject } from '../components/DeleteProject.tsx';
import { AiText, IndicatorText, PendingText } from '../components/Indicators.tsx';

const SECTION_FIELDS: Record<SectionKey, DossierFieldKey[]> = {
  diseno: ['summary', 'problem', 'purpose', 'perspective', 'design', 'unit_of_analysis'],
  guia: [],
  protocolo: ['ethics_protocol', 'authorization_status'],
  sesiones: ['population', 'sample', 'recruitment'],
  datos: ['sources_and_techniques'],
  analisis: [],
  informe: [],
};

export function ProjectPage({ projectId, section, onChanged }: { projectId: string; section: SectionKey; onChanged: () => Promise<void> }) {
  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [audit, setAudit] = useState<AuditEventDto[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    Promise.all([api.getProject(projectId), section === 'informe' ? api.audit(projectId) : Promise.resolve(null)])
      .then(([p, a]) => {
        if (cancelled) return;
        setProject(p);
        setAudit(a);
        setError(null);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(es.common.errorPrefix + (e as Error).message);
      });
    return () => {
      cancelled = true;
    };
  }, [projectId, section, version]);

  if (error) return <p role="alert" className="error">{error}</p>;
  if (!project) return <p>{es.common.loading}</p>;

  const after = async () => {
    setVersion((v) => v + 1);
    await onChanged();
  };
  const list = (kind: ListKind) => ({
    onAdd: async (text: string) => { await api.addItem(project.id, kind, text); await after(); },
    onUpdate: async (id: string, patch: object) => { await api.updateItem(project.id, kind, id, patch); await after(); },
    onRemove: async (id: string) => { await api.deleteItem(project.id, kind, id); await after(); },
  });
  const s = es.sections;
  const fieldKeys = SECTION_FIELDS[section];

  return (
    <>
      <div className="project-head">
        <p className="project-title">{project.title}</p>
        <dl className="project-indicators">
          <div><dt>{es.dashboard.columns.indicator}</dt><dd><IndicatorText p={project} /></dd></div>
          <div><dt>{es.dashboard.columns.ai}</dt><dd><AiText p={project} /></dd></div>
          <div><dt>{es.dashboard.columns.pending}</dt><dd><PendingText p={project} /></dd></div>
        </dl>
      </div>
      <h1>{s[section].heading}</h1>

      {section === 'diseno' && (
        <section aria-labelledby="project-heading">
          <h2 id="project-heading">{s.diseno.projectHeading}</h2>
          <TitleForm key={project.title} title={project.title} onSave={async (title) => { await api.updateProject(project.id, { title }); await after(); }} />
        </section>
      )}

      {section === 'protocolo' && <p className="note">{s.protocolo.institutionalNote}</p>}

      {fieldKeys.length > 0 && (
        <section aria-labelledby={`fields-${section}-heading`}>
          <h2 id={`fields-${section}-heading`}>{s.diseno.dossierHeading}</h2>
          <FieldsForm
            key={section}
            formId={`fields-${section}`}
            fields={project.fields}
            keys={fieldKeys}
            onSave={async (changed) => { await api.setFields(project.id, changed); await after(); }}
          />
        </section>
      )}

      {section === 'diseno' && (
        <>
          <section aria-labelledby="rq-heading">
            <h2 id="rq-heading">{s.diseno.questionsHeading}</h2>
            <ListEditor items={project.researchQuestions} newLabel={s.diseno.questionLabel} emptyText={s.diseno.questionsEmpty} idPrefix="rq" {...list('research-questions')} />
          </section>
          <section aria-labelledby="obj-heading">
            <h2 id="obj-heading">{s.diseno.objectivesHeading}</h2>
            <ListEditor items={project.objectives} newLabel={s.diseno.objectiveLabel} emptyText={s.diseno.objectivesEmpty} idPrefix="obj" {...list('objectives')} />
          </section>
          <section className="danger-zone" aria-label={es.deleteProject.heading}>
            <DeleteProject
              title={project.title}
              onDelete={async (confirmTitle) => {
                await api.deleteProject(project.id, confirmTitle);
                await onChanged();
                window.location.hash = href.dashboard();
              }}
            />
          </section>
        </>
      )}

      {section === 'guia' && (
        <>
          {project.counts.instruments === 0 && <EmptyState text={s.guia.empty} explain={s.guia.emptyExplain} />}
          <section aria-labelledby="guide-rq-heading">
            <h2 id="guide-rq-heading">{s.guia.questionsHeading}</h2>
            {project.researchQuestions.length === 0 ? (
              <p className="empty">{s.guia.questionsEmpty}</p>
            ) : (
              <ol className="readonly-list">
                {project.researchQuestions.map((q) => (
                  <li key={q.id}>{q.text} <span className={`badge status-${q.status}`}>{es.fieldStatus[q.status]}</span></li>
                ))}
              </ol>
            )}
          </section>
        </>
      )}
      {section === 'sesiones' && project.counts.participants === 0 && <EmptyState text={s.sesiones.participantsEmpty} explain={s.sesiones.emptyExplain} />}
      {section === 'datos' && project.counts.transcripts === 0 && <EmptyState text={s.datos.transcriptsEmpty} explain={s.datos.emptyExplain} />}
      {section === 'analisis' && project.counts.codes + project.counts.categories === 0 && <EmptyState text={s.analisis.empty} explain={s.analisis.emptyExplain} />}

      {section === 'informe' && (
        <section aria-labelledby="audit-heading">
          <h2 id="audit-heading">{s.informe.auditHeading}</h2>
          {audit ? <AuditLog events={audit} /> : <p>{es.common.loading}</p>}
        </section>
      )}
    </>
  );
}

function TitleForm({ title, onSave }: { title: string; onSave: (t: string) => Promise<void> }) {
  const [value, setValue] = useState(title);
  const [error, setError] = useState<string | null>(null);
  return (
    <form
      className="inline-form"
      onSubmit={async (e) => {
        e.preventDefault();
        try { await onSave(value); setError(null); } catch (err) { setError(es.common.errorPrefix + (err as Error).message); }
      }}
    >
      <label htmlFor="project-title">{es.sections.diseno.titleLabel}</label>
      <div className="inline-controls">
        <input id="project-title" value={value} required onChange={(e) => setValue(e.target.value)} />
        <button type="submit" disabled={value.trim() === '' || value === title}>{es.sections.diseno.saveTitle}</button>
      </div>
      {error && <p role="alert" className="error">{error}</p>}
    </form>
  );
}

function EmptyState({ text, explain }: { text: string; explain: string }) {
  return (
    <div className="empty-state">
      <p className="empty">{text}</p>
      <p className="hint">{explain}</p>
    </div>
  );
}
