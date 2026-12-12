# Orquestador cualitativo (prototipo)

Prototipo local, de un solo usuario, para apoyar investigación cualitativa con entrevistas semiestructuradas conducidas por una persona investigadora. **No está autorizado para datos reales: usa solo datos sintéticos.**

*Entra donde estás, recibe solo el apoyo que necesitas y conserva la conexión entre cada interpretación, su evidencia y las decisiones que la hicieron posible.*

## Qué puedes hacer

1. **Diseño:** expediente del estudio con campos que puedes dejar sin resolver; preguntas y objetivos; evaluación de pertinencia de la entrevista.
2. **Guía:** crearla desde cero o importar un borrador (`.md`, `.txt`, `.docx`); revisar cada cambio propuesto (aceptar, editar o rechazar) y ver la matriz de alineación. Cada versión se conserva.
3. **Protocolo:** setting, artefactos de elicitación, borradores de consentimiento y de gestión de datos, y pilotaje que puede generar una versión nueva de la guía.
4. **Sesiones y datos:** participantes con seudónimo y registro de consentimiento; sesión con grabación (solo con permiso), marcas y notas; transcripciones importadas (`.vtt`, `.srt`, `.txt`, `.md`) o manuales, con correcciones versionadas.
5. **Análisis:** codificación sobre el audio sincronizado, sugerencias de IA que solo cambian algo si las aceptas o modificas, categorías deductivas y emergentes, memos, matriz Framework e interpretaciones con citas textuales, explicaciones alternativas, casos negativos y límites.
6. **Informe:** borrador versionado con cada cita enlazada a su segmento, lista de apoyo COREQ/SRQR, bitácora de decisiones y exportaciones abiertas.

## Inicio rápido

Requisitos: Node 20 o superior.

```
npm install
npm run seed:demo    # crea el proyecto de demostración en data/
npm run dev          # abre http://127.0.0.1:5173
```

Para las pruebas e2e y las capturas instala también Chromium: `npx playwright install chromium`.

## Proyecto de demostración

`npm run seed:demo` crea «Servicios digitales en la vida adulta (demostración)». Todo es inventado; los textos están en `demo/project/`. Incluye:

- cinco participantes ficticios (P01 a P05) con consentimiento registrado; P04 no dio permiso de grabación y su transcripción viene de notas;
- una guía importada y revisada con cambios aceptados, editados y rechazados, y una versión nueva tras el pilotaje;
- un audio de prueba **sin voz humana** para P01 (tonos durante cada turno, sincronizados con su transcripción), porque no hay un sintetizador de voz local instalado (D-042);
- una transcripción corregida, con la versión anterior conservada;
- sugerencias de IA aceptada, modificada, rechazada y dos sin decidir;
- categorías deductivas (vinculadas a la guía) y emergentes, entre ellas la distancia entre cómo se describen las personas y lo que relatan hacer;
- una matriz Framework, memos, interpretaciones (una reformulada y una descartada), una explicación alternativa, un caso negativo (P05) y límites;
- un informe con la evidencia enlazada y algunos ítems de la lista COREQ/SRQR anotados.

Si el proyecto ya existe, el comando no cambia nada. `npm run seed:demo -- --reset` borra ese proyecto (y solo ese) y lo vuelve a crear. Las sugerencias del seed salen siempre del proveedor de demostración, aunque haya una clave de IA configurada.

## Comandos

```
npm run dev          # servidor (127.0.0.1:3001) + cliente (http://127.0.0.1:5173)
npm run typecheck
npm run lint
npm test             # Vitest: unidad e integración
npm run e2e          # Playwright, escritorio (1280x800) y móvil (390x844), con axe
npm run screenshots  # capturas en artifacts/screenshots/
npm run acceptance   # ejecuta y actualiza tests/acceptance.json
npm run seed:demo    # proyecto sintético de demostración
```

`npm run e2e` incluye el flujo principal completo, de crear un proyecto a generar el informe. En cada pantalla comprueba que no haya violaciones axe graves ni desbordamiento horizontal; el detalle de axe queda en `artifacts/axe/`. Las pruebas usan sus propios puertos y una carpeta de datos temporal: no tocan `data/`.

## Dónde se guardan los datos

- Base de datos SQLite: `data/app.sqlite` (cambia la carpeta con `DATA_DIR`).
- Archivos de cada proyecto: `data/projects/<projectId>/`. El audio de las sesiones va en `media/` dentro de esa carpeta.
- Transcripciones y sus versiones: en la base SQLite.
- Nada se envía a servicios externos por defecto. El servidor escucha solo en `127.0.0.1`.

## Sugerencias de IA

Por defecto (`AI_PROVIDER=demo`) las sugerencias de códigos salen de respuestas fijas guardadas en `demo/fixtures/ai/`. Para usar la API de Anthropic, crea `.env` con `AI_PROVIDER=anthropic` y `AI_API_KEY=...` (opcional `AI_MODEL`, por defecto `claude-opus-5-5`). En ese modo se envía el texto de los segmentos de la transcripción, nunca el audio, y la interfaz lo avisa. `AI_PROVIDER=off` las desactiva. Cada sugerencia es una propuesta que la persona acepta, modifica o rechaza; ninguna cambia datos sin esa decisión. Ver `.env.example`.

## Exportar e importar

Desde **Informe y bitácora** puedes exportar:

- el proyecto completo en JSON, con el audio, que se puede volver a importar desde el tablero;
- la bitácora en CSV y en JSON;
- el libro de códigos, la matriz, las interpretaciones y los segmentos en CSV;
- el informe en Markdown o en HTML.

El formato está en `docs/export-format.md`.

## Límites

Lo que la aplicación **no** hace, a propósito:

- No formula preguntas a participantes ni conduce entrevistas: todo lo hace la persona investigadora.
- No valida instrumentos, no garantiza rigor, no determina la saturación ni si los datos son suficientes, y no concede ni sustituye la aprobación ética. La lista COREQ/SRQR solo registra dónde informas cada ítem; no declara cumplimiento.
- Los conteos de códigos describen cuántas veces se aplicó un código; no indican importancia.
- No infiere competencia, diagnósticos, estados mentales ni atributos sensibles a partir de la voz o la conducta.
- Solo hay un tipo de estudio (entrevistas semiestructuradas); no hay menús ni botones para otros.

Límites conocidos del prototipo:

- Un solo usuario, sin cuentas ni cifrado de la base de datos; no apto para datos reales.
- El audio de demostración no tiene voz. La transcripción local con Whisper está preparada, pero no se ha ejecutado en este equipo y requiere instalarla aparte.
- El adaptador de Anthropic se probó con un doble del cliente, nunca con una clave real.
- La redacción de los ítems COREQ y SRQR está resumida en español y pendiente de verificación contra los artículos originales.
- La importación de proyectos carga el archivo en memoria (hasta 200 MB).
- No hay cálculo de acuerdo entre codificadores, y los códigos aplicados en versiones anteriores de una transcripción no se trasladan a la versión nueva.

## Documentación

- `CONTRIBUTING.md`: cómo colaborar (ramas, pull requests, revisión y reglas del proyecto).
- `docs/spec.md`: especificación y requisitos (`REQ-xxx`).
- `docs/architecture.md`: arquitectura y API.
- `docs/decisions.md`: decisiones de diseño.
- `docs/methodology-sources.md`: fuentes metodológicas citadas en la aplicación.
- `docs/progress.md`: estado del desarrollo.
