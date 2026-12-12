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

## Sugerencias de IA

Por defecto (`AI_PROVIDER=demo`) las sugerencias de códigos salen de respuestas fijas guardadas en `demo/fixtures/ai/`. Para usar la API de Anthropic, crea `.env` con `AI_PROVIDER=anthropic` y `AI_API_KEY=...` (opcional `AI_MODEL`, por defecto `claude-opus-5-5`). En ese modo se envía el texto de los segmentos de la transcripción, nunca el audio, y la interfaz lo avisa. `AI_PROVIDER=off` las desactiva. Cada sugerencia es una propuesta que la persona acepta, modifica o rechaza; ninguna cambia datos sin esa decisión. Ver `.env.example`.

Desde **Informe y bitácora** puedes exportar el proyecto completo en JSON (reimportable desde el tablero), la bitácora en CSV y JSON, tablas en CSV y el informe en Markdown o HTML. El formato está en `docs/export-format.md`.

Más detalle en `docs/architecture.md`. El estado del desarrollo está en `docs/progress.md`.
