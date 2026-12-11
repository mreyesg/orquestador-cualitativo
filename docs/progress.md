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

## Siguiente paso exacto
Hito 4 · Sesión y datos (participantes, consentimiento, grabación o importación, marcas y notas, transcripción manual, importación VTT/SRT, adaptador local si es viable; REQ-090 a REQ-094). Empezar por leer la sección 9 de `docs/spec.md` y los AC del hito 4.

## Problemas abiertos
- Audio sintético: falta un TTS local (ver D-008).
- Decisiones pendientes de la persona usuaria: proveedor real de IA, transcripción local con faster-whisper, idioma adicional.
- Sin informe axe en archivo (`artifacts/axe/`): pendiente desde el hito 1.
- Pendientes menores de las revisiones del hito 2:
  - el detector de preguntas cerradas marca también las de cierre («¿Hay algo más…?») y las preguntas con sondeo como dobles: `detectRisks` no recibe el tipo de pregunta;
  - la importación no avisa de preguntas de investigación casi duplicadas;
  - minutos estimados vacíos en el editor frente a 6 en la matriz;
  - panel de ayuda al final de páginas largas en móvil;
  - «Guardar título» deshabilitado sin explicación;
  - celdas vacías en la matriz móvil;
- Fallo nativo intermitente de Vite 8 en Windows (código 0xC0000409) durante `npm run screenshots`: tres veces en la primera ejecución con las páginas nuevas del hito 3, y ninguna en las 7 ejecuciones siguientes. El servidor de la app no registró errores. Si se repite, valorar `vite build` + `vite preview` para e2e.
- Pendientes menores de ui-verifier (hito 3):
  - los selectores de estado del expediente no tienen etiqueta visible;
  - los textareas de protocolo no quedan a la misma altura en escritorio;
  - el rótulo «#: 1» en la matriz móvil.
