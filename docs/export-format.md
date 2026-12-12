# Formato de exportación (REQ-123, REQ-124)

Todas las exportaciones están en formatos abiertos y se descargan desde **Informe y bitácora → Exportar**. Contienen solo datos sintéticos: el prototipo no está autorizado para datos reales.

## Proyecto completo (JSON, reimportable)

`GET /api/projects/:id/export/project.json`

```json
{
  "format": "orquestador-cualitativo/proyecto",
  "formatVersion": 1,
  "schemaVersion": 7,
  "exportedAt": "2026-12-11T23:08:00.000Z",
  "notice": "Prototipo no autorizado para datos reales. …",
  "tables": { "projects": [ { "id": "…", "title": "…" } ], "codes": [ … ], … },
  "audit": [ { "id": "…", "occurred_at": "…", "actor": "human", "action": "code.created", "details": "{…}" } ],
  "media": [ { "id": "<media_files.id>", "relativePath": "media/….webm", "base64": "…" } ]
}
```

- `schemaVersion` es el número de migraciones aplicadas (`src/server/db/migrations`). Solo se importan exportaciones con un esquema igual o anterior al de la instalación.
- `tables` contiene las filas de cada tabla del proyecto tal como están en SQLite: nombres de columna en inglés, fechas ISO 8601 en UTC y columnas JSON guardadas como texto. Las tablas, en orden de dependencia, son las de `EXPORT_TABLES` en `src/shared/exchange.ts`:
  - expediente: `projects`, `dossier_fields`, `research_questions`, `objectives`;
  - instrumentos: `instruments`, `instrument_versions`, `guide_items`, `pertinence_assessments`, `guide_reviews`, `proposed_changes`;
  - sesiones y datos: `participants`, `consent_records`, `pilot_records`, `sessions`, `session_markers`, `media_files`, `transcripts`, `transcript_versions`, `transcript_segments`;
  - análisis: `ai_suggestions`, `ai_suggestion_evidence`, `codes`, `code_applications`, `categories`, `category_codes`, `memos`, `framework_matrix_cells`, `framework_cell_segments`, `interpretations`, `interpretation_evidence`;
  - informe: `reports`, cuyo `content` es el modelo del informe en JSON (`ReportModel` en `src/shared/report.ts`), y `reporting_checklist`.
- `audit` es la bitácora completa del proyecto en orden cronológico. Incluye decisiones humanas (`actor: "human"`), acciones del sistema y sugerencias de IA (`actor: "ai"`).
- `media` lleva el audio en base64. Su ruta es relativa a `data/projects/<projectId>/`.

### Importar

En el tablero, **Importar un proyecto**, o `POST /api/projects/import` con el JSON como cuerpo (límite: 200 MB).

- Siempre se crea un proyecto **nuevo**. Todos los identificadores se sustituyen por otros nuevos, también los que aparecen dentro de textos JSON, como la evidencia de una sugerencia o los detalles de la bitácora. Importar dos veces da dos proyectos independientes. El original no cambia.
- La bitácora importada conserva el historial con identificadores nuevos y añade `project.imported`.
- `is_demo` se pone a 0.
- Validaciones, que rechazan el archivo entero con 400 sin crear nada:
  - el formato y la versión;
  - las tablas, que deben estar en la lista;
  - las columnas, que deben existir en la tabla;
  - cada `project_id`, que debe ser el del proyecto exportado;
  - cada clave foránea y el destino de cada memo, que deben apuntar a filas del propio archivo;
  - las rutas de audio, que deben quedar dentro de la carpeta del proyecto (REQ-132).

## Bitácora

- `GET /api/projects/:id/export/audit/csv`: CSV con las columnas `occurred_at, actor, actor_label, action, action_label, entity_type, entity_id, details`. `details` va en JSON.
- `GET /api/projects/:id/export/audit/json`: lista de eventos en orden cronológico (`AuditEventDto`).

La bitácora se puede exportar incluso después de borrar el proyecto.

## Tablas en CSV

`GET /api/projects/:id/export/csv/:table`, con `table` igual a:

| Tabla | Columnas |
|---|---|
| `codes` | `code, definition, origin, status, categories` (`status`: `active`, `retired` o `merged_into:<código>`) |
| `matrix` | `participant, category, summary, segments` |
| `interpretations` | `kind, status, text, participant, time, transcript_version, quote, segment_text` (una fila por cita) |
| `segments` | `participant, transcript_version, position, start, end, speaker, text, codes` (última versión de cada transcripción) |

Los CSV usan UTF-8 con BOM, coma como separador y comillas dobles. Un texto que empieza por `=`, `+`, `-` o `@` se precede de `'` para que una hoja de cálculo no lo ejecute como fórmula.

## Informe

`GET /api/projects/:id/reports/:reportId/download?format=md|html` descarga una versión del informe en Markdown o en HTML autónomo. El HTML lleva los estilos dentro del archivo y todo el texto escapado. Cada cita enlaza a la sección «Segmentos citados», con seudónimo, marca temporal y versión de la transcripción.
