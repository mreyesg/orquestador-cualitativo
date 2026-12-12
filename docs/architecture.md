# Arquitectura

## Visión general

Monolito modular en un solo paquete Node/TypeScript (REQ §4). Sin microservicios, colas ni nube.

```
src/
  client/        React + Vite (interfaz)
  server/        Fastify (API local) y acceso a datos
    db/          SQLite (better-sqlite3) y migraciones SQL planas
  shared/        Contratos Zod compartidos por cliente y servidor
  i18n/es.ts     Todos los textos de interfaz
scripts/         acceptance.ts, seed-demo.ts
tests/           Vitest (unit, integration) y fixtures
e2e/             Playwright (desktop 1280x800, mobile 390x844) y capturas
```

En desarrollo, `npm run dev` arranca dos procesos: Fastify en `127.0.0.1:3001` y Vite en `127.0.0.1:5173`, que redirige `/api` al servidor. Las pruebas e2e compilan el cliente y lo sirve el propio Fastify en `127.0.0.1:3101`, sin Vite en ejecución (D-046), con una carpeta de datos temporal propia.

## Dónde se almacenan los datos (REQ-133)

- Base de datos: `data/app.sqlite` (o `$DATA_DIR/app.sqlite`).
- Archivos de cada proyecto (audio, importaciones, exportaciones): `data/projects/<projectId>/`. Las rutas se resuelven solo dentro de esa carpeta (REQ-132, hito 1).
- Audio de las sesiones: `data/projects/<projectId>/media/<mediaId>.<ext>` (hito 4). Las transcripciones y sus versiones viven en SQLite (`transcripts`, `transcript_versions`, `transcript_segments`).
- `data/` está excluida de git. Nada se envía a servicios externos por defecto.

## Modelo de datos

Migraciones en `src/server/db/migrations/NNN_*.sql`, aplicadas en orden al abrir la base y registradas en `schema_migrations`.

- **Expediente.** `projects` más `dossier_fields` (clave, valor, estado). Cada campo escalar tiene estado `unknown | not_applicable | pending | confirmed` (REQ-031). Las claves válidas están en `src/shared/dossier.ts`.
- **Entidades con varias filas:** `research_questions`, `objectives`, `instruments` → `instrument_versions` → `guide_items`, `proposed_changes`, `participants` (solo seudónimo), `consent_records`, `sessions` → `session_markers`, `media_files`, `transcripts` → `transcript_versions` → `transcript_segments`, `codes`, `code_applications`, `categories` (deductiva o emergente) y `category_codes`, `memos`, `framework_matrix_cells` y `framework_cell_segments`, `interpretations` e `interpretation_evidence`, `ai_suggestions` y `ai_suggestion_evidence`, `reports`, `audit_events`.
- **Garantías en la base:**
  - `audit_events` es de solo anexado (triggers) y no tiene clave foránea a `projects`, para sobrevivir al borrado de un proyecto.
  - `instrument_versions` y `transcript_segments` no admiten actualización del contenido: los cambios crean versiones nuevas.
  - `ai_suggestions` exige que el estado `suggested` vaya sin fecha de decisión y que cualquier otro estado la tenga.

## API (hitos 1 a 6)

Todas las entradas se validan con Zod (`src/shared/api.ts`, REQ-131). Errores: 400 validación o ruta insegura, 404 no existe, 409 confirmación incorrecta.

| Método y ruta | Uso |
|---|---|
| `GET /api/health` | Estado y versión del esquema |
| `GET /api/cartridges` | Cartuchos de producción registrados |
| `GET/POST /api/projects` | Tablero (con indicadores) y creación |
| `GET/PATCH/DELETE /api/projects/:id` | Expediente, título o nivel de ayuda, borrado con `confirmTitle` |
| `PUT /api/projects/:id/fields` | Campos del expediente con estado |
| `POST/PATCH/DELETE /api/projects/:id/(research-questions\|objectives)[/:itemId]` | Preguntas y objetivos |
| `GET /api/projects/:id/audit` | Bitácora (también tras borrar el proyecto) |
| `GET/POST /api/projects/:id/pertinence` | Evaluaciones de pertinencia (reglas deterministas) |
| `POST /api/projects/:id/pertinence/:assessmentId/decision` | Seguir o continuar contra la recomendación (con justificación) |
| `GET /api/projects/:id/guide` | Guía actual y lista de versiones |
| `GET /api/projects/:id/guide/versions/:versionId` | Una versión con sus preguntas y el texto de origen |
| `POST /api/projects/:id/guide/versions` | Nueva versión inmutable (creada desde cero o revisada) |
| `POST /api/projects/:id/guide/import` | Importar borrador: texto, `.md`, `.txt` o `.docx` (base64) |
| `GET /api/projects/:id/guide/versions/:versionId/matrix` | Matriz de alineación |
| `GET/POST /api/projects/:id/guide/versions/:versionId/review` | Última revisión o revisión nueva (cambios propuestos) |
| `GET /api/projects/:id/guide/reviews/:reviewId` | Una revisión |
| `PATCH /api/projects/:id/guide/changes/:changeId` | Aceptar, modificar o rechazar un cambio |
| `POST /api/projects/:id/guide/reviews/:reviewId/apply` | Generar la versión revisada (exige decidir todos los cambios) |
| `GET/POST /api/projects/:id/protocol` | Protocolo, setting y artefactos de elicitación (cada guardado es una versión) |
| `GET/POST /api/projects/:id/templates/:kind` | Plantillas `consent_template` y `data_management_template` (borradores versionados) |
| `GET/POST /api/projects/:id/pilots` | Registros de pilotaje |
| `PATCH /api/projects/:id/pilots/:pilotId` | Editar observaciones de un pilotaje |
| `POST /api/projects/:id/pilots/:pilotId/revision` | Versión nueva de la guía (`pilot_revision`) a partir del pilotaje |
| `GET/POST /api/projects/:id/participants` | Participantes con seudónimo (aviso o rechazo ante forma de nombre completo) |
| `POST /api/projects/:id/participants/:participantId/consent` | Registro de consentimiento y permiso de grabación (historial de solo anexado) |
| `GET/POST /api/projects/:id/sessions` | Sesiones |
| `GET/PATCH /api/projects/:id/sessions/:sessionId` | Sesión con marcas y audio; contexto, incidencias y preguntas abordadas |
| `POST /api/projects/:id/sessions/:sessionId/actions` | `start`, `pause`, `resume` |
| `POST /api/projects/:id/sessions/:sessionId/markers` | Marca, nota, pregunta formulada o incidencia con su tiempo |
| `POST /api/projects/:id/sessions/:sessionId/close` | Cerrar con borrador de resumen pendiente |
| `POST /api/projects/:id/sessions/:sessionId/summary` | Confirmar el resumen |
| `POST /api/projects/:id/sessions/:sessionId/media` | Audio grabado o importado (base64); 409 sin consentimiento y permiso |
| `GET /api/projects/:id/media[/:mediaId]` | Lista de audios; un audio con soporte de rangos |
| `GET /api/transcription/providers` | Estado de `manual`, `local_whisper` y `remote` |
| `GET/POST /api/projects/:id/transcripts` | Lista; transcripción manual |
| `POST /api/projects/:id/transcripts/import` | Importar `.txt`, `.md`, `.vtt` o `.srt` |
| `POST /api/projects/:id/transcripts/local` | Transcribir un audio con Whisper local (409 si no está disponible) |
| `GET /api/projects/:id/transcripts/:transcriptId[?version=]` | Transcripción con los segmentos de una versión |
| `POST /api/projects/:id/transcripts/:transcriptId/versions` | Corrección: versión nueva (409 si la base ya no es la última) |
| `GET /api/ai/status` | Proveedor de IA activo (`demo`, `remote` u `off`) y si envía datos fuera del equipo |
| `GET /api/projects/:id/analysis` | Códigos con conteos, categorías, memos, celdas, interpretaciones y transcripciones |
| `GET /api/projects/:id/analysis/transcripts/:transcriptId` | Codificación de la última versión: segmentos, aplicaciones y sugerencias |
| `GET /api/projects/:id/analysis/search?q=&uncoded=` | Búsqueda sin acentos en las últimas versiones (casos negativos) |
| `POST /api/projects/:id/codes` · `POST …/codes/:codeId/merge` · `POST …/codes/:codeId/retire` | Libro de códigos: crear, fusionar, retirar (sin borrar) |
| `POST/DELETE /api/projects/:id/code-applications` | Aplicar un código a segmentos; quitar una aplicación (queda marcada, no se borra) |
| `POST /api/projects/:id/ai/suggestions` | Pedir sugerencias de códigos (409 si la IA está apagada, 502 si el proveedor falla) |
| `POST /api/projects/:id/ai/suggestions/:suggestionId/decision` | Aceptar, modificar o rechazar (409 si ya se decidió) |
| `POST /api/projects/:id/categories` · `PUT …/categories/:categoryId/codes` | Categorías deductivas o inductivas y sus códigos |
| `POST/PATCH /api/projects/:id/memos` | Memos vinculados al proyecto, un código, una categoría, un participante o un segmento |
| `PUT /api/projects/:id/matrix/cells` | Celda participante × categoría con resumen y segmentos de origen |
| `POST/PATCH /api/projects/:id/interpretations` | Interpretaciones, alternativas, casos negativos y límites; citas textuales verificadas |
| `GET/POST /api/projects/:id/reports` | Versiones del informe; generar una versión nueva (instantánea inmutable) |
| `GET /api/projects/:id/reports/:reportId[/download?format=md|html]` | Modelo del informe; descarga en Markdown o HTML autónomo |
| `GET /api/projects/:id/checklist` · `PUT …/checklist/:guideline/:itemKey` | Lista COREQ/SRQR: estado y dónde se informa cada ítem |
| `GET /api/projects/:id/export/project.json` | Proyecto completo reimportable (ver `docs/export-format.md`) |
| `GET /api/projects/:id/export/audit/:format` | Bitácora en `csv` o `json` |
| `GET /api/projects/:id/export/csv/:table` | `codes`, `matrix`, `interpretations` o `segments` en CSV |
| `POST /api/projects/import` | Crea un proyecto nuevo desde una exportación JSON (400 si no es válida) |

## Cartuchos (hito 1)

- `src/shared/cartridge.ts`: esquema `CartridgeManifest` y `CORE_VERSION`.
- `src/server/cartridges/registry.ts`: `CartridgeRegistry` valida al registrar (REQ-021).
- `src/server/cartridges/context.ts`: `CartridgeContext`, acceso al expediente limitado a lo declarado.
- `src/cartridges/`: cartuchos de producción (solo `semi_structured_interview`). El cartucho ficticio vive en `tests/fixtures/cartridges/`.

## Adaptadores

`StorageAdapter` (implementado: `LocalStorageAdapter`, rutas protegidas por `resolveProjectPath`), `TranscriptionProvider` (`manual`, `local_whisper` opcional, `remote` desactivado), `AiProvider` (`src/server/ai/`: `DemoProvider` determinista por defecto; adaptador de Anthropic opcional con `AI_PROVIDER=anthropic` y `AI_API_KEY`, solo en el servidor; ver D-033), `DocumentImporter` (`mammoth` para .docx).

## Contrato de cartuchos (hito 1)

Interfaz `Cartridge` (tipos TypeScript + esquema Zod) con los campos de REQ-020, validada por el registro al cargar (REQ-021). Un cartucho ficticio vive solo en `tests/fixtures/` (REQ-022).

## Familias futuras (solo documentadas; no existen en la interfaz)

- Diseños: estudio de caso, fenomenología, teoría fundamentada, etnografía, narrativa.
- Recopilación: grupos focales, observación, documentos, diarios, elicitación.
- Análisis: temático, contenido, narrativo, discurso.
- Calidad: reflexividad, ética, auditoría, COREQ, SRQR.
