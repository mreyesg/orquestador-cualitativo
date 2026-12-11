# Especificación del prototipo

Versión 1.0 · Cada requisito tiene un ID estable. Las pruebas de `tests/acceptance.json` remiten a estos IDs.

Índice
1. Visión y usuarios
2. Alcance y límites
3. Fundamento metodológico
4. Arquitectura y contrato de cartuchos
5. Expediente de investigación (modelo de datos)
6. Puntos de entrada, niveles de ayuda y experiencia de usuario
7. Cartucho de entrevista: diseño
8. Cartucho de entrevista: protocolo y pilotaje
9. Cartucho de entrevista: sesión, audio y transcripción
10. Análisis (Framework Method)
11. IA y proveedores
12. Informe, auditoría y exportación
13. Privacidad y seguridad
14. Datos de demostración
15. Hitos
16. Definición de terminado

---

## 1. Visión y usuarios

Aplicación para apoyar investigación cualitativa, organizada como orquestador con cartuchos independientes por diseño, técnica de recopilación y estrategia de análisis. Sirve a tres perfiles:

- estudiantes con poca experiencia: orientación tutorial y decisiones explicadas;
- investigadores intermedios: recomendaciones y plantillas;
- expertos: acceso directo al módulo que necesitan, sin contenido introductorio.

## 2. Alcance y límites

**Dentro del alcance:** el flujo completo de entrevistas semiestructuradas, desde la evaluación de pertinencia hasta el informe con evidencia enlazada y la bitácora exportable.

**Fuera del alcance (no implementar ni simular en la interfaz):** grupos focales, estudio de caso, etnografía, fenomenología, teoría fundamentada y cualquier otro cartucho funcional; entrevistas conducidas por IA; autenticación multiusuario; despliegue en la nube.

- REQ-001 La aplicación nunca envía ni formula una pregunta a un participante sin acción humana explícita. Las sugerencias de seguimiento son solo visibles para la persona investigadora.
- REQ-002 Ningún texto de la interfaz, informe o exportación afirma validación de instrumentos, garantía de rigor, saturación o aprobación ética. (Prueba: búsqueda automatizada de frases prohibidas en `src/` y en exportaciones generadas.)
- REQ-003 No existen botones, rutas ni menús para cartuchos no implementados.

## 3. Fundamento metodológico

Biblioteca pequeña, curada, versionada y citada (ver `docs/methodology-sources.md`). Cada contenido tutorial, criterio de revisión o advertencia de la interfaz enlaza al menos una fuente de esa biblioteca.

- REQ-010 La biblioteca metodológica se almacena como datos versionados (`src/methodology/library.v1.json` o equivalente), con id, referencia completa, DOI, resumen redactado por el proyecto y estado de verificación.
- REQ-011 Todo contenido tutorial muestra su fuente. No existe texto tutorial sin fuente.
- REQ-012 El Framework Method (Gale et al., 2013) es la estrategia analítica por defecto y se presenta como una opción, con una nota breve sobre otros enfoques (p. ej., análisis temático reflexivo de Braun y Clarke) y sobre no mezclar supuestos sin reconocerlos.
- REQ-013 Las políticas institucionales (IRB/CIPSHI u otras) son configurables. La aplicación ayuda a preparar documentos, pero nunca decide si un proyecto está exento ni sustituye la revisión institucional.

## 4. Arquitectura y contrato de cartuchos

Monolito modular. Sin microservicios, colas distribuidas, Kubernetes, múltiples bases de datos ni infraestructura de nube.

### 4.1 Núcleo compartido

Expediente de investigación; almacenamiento de proyectos y archivos; orquestador de tareas; biblioteca metodológica; bitácora de acciones y decisiones; control de versiones de instrumentos; citas y vínculos a evidencia; importación y exportación; registro de cartuchos y capacidades.

Adaptadores con interfaz explícita: `StorageAdapter`, `TranscriptionProvider`, `AiProvider`, `DocumentImporter`.

### 4.2 Contrato de cartuchos

- REQ-020 Existe una interfaz `Cartridge` (tipos TypeScript + esquema Zod) con al menos: `id`, `name`, `version`; `family` (`design | collection | analysis | quality`) y propósito; fundamento metodológico (ids de la biblioteca); requisitos de entrada (campos del expediente); esquemas de datos que lee y escribe; capacidades y acciones; reglas de validación; puntos de aprobación humana; riesgos y consideraciones éticas; contenido tutorial; compatibilidad declarada (con qué otros cartuchos y versiones del núcleo); formatos de exportación.
- REQ-021 El registro de cartuchos valida cada cartucho contra el contrato al cargarlo y rechaza los inválidos con un error legible.
- REQ-022 Una prueba automatizada registra un cartucho ficticio mínimo (solo en `tests/fixtures/`), verifica que el núcleo lo descubre, que puede leer y escribir en el expediente a través del contrato y que no aparece en la interfaz de producción. No se implementa un segundo cartucho real.

Familias futuras (solo documentadas en `docs/architecture.md`): diseños (estudio de caso, fenomenología, teoría fundamentada, etnografía, narrativa); recopilación (grupos focales, observación, documentos, diarios, elicitación); análisis (temático, contenido, narrativo, discurso); calidad (reflexividad, ética, auditoría, COREQ, SRQR).

## 5. Expediente de investigación

- REQ-030 Todos los módulos leen y escriben un expediente común con, al menos: título y resumen; problema y propósito; preguntas y objetivos; perspectiva o supuestos declarados; diseño; unidad de análisis; población, muestra y reclutamiento; fuentes y técnicas; protocolo ético y estado de autorización declarado por el usuario; instrumentos y versiones; participantes seudonimizados; sesiones y observaciones contextuales; audio y transcripciones; segmentos de evidencia; códigos, categorías, temas y memos; decisiones humanas y sugerencias de IA; interpretaciones, límites e informes.
- REQ-031 Cada campo escalar admite un estado `unknown | not_applicable | pending | confirmed`, visible en la interfaz.
- REQ-032 El indicador de estado metodológico del tablero se calcula a partir de estos estados, sin bloquear el avance.

Entidades mínimas: `Project`, `ResearchQuestion`, `Objective`, `Instrument`, `InstrumentVersion`, `GuideItem`, `ProposedChange`, `Participant` (seudónimo; la identidad real, si existiera, iría en tabla separada que el prototipo no usa), `ConsentRecord`, `Session`, `SessionMarker`, `MediaFile`, `Transcript`, `TranscriptVersion`, `TranscriptSegment`, `Code`, `CodeApplication`, `Category`, `Memo`, `FrameworkMatrixCell`, `Interpretation`, `AiSuggestion`, `AuditEvent`, `Report`.

## 6. Puntos de entrada, niveles de ayuda y experiencia de usuario

- REQ-040 Cinco puntos de entrada: desde cero con orientación; desde preguntas existentes; importando una guía; con entrevistas o transcripciones ya recopiladas; directo al análisis.
- REQ-041 Al entrar tarde en el flujo, se solicita solo el contexto mínimo imprescindible (definido por los requisitos de entrada del cartucho) y se ofrece una revisión metodológica opcional, no obligatoria.
- REQ-042 Tres niveles intercambiables en cualquier momento: guiado (explicaciones, ejemplos, preguntas socráticas), asistido (recomendaciones y revisiones breves), experto (acceso directo, explicación mínima). El nivel cambia la cantidad de ayuda, no las funciones disponibles.
- REQ-043 La primera pantalla es el tablero de proyectos (no una página de mercadeo), con: botón crear/importar; indicador de estado metodológico; navegación Diseño, Guía, Protocolo, Sesiones, Datos, Análisis, Informe; panel de ayuda metodológica que puede cerrarse; indicadores de contenido generado por IA y de decisiones pendientes.
- REQ-044 Aviso persistente y discreto: prototipo no autorizado para datos reales.
- REQ-045 Interfaz sobria y densa, sin tarjetas anidadas ni paneles decorativos. Sin desbordamiento horizontal a 390 px. Sin violaciones axe de severidad `serious` o `critical`. Navegable con teclado.

## 7. Cartucho de entrevista: diseño

### 7.1 Evaluación de pertinencia

- REQ-050 Preguntas sobre: tipo de conocimiento buscado; afirmaciones que se desean realizar; importancia del contexto; necesidad de explorar experiencias, procesos o significados; necesidad de frecuencia, causalidad o estimaciones; acceso a participantes; recursos y tiempo.
- REQ-051 Resultado: `appropriate | appropriate_with_complements | uncertain | not_recommended`, con razones, información faltante, alternativas posibles y límites de las afirmaciones. Las reglas de evaluación son explícitas y probadas (no dependen solo de IA).
- REQ-052 La persona puede continuar aunque no acepte la recomendación; la decisión y su justificación quedan en la bitácora.

### 7.2 Dos rutas equivalentes

- REQ-060 `create_from_scratch`: construir la guía desde problema, propósito, preguntas, población y contexto.
- REQ-061 `refine_draft`: importar texto pegado, `.md`, `.txt` y `.docx` (vía `mammoth` en un adaptador). Es una capacidad principal, no secundaria.
- REQ-062 Al importar, se solicita o extrae: preguntas de investigación; objetivos; población y criterios; contexto y modalidad; duración disponible; asuntos sensibles o restricciones; evidencia esperada. Lo extraído automáticamente se marca `pending` hasta que la persona lo confirme.

### 7.3 Revisión de cada pregunta del borrador

- REQ-063 Criterios explícitos y documentados: alineación con preguntas y objetivos; contribución y evidencia esperada; claridad y lenguaje para la población; neutralidad y riesgo de inducir; preguntas dobles, ambiguas, con presuposiciones o demasiado abstractas; carga cognitiva y emocional; necesidad de ejemplos, artefactos, tareas o seguimientos; redundancia y vacíos; orden, transiciones y flujo; duración; utilidad para la estrategia analítica; ética y accesibilidad.
- REQ-064 Detectores heurísticos deterministas (sin IA) para: preguntas dobles, preguntas cerradas sí/no, preguntas inductoras con marcadores frecuentes, longitud excesiva. La IA complementa, no sustituye, estos detectores.
- REQ-065 Productos: diagnóstico general; matriz pregunta-investigación-evidencia; preguntas a conservar; revisiones con justificación; preguntas a dividir, mover o eliminar; vacíos y preguntas nuevas; seguimientos opcionales; estimación de duración; riesgos pendientes; guía revisada lista para pilotaje.
- REQ-066 Vista lado a lado o diff entre original y propuesta. Cada cambio se acepta, edita o rechaza individualmente. El borrador original nunca se sobrescribe; se conservan original, revisada y razones en la bitácora.
- REQ-067 El resultado se describe como mejora razonada de alineación, claridad, cobertura y viabilidad, a confirmar con revisión humana y pilotaje. Nunca promete datos suficientes.

### 7.4 Matriz de alineación

- REQ-070 Cada pregunta de entrevista se vincula con: pregunta u objetivo de investigación; evidencia esperada; tipo (`opening | main | follow_up | task | closing`); riesgos (inductora, doble, ambigua, abstracta); notas de lenguaje y accesibilidad; tiempo estimado.
- REQ-071 La matriz señala preguntas de investigación sin ninguna pregunta de entrevista asociada.

## 8. Cartucho de entrevista: protocolo y pilotaje

- REQ-080 Protocolo y setting: modalidad, espacio, privacidad, dispositivos, micrófonos, presencia de terceros, accesibilidad, duración, rapport, orden, grabación, respaldo, notas de campo, incidencias. Permite registrar artefactos o tareas de elicitación, sin interpretar automáticamente el comportamiento.
- REQ-081 Plantilla de consentimiento editable y plantilla de manejo de datos, ambas marcadas como borradores que requieren revisión institucional.
- REQ-082 Pilotaje: registrar claridad, cobertura, secuencia, duración, redundancias, respuestas pobres, seguimientos no previstos, problemas técnicos y revisiones resultantes. Cada revisión genera una nueva versión de la guía con diff consultable.

## 9. Cartucho de entrevista: sesión, audio y transcripción

- REQ-090 Espacio de sesión: seleccionar participante seudonimizado; confirmar consentimiento y permiso de grabación (sin ambos no se habilita la grabación); mostrar guía y progreso; grabar (MediaRecorder) o importar audio; insertar marcas temporales y notas; registrar preguntas adicionales realmente formuladas; registrar contexto e incidencias; pausar y reanudar; cerrar con un resumen pendiente de revisión.
- REQ-091 El formulario de participante rechaza o advierte ante entradas con forma de nombre completo en el proyecto de demostración y explica el uso de seudónimos.
- REQ-092 Interfaz `TranscriptionProvider` con: `manual` (obligatorio, siempre disponible); `local_whisper` (opcional: faster-whisper o whisper.cpp, detectado en tiempo de ejecución; si no está disponible, la interfaz lo dice y ofrece el manual); `remote` (solo el esqueleto, desactivado, opt-in explícito).
- REQ-093 Las transcripciones conservan marcas temporales, hablantes cuando sea posible, correcciones humanas como versiones y vínculo al audio. Una transcripción corregida nunca se sobrescribe en silencio.
- REQ-094 Importación de transcripciones en `.txt`, `.md`, `.vtt` y `.srt`.

## 10. Análisis (Framework Method)

- REQ-100 Lectura de la transcripción con reproducción sincronizada del audio (clic en segmento salta al tiempo).
- REQ-101 Selección de segmentos; aplicar, crear, fusionar y retirar códigos; cada operación queda en la bitácora.
- REQ-102 Distinción visual entre códigos humanos y sugeridos por IA; aceptar, editar o rechazar cada sugerencia.
- REQ-103 Memos vinculables a códigos, categorías, segmentos o participantes.
- REQ-104 Categorías deductivas (definidas antes, desde la guía) y emergentes, distinguidas en el modelo y en la interfaz.
- REQ-105 Matriz participante × categoría con resúmenes por celda, cada uno enlazado a segmentos de origen.
- REQ-106 Búsqueda de casos negativos y datos que no encajan; registro de explicaciones alternativas y límites.
- REQ-107 Interpretaciones provisionales con citas textuales y marcas temporales.
- REQ-108 Los conteos, si se muestran, llevan una nota de que no indican importancia. No se calcula saturación. No se calcula confiabilidad entre codificadores salvo que el enfoque elegido lo requiera (no en el MVP).

## 11. IA y proveedores

- REQ-110 Interfaz `AiProvider` independiente del proveedor. `DemoProvider` determinista, sin credenciales, que lee respuestas de `demo/fixtures/ai/`. Un proveedor real configurado por variables de entorno (`AI_PROVIDER`, `AI_API_KEY`, `AI_MODEL`), llamado solo desde el servidor.
- REQ-111 Toda salida generativa se guarda como `AiSuggestion` con: tarea; entradas o segmentos usados; proveedor, modelo y versión si están disponibles; fecha; estado (`suggested | accepted | modified | rejected`); usuario que decidió; evidencia vinculada.
- REQ-112 Ninguna sugerencia altera el expediente hasta que una persona la acepta o modifica.
- REQ-113 Por defecto no se envían audio ni datos identificables a servicios externos. Activar un proveedor remoto requiere configuración explícita y muestra un aviso.
- REQ-114 Ninguna clave aparece en el bundle del cliente. (Prueba: búsqueda de la variable en `dist/`.)

## 12. Informe, auditoría y exportación

- REQ-120 Informe generado con evidencia enlazada: cada afirmación interpretativa enlaza a segmentos con participante seudonimizado y marca temporal.
- REQ-121 Secciones de límites, explicaciones alternativas, casos negativos y decisiones metodológicas.
- REQ-122 Lista de verificación COREQ y SRQR como apoyo para que la persona indique dónde reporta cada ítem; no se declara cumplimiento automático.
- REQ-123 Bitácora completa exportable (CSV y JSON), con decisiones humanas y sugerencias de IA.
- REQ-124 Exportación del expediente en formatos abiertos: JSON (esquema documentado), CSV para tablas, Markdown y HTML para el informe. Importar un JSON exportado reconstruye el proyecto.

## 13. Privacidad y seguridad

- REQ-130 Datos sintéticos únicamente; identidad separada del seudónimo; sin telemetría.
- REQ-131 Validación de entradas con Zod en todos los endpoints.
- REQ-132 Protección de rutas: los archivos solo se resuelven dentro de `data/projects/<projectId>/`; pruebas contra `../` y rutas absolutas.
- REQ-133 `docs/architecture.md` y el README indican dónde se almacenan audio y datos.
- REQ-134 Borrar un proyecto requiere confirmación escribiendo su título.
- REQ-135 El servidor escucha solo en `127.0.0.1` por defecto.

## 14. Datos de demostración

- REQ-140 Proyecto sintético: experiencias de personas adultas con servicios digitales. 4 a 6 participantes ficticios con seudónimos, transcripciones inventadas con marcas temporales y al menos un audio sintético (generado con TTS local como `espeak-ng` o Piper si está disponible; si no, un archivo de prueba sin voz humana más transcripción manual, documentado).
- REQ-141 El proyecto demuestra: diferencias entre autopercepción y experiencia descrita; categorías deductivas y emergentes; un caso que contradice el patrón principal; una sugerencia de IA aceptada, otra modificada y otra rechazada; evidencia vinculada al informe; una guía importada con cambios aceptados, editados y rechazados.
- REQ-142 `npm run seed:demo` crea el proyecto de forma idempotente.

## 15. Hitos

Cada hito es una sesión de trabajo. Los prompts de arranque están en `COMO_USAR.md`.

| Hito | Contenido | Requisitos principales |
|---|---|---|
| 0 Descubrimiento | Entorno, stack, documentos de estado, esquema inicial, esqueleto de pruebas, scripts npm, Playwright con proyectos escritorio y móvil | Scripts de CLAUDE.md funcionando |
| 1 Núcleo modular | Expediente, persistencia, registro de cartuchos, cartucho ficticio probado, bitácora básica, tablero | REQ-020 a 022, 030 a 032, 043, 044, 130 a 135 |
| 2 Diseño de entrevista | Onboarding adaptable, niveles de ayuda, pertinencia, ruta desde cero, importación y revisión de borrador con diff, matriz de alineación, guía versionada, biblioteca citada | REQ-010 a 013, 040 a 042, 050 a 071 |
| 3 Protocolo y pilotaje | Setting, protocolo, consentimiento editable, pilotaje, versiones | REQ-080 a 082 |
| 4 Sesión y datos | Participantes, consentimiento, grabación o importación, marcas y notas, transcripción manual, importación VTT/SRT, adaptador local si es viable | REQ-090 a 094 |
| 5 Análisis | Codificación, categorías, memos, sugerencias de IA revisables, matriz Framework, casos negativos | REQ-100 a 108, 110 a 114 |
| 6 Informe y auditoría | Informe, citas, límites, bitácora, exportaciones abiertas, reimportación | REQ-120 a 124 |
| 7 Verificación final | Datos de demostración completos, e2e del flujo principal en escritorio y móvil, accesibilidad, README, limitaciones | REQ-001 a 003, 045, 140 a 142 |

## 16. Definición de terminado

El prototipo está terminado solo si una persona puede, sin editar código y siguiendo el README: iniciar la aplicación; crear un proyecto; registrar propósito y preguntas; obtener una evaluación razonada sobre entrevistas semiestructuradas; construir una guía alineada o importar un borrador y revisar cada cambio; preparar protocolo, setting y pilotaje; crear un participante seudonimizado y registrar consentimiento; realizar o importar una entrevista de demostración; almacenar audio o transcripción con marcas temporales; codificar evidencia y revisar sugerencias; construir categorías y matriz por participante; generar un informe con evidencia vinculada; exportar expediente y bitácora; comprender que usa un prototipo no autorizado para datos reales.

Además: todas las entradas de `tests/acceptance.json` en `passing` (o `skipped` con motivo aceptado en `docs/decisions.md`); el servidor inicia sin errores; capturas revisadas sin desbordamientos, controles rotos ni pantallas vacías; e2e del flujo principal pasa en los proyectos Playwright de escritorio y móvil.
