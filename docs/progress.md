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

## Siguiente paso exacto
Hito 2 · Diseño de entrevista (REQ-010 a 013, 040 a 042, 050 a 071; AC-020 a AC-028). Empezar por:
1. Verificar los DOI y completar los resúmenes de `library.v1.json` (REQ-010).
2. La evaluación de pertinencia con reglas deterministas (REQ-050, REQ-051).

Al cerrar, usar `methodology-reviewer` y `ui-verifier`.

## Problemas abiertos
- Fuentes metodológicas `pendiente de verificación` (hito 2).
- Audio sintético: falta un TTS local (ver D-008).
- Decisiones pendientes de la persona usuaria: proveedor real de IA, transcripción local con faster-whisper, idioma adicional.
- `npm run screenshots` falló una vez en el proyecto móvil (justo después de la corrección del formulario) y no se reprodujo en 15 ejecuciones posteriores. No se añadieron reintentos. Si vuelve a ocurrir, revisar la traza en `test-results/`.
- Sin informe axe en archivo: ui-verifier lo pidió. Valorar en el hito 2 escribir los resultados axe en `artifacts/axe/`.
