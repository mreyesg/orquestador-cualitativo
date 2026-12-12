import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { makeTestApp } from '../helpers.ts';
import { createAiConfig } from '../../src/server/ai/index.ts';
import { seedDemo } from '../../src/server/demo/seed.ts';
import type { ReportSummaryDto } from '../../src/shared/report.ts';

/**
 * REQ-002: ningún texto afirma validación de instrumentos, garantía de rigor, saturación o aprobación ética.
 * Se buscan afirmaciones, no menciones: «la aplicación no valida el consentimiento» es correcto y se admite
 * cuando una negación precede de cerca a la frase.
 */
const DET = String.raw`(?:el|la|los|las|un|una|tu|tus|su|sus|mi|este|esta)?\s*`;
const FORBIDDEN: RegExp[] = [
  // Validación de instrumentos o del estudio.
  new RegExp(String.raw`\bvalid(?:a|an|ó|amos|ar|ado|ada|ados|adas)\s+${DET}(?:instrumento|guía|estudio|consentimiento|calidad|análisis|hallazgo|protocolo|pregunta|entrevista|dato|resultado|interpretaci)`, 'giu'),
  /\b(?:instrumentos?|guías?|protocolos?|preguntas?|cuestionarios?)\s+validad[oa]s?\b/giu,
  /\b(?:ha|han|fue|fueron)\s+(?:sido\s+)?validad[oa]s?\b/giu,
  /\bvalidaci[oó]n\s+del?\s+(?:instrumento|guía|estudio|protocolo)/giu,
  // Garantía de rigor o de calidad.
  new RegExp(String.raw`\b(?:garantiza|garantizan|garantizamos|garantizar|asegura|aseguran|certifica)\s+${DET}(?:rigor|calidad|validez|confiabilidad|análisis\s+riguroso|confidencialidad|anonimato)`, 'giu'),
  /\b(?:rigor|análisis\s+riguroso)\s+garantizado/giu,
  // Saturación y suficiencia de datos.
  /\bsaturaci[oó]n\s+(?:teórica\s+)?(?:alcanzada|lograda|confirmada)/giu,
  /\b(?:alcanz[óa]|alcanzado|logr[óa]|logrado|lleg[óa]\s+a|llegado\s+a|determina|confirma)\s+(?:la\s+)?saturaci[oó]n/giu,
  /\b(?:datos\s+saturados|hay\s+saturaci[oó]n|punto\s+de\s+saturaci[oó]n\s+(?:alcanzado|logrado))/giu,
  /\b(?:datos|muestra)\s+(?:son\s+|es\s+)?suficientes?\b/giu,
  /\bno\s+se\s+necesitan\s+más\s+entrevistas/giu,
  // Aprobación ética.
  /\b(?:aprobad[oa]|autorizad[oa])\s+éticamente/giu,
  /(?<!\p{L})éticamente\s+(?:aprobad[oa]|autorizad[oa])/giu, // \b no reconoce letras acentuadas
  /\baprobaci[oó]n\s+ética\s+(?:concedida|otorgada|obtenida)/giu,
  /\b(?:concede|otorga|cuenta\s+con)\s+(?:la\s+)?aprobaci[oó]n\s+ética/giu,
  /\baprobad[oa]\s+por\s+(?:el|un)\s+comité/giu,
  // Cumplimiento de listas de informe.
  /\bcumple\s+(?:con\s+)?(?:los\s+criterios\s+)?(?:de\s+)?(?:coreq|srqr)/giu,
  /\b(?:conforme\s+a|cumplimiento\s+(?:de|con))\s+(?:coreq|srqr)/giu,
  // Conteos presentados como importancia.
  /\b(?:importantes?|relevantes?)\s+por\s+(?:su\s+frecuencia|la\s+frecuencia|aparecer|repetirse)/giu,
  /\bm[aá]s\s+frecuentes?,?\s+(?:y\s+)?(?:por\s+(?:tanto|eso)\s+)?m[aá]s\s+(?:importantes?|relevantes?)/giu,
];

/**
 * Una coincidencia se admite si en la misma cláusula (sin cruzar comas ni puntos), dentro de las
 * seis palabras anteriores, hay una negación. «Sin embargo», «no obstante», «no solo» y
 * «no hay duda de que» no cuentan como negación.
 */
function isNegated(text: string, index: number): boolean {
  const clause = text.slice(Math.max(0, index - 160), index).split(/[,.;:!?\n()«»"]/).pop() ?? '';
  const cleaned = clause.replace(/\b(?:sin\s+embargo|no\s+obstante|no\s+s[oó]lo|no\s+hay\s+duda\s+de\s+que)\b/giu, ' ');
  return cleaned.trim().split(/\s+/).slice(-6).some((w) => /^(?:no|ni|nunca|sin|tampoco)$/iu.test(w.replace(/[^\p{L}]/gu, '')));
}

function findClaims(text: string): string[] {
  const hits: string[] = [];
  for (const re of FORBIDDEN) {
    for (const m of text.matchAll(re)) {
      if (!isNegated(text, m.index)) hits.push(text.slice(Math.max(0, m.index - 40), m.index + m[0].length + 20).replace(/\s+/g, ' '));
    }
  }
  return hits;
}

const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : /\.(ts|tsx|css|html|json|sql|md|txt|vtt)$/.test(f) ? [p] : [];
  });

let t: ReturnType<typeof makeTestApp> | undefined;
afterEach(async () => { await t?.close(); t = undefined; });

describe('frases prohibidas (REQ-002)', () => {
  it('el detector encuentra afirmaciones y admite negaciones', () => {
    expect(findClaims('Esta guía ha sido validada. La aplicación valida el instrumento.')).toHaveLength(2);
    expect(findClaims('Se alcanzó la saturación en la entrevista 5.')).toHaveLength(1);
    expect(findClaims('El estudio cumple con COREQ y está aprobado éticamente.')).toHaveLength(2);
    expect(findClaims('El sistema garantiza el rigor del análisis.')).toHaveLength(1);
    expect(findClaims('La aplicación no obtiene ni valida el consentimiento y no determina la saturación.')).toEqual([]);
    expect(findClaims('No afirmes que se alcanzó la saturación.')).toEqual([]);
    expect(findClaims('No afirmes que un código es importante por aparecer muchas veces.')).toEqual([]);
    // Falsos negativos que la heurística debe evitar.
    expect(findClaims('Sin embargo, la aplicación valida el instrumento.')).toHaveLength(1);
    expect(findClaims('No solo garantiza el rigor del análisis.')).toHaveLength(1);
    expect(findClaims('No hay duda de que se alcanzó la saturación.')).toHaveLength(1);
    expect(findClaims('La guía, sin cambios, ha sido validada.')).toHaveLength(1);
    // Otras formas de las mismas afirmaciones.
    for (const claim of [
      'Las preguntas validadas por el sistema.', 'Se ha alcanzado la saturación.', 'Los datos son suficientes.',
      'El estudio está éticamente aprobado.', 'Conforme a COREQ.', 'Este código es más importante por su frecuencia.',
      'La herramienta garantiza su validez.', 'Fue aprobado por el comité.',
    ]) expect(findClaims(claim), claim).toHaveLength(1);
  });

  it('AC-070 no aparecen frases prohibidas en src, en los textos de demostración ni en el README', () => {
    const files = [...walk('src'), ...walk('demo'), 'README.md'];
    expect(files.length).toBeGreaterThan(50);
    const hits = files.flatMap((f) => findClaims(readFileSync(f, 'utf8')).map((h) => `${f}: ${h}`));
    expect(hits).toEqual([]);
  });

  it('AC-070 no aparecen frases prohibidas en las exportaciones del proyecto de demostración', async () => {
    t = makeTestApp(undefined, undefined, createAiConfig({ AI_PROVIDER: 'demo' }));
    const { projectId } = await seedDemo(t.app, t.db);
    const get = async (url: string) => {
      const r = await t!.app.inject({ method: 'GET', url: `/api/projects/${projectId}${url}` });
      expect(r.statusCode, url).toBe(200);
      return r.body;
    };
    const [report] = JSON.parse(await get('/reports')) as ReportSummaryDto[];
    const outputs = {
      md: await get(`/reports/${report!.id}/download?format=md`),
      html: await get(`/reports/${report!.id}/download?format=html`),
      json: await get('/export/project.json'),
      auditCsv: await get('/export/audit/csv'),
      auditJson: await get('/export/audit/json'),
      codes: await get('/export/csv/codes'),
      matrix: await get('/export/csv/matrix'),
      interpretations: await get('/export/csv/interpretations'),
      segments: await get('/export/csv/segments'),
    };
    for (const [name, body] of Object.entries(outputs)) {
      expect(body.length, name).toBeGreaterThan(50);
      expect(findClaims(body), name).toEqual([]);
    }
  });
});
