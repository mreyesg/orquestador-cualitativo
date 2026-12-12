-- Corrige 005: el disparador de inmutabilidad también bloqueaba el ON DELETE SET NULL de transcript_id,
-- de modo que no se podía borrar un proyecto o una transcripción con sugerencias de IA (D-037).
-- El vínculo con la transcripción solo puede pasar a NULL; el resto del contenido sigue siendo inmutable.

DROP TRIGGER IF EXISTS ai_suggestions_content_immutable;

CREATE TRIGGER ai_suggestions_content_immutable BEFORE UPDATE OF project_id, task, inputs, provider, model, model_version, payload, created_at ON ai_suggestions
BEGIN SELECT RAISE(ABORT, 'ai_suggestions no se sobrescribe: el contenido sugerido es inmutable'); END;

CREATE TRIGGER ai_suggestions_transcript_immutable BEFORE UPDATE OF transcript_id ON ai_suggestions
WHEN NEW.transcript_id IS NOT NULL
BEGIN SELECT RAISE(ABORT, 'ai_suggestions no se sobrescribe: el contenido sugerido es inmutable'); END;
