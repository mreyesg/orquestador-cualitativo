-- 003 · Hito 3: protocolo, plantillas y pilotaje.
-- El protocolo y las plantillas usan instruments / instrument_versions (kind protocol, consent_template,
-- data_management_template); cada guardado crea una versión inmutable.

CREATE TABLE pilot_records (
  id                   TEXT PRIMARY KEY,
  project_id           TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  guide_version_id     TEXT NOT NULL REFERENCES instrument_versions(id) ON DELETE CASCADE,
  label                TEXT NOT NULL,
  conducted_on         TEXT,
  actual_minutes       INTEGER,
  observations         TEXT NOT NULL DEFAULT '{}',
  revision_version_id  TEXT REFERENCES instrument_versions(id) ON DELETE SET NULL,
  created_at           TEXT NOT NULL,
  updated_at           TEXT NOT NULL
);
CREATE INDEX pilot_records_project ON pilot_records(project_id);

-- Una vez creada, la versión revisada a partir del pilotaje no se reasigna.
CREATE TRIGGER pilot_revision_once BEFORE UPDATE OF revision_version_id ON pilot_records
WHEN OLD.revision_version_id IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'el pilotaje ya generó una versión revisada'); END;
