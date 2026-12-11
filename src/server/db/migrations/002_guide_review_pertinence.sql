-- 002 · Hito 2: pertinencia, importación y revisión de guías.

-- Texto original de una guía importada (REQ-066: el borrador original nunca se sobrescribe).
ALTER TABLE instrument_versions ADD COLUMN source_text TEXT;

-- Las preguntas de una versión son tan inmutables como la versión.
CREATE TRIGGER guide_items_immutable BEFORE UPDATE OF text, position, item_type, expected_evidence, language_notes, estimated_minutes ON guide_items
BEGIN SELECT RAISE(ABORT, 'guide_items pertenece a una versión: crea una versión nueva'); END;

CREATE TABLE guide_reviews (
  id                  TEXT PRIMARY KEY,
  project_id          TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  base_version_id     TEXT NOT NULL REFERENCES instrument_versions(id) ON DELETE CASCADE,
  rules_version       TEXT NOT NULL,
  diagnosis           TEXT NOT NULL,
  applied_version_id  TEXT REFERENCES instrument_versions(id),
  created_at          TEXT NOT NULL,
  applied_at          TEXT
);

ALTER TABLE proposed_changes ADD COLUMN review_id TEXT REFERENCES guide_reviews(id) ON DELETE CASCADE;
ALTER TABLE proposed_changes ADD COLUMN detectors TEXT NOT NULL DEFAULT '[]';
ALTER TABLE proposed_changes ADD COLUMN position INTEGER;
ALTER TABLE proposed_changes ADD COLUMN target_position TEXT CHECK (target_position IS NULL OR target_position IN ('start','end'));
ALTER TABLE proposed_changes ADD COLUMN research_question_id TEXT REFERENCES research_questions(id) ON DELETE SET NULL;

CREATE TABLE pertinence_assessments (
  id              TEXT PRIMARY KEY,
  project_id      TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  answers         TEXT NOT NULL,
  outcome         TEXT NOT NULL,
  rules_version   TEXT NOT NULL,
  decision        TEXT NOT NULL DEFAULT 'pending' CHECK (decision IN ('pending','follow','proceed_against')),
  justification   TEXT,
  decided_at      TEXT,
  created_at      TEXT NOT NULL,
  CHECK (decision <> 'proceed_against' OR length(trim(coalesce(justification, ''))) >= 10)
);
