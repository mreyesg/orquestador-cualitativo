-- 004 · Sesión y datos (docs/spec.md §9, REQ-090 a REQ-094).

-- REQ-091: en el proyecto de demostración se rechazan entradas con forma de nombre completo.
ALTER TABLE projects ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0 CHECK (is_demo IN (0,1));

-- Cronómetro de la sesión: tiempo acumulado y, si está en curso, desde cuándo corre.
ALTER TABLE sessions ADD COLUMN elapsed_ms INTEGER NOT NULL DEFAULT 0 CHECK (elapsed_ms >= 0);
ALTER TABLE sessions ADD COLUMN running_since TEXT;
-- Progreso de la guía: ids de preguntas marcadas como abordadas (JSON).
ALTER TABLE sessions ADD COLUMN covered_items TEXT NOT NULL DEFAULT '[]';

ALTER TABLE media_files ADD COLUMN origin TEXT NOT NULL DEFAULT 'imported' CHECK (origin IN ('recorded','imported'));
ALTER TABLE media_files ADD COLUMN original_filename TEXT;
ALTER TABLE media_files ADD COLUMN size_bytes INTEGER;

-- El historial de consentimiento solo se amplía: el estado vigente es el registro más reciente.
CREATE TRIGGER consent_records_append_only BEFORE UPDATE ON consent_records
BEGIN
  SELECT RAISE(ABORT, 'consent_records es de solo anexado');
END;

-- Las versiones de transcripción no se modifican (REQ-093).
CREATE TRIGGER transcript_versions_immutable BEFORE UPDATE ON transcript_versions
BEGIN
  SELECT RAISE(ABORT, 'transcript_versions no se sobrescribe: crea una versión nueva');
END;
-- transcript_segments ya es inmutable desde 001 (transcript_segments_immutable).
