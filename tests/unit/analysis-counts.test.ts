import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as analysis from '../../src/shared/analysis.ts';
import * as repo from '../../src/server/repositories/analysis.ts';
import { es, helpContent } from '../../src/i18n/es.ts';
import { createDemoProvider } from '../../src/server/ai/index.ts';

const code = (id: string, label: string, segmentCount: number, extra: Partial<{ retiredAt: string; mergedIntoId: string }> = {}) =>
  ({ id, label, segmentCount, participantCount: 1, retiredAt: extra.retiredAt ?? null, mergedIntoId: extra.mergedIntoId ?? null });

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
}

describe('conteos y saturación (REQ-108)', () => {
  it('AC-054 toda tabla de frecuencias lleva la nota y no ordena por frecuencia; excluye códigos retirados o fusionados', () => {
    const table = analysis.frequencyTable([code('a', 'Zeta', 1), code('b', 'Alfa', 9), code('c', 'Retirado', 50, { retiredAt: 'x' }), code('d', 'Fusionado', 40, { mergedIntoId: 'b' })]);
    expect(table.note).toBe(analysis.COUNT_NOTE);
    expect(table.rows.map((r) => r.label)).toEqual(['Alfa', 'Zeta']);
    expect(es.analysis.countNote).toMatch(/no indican importancia/i);
    expect(es.analysis.countNote).toMatch(/no calcula saturación/i);
  });

  it('AC-054 no existe cálculo de saturación ni de confiabilidad entre codificadores en el código ni en los contratos', () => {
    const exported = [...Object.keys(analysis), ...Object.keys(repo)];
    expect(exported.filter((k) => /satur|kappa|reliab|agreement/i.test(k))).toEqual([]);
    const sources = [...walk('src/server'), ...walk('src/shared'), ...walk('src/client')].filter((f) => /\.(ts|tsx)$/.test(f));
    for (const f of sources) expect(readFileSync(f, 'utf8'), f).not.toMatch(/saturation|kappa|interrater|inter-rater/i);
  });

  it('AC-054 ningún texto de interfaz afirma que se alcanzó la saturación ni que un conteo indica importancia', () => {
    const texts = JSON.stringify({ es, helpContent });
    expect(texts).not.toMatch(/saturación (alcanzada|lograda)|se alcanzó la saturación|más frecuente(s)? (es|son) más importante/i);
  });
});

describe('DemoProvider (REQ-110)', () => {
  it('REQ-110 es determinista y no repite códigos existentes', async () => {
    const p = createDemoProvider();
    const segments = [
      { id: 's1', speaker: 'P01', text: 'Mi hija me ayudó con la contraseña.' },
      { id: 's2', speaker: 'P01', text: 'Prefiero la sucursal.' },
      { id: 's3', speaker: 'P01', text: 'Hoy llovió.' },
    ];
    const a = await p.suggestCodes({ segments, existingCodes: [], researchQuestions: [] });
    const b = await p.suggestCodes({ segments, existingCodes: [], researchQuestions: [] });
    expect(a).toEqual(b);
    expect(a.output.suggestions.map((s) => s.label)).toEqual(['Apoyo de otras personas', 'Menciones de seguridad, fraude y contraseñas', 'Preferencia por la atención presencial']);
    expect(a.output.suggestions.flatMap((s) => s.segmentIds)).not.toContain('s3');
    const c = await p.suggestCodes({ segments, existingCodes: [{ label: 'apoyo de OTRAS personas', definition: null }], researchQuestions: [] });
    expect(c.output.suggestions.map((s) => s.label)).not.toContain('Apoyo de otras personas');
  });

  it('REQ-111 los turnos de quien entrevista no se citan como evidencia de la persona participante', async () => {
    const p = createDemoProvider();
    const segments = [
      { id: 'q1', speaker: 'Investigadora', text: '¿Le preocupa el fraude o su contraseña?' },
      { id: 'q2', speaker: 'E:', text: '¿Va a la sucursal?' },
      { id: 'a1', speaker: 'P01', text: 'Sí, cambio la contraseña cada mes.' },
    ];
    const r = await p.suggestCodes({ segments, existingCodes: [], researchQuestions: [] });
    const ids = r.output.suggestions.flatMap((s) => s.segmentIds);
    expect(ids).toContain('a1');
    expect(ids).not.toContain('q1');
    expect(ids).not.toContain('q2');
    expect(r.output.suggestions.map((s) => s.label)).not.toContain('Preferencia por la atención presencial');
  });

  it('REQ-111 reconoce etiquetas habituales de quien entrevista sin confundir seudónimos', () => {
    for (const s of ['Investigadora', 'entrevistador', 'Entrevistadora:', 'E', 'I:', 'Moderadora']) expect(analysis.isInterviewerSpeaker(s)).toBe(true);
    for (const s of ['P01', 'Elena', 'Inés', 'E1', null, '']) expect(analysis.isInterviewerSpeaker(s)).toBe(false);
  });
});
