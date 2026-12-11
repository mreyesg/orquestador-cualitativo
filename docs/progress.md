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

## Siguiente paso exacto
Hito 1 · Núcleo modular (REQ-020 a 022, 030 a 032, 043, 044, 130 a 135; AC-010 a AC-015). Empezar con el contrato `Cartridge` en Zod y el registro, después CRUD de proyecto con bitácora y el tablero.

## Problemas abiertos
- Fuentes metodológicas `pendiente de verificación` (se verifican en el hito 2).
- Audio sintético: falta un TTS local (ver D-008).
- Decisiones pendientes de la persona usuaria: proveedor real de IA, transcripción local con faster-whisper, idioma adicional.
