# Progreso

## Hito 0 · Descubrimiento — cerrado (2026-12-10)

**Hecho**
- Entorno: Node 24.15, npm 11.12, git 2.54, Python 3.14.4, ffmpeg 8.1; sin espeak-ng; red disponible.
- Stack de CLAUDE.md confirmado (docs/decisions.md D-001 a D-005).
- Proyecto inicializado: los 8 scripts de CLAUDE.md funcionan.
- Esquema SQLite inicial (`src/server/db/migrations/001_initial.sql`) con las 24 entidades de §5, estados de campo, bitácora de solo anexado y versiones inmutables.
- Contratos Zod iniciales en `src/shared/dossier.ts`; textos en `src/i18n/es.ts`.
- Interfaz mínima: aviso de prototipo y estado del servidor (sin funciones simuladas).
- Playwright con proyectos `desktop` (1280x800) y `mobile` (390x844), axe y control de desbordamiento; capturas en `artifacts/screenshots/`.
- `npm run acceptance` implementado; AC-001 en `passing`.
- Documentos: product-brief, architecture, methodology, decisions, progress.

**Verificación de cierre:** typecheck ✔, lint ✔, test ✔ (13 pruebas), e2e ✔ (desktop y mobile), screenshots ✔ (revisadas: sin desbordamiento ni controles cortados), `acceptance --through 0` ✔.

**Notas**
- `ui-verifier` no se ejecutó: la interfaz del hito 0 es solo un cascarón técnico; axe y desbordamiento se comprueban en e2e. Se usará desde el hito 1.
- `seed:demo` solo prepara la base; el contenido de demostración llega en el hito 7.

## Hito 1 · Núcleo modular — cerrado (2026-12-10)

**Hecho**
- Contrato de cartuchos: `CartridgeManifest` (Zod estricto) y `CartridgeRegistry`, que valida esquema, fuentes, acciones, duplicados y compatibilidad con el núcleo. Los mensajes de error son legibles (REQ-020, REQ-021).
- `CartridgeContext`: los cartuchos leen y escriben el expediente solo en lo que declaran, y cada escritura queda en la bitácora. El cartucho ficticio está solo en `tests/fixtures/` y no aparece en producción (REQ-022, REQ-003).
- Cartucho de producción `semi_structured_interview` v0.1.0 con una capacidad real: `context.missing_inputs`.
- Expediente: proyectos, 12 campos escalares con estado, preguntas de investigación y objetivos (REQ-030, REQ-031). El indicador metodológico se calcula sin bloquear (REQ-032).
- Bitácora: cada crear, editar o borrar genera un `AuditEvent` y se ve en Informe.
- API Fastify con Zod en todos los endpoints (REQ-131). Errores: 400, 404 y 409.
- `StorageAdapter` local con protección de rutas (REQ-132). Borrar exige escribir el título y elimina la carpeta del proyecto (REQ-134).
- Interfaz:
  - tablero como primera pantalla, con indicadores de estado, IA y decisiones pendientes;
  - navegación por secciones;
  - panel de ayuda cerrable con fuentes (estado «pendiente de verificación»);
  - aviso de prototipo persistente (REQ-043, REQ-044).
- Biblioteca metodológica mínima `src/methodology/library.v1.json`, sin resúmenes (D-012).
- README con instalación y ubicación de los datos (REQ-133).
- Decisiones D-009 a D-014.

**Verificación de cierre:** typecheck ✔, lint ✔, test ✔ (50 pruebas), e2e ✔ (6 pruebas, escritorio y móvil; repetidas 3 veces sin fallos), screenshots ✔ (22 capturas revisadas), `acceptance --through 1` ✔ (AC-001 y AC-010 a AC-015 en passing).

**Revisión de ui-verifier:** sin bloqueos. Se corrigieron:
- el contador de decisiones pendientes, que ahora incluye preguntas y objetivos;
- los estados vacíos de Guía, Sesiones, Datos y Análisis, que ahora son explicativos (Guía muestra las preguntas de investigación);
- el título del proyecto en móvil, que ocupaba media fila;
- las áreas táctiles de «Cerrar/Mostrar ayuda» (44 px).

Al rehacer las pruebas apareció un error real: el formulario del expediente se volvía a montar tras guardar y borraba la confirmación. Corregido.

## Hito 2 · Diseño de entrevista — cerrado (2026-12-10)

**Hecho**
- Biblioteca metodológica verificada: 7 fuentes `verified` y Castillo-Montoya (2016) `partially_verified`, con resúmenes propios (D-015, REQ-010).
- Ayuda en tres niveles (guiado, asistido y experto) con preguntas socráticas en guiado. Cada texto tutorial cita una fuente de la biblioteca (REQ-011, REQ-042, D-016).
- Cinco puntos de entrada declarados en el manifiesto del cartucho (v0.2.0). La pantalla «Contexto mínimo» pide solo los campos declarados y ofrece la revisión metodológica como opción (REQ-040, REQ-041, D-017).
- Evaluación de pertinencia con reglas explícitas `pertinence-rules-1`. Continuar contra la recomendación exige justificación y queda en la bitácora (REQ-050 a REQ-052).
- Guía:
  - editor desde cero;
  - importación de texto, `.md`, `.txt` y `.docx` (mammoth), con texto de origen conservado; preguntas, objetivos y campos extraídos quedan `pending`;
  - versiones inmutables (migración 002);
  - revisión con 13 criterios explícitos, detectores deterministas y diff lado a lado, donde cada cambio se acepta, edita o rechaza;
  - versión revisada nueva, con la original intacta;
  - matriz de alineación con duración estimada (REQ-060 a REQ-071, D-018 a D-020).
- Análisis: Framework Method presentado como opción por defecto, con otros enfoques citados.
- API nueva documentada en `docs/architecture.md`.

**Verificación de cierre:** typecheck ✔, lint ✔, test ✔ (98 pruebas), e2e ✔ (16 pruebas, escritorio y móvil), screenshots ✔ (36 capturas revisadas), `acceptance --through 2` ✔ (AC-020 a AC-028 en passing).

**Errores reales encontrados al cerrar**
- Tras importar, los campos extraídos aparecían vacíos. Causa: `after()` en `ProjectPage` no esperaba la recarga del proyecto. Ahora la espera, y AC-027 lo comprueba.
- Las e2e fallaban de forma intermitente con `ECONNREFUSED`: `tsx watch` reiniciaba el servidor al editar archivos. Ahora se usa `dev:e2e`, sin watch (D-022).

**Revisión de methodology-reviewer:** sin bloqueos. Corregido:
- atribuciones a Kallio sin respaldo: tablero, Sesiones (ahora Castillo-Montoya), y alternativas y límites de pertinencia, marcados como «criterio del proyecto, sin fuente»;
- fuentes visibles por criterio y por advertencia en la revisión; los criterios `load`, `duration` y `ethics_access` aparecen como «fuente pendiente de verificación»;
- estrategia analítica: atribución de «reflexivo» a 2021 y lista de fuentes con DOI;
- referencia de Castillo-Montoya: volumen y páginas marcados pendientes;
- formulaciones menos absolutas: resultados «Según tus respuestas…», «posible pregunta doble», causalidad «por sí solas»; el límite de causalidad ya no se añade con «Aún no lo sé»;
- en un vacío de cobertura, la revisión indica si la pregunta de investigación está pendiente de confirmar.

**Revisión de ui-verifier:** sin bloqueos. Corregido:
- palabras partidas en tablas;
- pestaña activa en subrutas;
- contador de decisiones pendientes, que no se actualizaba en revisión ni en el tablero;
- formulario de pertinencia vacío junto a un resultado (ahora se rellena con la última evaluación, y explica por qué «Evaluar» está deshabilitado);
- bitácora sin detalle en las acciones nuevas;
- identificador interno de reglas visible;
- «Original» en los cambios de tipo añadir (ahora «Motivo»);
- distintivo «Sin alertas» estirado;
- contraste de botones deshabilitados.

**Después del cierre:** con aprobación de la persona usuaria se añadieron Dempsey et al. (2016) y Hollomotz (2018) como fuentes del criterio «Ética y accesibilidad» (D-023). Ahora la biblioteca tiene 10 fuentes.

## Hito 3 · Protocolo y pilotaje — cerrado (2026-12-11)

**Hecho**
- Protocolo y contexto de las entrevistas: los 14 aspectos de REQ-080 y un registro de artefactos o tareas de elicitación, sin interpretación de conductas. Cada guardado es una versión inmutable (D-024).
- Plantillas editables de consentimiento y de manejo de datos con estructura `[completar]`. La marca de borrador para revisión institucional no se puede quitar: el servidor la antepone y la interfaz la muestra siempre (REQ-081, D-025).
- Pilotaje: registros con las observaciones de REQ-082, editables y con bitácora. Desde un registro se crea una versión `pilot_revision` de la guía; la versión pilotada queda intacta. El diff se consulta en el pilotaje y en Guía (D-026).
- `ItemsForm`: editor de preguntas compartido entre la guía y el pilotaje (D-027).
- Ayuda en tres niveles para las cuatro subpáginas, con fuentes de la biblioteca: COREQ para el contexto, SRQR para consentimiento y datos, Kallio y Castillo-Montoya para el pilotaje.
- Cartucho v0.3.0 con las capacidades `protocol.setting`, `protocol.templates`, `pilot.record` y `pilot.revise`. Migración 003.

**Verificación de cierre:** typecheck ✔, lint ✔, test ✔ (107 pruebas), e2e ✔ (18 pruebas, escritorio y móvil; repetidas 3 veces sin fallos), screenshots ✔ (42 capturas revisadas), `acceptance --through 3` ✔ (AC-030 en passing).

**Errores reales encontrados al cerrar**
- El formulario de protocolo se volvía a montar al guardar y perdía el mensaje de confirmación (su `key` dependía de la versión). Corregido; AC-030 lo comprueba.

**Revisión de ui-verifier:** sin bloqueos. Corregido:
- fecha en formato inglés en las pruebas (Playwright con `locale` es-ES y Chromium con `--lang=es-ES`);
- fila desalineada en el formulario de pilotaje;
- etiqueta obligatoria sin marcar;
- diff que mostraba también las filas sin cambios (ahora se pliegan);
- concordancia de singular y plural;
- textos en inglés: «setting» pasa a «contexto», «rapport» a «vínculo»;
- «la guía SRQR» pasa a «la lista SRQR»;
- enlace para volver a Protocolo y ética.

## Hito 4 · Sesión y datos — cerrado (2026-12-11)

**Hecho**
- Participantes solo con seudónimo. Si la entrada tiene forma de nombre completo, se pide confirmar que es un seudónimo; en el proyecto de demostración se rechaza (REQ-091, D-028).
- Historial de consentimiento y permiso de grabación de solo anexado, que puede vincularse a una versión de la plantilla de consentimiento.
- Espacio de sesión (REQ-090, D-029):
  - guía con progreso (preguntas marcadas como abordadas);
  - grabación con MediaRecorder o importación de audio;
  - marcas temporales, notas, preguntas adicionales e incidencias;
  - contexto, pausa y reanudación con cronómetro;
  - cierre con un borrador de resumen pendiente que la persona confirma.
  Sin consentimiento confirmado y permiso de grabación concedido, la interfaz deshabilita la grabación y el servidor rechaza el audio.
- Audio en `data/projects/<id>/media/`, servido con rangos para saltar a cada marca.
- Transcripciones (REQ-092 a REQ-094, D-030, D-031):
  - manual;
  - importación .txt, .md, .vtt y .srt con marcas temporales y hablantes;
  - Whisper local detectado en tiempo de ejecución (aquí no está instalado y la interfaz lo dice);
  - proveedor remoto desactivado.
  Cada corrección es una versión nueva con motivo, y una corrección sobre una versión antigua se rechaza.
- Bitácora para todas las acciones nuevas. Cartucho v0.4.0. Migración 004.

**Verificación de cierre:** typecheck ✔, lint ✔, test ✔ (133 pruebas), e2e ✔ (24 pruebas, escritorio y móvil; con micrófono falso de Chromium), screenshots ✔ (54 capturas revisadas), `acceptance --through 4` ✔ (AC-040 a AC-044 en passing).

**Errores reales encontrados al cerrar**
- La barra de estado fija de la sesión tapaba controles en móvil: ahora queda en su sitio.
- Las casillas de la guía no reflejaban el clic hasta recibir la respuesta del servidor: ahora la actualización es optimista y se resincroniza si falla.
- Enlace de sesión con nombre accesible distinto del texto visible (axe): corregido.
- e2e no arrancaba con `npm run dev` abierto (bloqueo de Vite 8): `--bypass-lock` en `dev:e2e` (D-032).

**Revisión de ui-verifier:** sin bloqueos. Corregido:
- tras cerrar, la guía queda bloqueada y el aviso aclara que solo se puede importar audio;
- el audio de la sesión se preselecciona al transcribir;
- «Guía v2» en la lista de sesiones;
- las sesiones existentes aparecen antes del formulario;
- sangría del enlace de versiones.

## Hito 5 · Análisis — cerrado (2026-12-11)

**Hecho**
- Codificación de la última versión de cada transcripción (REQ-100 a REQ-102, D-035):
  - audio sincronizado, con salto al tiempo de cada segmento;
  - selección de segmentos, aplicar un código existente o crear y aplicar;
  - quitar una aplicación sin borrarla;
  - aviso de las aplicaciones que quedaron en versiones anteriores.
- Libro de códigos con origen (humano, IA aceptada, IA modificada), fusión y retiro con rastro. Los conteos llevan siempre la nota de que no indican importancia; no hay saturación ni acuerdo entre codificadores (REQ-108, D-036).
- Sugerencias de IA (REQ-110 a REQ-113, D-033, D-034):
  - `AiProvider` con modo demo determinista por defecto y adaptador de Anthropic opcional (`AI_PROVIDER=anthropic` + `AI_API_KEY`), solo en el servidor y probado con un doble del cliente;
  - cada sugerencia es un registro inmutable con procedencia y evidencia;
  - aceptar, modificar o rechazar queda en la bitácora; nada se aplica sin esa decisión;
  - los turnos de quien entrevista no cuentan como evidencia.
- Categorías deductivas (vinculables a un ítem de la guía) e inductivas o emergentes; memos vinculados al proyecto, un código, una categoría, un participante o un segmento (REQ-103, REQ-104).
- Matriz Framework participante × categoría con resumen y enlaces a los segmentos de origen (REQ-105).
- Interpretaciones provisionales, explicaciones alternativas, casos negativos y límites con citas textuales verificadas. Incluye búsqueda de segmentos (también sin codificar) y estados provisional, revisada o descartada con motivo (REQ-106, REQ-107).
- Ayuda metodológica de codificación, matriz e interpretaciones (gale2013, braun2021, braun2022).
- Cartucho v0.5.0 con cuatro capacidades de análisis. Migraciones 005 y 006.

**Verificación de cierre:** typecheck ✔, lint ✔, test ✔ (153 pruebas), e2e ✔ (32 pruebas, escritorio y móvil), screenshots ✔ (64 capturas; revisadas las de codificación, análisis, matriz e interpretaciones), `acceptance --through 5` ✔ (AC-050 a AC-055 en passing).

**Errores reales encontrados al cerrar**
- Borrar un proyecto con sugerencias de IA fallaba porque el trigger de inmutabilidad bloqueaba el `SET NULL` en cascada. Se corrigió en la migración 006 (D-037), con prueba de regresión.
- El manifiesto del cartucho necesitaba una acción por capacidad nueva; el registro lo rechazó y se corrigió.

**Revisión de methodology-reviewer:** sin bloqueos. Corregido:
- justificaciones del modo demo que afirmaban más de lo que comprueba la coincidencia de palabras, y palabras clave ambiguas («robo», «pago», «segura», «mi hija»);
- turnos de quien entrevista usados como evidencia;
- lenguaje de categorías que «emergen» junto a Braun y Clarke;
- atribución de «reflexivo» a 2006;
- una fuente listada sin contenido atribuido;
- frases propias pegadas a frases de Gale;
- «codificación abierta» en el prompt;
- la etiqueta «Preocupación por la seguridad», que pasó a ser «Menciones de seguridad, fraude y contraseñas»;
- prohibición explícita de afirmar validez o rigor en el prompt.

**Revisión de ui-verifier:** corregido:
- los mensajes de resultado aparecen junto al área que los produce (barra de códigos, segmentos, memo, panel de IA), con confirmación tras aceptar, modificar o rechazar;
- aviso al quitar un código de un segmento;
- áreas táctiles de 44 px para las casillas y el botón ×;
- explicaciones para los botones deshabilitados;
- el formulario de la matriz recibe el foco y la confirmación sale en la celda;
- el estado de una interpretación se cambia con un botón, junto al motivo, y su etiqueta nombra la entrada;
- otras correcciones menores: insignias sin cortes, «Acciones:» vacío en móvil, nota de conteos única, espaciado del formulario de memos y «Humano» accesible en los chips.

## Hito 6 · Informe y exportación — cerrado (2026-12-11)

**Hecho**
- Informe versionado (REQ-120, REQ-121, D-038):
  - cada generación es una instantánea inmutable (trigger `reports_immutable`, migración 007);
  - contiene el contexto, las preguntas, el método, el libro de códigos (sin conteos), las categorías, la matriz y las interpretaciones con sus alternativas, casos negativos y límites;
  - cada cita enlaza a su segmento con seudónimo, marca temporal y versión de la transcripción;
  - incluye las decisiones metodológicas de la bitácora, las sugerencias de IA con su estado y las referencias;
  - se ve en la aplicación (índice, enlaces a la evidencia, versiones anteriores) y se descarga en Markdown y en HTML autónomo.
- Lista de apoyo COREQ (32 ítems) y SRQR (21 ítems) (REQ-122, D-041):
  - cada ítem tiene un estado y dónde se informa;
  - no hay cumplimiento automático; los recuentos son un registro de revisión, no una calificación;
  - la redacción de los ítems queda pendiente de verificación contra los originales.
- Exportación abierta (REQ-123, REQ-124, D-039, D-040, `docs/export-format.md`):
  - un JSON reimportable con todas las tablas, la bitácora y el audio en base64;
  - la bitácora en CSV y en JSON;
  - cuatro tablas CSV (códigos, matriz, interpretaciones, segmentos) con BOM y protección contra fórmulas.
- Importación desde el tablero. Crea un proyecto nuevo con identificadores nuevos y valida:
  - la versión del esquema;
  - las columnas;
  - las claves foráneas;
  - las rutas de los archivos.
- Bitácora: detalle de las acciones nuevas y paginación (25 eventos más recientes y botón para ver todos).
- Cartucho v0.6.0 con las capacidades `report.generate`, `report.checklist` y `project.export`.

**Verificación de cierre:**
- typecheck ✔ y lint ✔;
- test ✔: 160 pruebas, 7 de ellas de integración de informe y exportación;
- e2e ✔: 36 pruebas, en escritorio y móvil;
- screenshots ✔: 68 capturas; se revisaron las de informe, lista, tablero e importación;
- `acceptance --through 6` ✔: 30 en passing, con AC-060 y AC-061 entre ellas, y 4 pendientes del hito 7.

**Revisión de methodology-reviewer:** sin bloqueos. Se corrigieron:
- el texto sobre el método y la IA;
- las interpretaciones, presentadas como lecturas provisionales y no como hallazgos;
- el estado «Reformulada»;
- la traducción de los estados en las decisiones;
- la redacción de COREQ 17, 22 y 26 y de SRQR 15;
- el prefijo S en SRQR;
- la sección de referencias;
- el aviso de que el informe no evalúa la calidad;
- la nota sobre audio y transcripciones en la exportación;
- el seudónimo «sin vincular» en la matriz.

**Revisión de ui-verifier:** sin bloqueos. Se corrigieron:
- el foco estable al guardar un ítem de la lista, con mensaje de estado;
- los dominios plegables con su progreso;
- la etiqueta visible «Dónde lo informas»;
- los errores en `role=alert`;
- el índice del informe;
- el encabezado de versiones, que solo aparece cuando hay más de una;
- la paginación de la bitácora;
- las áreas táctiles de 44 px.

**Problema de entorno al cerrar:** dos ejecuciones de `acceptance` fallaron porque el servidor de e2e dejó de responder a mitad de la ejecución. En una, las pruebas duraron unos 25 minutos con un límite de 30 s, lo que apunta a que el equipo se suspendió. Las ejecuciones siguientes pasaron completas.

## Hito 7 · Verificación final — cerrado (2026-12-12)

**Hecho**
- Proyecto de demostración (REQ-140 a REQ-142, D-042):
  - `npm run seed:demo` construye por la API «Servicios digitales en la vida adulta (demostración)»;
  - es idempotente, y `--reset` solo reemplaza ese proyecto;
  - siempre usa la IA de demostración, sin salir del equipo.
- Contenido del proyecto:
  - cinco participantes ficticios; P04 sin grabación, con notas reconstruidas;
  - una guía importada y revisada con cambios aceptados, editados y rechazados, más una versión tras el pilotaje;
  - un audio WAV de prueba sin voz humana, sincronizado con la transcripción de P01;
  - una corrección versionada;
  - sugerencias de IA aceptada, modificada, rechazada y dos sin decidir;
  - categorías deductivas y emergentes, entre ellas la distancia entre autodescripción y lo que se relata;
  - matriz, memos, interpretaciones (una reformulada y una descartada), explicación alternativa, caso negativo, límites, lista COREQ/SRQR anotada e informe.
- AC-070 (REQ-002, D-043): detector de afirmaciones prohibidas, con una heurística de negación por cláusula. Recorre `src/`, `demo/`, el README y todas las exportaciones del proyecto de demostración.
- AC-071: prueba de integración del contenido, de la idempotencia y de `--reset`. `scripts.test.ts` siembra ahora en una carpeta temporal y nunca toca `data/`.
- AC-072 y AC-073 (REQ-045, D-044):
  - el flujo principal está en `e2e/flows/main-flow.ts` y lo comparten e2e y las capturas;
  - en e2e se comprueban axe y el desbordamiento horizontal en cada pantalla, en escritorio y móvil, y también en las pantallas del proyecto de demostración, que siembra un `globalSetup`;
  - hay una prueba de navegación con teclado;
  - `artifacts/axe/` guarda 72 informes, sin violaciones de ninguna severidad.
- Accesibilidad (D-045), corregido:
  - el enlace «Saltar al contenido» cambiaba la ruta del router;
  - el aviso de prototipo estaba fuera de toda región;
  - los botones de versión de una transcripción tenían un nombre accesible distinto del texto visible (serious).
- Inestabilidad de e2e resuelta (D-046):
  - la causa era Vite, que cae con un cierre nativo (0xC0000409) incluso en modo preview, y `concurrently -k` arrastraba a la API;
  - ahora e2e compila el cliente y lo sirve Fastify (`CLIENT_DIR`), sin Vite en ejecución.
- README reescrito con inicio rápido, proyecto de demostración, exportación y límites.

**Verificación de cierre:**
- typecheck ✔ y lint ✔;
- test ✔: 166 pruebas;
- e2e ✔: 42 pruebas;
- screenshots ✔: incluyen las del proyecto de demostración (`14-*`); revisadas;
- `acceptance --through 7` ✔: 34 de 34 en passing.

**Revisión de methodology-reviewer:** sin bloqueos. Se corrigieron:
- P01 ya no figura como «poco hábil»;
- desaparece la «modestia», que suponía un juicio sobre la habilidad;
- el caso negativo y la interpretación de ayuda se formulan sin «patrón» ni «sobre todo»;
- ya no se infiere el género de P03;
- P04 aparece como notas reconstruidas, no como citas literales;
- el motivo del rechazo de «Rutinas de uso» se reescribió;
- «Temor al fraude expresado» y «Dice que le da miedo» sustituyen a las formulaciones que afirmaban un estado emocional;
- la nota de sesión ya no habla de la voz;
- «Barreras de conexión o del sistema»;
- SRQR-21 queda como «Informado»;
- el planteamiento se marca como ficticio;
- la etiqueta de quien entrevista está unificada;
- el README menciona la suficiencia de datos;
- se reforzaron la heurística, los patrones y el alcance de AC-070.

**Revisión de ui-verifier:** sin bloqueos. Se corrigieron:
- los textos obsoletos de los puntos de entrada «Ya tengo entrevistas» y «Voy directo al análisis»;
- falta de axe en las pantallas de demostración;
- la codificación en móvil, ahora compacta;
- el interlineado de las citas con enlaces de tiempo;
- el tipo de categoría en la matriz apilada;
- el área de los botones de tiempo;
- márgenes en «Por revisar» y en la línea de estado.

## Publicación en GitHub y trabajo en equipo (2026-12-12)

**Hecho**
- Repositorio público `mreyesg/orquestador-cualitativo` con remoto `origin`; se integró el commit inicial de GitHub (LICENSE MIT).
- `CONTRIBUTING.md`: @mreyesg mantiene el repositorio; las personas colaboradoras observan, abren issues, comentan pull requests y proponen código desde un fork.
- CI (`.github/workflows/ci.yml`, job `verificar`): typecheck, lint, pruebas y e2e en Ubuntu en cada pull request y push a `main`.
- Plantillas de pull request e issues (Error, Propuesta); etiquetas `error`, `propuesta`, `pregunta`; `CODEOWNERS` pide revisión a @mreyesg.
- Protección de `main`: pull request obligatorio sin aprobaciones requeridas, check `verificar` obligatorio, conversaciones resueltas, sin push forzado ni borrado. El administrador puede saltarla (`enforce_admins: false`).
- Repositorio: solo *squash and merge*; la rama se borra al fusionar.
- `CLAUDE.md`: sección «Trabajo en equipo» (trabajar en ramas, numeración compartida, sin rebase).

**Pendiente**
- Invitar a las tres personas colaboradoras con permiso **Triage** (`gh api -X PUT repos/mreyesg/orquestador-cualitativo/collaborators/USUARIO -f permission=triage`). Falta conocer sus usuarios de GitHub.
- Borrar la carpeta `kit/orquestador-cualitativo/` (clon accidental, sin seguimiento en git) cuando el proceso que tiene abierta su `data/app.sqlite` se haya cerrado.
- `.claude/settings.json` local sin `git push` en la lista de denegados: cambio deliberado de la persona usuaria, solo local; no se sube.

## Siguiente paso exacto
Los siete hitos de la especificación están cerrados. A partir de ahora todo cambio va en una rama y entra en `main` por pull request con la CI en verde. Primero, invitar a las personas colaboradoras (ver arriba). Después, opciones a decidir por la persona usuaria:
- probar el adaptador de Anthropic con una clave real (requiere autorización);
- instalar Whisper local;
- verificar la redacción de COREQ y SRQR contra los artículos;
- atender los pendientes menores de abajo.

## Problemas abiertos
- Pendientes menores de ui-verifier (hito 7):
  - los selectores de archivo nativos muestran el texto en el idioma del navegador («Choose File» en Chromium headless);
  - la matriz de la guía en móvil muestra valores vacíos sin «Sin definir».
- Hito 6: la redacción y la numeración de los ítems COREQ y SRQR están pendientes de verificación contra los artículos originales (D-041). La importación carga todo en memoria (límite de 200 MB).
- Audio sintético: es un archivo de prueba sin voz (D-042). Un TTS local (espeak-ng o Piper) requiere instalarlo con autorización.
- Decisiones pendientes de la persona usuaria: transcripción local con faster-whisper, idioma adicional. El adaptador de Anthropic está listo, pero no se ha probado con una clave real; hacerlo requiere su autorización (D-033).
- Pendientes menores del hito 5:
  - la pista «Escribe al menos 3 caracteres» sigue visible justo después de guardar una entrada;
  - `isInterviewerSpeaker` reconoce etiquetas habituales; otras etiquetas de quien entrevista no se detectan;
  - las aplicaciones de versiones anteriores no se pueden trasladar a la versión nueva.
- Pendientes menores de las revisiones del hito 2:
  - el detector de preguntas cerradas marca también las de cierre («¿Hay algo más…?») y las preguntas con sondeo como dobles: `detectRisks` no recibe el tipo de pregunta;
  - la importación no avisa de preguntas de investigación casi duplicadas;
  - minutos estimados vacíos en el editor frente a 6 en la matriz;
  - panel de ayuda al final de páginas largas en móvil;
  - «Guardar título» deshabilitado sin explicación;
  - celdas vacías en la matriz móvil;
- Fallo nativo de Vite 8 en Windows (0xC0000409): ya no afecta a e2e ni a las capturas (D-046). `npm run dev` sigue usando Vite; si se cae, basta con reiniciarlo.
- Pendientes menores de ui-verifier (hito 3):
  - los selectores de estado del expediente no tienen etiqueta visible;
  - los textareas de protocolo no quedan a la misma altura en escritorio;
  - el rótulo «#: 1» en la matriz móvil.
- Pendientes menores de ui-verifier (hito 4):
  - botones deshabilitados sin pista hasta escribir texto (añadir nota, guardar transcripción…);
  - el bloque «Expediente» alarga la página de Sesiones en móvil;
  - no se puede vincular un audio a una transcripción ya creada;
  - en las capturas el reloj marca 00:00 porque la secuencia dura menos de un segundo (AC-041 comprueba que avanza).
- Whisper local: la ruta real (faster-whisper o whisper.cpp) no se ha ejecutado en este equipo; instalarlo requiere decisión de la persona usuaria (D-031).
