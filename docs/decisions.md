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
`npm run dev` usa `concurrently` (Fastify en 3001, Vite en 5173 con proxy `/api`). Playwright arranca su propia instancia en 3101/5273 con `DATA_DIR=data/test-e2e`, para no tocar los datos de desarrollo.

## D-006 · Alcance de la prueba AC-001
La prueba Vitest de AC-001 comprueba que los ocho scripts existen y ejecuta `typecheck`, `lint` y `seed:demo`. No ejecuta `e2e`, `screenshots` ni `acceptance` desde Vitest porque `acceptance` invoca a Vitest (sería circular) y e2e levanta servidores. El código de salida 0 de esos tres scripts se verifica en la verificación de cierre de cada hito (registrada en `docs/progress.md`).

## D-007 · Convención de `npm run acceptance`
El campo `test` de cada AC es una ruta (`tests/...` → Vitest, `e2e/...` → Playwright). Solo cuentan las pruebas cuyo nombre completo contiene el id del AC; si no hay ninguna, el AC queda `failing`. En Playwright, el AC pasa solo si pasa en todos los proyectos (desktop y mobile). `--through N` falla si queda algún AC de los hitos 0..N sin `passing` o `skipped`.

## D-008 · Entorno detectado
Python 3.14.4 y ffmpeg 8.1 disponibles. `espeak-ng` no está instalado: el audio sintético de REQ-140 se resolverá en el hito 7 (Piper, instalación de espeak-ng con autorización, o archivo de prueba sin voz humana documentado). Hay acceso a la red para npm.
