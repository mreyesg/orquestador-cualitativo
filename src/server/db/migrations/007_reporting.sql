-- Hito 6: lista de verificación de informe (REQ-122). La persona indica dónde informa cada ítem;
-- la aplicación no declara cumplimiento.
CREATE TABLE reporting_checklist (
  project_id  TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  guideline   TEXT NOT NULL CHECK (guideline IN ('coreq','srqr')),
  item_key    TEXT NOT NULL,
  status      TEXT NOT NULL CHECK (status IN ('unknown','reported','not_applicable','pending')),
  location    TEXT NOT NULL DEFAULT '',
  updated_at  TEXT NOT NULL,
  PRIMARY KEY (project_id, guideline, item_key)
);

-- Los informes son instantáneas: no se modifican; generar de nuevo crea otra versión.
CREATE TRIGGER reports_immutable BEFORE UPDATE ON reports
BEGIN SELECT RAISE(ABORT, 'reports no se sobrescribe: genera una versión nueva'); END;
