# Biblioteca metodológica · fuentes base (v1)

Reglas para Claude Code:
- Estas son las únicas fuentes que la aplicación cita en el MVP. Agregar otra requiere aprobación del usuario.
- Los resúmenes que la aplicación muestra deben redactarse con palabras propias del proyecto, breves y sin reproducir pasajes de los artículos.
- Si tienes acceso a la web, verifica cada DOI (que resuelva y que título y autores coincidan) y cambia `estado` a `verificado`. Si no, deja `pendiente de verificación`. Nunca inventes números de página, citas textuales ni hallazgos.
- El usuario revisará los resúmenes antes de considerarlos definitivos.

| id | Referencia | DOI | Uso en la aplicación | estado |
|---|---|---|---|---|
| kallio2016 | Kallio, H., Pietilä, A.-M., Johnson, M., & Kangasniemi, M. (2016). Systematic methodological review: developing a framework for a qualitative semi-structured interview guide. *Journal of Advanced Nursing*, 72(12), 2954-2965. | 10.1111/jan.13031 | Fases para desarrollar la guía: requisitos previos, conocimiento previo, formulación, pilotaje, versión completa | verificado (Crossref, 2026-12-10) |
| castillo2016 | Castillo-Montoya, M. (2016). Preparing for interview research: The Interview Protocol Refinement Framework. *The Qualitative Report*, 21(5), 811-831. | 10.46743/2160-3715/2016.2337 | Alineación entre preguntas de entrevista e investigación; conversación guiada; retroalimentación; pilotaje | parcialmente verificado (DOI, título, autora, revista y año; volumen, número y páginas pendientes) |
| tong2007 | Tong, A., Sainsbury, P., & Craig, J. (2007). Consolidated criteria for reporting qualitative research (COREQ). *International Journal for Quality in Health Care*, 19(6), 349-357. | 10.1093/intqhc/mzm042 | Lista de apoyo al informe (entrevistas y grupos focales) | verificado (Crossref, 2026-12-10) |
| obrien2014 | O'Brien, B. C., Harris, I. B., Beckman, T. J., Reed, D. A., & Cook, D. A. (2014). Standards for Reporting Qualitative Research (SRQR). *Academic Medicine*, 89(9), 1245-1251. | 10.1097/ACM.0000000000000388 | Lista de apoyo al informe | verificado (Crossref, 2026-12-10) |
| gale2013 | Gale, N. K., Heath, G., Cameron, E., Rashid, S., & Redwood, S. (2013). Using the framework method for the analysis of qualitative data in multi-disciplinary health research. *BMC Medical Research Methodology*, 13, 117. | 10.1186/1471-2288-13-117 | Estrategia analítica por defecto: categorías deductivas y emergentes, matriz caso por categoría | verificado (Crossref, 2026-12-10) |
| braun2006 | Braun, V., & Clarke, V. (2006). Using thematic analysis in psychology. *Qualitative Research in Psychology*, 3(2), 77-101. | 10.1191/1478088706qp063oa | Nota sobre la existencia de enfoques distintos de análisis temático | verificado (Crossref, 2026-12-10) |
| braun2021 | Braun, V., & Clarke, V. (2021). One size fits all? What counts as quality practice in (reflexive) thematic analysis? *Qualitative Research in Psychology*, 18(3), 328-352. | 10.1080/14780887.2020.1769238 | No mezclar enfoques sin reconocer sus supuestos | verificado (Crossref, 2026-12-10) |
| braun2022 | Braun, V., & Clarke, V. (2022). Conceptual and design thinking for thematic analysis. *Qualitative Psychology*, 9(1), 3-26. | 10.1037/qup0000196 | Coherencia conceptual entre diseño y análisis | verificado (Crossref, 2026-12-10) |
| dempsey2016 | Dempsey, L., Dowling, M., Larkin, P., & Murphy, K. (2016). Sensitive interviewing in qualitative research. *Research in Nursing & Health*, 39(6), 480-490. | 10.1002/nur.21743 | Ética de la entrevista sobre temas sensibles (criterio «Ética y accesibilidad») | verificado (Crossref, 2026-12-10); añadida con aprobación de la persona usuaria |
| hollomotz2018 | Hollomotz, A. (2018). Successful interviews with people with intellectual disability. *Qualitative Research*, 18(2), 153-170. | 10.1177/1468794117713810 | Accesibilidad de las preguntas para la población participante (criterio «Ética y accesibilidad») | verificado (Crossref, 2026-12-10); añadida con aprobación de la persona usuaria |

Verificación 2026-12-10 (hito 2): DOI, título, autores, revista, año, volumen y páginas contrastados con la API pública de Crossref. Coinciden en todos los casos, salvo volumen, número y páginas de castillo2016, que Crossref no registra. Braun y Clarke (2021) se publicó en línea en 2020; la referencia usa el año del volumen impreso.

Nota original para el usuario (superada por la verificación del 2026-12-10): los datos bibliográficos (volumen, páginas, coautores) de esta tabla se completaron sin consultar las fuentes. Por eso todos están en `pendiente de verificación` hasta que Claude Code o tú los confirmen.
