# Registro de decisiones

## D-001 · Stack confirmado (hito 0, 2026-12-10)
Se usa el stack de CLAUDE.md sin cambios: Node (24.15 instalado; mínimo 20), TypeScript estricto, Vite + React 19, Fastify 5, SQLite con `better-sqlite3` 13 (instaló binario precompilado, sin compilar), Zod 4, Vitest 5, Playwright 1.66 con `@axe-core/playwright`, ESLint 10 con `typescript-eslint`.

## D-002 · SQL plano en lugar de Drizzle
Migraciones `.sql` numeradas y consultas preparadas con `better-sqlite3`. **Motivo:** el esquema es legible en un solo archivo, las restricciones de integridad (CHECK, triggers de inmutabilidad y bitácora de solo anexado) se expresan directamente en la base y se evita una capa extra. Los contratos de datos se validan con Zod en el borde de la API.

## D-003 · Campos escalares del expediente como clave-valor con estado
`dossier_fields(project_id, field_key, value, status)` en lugar de dos columnas por campo en `projects`. **Motivo:** cada campo necesita su propio estado (REQ-031) y los cartuchos declaran los campos que requieren (REQ-020); agregar un campo no exige migración. Las claves válidas se restringen con Zod (`DossierFieldKey`).

## D-004 · Garantías de versionado y bitácora en la base
Triggers impiden modificar `audit_events`, el contenido de `instrument_versions` y el texto o los tiempos de `transcript_segments`. `audit_events` no tiene clave foránea a `projects`, para conservar la historia tras borrar un proyecto. **Motivo:** las reglas «nunca sobrescribas» y «toda acción produce bitácora» no dependen solo del código de la aplicación.

## D-005 · Dos procesos en desarrollo; puertos aislados para e2e
`npm run dev` usa `concurrently` (Fastify en 3001, Vite en 5173 con proxy `/api`). Playwright arranca su propia instancia en 3101/5273. Desde el hito 1, cada ejecución usa una carpeta de datos temporal nueva en el directorio temporal del sistema (`orq-e2e-<marca>`), así que las pruebas nunca tocan `data/` y no hace falta borrar nada entre ejecuciones. `reuseExistingServer` está desactivado para no reutilizar por error un servidor con datos de desarrollo.

## D-006 · Alcance de la prueba AC-001
La prueba Vitest de AC-001 comprueba que los ocho scripts existen y ejecuta `typecheck`, `lint` y `seed:demo`. No ejecuta `e2e`, `screenshots` ni `acceptance` desde Vitest porque `acceptance` invoca a Vitest (sería circular) y e2e levanta servidores. El código de salida 0 de esos tres scripts se verifica en la verificación de cierre de cada hito (registrada en `docs/progress.md`).

## D-007 · Convención de `npm run acceptance`
El campo `test` de cada AC es una ruta (`tests/...` → Vitest, `e2e/...` → Playwright). Solo cuentan las pruebas cuyo nombre completo contiene el id del AC; si no hay ninguna, el AC queda `failing`. En Playwright, el AC pasa solo si pasa en todos los proyectos (desktop y mobile). `--through N` falla si queda algún AC de los hitos 0..N sin `passing` o `skipped`.

## D-008 · Entorno detectado
Python 3.14.4 y ffmpeg 8.1 disponibles. `espeak-ng` no está instalado: el audio sintético de REQ-140 se resolverá en el hito 7 (Piper, instalación de espeak-ng con autorización, o archivo de prueba sin voz humana documentado). Hay acceso a la red para npm.

## D-009 · Contrato de cartuchos (hito 1)
`CartridgeManifest` (Zod, `src/shared/cartridge.ts`) es estricto: rechaza claves desconocidas. El registro (`src/server/cartridges/registry.ts`) también rechaza:
- fuentes que no están en la biblioteca;
- capacidades sin acción y acciones no declaradas;
- ids duplicados;
- incompatibilidad con la versión del núcleo (`CORE_VERSION = 0.1.0`, rangos `^X.Y.Z`);
- dependencias de cartuchos con versión incompatible.

Los cartuchos acceden al expediente mediante `CartridgeContext`, que solo permite leer y escribir los campos declarados en `reads.fields` y `writes.fields`. Cada escritura queda en la bitácora con `actor_label = cartridge:<id>`.

El manifiesto de `semi_structured_interview` declara solo capacidades ya implementadas: `context.missing_inputs` en este hito. Añadirá más en cada hito.

## D-010 · Navegación y secciones sin función todavía
REQ-043 exige la navegación Diseño, Guía, Protocolo, Sesiones, Datos, Análisis e Informe desde el hito 1, pero CLAUDE.md prohíbe botones vacíos y funciones falsas. Resolución:
- cada sección muestra los campos del expediente que le corresponden, editables y con estado (Protocolo: ética y autorización; Sesiones: población, muestra y reclutamiento; Datos: fuentes y técnicas);
- donde todavía no hay entidades, aparece un estado vacío descriptivo («aún no tiene guías…»), sin botones de acciones futuras;
- Informe muestra la bitácora del proyecto.

La navegación por secciones aparece cuando existe al menos un proyecto. El proyecto activo es el de la ruta, si no el último abierto, si no el más reciente.

## D-011 · Sin botón «Importar» en el tablero (todavía)
REQ-043 menciona «crear/importar». La importación de un expediente JSON es REQ-124 (hito 6). Mostrar el botón antes sería una función falsa. Se añade en el hito 6.

## D-012 · Biblioteca metodológica mínima adelantada
El panel de ayuda (REQ-043) debe citar fuentes (REQ-011). Por eso `src/methodology/library.v1.json` se crea ya con las 8 fuentes de `docs/methodology-sources.md`: referencia, DOI, uso y estado `pending_verification`. El campo `summary` queda vacío. Los resúmenes y la verificación de DOI son tarea del hito 2. La interfaz muestra «pendiente de verificación» junto a cada fuente.

## D-013 · Bitácora consultable tras el borrado
`GET /api/projects/:id/audit` no exige que el proyecto exista: la bitácora sobrevive al borrado (D-004). La e2e de AC-013 lo usa para comprobar el evento `project.deleted`.

## D-014 · Decisiones pendientes
`pendingDecisions` = sugerencias de IA en `suggested` + cambios propuestos en `pending` + campos del expediente, preguntas de investigación y objetivos en estado `pending` (ajustado tras la revisión de ui-verifier, para que coincida con lo que se ve en pantalla). Es un recordatorio, no un bloqueo.

## D-015 · Verificación de las fuentes metodológicas
Los DOI de las 8 fuentes de `docs/methodology-sources.md` se comprobaron el 2026-12-10 contra Crossref y las páginas de las editoriales. Siete quedan `verified`. Castillo-Montoya (2016) queda `partially_verified`: el DOI resuelve, pero Crossref no registra volumen, número ni páginas. La interfaz lo muestra como «verificada en parte». Los resúmenes de `library.v1.json` están redactados con palabras propias, sin citas textuales.

## D-016 · Nivel de ayuda global en el navegador
El nivel guiado, asistido o experto se guarda en `localStorage` (`orq.helpLevel`) y vale para toda la aplicación. La columna `help_level` del proyecto queda sin uso por ahora. El nivel cambia solo la cantidad de ayuda (preguntas socráticas, explicaciones, pistas), nunca las funciones disponibles (AC-022).

## D-017 · Puntos de entrada en el manifiesto
Los cinco puntos de entrada (REQ-040, REQ-041) se declaran en `CartridgeManifest.entryPoints`: campos mínimos, si hacen falta preguntas de investigación y la ruta de aterrizaje. El registro exige que los campos mínimos estén en `inputRequirements`. La pantalla «Contexto mínimo» muestra solo esos campos. La revisión metodológica se ofrece como enlace opcional y no bloquea.

## D-018 · Reglas deterministas, sin IA, en pertinencia y revisión
La pertinencia (`pertinence-rules-1`) y la revisión de guías (`guide-review-rules-1`) usan reglas explícitas y versionadas en `src/shared/`, compartidas por cliente y servidor. Los detectores marcan patrones (pregunta doble, cerrada, inductora, larga, duplicada, orden, vacíos de cobertura). No juzgan la calidad del instrumento, y la interfaz lo dice (REQ-067). Duplicados: similitud de Jaccard de palabras de 4 o más letras ≥ 0.75, umbral elegido para captar paráfrasis como «utiliza/usa más a menudo» sin falsos positivos en el borrador de prueba.

## D-019 · Propuestas sin redacción
Para las preguntas cerradas y los vacíos de cobertura, el sistema no inventa una redacción: la propuesta queda vacía, «Aceptar» se deshabilita y la persona debe editar o rechazar. Solo se propone texto cuando la transformación es mecánica (dividir una pregunta doble, quitar marcadores inductores).

## D-020 · Revisión y matriz sobre la versión actual; versiones inmutables
La revisión y la matriz operan sobre una versión concreta. Aplicar una revisión crea una versión nueva (`origin = revised`, `parent` = versión base); la original y su texto de origen se conservan (trigger `guide_items_immutable`, migración 002). Lo extraído de un borrador importado (preguntas, objetivos, campos) entra como `pending` y no sobrescribe campos que ya tengan valor.

## D-021 · Acciones del cartucho en el servidor
Las capacidades nuevas del manifiesto (`design.assess_pertinence`, `guide.*`) se implementan como endpoints del núcleo. La acción del cartucho solo indica qué parte las atiende (`handledBy`). Así la lógica queda donde está la persistencia y la bitácora, sin duplicarla en el cartucho.

## D-022 · Servidor sin recarga en e2e
`npm run e2e` arranca con `dev:e2e` (`tsx` sin `watch`). Con `tsx watch`, editar un archivo durante una ejecución reiniciaba el servidor y producía fallos `ECONNREFUSED` ajenos a la aplicación.

## D-023 · Fuentes para el criterio «Ética y accesibilidad»
Hasta ahora el criterio `ethics_access` no tenía fuente en la biblioteca (revisión metodológica del hito 2). Con aprobación de la persona usuaria (2026-12-10) se añaden dos fuentes:
- **Dempsey et al. (2016)**, `10.1002/nur.21743`: entrevistas sobre temas sensibles.
- **Hollomotz (2018)**, `10.1177/1468794117713810`: adaptar la entrevista para que sea accesible. Se estudió con personas con discapacidad intelectual, y su resumen lo indica.

Ambas se verificaron en Crossref: autores, título, revista, año, volumen, número y páginas. Los resúmenes se redactaron a partir de los resúmenes publicados y quedan pendientes de contrastar con el texto completo (`verificationNote`). Se descartaron Guillemin y Gillam (2004), Allmark et al. (2009) y Elmir et al. (2011): son más generales o se refieren más al protocolo que a la formulación de preguntas. Guillemin y Gillam podría servir en el hito 3 (protocolo).

## D-024 · Protocolo y plantillas como instrumentos versionados
El protocolo con su setting y las plantillas de consentimiento y de manejo de datos se guardan en `instruments` / `instrument_versions`, con los tipos ya previstos en el esquema: `protocol`, `consent_template` y `data_management_template`. Cada guardado crea una versión inmutable (REQ-080, REQ-081), igual que la guía.
- El protocolo se guarda como JSON validado con Zod (`ProtocolContent`): 14 aspectos de REQ-080 y una lista de artefactos de elicitación. Los aspectos vacíos no se guardan: «sin definir» es válido.
- Las plantillas son texto libre.

## D-025 · Marca de borrador obligatoria en las plantillas
REQ-081 exige que las plantillas estén marcadas como borradores para revisión institucional. La marca se aplica en dos sitios:
- en el texto: el servidor antepone `DRAFT_MARKER` si la persona la borró;
- en la interfaz: un aviso fijo dice que la aplicación no concede aprobación ética ni decide exenciones.

Las plantillas iniciales solo contienen estructura y marcadores `[completar]`, sin datos ni promesas de cumplimiento.

## D-026 · Pilotaje y revisión de la guía
Los registros de pilotaje (`pilot_records`, migración 003) son editables y cada cambio queda en la bitácora. La versión de guía pilotada queda fija al crear el registro. «Revisar la guía a partir de este pilotaje» crea una versión `pilot_revision` cuyo padre es la versión pilotada, y la vincula al registro.
- Cada pilotaje genera como máximo una versión revisada (trigger `pilot_revision_once`); los cambios posteriores se hacen en el editor de la guía.
- El diff se calcula en `src/shared/guide.ts` (`diffItems`, subsecuencia común más larga) y se consulta en el pilotaje y en Guía («Ver cambios respecto a la versión N»).
- La observación «Respuestas escasas» pide describir la pregunta, no a la persona: no se infiere nada sobre participantes.

## D-027 · Editor de preguntas reutilizable
`ItemsForm` (en `GuideEditor.tsx`) es la lista editable de preguntas. La comparten el editor de la guía y la revisión desde el pilotaje, así que ambas tienen las mismas funciones: tipo, vínculos, minutos, evidencia y notas.

## D-028 · Participantes y consentimiento
Los participantes solo tienen seudónimo; la identidad real no se guarda (REQ-130). REQ-091 se aplica con `looksLikeFullName` (`src/shared/session.ts`): dos o más palabras con mayúscula inicial y solo letras, salvo palabras habituales en seudónimos como «Participante». Es una heurística conservadora y puede fallar en ambos sentidos.
- En el proyecto de demostración (`projects.is_demo`, migración 004) esas entradas se rechazan.
- En los demás proyectos se exige confirmar que es un seudónimo.

El consentimiento es un historial de solo anexado (`consent_records`, trigger `consent_records_append_only`): el estado vigente es el registro más reciente. La aplicación registra lo que ocurrió fuera de ella; no obtiene ni valida consentimientos.

## D-029 · Sesión, cronómetro y grabación
- La sesión pasa por `planned → in_progress ⇄ paused → closed`. El servidor guarda el tiempo acumulado (`elapsed_ms`) y desde cuándo corre (`running_since`); las marcas guardan el tiempo de sesión que envía el cliente.
- La grabación usa MediaRecorder en el navegador y se sube al detenerla o al cerrar la sesión. Pausar la sesión pausa también la grabación.
- REQ-090 se aplica en dos capas: la interfaz deshabilita «Grabar» e «Importar audio» y explica por qué, y el servidor rechaza con 409 cualquier audio de una sesión cuyo participante no tenga consentimiento confirmado y permiso de grabación concedido.
- Al cerrar, la aplicación genera un borrador de resumen con lo registrado (no es IA ni interpreta) y lo deja pendiente hasta que la persona lo confirma.
- El progreso de la guía son las preguntas que la persona marca como abordadas; la guía es un apoyo y no fija el orden.
- e2e usa el micrófono falso de Chromium (`--use-fake-device-for-media-stream`); no hay audio humano.

## D-030 · Transcripciones versionadas
Cada transcripción tiene versiones inmutables (`transcript_versions`, trigger nuevo; los segmentos ya eran inmutables desde 001). Una corrección crea una versión `correction` con padre y motivo obligatorio. Si la versión de partida ya no es la última, se rechaza con 409, para que nunca se pisen cambios en silencio (REQ-093).
- Importación (REQ-094) en `src/shared/transcript.ts`:
  - VTT con etiquetas de voz `<v Nombre>` o prefijo «Nombre:»;
  - SRT;
  - texto plano o Markdown con «[mm:ss] Hablante: texto» opcional.
  Los bloques sin marca válida se ignoran y se avisa.
- La transcripción manual usa el mismo formato de texto plano.
- La vista enlaza cada marca temporal con el audio, si lo hay.
- La corrección edita hablantes y texto; los tiempos se conservan.

## D-031 · Proveedores de transcripción
`TranscriptionProvider` (`src/server/transcription/`):
- **`manual`**: siempre disponible.
- **`local_whisper`**: se detecta en tiempo de ejecución, primero `python -c "import faster_whisper"` y si no `WHISPER_CPP_BIN` (con `WHISPER_CPP_MODEL`); `LOCAL_WHISPER=off` lo desactiva. En este equipo no está instalado, así que la interfaz informa «No disponible» y ofrece el flujo manual (AC-044). El adaptador se probó con un ejecutor simulado; la ruta real no se ha ejecutado aquí. Instalar faster-whisper y descargar su modelo (`WHISPER_MODEL`, por defecto `small`) queda pendiente de decisión de la persona usuaria.
- **`remote`**: solo el esqueleto, siempre desactivado; el prototipo no envía audio fuera del equipo.

## D-032 · e2e con la app abierta
Vite 8 impide un segundo servidor de desarrollo del mismo proyecto. `dev:e2e` usa `vite --bypass-lock`, porque e2e usa puertos y una carpeta de datos propios (5273/3101 y una carpeta temporal), así que las pruebas pueden correr mientras la persona usa `npm run dev`.
