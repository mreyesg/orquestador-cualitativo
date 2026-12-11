import { es } from '../../../i18n/es.ts';
import type { DocumentVersionMeta } from '../../../shared/api.ts';

/** Historial de versiones de un documento del protocolo. */
export function VersionList({ versions, fmt }: { versions: DocumentVersionMeta[]; fmt: (iso: string) => string }) {
  const t = es.protocolDocs;
  return (
    <section aria-labelledby="doc-versions-heading">
      <h2 id="doc-versions-heading">{t.versionsHeading}</h2>
      {versions.length === 0 ? (
        <p className="empty">{t.noVersions}</p>
      ) : (
        <ul className="doc-versions">
          {versions.map((v) => <li key={v.id}>{t.versionItem(v.versionNumber, fmt(v.createdAt), v.changeReason)}</li>)}
        </ul>
      )}
    </section>
  );
}
