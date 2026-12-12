# Cómo colaborar

Este repositorio es un prototipo de investigación cualitativa. Lo mantiene @mreyesg, que decide qué cambios entran en `main`. Las demás personas del equipo participan sobre todo **explorando la aplicación, leyendo el código y comentando**; también pueden proponer cambios.

## 1. Preparación (una vez)

Requisitos: Node 24 (ver `.nvmrc`; funciona desde Node 20) y git.

```sh
git clone https://github.com/mreyesg/orquestador-cualitativo.git
cd orquestador-cualitativo
npm install
npx playwright install chromium
npm run seed:demo
npm run dev            # http://127.0.0.1:5173
```

Para conocer la aplicación, recorre el proyecto de demostración y lee, en este orden: `README.md`, `CLAUDE.md` (reglas permanentes), `docs/architecture.md` y `docs/spec.md` (requisitos `REQ-xxx`). Las decisiones de diseño y sus motivos están en `docs/decisions.md`.

## 2. Cómo participar

### Comentar, preguntar y proponer

- **Issues**: abre uno con la plantilla **Error** si algo no funciona, o **Propuesta** si tienes una idea. Para dudas sobre cómo funciona algo, usa un issue con la etiqueta `pregunta`.
- **Pull requests**: puedes comentar cualquier pull request abierto, línea por línea si quieres. Es una buena forma de aprender cómo está hecha la aplicación.

### Proponer un cambio de código

Las personas colaboradoras no suben ramas al repositorio principal; trabajan en una copia propia (*fork*):

1. Pulsa **Fork** en GitHub y clona tu copia.
2. Crea una rama: `git switch -c tipo/descripcion-corta`. Tipos: `feat/` (función nueva), `fix/` (corrección), `docs/`, `test/`, `refactor/`, `chore/` (dependencias, configuración).
3. Haz commits pequeños y descriptivos, en español, en imperativo: «Corregir valores vacíos de la matriz en móvil».
4. Antes de abrir el pull request, ejecuta:

   ```sh
   npm run typecheck && npm run lint && npm test && npm run e2e
   ```

   Si tocaste la interfaz, ejecuta también `npm run screenshots` y revisa las imágenes de `artifacts/screenshots/` (escritorio y móvil).
5. Sube la rama a tu fork y abre el pull request hacia `mreyesg/orquestador-cualitativo`. Completa la plantilla y enlaza el issue con `Closes #número`.

La integración continua (CI) ejecuta las mismas verificaciones en GitHub. @mreyesg revisa el pull request y decide si se fusiona.

### Cómo entran los cambios en `main`

`main` está protegida: todo cambio entra por pull request con la CI en verde y se fusiona con *squash and merge*. No se permiten pushes forzados.

## 3. Reglas del proyecto que no se negocian

Están completas en `CLAUDE.md`. Las más fáciles de olvidar:

- **Solo datos sintéticos.** Nunca subas datos reales, audio de personas reales ni nombres reales. `data/` está excluida de git; no la fuerces.
- **Nada de claves en el repositorio.** Usa `.env` (excluido de git), a partir de `.env.example`.
- **La IA solo sugiere.** Toda salida de IA es una `AiSuggestion` revisable; nada cambia datos sin una acción humana registrada en la bitácora.
- **Sin afirmaciones metodológicas excesivas.** La aplicación no valida instrumentos, no determina saturación ni concede aprobación ética, y los conteos no indican importancia. Hay una prueba automática de frases prohibidas.
- **Citas metodológicas**: solo de `docs/methodology-sources.md`.
- **Interfaz en español** (textos en `src/i18n/es.ts`); código, archivos y esquemas en inglés.
- **No debilites ni borres pruebas** para obtener verde. Si algo es inviable, déjalo como `skip` con motivo y regístralo en `docs/decisions.md`.

## 4. Documentos compartidos y numeración

Si propones un cambio que toca estos documentos:

- **`docs/decisions.md`**: añade tu decisión al final con el siguiente número `D-xxx` libre en tu rama. Si al integrar `main` otra persona ya usó ese número, renumera la tuya (la última en fusionarse cede).
- **Requisitos (`REQ-xxx`) y criterios de aceptación (`AC-xxx`)**: la misma regla. Cita el ID en el nombre de la prueba y en `tests/acceptance.json`.
- **`docs/progress.md`**: registra lo hecho en tu pull request con fecha y enlace al issue. El trabajo en curso se sigue en los issues, no en este archivo.
- **Migraciones de base de datos** (`src/server/db/migrations/`): usa el siguiente número libre y avisa en el pull request; dos migraciones con el mismo número rompen el arranque.

## 5. Si usas Claude Code

`CLAUDE.md` y `.claude/` se cargan automáticamente. Ten en cuenta:

- Trabaja siempre en una rama, nunca en `main`.
- `.claude/settings.json` impide que Claude ejecute `git push`: sube tú la rama cuando hayas revisado los cambios. Para ajustes personales de permisos usa `.claude/settings.local.json` (excluido de git), no el archivo compartido; una prohibición del archivo compartido no se puede anular desde ahí.
- Revisa lo que Claude cambió antes de cada commit, igual que revisarías el trabajo de otra persona.
- Los subagentes `methodology-reviewer` y `ui-verifier` sirven para revisar textos metodológicos y la interfaz antes de abrir el pull request.

## 6. Issues

Usa las plantillas: **Error** para algo que no funciona y **Propuesta** para funciones nuevas o cambios. Las preguntas abiertas pueden ir a *Discussions* o a un issue con la etiqueta `pregunta`.
