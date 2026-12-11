# Cómo usar este paquete con Claude Code

## 1. Preparación (una vez)

1. Crea una carpeta vacía para el proyecto y copia dentro todo el contenido de este paquete, incluida la carpeta oculta `.claude/`.
2. `git init` (opcional, pero recomendado: Claude Code hará un commit por hito).
3. Abre Claude Code en esa carpeta. Lee `CLAUDE.md` automáticamente en cada sesión.
4. Revisa `docs/methodology-sources.md` y `.claude/settings.json` por si quieres ajustar algo.

Estructura:

```
CLAUDE.md                          reglas permanentes (se cargan siempre)
docs/spec.md                       especificación con requisitos REQ-xxx
docs/methodology-sources.md        biblioteca de fuentes, con estado de verificación
tests/acceptance.json              criterios de aceptación AC-xxx vinculados a REQ-xxx
.claude/settings.json              permisos: permite npm y git local, bloquea push y borrados
.claude/agents/methodology-reviewer.md
.claude/agents/ui-verifier.md
COMO_USAR.md                       este archivo
```

## 2. Ritmo de trabajo

- **Una sesión por hito.** Al terminar un hito, usa `/clear` antes de empezar el siguiente. La continuidad vive en `docs/progress.md`, no en la conversación.
- **Modo plan al inicio de cada hito** (Shift+Tab hasta "plan mode"). Revisa el plan, corrígelo y luego aprueba.
- Si una sesión se interrumpe, usa el prompt de "Reanudar" de abajo.
- Al cerrar cada hito, abre la aplicación tú mismo (`npm run dev`) y pruébala unos minutos. Es la mejor revisión metodológica posible.

## 3. Prompts de arranque

Copia el prompt del hito correspondiente.

### Hito 0 · Descubrimiento

```
Hito 0. Lee CLAUDE.md y docs/spec.md (secciones 1, 2, 4, 5 y 15).
Inspecciona el entorno: pwd, versiones de node, npm, python, git, ffmpeg, espeak-ng, y si hay acceso a la red para npm.
Confirma el stack de CLAUDE.md o propón un cambio justificado.
Crea docs/product-brief.md, docs/architecture.md, docs/methodology.md, docs/decisions.md y docs/progress.md.
Inicializa el proyecto con todos los scripts npm de CLAUDE.md funcionando (aunque las pruebas estén vacías), Playwright con proyectos "desktop" (1280x800) y "mobile" (390x844), el script de capturas y el script acceptance que lee tests/acceptance.json.
Define el esquema inicial de la base de datos para las entidades de la sección 5.
Cierra con las verificaciones y un commit. Empieza en modo plan.
```

### Hitos 1 a 7

```
Hito N. Lee docs/progress.md y, en docs/spec.md, la fila del hito N en la sección 15 y las secciones de los requisitos que lista.
Lee las entradas de tests/acceptance.json con milestone N.
Propón un plan de rebanadas verticales. Al aprobarlo, implementa, escribe las pruebas que verifican cada AC del hito y anota la ruta de cada prueba en su entrada.
Al cerrar: verificaciones completas, npm run acceptance, npm run screenshots y revisión de las imágenes, subagente ui-verifier (y methodology-reviewer en los hitos 2, 5 y 6), corrige lo que reporten, actualiza progress, decisions y acceptance, y haz commit.
```

Cambia "N" por el número. Para el hito 7, añade: "Completa el README con instalación, configuración, demostración paso a paso y lista honesta de limitaciones y próximos cartuchos posibles. Termina con el informe final de la sección 'Al finalizar'."

### Reanudar tras una interrupción

```
Lee docs/progress.md y git log -5. Resume en tres líneas dónde quedamos y continúa con el siguiente paso registrado.
```

### Al finalizar (pídelo al terminar el hito 7)

```
Informa de forma concisa: qué se construyó, cómo ejecutarlo, qué pruebas se realizaron y su estado, limitaciones conocidas, y decisiones que requieren mi participación para la siguiente fase.
```

## 4. Decisiones que conviene tomar antes o durante el hito 0

- Proveedor real de IA para el modo no demostración (la especificación deja `AI_PROVIDER` configurable; el modo demostración funciona sin claves).
- Si quieres intentar la transcripción local con faster-whisper: requiere Python y descargar un modelo (el pequeño pesa decenas de MB; los grandes, más de 1 GB). Claude Code pedirá autorización antes de descargar modelos grandes.
- Si la aplicación se usará en inglés además de español (la especificación deja los textos en un solo archivo para facilitarlo).
