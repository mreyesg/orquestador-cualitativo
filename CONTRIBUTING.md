# Cómo colaborar

Este repositorio es un prototipo de investigación cualitativa que desarrollamos entre varias personas. Estas reglas existen para que el trabajo de cada quien no pise el de los demás y para que `main` funcione siempre.

## 1. Preparación (una vez)

Requisitos: Node 24 (ver `.nvmrc`; funciona desde Node 20), git y una cuenta de GitHub con acceso de escritura al repositorio.

```sh
git clone git@github.com:mreyesg/orquestador-cualitativo.git
cd orquestador-cualitativo
npm install
npx playwright install chromium
npm run seed:demo
npm run dev            # http://127.0.0.1:5173
```

Lee `CLAUDE.md` (reglas permanentes del proyecto) y `README.md` antes del primer cambio. La especificación completa está en `docs/spec.md`.

## 2. Flujo de trabajo

`main` está protegida: nadie sube cambios directamente, ni siquiera quien administra el repositorio. Todo cambio entra por pull request.

1. **Antes de empezar**, abre o elige un *issue* y asígnatelo. Así los demás saben en qué trabajas y evitamos hacer lo mismo dos veces.
2. **Actualiza `main` y crea una rama**:

   ```sh
   git switch main
   git pull
   git switch -c tipo/descripcion-corta
   ```

   Tipos: `feat/` (función nueva), `fix/` (corrección), `docs/`, `test/`, `refactor/`, `chore/` (dependencias, configuración). Ejemplo: `fix/matriz-movil-valores-vacios`.
3. **Haz commits pequeños y descriptivos**, en español, en imperativo: «Corregir valores vacíos de la matriz en móvil». Un commit debe dejar el proyecto compilando.
4. **Antes de abrir el pull request**, ejecuta en local:

   ```sh
   npm run typecheck && npm run lint && npm test && npm run e2e
   ```

   Si tocaste la interfaz, ejecuta también `npm run screenshots` y revisa las imágenes de `artifacts/screenshots/` (escritorio y móvil).
5. **Sube la rama y abre el pull request**:

   ```sh
   git push -u origin tipo/descripcion-corta
   ```

   Completa la plantilla. Enlaza el issue con `Closes #número`.
6. **Revisión**: hace falta la aprobación de al menos otra persona y que la integración continua (CI) esté en verde. Los cambios en archivos sensibles (`CLAUDE.md`, `.claude/`, `.github/`, `docs/spec.md`, `docs/methodology-sources.md`) requieren además la aprobación de quien mantiene el repositorio.
7. **Fusión**: con *squash and merge*. La rama se borra sola al fusionar.

Si `main` avanzó mientras trabajabas, integra los cambios con `git merge main` en tu rama (no reescribas el historial de una rama ya compartida) y vuelve a ejecutar las verificaciones.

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

Varias personas editan los mismos documentos, así que:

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
