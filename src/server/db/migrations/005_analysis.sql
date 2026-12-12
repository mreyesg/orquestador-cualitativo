-- Hito 5: análisis. Las sugerencias de IA son registros de procedencia: su contenido no se reescribe
-- y su decisión se toma una sola vez (REQ-111, REQ-112).

ALTER TABLE ai_suggestions ADD COLUMN transcript_id TEXT REFERENCES transcripts(id) ON DELETE SET NULL;

CREATE TRIGGER ai_suggestions_content_immutable BEFORE UPDATE OF project_id, task, inputs, provider, model, model_version, payload, created_at, transcript_id ON ai_suggestions
BEGIN SELECT RAISE(ABORT, 'ai_suggestions no se sobrescribe: el contenido sugerido es inmutable'); END;

CREATE TRIGGER ai_suggestions_decided_once BEFORE UPDATE OF status, final_payload, decided_by, decided_at ON ai_suggestions
WHEN OLD.status <> 'suggested'
BEGIN SELECT RAISE(ABORT, 'ai_suggestions: la decisión ya está registrada'); END;

CREATE INDEX IF NOT EXISTS idx_ai_suggestions_transcript ON ai_suggestions(transcript_id, status);
CREATE INDEX IF NOT EXISTS idx_code_applications_segment ON code_applications(segment_id);
CREATE INDEX IF NOT EXISTS idx_code_applications_code ON code_applications(code_id);
CREATE INDEX IF NOT EXISTS idx_memos_target ON memos(project_id, target_type, target_id);
