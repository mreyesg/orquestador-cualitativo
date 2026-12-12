# CLAUDE.md · Orquestador modular de investigación cualitativa

Este archivo contiene las reglas permanentes del proyecto. La especificación completa está en `docs/spec.md`; léela por secciones cuando el hito lo requiera, no completa en cada turno.

## Qué es este proyecto

Prototipo local, de un solo usuario, de una aplicación modular para apoyar investigación cualitativa. Núcleo estable + registro de cartuchos. Solo un cartucho funcional: `semi_structured_interview` (entrevistas semiestructuradas conducidas por una persona investigadora). No apto para datos reales ni producción.

Principio de experiencia: *Entra donde estás, recibe solo el apoyo que necesitas y conserva la conexión entre cada interpretación, su evidencia y las decisiones que la hicieron posible.*

## Stack (salvo que el repositorio ya tenga otro)

- Node 20+ y TypeScript estricto. Un solo paquete (monolito modular), sin monorepo.
- Frontend: Vite + React. Backend: Fastify en el mismo proceso de desarrollo.
- Persistencia: SQLite (`better-sqlite3`, con Drizzle o SQL plano). Archivos en `data/projects/<projectId>/`.
- Contratos y validación: Zod, compartidos entre cliente y servidor.
- Pruebas: Vitest (unidad e integración), Playwright (e2e, capturas, `@axe-core/playwright`).
- DOCX: `mammoth` detrás de un adaptador.
- Python solo para el adaptador opcional de transcripción local.
- Si una dependencia nativa falla al compilar, documenta la alternativa en `docs/decisions.md` y continúa.

## Comandos (mantenlos funcionando)

```
npm run dev          # servidor + cliente
npm run typecheck
npm run lint
npm test             # Vitest
npm run e2e          # Playwright, escritorio y móvil
npm run screenshots  # capturas 1280x800 y 390x844 en artifacts/screenshots/
npm run acceptance   # ejecuta y verifica tests/acceptance.json
npm run seed:demo    # carga el proyecto sintético
```

Un hito solo está cerrado cuando `npm run typecheck && npm run lint && npm test && npm run e2e` pasan.

## Convenciones

- Interfaz en español. Identificadores de código, nombres de archivo y esquemas en inglés.
- Textos de interfaz en `src/i18n/es.ts`, no dispersos en componentes.
- Cada requisito de `docs/spec.md` tiene un ID (`REQ-xxx`). Cita el ID en el nombre o descripción de la prueba que lo verifica y en `tests/acceptance.json`.
- Estados de campo del expediente: `unknown | not_applicable | pending | confirmed`. Nunca exijas completar todos los campos.
- Toda salida de IA es un objeto `AiSuggestion` con procedencia y estado (`suggested | accepted | modified | rejected`). Ninguna sugerencia cambia datos sin una acción humana registrada.
- Toda acción relevante produce una entrada en la bitácora (`AuditEvent`).
- Nunca sobrescribas: guías, transcripciones corregidas y borradores importados se versionan.

## Límites que no se negocian

- La aplicación nunca formula preguntas a participantes sin una acción humana explícita. No hay entrevistas autónomas.
- No afirmes que la aplicación valida instrumentos, garantiza rigor, determina saturación o concede aprobación ética.
- No infieras competencia, diagnósticos, estados mentales ni atributos sensibles a partir de voz o conducta.
- No presentes conteos como prueba de importancia.
- Solo datos sintéticos. Nunca nombres reales en el proyecto de demostración.
- No envíes audio ni datos a servicios externos por defecto. Claves solo en el servidor, vía variables de entorno.
- No muestres botones vacíos ni funciones falsas para cartuchos futuros.
- No construyas un competidor de NVivo, MAXQDA o ATLAS.ti.
- Citas metodológicas: solo las de `docs/methodology-sources.md`. Resume con tus palabras; no copies pasajes de los artículos. Si no puedes verificar un dato de una fuente, márcalo `pendiente de verificación`; no lo inventes.

## Forma de trabajo

- Un hito por sesión. Al empezar: lee `docs/progress.md` y la sección del hito en `docs/spec.md`. Propón un plan breve antes de editar.
- Rebanadas verticales: cada cambio debe dejar algo usable de punta a punta.
- Al cerrar cada hito: ejecuta las cuatro verificaciones, ejecuta `npm run screenshots` y examina las imágenes con la herramienta Read (desbordamientos, controles cortados, pantallas vacías), actualiza `docs/progress.md`, `docs/decisions.md` y `tests/acceptance.json`, y crea un commit local descriptivo.
- Si el contexto se acerca a compactarse, actualiza primero `docs/progress.md` con: hecho, en curso, siguiente paso exacto, problemas abiertos.
- Subagentes: usa `methodology-reviewer` al cerrar los hitos 2, 5 y 6, y `ui-verifier` al cerrar cada hito con interfaz. No delegues tareas triviales.
- No reduzcas requisitos ni borres o debilites pruebas para obtener verde. Si un requisito es inviable en el entorno, deja la prueba como `skip` con motivo y regístralo en `docs/decisions.md`.
- Si un enfoque falla, investiga y prueba otro antes de detenerte.

## Trabajo en equipo

El repositorio es compartido (ver `CONTRIBUTING.md`). `main` está protegida y todo entra por pull request.

- Antes de editar, comprueba la rama con `git status`. Si estás en `main`, crea una rama (`feat/`, `fix/`, `docs/`, `test/`, `refactor/`, `chore/`) y trabaja en ella.
- Al cerrar un trabajo: las cuatro verificaciones, capturas si cambia la interfaz, y commit en la rama. No hagas push ni abras el pull request sin que la persona usuaria lo pida.
- Numeración compartida (`D-xxx`, `REQ-xxx`, `AC-xxx`, migraciones): usa el siguiente número libre en `main` actualizada; si choca al integrar, renumera lo tuyo.
- Para integrar `main` en tu rama usa `git merge main`, nunca rebase ni push forzado.

## Requiere autorización del usuario

`git push`, despliegues, borrar datos fuera de `data/demo`, reescribir historial, instalar software del sistema con privilegios, usar credenciales reales de IA, descargar modelos grandes (más de 500 MB).

Si encuentras cambios ajenos en el repositorio, trabaja con ellos; no los reviertas.
