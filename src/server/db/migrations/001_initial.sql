-- 001 · Esquema inicial del expediente de investigación (docs/spec.md §5, REQ-030).
-- Convenciones: ids TEXT (UUID), fechas TEXT en ISO 8601 UTC, JSON en columnas TEXT.
-- Nada se sobrescribe: instrumentos y transcripciones se versionan; la bitácora es de solo anexado.

CREATE TABLE projects (
  id            TEXT PRIMARY KEY,
  title         TEXT NOT NULL CHECK (length(trim(title)) > 0),
  help_level    TEXT NOT NULL DEFAULT 'guided' CHECK (help_level IN ('guided','assisted','expert')),
  entry_point   TEXT CHECK (entry_point IN ('from_scratch','from_questions','import_guide','collected_data','direct_analysis')),
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);

-- Campos escalares del expediente, cada uno con estado (REQ-031). Clave-valor para que los
-- cartuchos declaren campos sin migraciones nuevas; las claves válidas viven en src/shared/dossier.ts.
CREATE TABLE dossier_fields (
  project_id    TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  field_key     TEXT NOT NULL,
  value         TEXT,
  status        TEXT NOT NULL DEFAULT 'unknown' CHECK (status IN ('unknown','not_applicable','pending','confirmed')),
  updated_at    TEXT NOT NULL,
  PRIMARY KEY (project_id, field_key)
);

CREATE TABLE research_questions (
  id            TEXT PRIMARY KEY,
  project_id    TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  position      INTEGER NOT NULL,
  text          TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('unknown','not_applicable','pending','confirmed')),
  created_at    TEXT NOT NULL
);

CREATE TABLE objectives (
  id            TEXT PRIMARY KEY,
  project_id    TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  position      INTEGER NOT NULL,
  text          TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('unknown','not_applicable','pending','confirmed')),
  created_at    TEXT NOT NULL
);

CREATE TABLE instruments (
  id            TEXT PRIMARY KEY,
  project_id    TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL CHECK (kind IN ('interview_guide','protocol','consent_template','data_management_template')),
  title         TEXT NOT NULL,
  created_at    TEXT NOT NULL
);

CREATE TABLE instrument_versions (
  id                 TEXT PRIMARY KEY,
  instrument_id      TEXT NOT NULL REFERENCES instruments(id) ON DELETE CASCADE,
  version_number     INTEGER NOT NULL,
  origin             TEXT NOT NULL CHECK (origin IN ('created','imported','revised','pilot_revision')),
  parent_version_id  TEXT REFERENCES instrument_versions(id),
  source_filename    TEXT,
  content            TEXT NOT NULL,
  change_reason      TEXT,
  created_at         TEXT NOT NULL,
  UNIQUE (instrument_id, version_number)
);

CREATE TABLE guide_items (
  id                    TEXT PRIMARY KEY,
  instrument_version_id TEXT NOT NULL REFERENCES instrument_versions(id) ON DELETE CASCADE,
  position              INTEGER NOT NULL,
  text                  TEXT NOT NULL,
  item_type             TEXT NOT NULL DEFAULT 'main' CHECK (item_type IN ('opening','main','follow_up','task','closing')),
  research_question_id  TEXT REFERENCES research_questions(id) ON DELETE SET NULL,
  objective_id          TEXT REFERENCES objectives(id) ON DELETE SET NULL,
  expected_evidence     TEXT,
  risks                 TEXT NOT NULL DEFAULT '[]',
  language_notes        TEXT,
  estimated_minutes     REAL
);

CREATE TABLE ai_suggestions (
  id              TEXT PRIMARY KEY,
  project_id      TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  task            TEXT NOT NULL,
  inputs          TEXT NOT NULL DEFAULT '{}',
  provider        TEXT NOT NULL,
  model           TEXT,
  model_version   TEXT,
  payload         TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'suggested' CHECK (status IN ('suggested','accepted','modified','rejected')),
  final_payload   TEXT,
  decided_by      TEXT,
  decided_at      TEXT,
  created_at      TEXT NOT NULL,
  CHECK ((status = 'suggested') = (decided_at IS NULL))
);

CREATE TABLE proposed_changes (
  id                    TEXT PRIMARY KEY,
  base_version_id       TEXT NOT NULL REFERENCES instrument_versions(id) ON DELETE CASCADE,
  guide_item_id         TEXT REFERENCES guide_items(id) ON DELETE SET NULL,
  change_kind           TEXT NOT NULL CHECK (change_kind IN ('keep','revise','split','move','delete','add')),
  original_text         TEXT,
  proposed_text         TEXT,
  final_text            TEXT,
  rationale             TEXT NOT NULL,
  origin                TEXT NOT NULL CHECK (origin IN ('heuristic','ai','human')),
  ai_suggestion_id      TEXT REFERENCES ai_suggestions(id) ON DELETE SET NULL,
  decision              TEXT NOT NULL DEFAULT 'pending' CHECK (decision IN ('pending','accepted','modified','rejected')),
  decided_at            TEXT,
  created_at            TEXT NOT NULL
);

-- Solo seudónimos. La identidad real, si existiera, iría en una tabla separada que el prototipo no crea.
CREATE TABLE participants (
  id            TEXT PRIMARY KEY,
  project_id    TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  pseudonym     TEXT NOT NULL,
  notes         TEXT,
  created_at    TEXT NOT NULL,
  UNIQUE (project_id, pseudonym)
);

CREATE TABLE consent_records (
  id                    TEXT PRIMARY KEY,
  participant_id        TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  consent_status        TEXT NOT NULL DEFAULT 'pending' CHECK (consent_status IN ('pending','confirmed','withdrawn')),
  recording_permission  TEXT NOT NULL DEFAULT 'pending' CHECK (recording_permission IN ('pending','granted','denied')),
  consent_version_id    TEXT REFERENCES instrument_versions(id),
  notes                 TEXT,
  recorded_at           TEXT NOT NULL
);

CREATE TABLE sessions (
  id                    TEXT PRIMARY KEY,
  project_id            TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  participant_id        TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  guide_version_id      TEXT REFERENCES instrument_versions(id),
  status                TEXT NOT NULL DEFAULT 'planned' CHECK (status IN ('planned','in_progress','paused','closed')),
  modality              TEXT,
  context_notes         TEXT,
  incidents             TEXT,
  summary               TEXT,
  summary_status        TEXT NOT NULL DEFAULT 'pending' CHECK (summary_status IN ('pending','confirmed')),
  started_at            TEXT,
  ended_at              TEXT,
  created_at            TEXT NOT NULL
);

CREATE TABLE session_markers (
  id            TEXT PRIMARY KEY,
  session_id    TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  time_ms       INTEGER NOT NULL CHECK (time_ms >= 0),
  kind          TEXT NOT NULL CHECK (kind IN ('marker','note','question_asked','incident')),
  text          TEXT NOT NULL,
  guide_item_id TEXT REFERENCES guide_items(id) ON DELETE SET NULL,
  created_at    TEXT NOT NULL
);

-- relative_path es relativo a data/projects/<projectId>/ (REQ-132).
CREATE TABLE media_files (
  id            TEXT PRIMARY KEY,
  project_id    TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  session_id    TEXT REFERENCES sessions(id) ON DELETE SET NULL,
  relative_path TEXT NOT NULL,
  mime_type     TEXT NOT NULL,
  duration_ms   INTEGER,
  sha256        TEXT,
  synthetic     INTEGER NOT NULL DEFAULT 1 CHECK (synthetic IN (0,1)),
  created_at    TEXT NOT NULL
);

CREATE TABLE transcripts (
  id              TEXT PRIMARY KEY,
  project_id      TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  participant_id  TEXT REFERENCES participants(id) ON DELETE SET NULL,
  session_id      TEXT REFERENCES sessions(id) ON DELETE SET NULL,
  media_file_id   TEXT REFERENCES media_files(id) ON DELETE SET NULL,
  created_at      TEXT NOT NULL
);

CREATE TABLE transcript_versions (
  id                 TEXT PRIMARY KEY,
  transcript_id      TEXT NOT NULL REFERENCES transcripts(id) ON DELETE CASCADE,
  version_number     INTEGER NOT NULL,
  origin             TEXT NOT NULL CHECK (origin IN ('manual','imported','local_whisper','remote','correction')),
  parent_version_id  TEXT REFERENCES transcript_versions(id),
  source_format      TEXT CHECK (source_format IN ('txt','md','vtt','srt')),
  change_reason      TEXT,
  created_at         TEXT NOT NULL,
  UNIQUE (transcript_id, version_number)
);

CREATE TABLE transcript_segments (
  id                     TEXT PRIMARY KEY,
  transcript_version_id  TEXT NOT NULL REFERENCES transcript_versions(id) ON DELETE CASCADE,
  position               INTEGER NOT NULL,
  start_ms               INTEGER CHECK (start_ms IS NULL OR start_ms >= 0),
  end_ms                 INTEGER CHECK (end_ms IS NULL OR end_ms >= start_ms),
  speaker                TEXT,
  text                   TEXT NOT NULL
);

CREATE TABLE codes (
  id              TEXT PRIMARY KEY,
  project_id      TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  label           TEXT NOT NULL,
  definition      TEXT,
  origin          TEXT NOT NULL DEFAULT 'human' CHECK (origin IN ('human','ai_accepted','ai_modified')),
  merged_into_id  TEXT REFERENCES codes(id),
  retired_at      TEXT,
  created_at      TEXT NOT NULL
);

CREATE TABLE code_applications (
  id                TEXT PRIMARY KEY,
  code_id           TEXT NOT NULL REFERENCES codes(id) ON DELETE CASCADE,
  segment_id        TEXT NOT NULL REFERENCES transcript_segments(id) ON DELETE CASCADE,
  char_start        INTEGER,
  char_end          INTEGER,
  origin            TEXT NOT NULL DEFAULT 'human' CHECK (origin IN ('human','ai_accepted','ai_modified')),
  ai_suggestion_id  TEXT REFERENCES ai_suggestions(id) ON DELETE SET NULL,
  created_at        TEXT NOT NULL,
  removed_at        TEXT
);

-- Categorías deductivas (desde la guía) y emergentes, distinguidas en el modelo (REQ-104).
CREATE TABLE categories (
  id                    TEXT PRIMARY KEY,
  project_id            TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  label                 TEXT NOT NULL,
  definition            TEXT,
  kind                  TEXT NOT NULL CHECK (kind IN ('deductive','emergent')),
  source_guide_item_id  TEXT REFERENCES guide_items(id) ON DELETE SET NULL,
  created_at            TEXT NOT NULL
);

CREATE TABLE category_codes (
  category_id   TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  code_id       TEXT NOT NULL REFERENCES codes(id) ON DELETE CASCADE,
  PRIMARY KEY (category_id, code_id)
);

CREATE TABLE memos (
  id            TEXT PRIMARY KEY,
  project_id    TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title         TEXT NOT NULL,
  body          TEXT NOT NULL DEFAULT '',
  target_type   TEXT NOT NULL CHECK (target_type IN ('project','code','category','segment','participant')),
  target_id     TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);

CREATE TABLE framework_matrix_cells (
  id              TEXT PRIMARY KEY,
  project_id      TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  participant_id  TEXT NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
  category_id     TEXT NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
  summary         TEXT NOT NULL DEFAULT '',
  updated_at      TEXT NOT NULL,
  UNIQUE (participant_id, category_id)
);

CREATE TABLE framework_cell_segments (
  cell_id       TEXT NOT NULL REFERENCES framework_matrix_cells(id) ON DELETE CASCADE,
  segment_id    TEXT NOT NULL REFERENCES transcript_segments(id) ON DELETE CASCADE,
  PRIMARY KEY (cell_id, segment_id)
);

CREATE TABLE interpretations (
  id            TEXT PRIMARY KEY,
  project_id    TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL DEFAULT 'interpretation' CHECK (kind IN ('interpretation','alternative_explanation','negative_case','limit')),
  text          TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'provisional' CHECK (status IN ('provisional','revised','discarded')),
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL
);

CREATE TABLE interpretation_evidence (
  interpretation_id  TEXT NOT NULL REFERENCES interpretations(id) ON DELETE CASCADE,
  segment_id         TEXT NOT NULL REFERENCES transcript_segments(id) ON DELETE CASCADE,
  quote              TEXT,
  PRIMARY KEY (interpretation_id, segment_id)
);

CREATE TABLE ai_suggestion_evidence (
  suggestion_id  TEXT NOT NULL REFERENCES ai_suggestions(id) ON DELETE CASCADE,
  segment_id     TEXT NOT NULL REFERENCES transcript_segments(id) ON DELETE CASCADE,
  PRIMARY KEY (suggestion_id, segment_id)
);

CREATE TABLE reports (
  id              TEXT PRIMARY KEY,
  project_id      TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  version_number  INTEGER NOT NULL,
  title           TEXT NOT NULL,
  content         TEXT NOT NULL,
  created_at      TEXT NOT NULL,
  UNIQUE (project_id, version_number)
);

-- Bitácora: sin clave foránea a projects para que sobreviva al borrado de un proyecto.
CREATE TABLE audit_events (
  id            TEXT PRIMARY KEY,
  project_id    TEXT,
  occurred_at   TEXT NOT NULL,
  actor         TEXT NOT NULL CHECK (actor IN ('human','system','ai')),
  actor_label   TEXT,
  action        TEXT NOT NULL,
  entity_type   TEXT,
  entity_id     TEXT,
  details       TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX audit_events_project ON audit_events(project_id, occurred_at);

CREATE TRIGGER audit_events_no_update BEFORE UPDATE ON audit_events
BEGIN SELECT RAISE(ABORT, 'audit_events es de solo anexado'); END;
CREATE TRIGGER audit_events_no_delete BEFORE DELETE ON audit_events
BEGIN SELECT RAISE(ABORT, 'audit_events es de solo anexado'); END;

-- Las versiones de instrumentos y transcripciones no se modifican: se crea una nueva.
CREATE TRIGGER instrument_versions_immutable BEFORE UPDATE OF content, origin, version_number ON instrument_versions
BEGIN SELECT RAISE(ABORT, 'instrument_versions no se sobrescribe: crea una versión nueva'); END;
CREATE TRIGGER transcript_segments_immutable BEFORE UPDATE OF text, start_ms, end_ms, speaker ON transcript_segments
BEGIN SELECT RAISE(ABORT, 'transcript_segments no se sobrescribe: crea una versión nueva'); END;
