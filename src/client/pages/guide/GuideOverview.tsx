import { useEffect, useState } from 'react';
import { es } from '../../../i18n/es.ts';
import type { GuideVersionDto, ProjectDetail } from '../../../shared/api.ts';
import { detectRisks } from '../../../shared/guide.ts';
import { api } from '../../api.ts';
import { href } from '../../router.ts';
import { RiskBadges } from '../../components/RiskBadges.tsx';
import { VersionDiff } from '../../components/VersionDiff.tsx';
import { fmtDate, useGuide } from './useGuide.ts';

export function GuideOverview({ project }: { project: ProjectDetail }) {
  const { guide, error } = useGuide(project.id);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [shown, setShown] = useState<GuideVersionDto | null>(null);
  const t = es.sections.guia;

  useEffect(() => {
    if (!guide?.current || !selectedId || selectedId === guide.current.id) return;
    let cancelled = false;
    api.version(project.id, selectedId).then((v) => { if (!cancelled) setShown(v); }).catch(() => {});
    return () => { cancelled = true; };
  }, [guide, selectedId, project.id]);

  if (error) return <p role="alert" className="error">{es.common.errorPrefix + error}</p>;
  if (!guide) return <p>{es.common.loading}</p>;
  const rqText = (id: string | null) => project.researchQuestions.find((q) => q.id === id)?.text;

  if (!guide.current) {
    return (
      <>
        <h1>{t.heading}</h1>
        <p className="empty">{t.empty}</p>
        <div className="form-actions">
          <a className="button-link" href={href.section(project.id, 'guia', 'editar')}>{t.createFromScratch}</a>
          <a className="button-link" href={href.section(project.id, 'guia', 'importar')}>{t.importDraft}</a>
        </div>
      </>
    );
  }
  const version = selectedId && selectedId !== guide.current.id && shown?.id === selectedId ? shown : guide.current;

  return (
    <>
      <h1>{t.heading}</h1>
      <div className="form-actions">
        <a className="button-link" href={href.section(project.id, 'guia', 'editar')}>{t.edit}</a>
        <a className="button-link" href={href.section(project.id, 'guia', 'revision')}>{t.review}</a>
        <a className="button-link" href={href.section(project.id, 'guia', 'matriz')}>{t.matrix}</a>
        <a className="button-link secondary" href={href.section(project.id, 'guia', 'importar')}>{t.importAnother}</a>
      </div>
      <div className="inline-form">
        <label htmlFor="version-select">{t.versionLabel}</label>
        <select id="version-select" value={version.id} onChange={(e) => setSelectedId(e.target.value)}>
          {guide.versions.map((v) => (
            <option key={v.id} value={v.id}>{t.versionOption(v.versionNumber, t.origin[v.origin] ?? v.origin, fmtDate(v.createdAt))}</option>
          ))}
        </select>
      </div>
      <section aria-labelledby="items-heading">
        <h2 id="items-heading">{t.itemsHeading(version.versionNumber)}</h2>
        {version.changeReason && <p className="hint">{t.reason}: {version.changeReason}</p>}
        {version.sourceFilename && <p className="hint">{t.source}: {version.sourceFilename}</p>}
        <ol className="guide-items" data-version={version.versionNumber}>
          {version.items.map((i) => (
            <li key={i.id}>
              <span className="item-text">{i.text}</span>{' '}
              <span className="badge">{es.guide.itemTypes[i.itemType]}</span> <RiskBadges risks={detectRisks(i.text)} />
              {rqText(i.researchQuestionId) && <span className="hint item-link"> → {rqText(i.researchQuestionId)}</span>}
            </li>
          ))}
        </ol>
        {version.parentVersionId && <ParentDiff key={version.id} projectId={project.id} version={version} parentNumber={guide.versions.find((v) => v.id === version.parentVersionId)?.versionNumber ?? null} />}
        {version.sourceText && (
          <details>
            <summary>{t.showSource}</summary>
            <pre className="source-text">{version.sourceText}</pre>
          </details>
        )}
      </section>
      <section aria-labelledby="versions-heading">
        <h2 id="versions-heading">{t.versionsHeading}</h2>
        <table className="versions-table">
          <thead>
            <tr>
              <th scope="col">{t.columns.version}</th>
              <th scope="col">{t.columns.origin}</th>
              <th scope="col">{t.columns.date}</th>
              <th scope="col">{t.columns.items}</th>
              <th scope="col">{t.columns.reason}</th>
            </tr>
          </thead>
          <tbody>
            {guide.versions.map((v) => (
              <tr key={v.id}>
                <td data-label={t.columns.version}>v{v.versionNumber}</td>
                <td data-label={t.columns.origin}>{t.origin[v.origin] ?? v.origin}</td>
                <td data-label={t.columns.date}>{fmtDate(v.createdAt)}</td>
                <td data-label={t.columns.items}>{v.itemCount}</td>
                <td data-label={t.columns.reason}>{v.changeReason ?? ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}

/** Diff consultable de una versión respecto a la versión de la que parte (REQ-082). */
function ParentDiff({ projectId, version, parentNumber }: { projectId: string; version: GuideVersionDto; parentNumber: number | null }) {
  const [parent, setParent] = useState<GuideVersionDto | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open || !version.parentVersionId) return;
    let cancelled = false;
    api.version(projectId, version.parentVersionId).then((v) => { if (!cancelled) setParent(v); }).catch(() => {});
    return () => { cancelled = true; };
  }, [open, projectId, version.parentVersionId]);
  return (
    <details className="parent-diff" onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
      <summary>{es.protocolDocs.diff.show(parentNumber ?? 0)}</summary>
      {parent && parent.id === version.parentVersionId ? <VersionDiff before={parent} after={version} /> : open && <p>{es.common.loading}</p>}
    </details>
  );
}
