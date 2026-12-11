# Orquestador cualitativo (prototipo)

Prototipo local, de un solo usuario, para apoyar investigación cualitativa con entrevistas semiestructuradas. **No está autorizado para datos reales: usa solo datos sintéticos.**

## Requisitos e instalación

- Node 20 o superior.
- `npm install`
- `npx playwright install chromium` (solo para pruebas e2e y capturas)

## Uso

```
npm run dev          # servidor (127.0.0.1:3001) + cliente (http://127.0.0.1:5173)
npm run typecheck
npm run lint
npm test             # Vitest
npm run e2e          # Playwright, escritorio y móvil
npm run screenshots  # capturas en artifacts/screenshots/
npm run acceptance   # ejecuta y actualiza tests/acceptance.json
npm run seed:demo    # proyecto sintético (contenido en el hito 7)
```

## Dónde se guardan los datos

- Base de datos SQLite: `data/app.sqlite` (cambia la carpeta con `DATA_DIR`).
- Archivos de cada proyecto: `data/projects/<projectId>/`. El audio de las sesiones va en `data/projects/<projectId>/media/`.
- Transcripciones y sus versiones: en la base SQLite.
- Nada se envía a servicios externos por defecto. El servidor escucha solo en `127.0.0.1`.

Más detalle en `docs/architecture.md`. El estado del desarrollo está en `docs/progress.md`.
