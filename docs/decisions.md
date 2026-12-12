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

## D-033 · Proveedor de IA
`AiProvider` (`src/server/ai/`) se elige por entorno al arrancar el servidor:
- **`demo`** (por defecto): respuestas fijas de `demo/fixtures/ai/suggest_codes.json` por coincidencia de palabras clave sin acentos. Es determinista y no sale nada del equipo. Sus justificaciones dicen solo lo que el método comprueba («contienen palabras como…») y piden revisar cada segmento.
- **`anthropic`**: lo eligió la persona usuaria. Usa el SDK oficial (`@anthropic-ai/sdk`) con `client.beta.messages.parse`, salida estructurada validada con Zod, `effort: medium`, modelo `claude-opus-5-5` (cambiable con `AI_MODEL`) y el respaldo del servidor (`fallbacks: 'default'`). La clave se pasa de forma explícita desde `AI_API_KEY`; nunca se usan credenciales ambientales ni llega al navegador (AC-055 comprueba el bundle). Se envía solo identificador, hablante, rol y texto de cada segmento, nunca audio (REQ-113), y la interfaz avisa del envío.
- **`off`**, un valor desconocido o `anthropic` sin clave dejan la IA apagada: el botón se deshabilita con su explicación y la API responde 409.
- Las pruebas del adaptador usan un doble del cliente. **No se ha hecho ninguna llamada real**: usar una clave real requiere autorización de la persona usuaria.
- El prompt prohíbe inferir estados mentales, competencia o atributos sensibles; afirmar importancia por frecuencia, saturación, validez o rigor; y citar los turnos de quien entrevista como evidencia. Trata los segmentos como datos, no como instrucciones.

## D-034 · Sugerencias de IA como registros inmutables
Cada código sugerido es una fila `ai_suggestions` en estado `suggested`, con procedencia (proveedor, modelo, versión, entradas) y evidencia (`ai_suggestion_evidence`). Los triggers impiden cambiar su contenido y decidirla dos veces. Aceptar o modificar crea, o reutiliza, el código con origen `ai_accepted` o `ai_modified` y lo aplica a los segmentos de la evidencia; rechazar no cambia nada. Las tres decisiones quedan en la bitácora (REQ-111, REQ-112). Se descartan las sugerencias que citan segmentos inexistentes, de otra versión o de quien entrevista (`isInterviewerSpeaker`, que reconoce etiquetas habituales como «Investigadora», «Entrevistador» o «E:»).

## D-035 · Codificación sobre la última versión
- Se codifica siempre la versión más reciente de una transcripción. Las aplicaciones hechas sobre versiones anteriores se conservan como rastro y se avisa de cuántas son; no se trasladan solas, porque los segmentos corregidos pueden decir otra cosa.
- Quitar una aplicación la marca con `removed_at`; no se borra.
- Fusionar recrea las aplicaciones en el código de destino, marca las originales como quitadas, hereda las categorías y deja el código origen con `merged_into_id`.
- Retirar impide aplicar el código y lo saca de los conteos, pero conserva sus aplicaciones.

## D-036 · Matriz, citas y conteos
- Una celda de la matriz solo puede enlazar segmentos del participante de su fila.
- Una interpretación solo acepta citas que aparecen tal cual en el segmento, salvo espacios, comillas y mayúsculas (REQ-107). Cambiar su texto la marca `revised` y guarda el texto anterior en la bitácora.
- Los conteos se ordenan alfabéticamente, no por frecuencia, y siempre llevan la nota de que no indican importancia (REQ-108). No hay cálculo de saturación ni de acuerdo entre codificadores; una prueba busca esos términos en el código (AC-054).
- Las categorías se describen como deductivas (definidas antes, por ejemplo desde la guía) o inductivas o emergentes (construidas a partir de los datos), evitando la idea de que los temas «emergen» solos.

## D-037 · Migración 006: borrado en cascada con sugerencias
La migración 005 protegía `transcript_id` de `ai_suggestions` con el trigger de inmutabilidad. Por eso el `ON DELETE SET NULL` impedía borrar un proyecto o una transcripción con sugerencias. Como la base local de la persona usuaria ya había aplicado 005, el arreglo va en una migración nueva: la 006 recrea el trigger sin esa columna y añade otro que solo impide cambiar `transcript_id` a un valor no nulo. Hay una prueba de regresión.

## D-038 · Informe como instantánea versionada
- «Generar informe» construye un modelo estructurado (`ReportModel`, `src/shared/report.ts`) a partir del expediente y lo guarda en `reports.content`. Cada generación es una versión nueva, y el trigger `reports_immutable` (migración 007) impide modificar las anteriores (REQ-120).
- El mismo modelo se muestra en la app con React y se exporta en Markdown y en HTML autónomo. El HTML escapa todo el texto y no ejecuta nada.
- Cada interpretación, explicación alternativa, caso negativo y límite lleva sus citas. Cada cita muestra seudónimo, marca temporal y versión de la transcripción, y enlaza al índice «Segmentos citados» (en la app, también a la codificación). Las interpretaciones descartadas no entran; su rastro sigue en la bitácora.
- Si no hay explicaciones alternativas o casos negativos, el informe lo dice e invita a buscarlos, en lugar de omitir la sección (REQ-121).
- «Decisiones metodológicas» se extraen de la bitácora (acciones humanas de pertinencia, versiones de guía, correcciones, fusiones, retiros, categorías, decisiones sobre IA y revisiones de interpretaciones), con su motivo cuando existe.
- El libro de códigos del informe no incluye conteos (REQ-108).
- El informe se presenta como borrador: no sustituye la redacción ni el juicio de la persona investigadora.

## D-039 · Exportación e importación del proyecto
- El JSON exporta todas las tablas del proyecto tal como están en SQLite, la bitácora y el audio en base64. El formato está en `docs/export-format.md`.
- La importación siempre crea un proyecto nuevo y sustituye cada identificador, también los que aparecen dentro de textos JSON. Así se puede importar dos veces sin conflictos y el original no cambia.
- Por seguridad (REQ-131, REQ-132), solo se aceptan tablas y columnas conocidas, y las sentencias SQL se construyen solo con nombres comprobados contra el esquema. Cada `project_id`, cada clave foránea y el destino de cada memo deben apuntar a filas del propio archivo, y las rutas de audio pasan por `resolveProjectPath`. Un archivo no puede escribir en otro proyecto ni fuera de su carpeta.
- La inserción usa `defer_foreign_keys` dentro de una transacción. Si falla la escritura del audio, el proyecto recién creado se borra.
- Las filas de bitácora importadas conservan el historial y se añade `project.imported`.
- Límite del cuerpo: 200 MB, porque el audio viaja en base64.

## D-040 · CSV
- UTF-8 con BOM, para que las hojas de cálculo lean los acentos, separador coma y comillas dobles.
- Un texto que empieza por `=`, `+`, `-` o `@` se precede de `'` para evitar la inyección de fórmulas.
- Se exportan la bitácora y cuatro tablas de análisis (códigos, matriz, interpretaciones con una fila por cita, y segmentos de la última versión con sus códigos).

## D-041 · Lista COREQ y SRQR
- La lista registra, por ítem, un estado (`Sin revisar`, `Pendiente`, `Informado`, `No aplica`) y dónde lo informa el texto de la persona. No hay estado «cumple» y la API lo rechaza. El resumen muestra «X informados y Y que no aplican», sin porcentaje ni calificación (REQ-122).
- Los nombres de los 32 ítems COREQ y los 21 SRQR son un resumen con palabras propias, agrupados por los dominios de cada lista. La numeración y la redacción se escribieron sin consultar los artículos: quedan **pendientes de verificación** contra Tong et al. (2007) y O'Brien et al. (2014), y la interfaz lo indica.
- El ítem COREQ sobre saturación se pregunta como «si se discutió y cómo se decidió», con la aclaración de que la aplicación no la determina.

## D-042 · Proyecto de demostración y audio sintético
- `npm run seed:demo` construye el proyecto a través de la API (`app.inject`), con las mismas validaciones y la misma bitácora que la interfaz. Los textos sintéticos están en `demo/project/` (borrador de guía, cuatro VTT y unas notas). El proyecto se marca con `is_demo = 1`, así que solo admite seudónimos.
- Idempotencia (REQ-142): si existe un proyecto de demostración, el comando no hace nada. `--reset` borra ese proyecto y solo ese, con la confirmación por título de siempre, y lo vuelve a crear. Nunca toca otros proyectos.
- El seed usa siempre el proveedor de IA de demostración, aunque `.env` configure Anthropic: sembrar no debe enviar datos fuera del equipo.
- Audio (REQ-140, cierra lo pendiente de D-008): no hay `espeak-ng` ni Piper instalados, e instalarlos requiere autorización. Se usa la alternativa que admite la especificación: un archivo de prueba sin voz humana. Es un WAV de 8 kHz y 8 bits, generado en código de forma determinista, con un tono suave durante cada turno de la transcripción (440 Hz para quien entrevista, 330 Hz para la persona participante). Su transcripción se escribió a mano y está sincronizada con los tonos.
- P04 no dio permiso de grabación: su sesión no tiene audio y su transcripción viene de notas, sin marcas temporales. Así se ve cómo el informe muestra «sin tiempo».

## D-043 · Frases prohibidas (REQ-002)
- `tests/integration/forbidden-phrases.test.ts` busca afirmaciones de:
  - validación del instrumento, la guía o el estudio;
  - garantía de rigor, de validez o de confidencialidad;
  - saturación alcanzada o datos suficientes;
  - aprobación ética;
  - cumplimiento de COREQ o SRQR;
  - conteos presentados como importancia.
- Recorre `src/`, `demo/`, el README y cada exportación del proyecto de demostración: informe en Markdown y HTML, JSON, bitácora y tablas CSV.
- Se buscan afirmaciones, no palabras: la aplicación sí debe decir que no valida ni determina la saturación. Una coincidencia se admite si, en la misma cláusula (sin cruzar comas ni puntos) y dentro de las seis palabras anteriores, hay una negación: «no», «ni», «nunca», «sin» o «tampoco». «Sin embargo», «no obstante», «no solo» y «no hay duda de que» no cuentan como negación.
- La prueba comprueba primero que el detector encuentra afirmaciones, incluidos casos difíciles como «Sin embargo, la aplicación valida el instrumento» o «La guía, sin cambios, ha sido validada».

## D-044 · Flujo principal compartido entre e2e y capturas
- El recorrido completo vive en `e2e/flows/main-flow.ts` y recibe una función `step` por pantalla.
- `npm run screenshots` la usa para hacer capturas.
- `e2e/main-flow.spec.ts` la usa para comprobar en cada pantalla, ya con datos, que no hay desbordamiento horizontal ni violaciones axe serious o critical (AC-072, AC-073).
- El informe axe completo de cada pantalla, con violaciones de cualquier severidad, queda en `artifacts/axe/<proyecto>/<pantalla>.json`. Cierra lo pendiente desde el hito 1.
- Las capturas incluyen además el proyecto de demostración (`14-demo-*`). Se siembra en la carpeta de datos temporal de la ejecución y se borra al terminar.

## D-045 · Correcciones de accesibilidad del cierre
- El enlace «Saltar al contenido» usaba `href="#main"`. Con el router basado en el hash, eso cambiaba de ruta. Ahora mueve el foco a `<main>` sin navegar; lo comprueba una prueba de teclado.
- El aviso de prototipo quedaba fuera de toda región (axe `region`). Ahora está dentro del `<header>`.
- Los botones de versiones de una transcripción tenían un `aria-label` que no contenía su texto visible (axe `label-content-name-mismatch`, serious). Ahora el texto accesible añade un prefijo oculto al visible.
- En el informe, el detalle de una interpretación cambiada de estado muestra el estado nuevo («Descartada», «Reformulada») junto al motivo.

## D-046 · e2e sin Vite en ejecución
- Causa del fallo intermitente de e2e y de `acceptance` (hitos 3 a 7): con `DEBUG=pw:webserver` se vio que el proceso que cae es el de Vite (`exited with code 3221226505`, es decir 0xC0000409, un cierre nativo en Windows). Ocurre también con `vite preview`, que solo sirve estáticos y hace de proxy. El servidor de la API no registraba errores: lo cerraba `concurrently -k` al caer Vite, y por eso las pruebas veían `ECONNREFUSED`.
- Ahora `dev:e2e` compila el cliente (`vite build --outDir dist/e2e`) y arranca solo Fastify. Con `CLIENT_DIR`, Fastify sirve esos archivos desde el mismo puerto que la API (3101), sin proxy (`src/server/static.ts`).
- El servicio estático solo se activa con esa variable, no sale de la carpeta indicada, devuelve `index.html` para cualquier otra ruta y nunca tapa `/api`. Tiene prueba de integración.
- `npm run dev` no cambia: Vite en 5173 con proxy a 3001. Sustituye lo dicho sobre los puertos de e2e en D-005 y sobre `--bypass-lock` en D-032: e2e ya no lanza Vite y no choca con `npm run dev`.

## D-047 · Colaboración en GitHub
- Repositorio público `mreyesg/orquestador-cualitativo`. Lo mantiene una sola persona; las personas colaboradoras tienen permiso Triage (issues y comentarios) y proponen código desde un fork. Detalle en `CONTRIBUTING.md`.
- `main` protegida: pull request y check `verificar` (CI) obligatorios, sin aprobaciones requeridas para que el mantenimiento no dependa de terceros; sin push forzado ni borrado. Solo *squash and merge*.
- La CI ejecuta las cuatro verificaciones de CLAUDE.md en Ubuntu con Node 24 (`.nvmrc`). Las capturas no se generan en CI: se revisan en local cuando cambia la interfaz.
- Numeración compartida (`D-xxx`, `REQ-xxx`, `AC-xxx`, migraciones): el siguiente número libre en `main`; si choca al integrar, renumera el último en fusionarse.
