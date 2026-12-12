import { useEffect, useState } from 'react';
import { es } from '../../i18n/es.ts';
import type { AuditEventDto, ListKind, ProjectDetail } from '../../shared/api.ts';
import type { DossierFieldKey } from '../../shared/dossier.ts';
import { api } from '../api.ts';
import { href } from '../router.ts';
import { FieldsForm } from '../components/FieldsForm.tsx';
import { ListEditor } from '../components/ListEditor.tsx';
import { AuditLog } from '../components/AuditLog.tsx';
import { SourceList } from '../components/HelpPanel.tsx';
import { DeleteProject } from '../components/DeleteProject.tsx';
import { AiText, IndicatorText, PendingText } from '../components/Indicators.tsx';
import type { PageKey } from '../router.ts';
import { Onboarding } from './design/Onboarding.tsx';
import { Pertinence } from './design/Pertinence.tsx';
import { GuideOverview } from './guide/GuideOverview.tsx';
import { GuideEditor } from './guide/GuideEditor.tsx';
import { GuideImport } from './guide/GuideImport.tsx';
import { GuideReview } from './guide/GuideReview.tsx';
import { GuideMatrix } from './guide/GuideMatrix.tsx';
import { ProtocolSetting } from './protocol/ProtocolSetting.tsx';
import { TemplateEditor } from './protocol/TemplateEditor.tsx';
import { Pilot } from './protocol/Pilot.tsx';
import { SessionsOverview } from './sessions/SessionsOverview.tsx';
import { SessionWorkspace } from './sessions/SessionWorkspace.tsx';
import { DataOverview } from './data/DataOverview.tsx';
import { TranscriptView } from './data/TranscriptView.tsx';
import { AnalysisOverview } from './analysis/AnalysisOverview.tsx';
import { CodingView } from './analysis/CodingView.tsx';
import { FrameworkMatrix } from './analysis/FrameworkMatrix.tsx';
import { Interpretations } from './analysis/Interpretations.tsx';
import { ReportPanel } from './report/ReportPanel.tsx';
import { Checklist } from './report/Checklist.tsx';

const SECTION_FIELDS: Record<PageKey, DossierFieldKey[]> = {
  inicio: [],
  diseno: ['summary', 'problem', 'purpose', 'perspective', 'design', 'unit_of_analysis', 'expected_evidence'],
  guia: [],
  protocolo: ['institutional_policy', 'ethics_protocol', 'authorization_status'],
  sesiones: ['population', 'sample', 'recruitment', 'context_and_modality', 'available_duration', 'sensitive_topics'],
  datos: ['sources_and_techniques'],
  analisis: [],
  informe: [],
};

export function ProjectPage({ projectId, section, sub, itemId, onChanged }: { projectId: string; section: PageKey; sub: string | null; itemId: string | null; onChanged: () => Promise<void> }) {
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

  /** Recarga el proyecto y espera los datos frescos, para que quien llama vea el estado actualizado. */
  const after = async () => {
    try {
      const [p, a] = await Promise.all([api.getProject(projectId), section === 'informe' ? api.audit(projectId) : Promise.resolve(null)]);
      setProject(p);
      setAudit(a);
    } catch {
      setVersion((v) => v + 1);
    }
    await onChanged();
  };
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
      {section === 'inicio' && <Onboarding project={project} after={after} />}
      {section === 'diseno' && sub === 'pertinencia' && <Pertinence project={project} after={after} />}
      {section === 'guia' && sub === null && <GuideOverview project={project} />}
      {section === 'guia' && sub === 'editar' && <GuideEditor project={project} after={after} />}
      {section === 'guia' && sub === 'importar' && <GuideImport project={project} after={after} />}
      {section === 'guia' && sub === 'revision' && <GuideReview project={project} after={after} />}
      {section === 'guia' && sub === 'matriz' && <GuideMatrix project={project} />}
      {section === 'protocolo' && sub !== null && <a className="back-link" href={href.section(project.id, 'protocolo')}>← {es.protocolDocs.back}</a>}
      {section === 'protocolo' && sub === 'setting' && <ProtocolSetting project={project} after={after} />}
      {section === 'protocolo' && sub === 'consentimiento' && <TemplateEditor project={project} kind="consent_template" after={after} />}
      {section === 'protocolo' && sub === 'manejo' && <TemplateEditor project={project} kind="data_management_template" after={after} />}
      {section === 'protocolo' && sub === 'pilotaje' && <Pilot project={project} after={after} />}
      {section === 'sesiones' && sub === 'sesion' && itemId && <SessionWorkspace key={itemId} project={project} sessionId={itemId} after={after} />}
      {section === 'datos' && sub === 'transcripcion' && itemId && <TranscriptView key={itemId} project={project} transcriptId={itemId} after={after} />}
      {section === 'analisis' && sub === 'codificacion' && itemId && <CodingView key={itemId} project={project} transcriptId={itemId} after={after} />}
      {section === 'analisis' && sub === 'marco' && <FrameworkMatrix project={project} after={after} />}
      {section === 'analisis' && sub === 'interpretaciones' && <Interpretations project={project} after={after} />}
      {section === 'informe' && sub === 'lista' && <Checklist project={project} after={after} />}
      {section !== 'inicio' && section !== 'guia' && sub === null && <SectionBody project={project} section={section} audit={audit} after={after} onChanged={onChanged} />}
    </>
  );
}

function SectionBody({ project, section, audit, after, onChanged }: { project: ProjectDetail; section: Exclude<PageKey, 'inicio' | 'guia'>; audit: AuditEventDto[] | null; after: () => Promise<void>; onChanged: () => Promise<void> }) {
  const list = (kind: ListKind) => ({
    onAdd: async (text: string) => { await api.addItem(project.id, kind, text); await after(); },
    onUpdate: async (id: string, patch: object) => { await api.updateItem(project.id, kind, id, patch); await after(); },
    onRemove: async (id: string) => { await api.deleteItem(project.id, kind, id); await after(); },
  });
  const s = es.sections;
  const fieldKeys = SECTION_FIELDS[section];
  return (
    <>
      <h1>{s[section].heading}</h1>

      {section === 'diseno' && (
        <section aria-labelledby="project-heading">
          <h2 id="project-heading">{s.diseno.projectHeading}</h2>
          <TitleForm key={project.title} title={project.title} onSave={async (title) => { await api.updateProject(project.id, { title }); await after(); }} />
        </section>
      )}

      {section === 'diseno' && (
        <section aria-labelledby="pert-heading">
          <h2 id="pert-heading">{es.pertinence.heading}</h2>
          <a href={href.section(project.id, 'diseno', 'pertinencia')}>{es.pertinence.linkFromDesign}</a>
        </section>
      )}
      {section === 'protocolo' && <p className="note">{s.protocolo.institutionalNote}</p>}
      {section === 'protocolo' && (
        <section aria-labelledby="protocol-docs-heading">
          <h2 id="protocol-docs-heading">{es.protocolDocs.linksHeading}</h2>
          <ul className="doc-links">
            {(['setting', 'consentimiento', 'manejo', 'pilotaje'] as const).map((k) => (
              <li key={k}>
                <a href={href.section(project.id, 'protocolo', k)}>{es.protocolDocs.links[k]}</a>
                <span className="hint"> · {es.protocolDocs.linkHints[k]}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {section === 'sesiones' && project.counts.participants === 0 && <p className="hint">{s.sesiones.emptyExplain}</p>}
      {section === 'sesiones' && <SessionsOverview project={project} after={after} />}
      {section === 'datos' && project.counts.transcripts === 0 && <p className="hint">{s.datos.emptyExplain}</p>}
      {section === 'datos' && <DataOverview project={project} after={after} />}
      {section === 'analisis' && (
        <section aria-labelledby="strategy-heading">
          <h2 id="strategy-heading">{s.analisis.strategyHeading}</h2>
          <p data-testid="analysis-strategy">{s.analisis.strategyBody}</p>
          <SourceList ids={['gale2013', 'braun2006', 'braun2021', 'braun2022']} />
        </section>
      )}
      {section === 'analisis' && project.counts.codes + project.counts.categories === 0 && <p className="hint">{s.analisis.emptyExplain}</p>}
      {section === 'analisis' && <AnalysisOverview project={project} after={after} />}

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

      {section === 'informe' && <ReportPanel project={project} after={after} />}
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
