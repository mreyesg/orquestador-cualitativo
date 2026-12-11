import { describe, expect, it } from 'vitest';
import { applyDecisions, computeAlignment, proposeChanges, type DecidedChange, type MatrixItem } from '../../src/shared/guide.ts';

const RQ1 = '11111111-1111-4111-8111-111111111111';
const RQ2 = '22222222-2222-4222-8222-222222222222';
const RQ3 = '33333333-3333-4333-8333-333333333333';
const item = (id: string, position: number, text: string, extra: Partial<MatrixItem> = {}): MatrixItem => ({
  id, position, text, itemType: 'main', researchQuestionId: null, objectiveId: null, expectedEvidence: null, languageNotes: null, estimatedMinutes: null, ...extra,
});

describe('matriz de alineación (REQ-070, REQ-071)', () => {
  it('AC-028 señala preguntas de investigación sin ninguna pregunta de entrevista asociada', () => {
    const items = [
      item('a', 1, '¿Podría contarme sobre usted?', { itemType: 'opening' }),
      item('b', 2, '¿Cómo vive los trámites en línea?', { researchQuestionId: RQ1, expectedEvidence: 'Relatos de experiencia' }),
      item('c', 3, '¿Qué hace cuando falla el sistema?', { researchQuestionId: RQ1 }),
      item('d', 4, '¿Algo más?', { itemType: 'closing' }),
    ];
    const a = computeAlignment(items, [RQ1, RQ2, RQ3]);
    expect(a.uncoveredQuestionIds).toEqual([RQ2, RQ3]);
    expect(a.unlinkedItemIds).toEqual([]);
    expect(a.estimatedMinutes).toBe(3 + 6 + 6 + 3);
    expect(a.rows.find((r) => r.id === 'd')?.risks).toEqual(['closed']);
  });

  it('AC-028 sin preguntas de investigación vinculadas, todas quedan sin cobertura', () => {
    const a = computeAlignment([item('a', 1, '¿Cómo fue?')], [RQ1]);
    expect(a.uncoveredQuestionIds).toEqual([RQ1]);
    expect(a.unlinkedItemIds).toEqual(['a']);
  });
});

describe('propuestas y aplicación de decisiones (REQ-065, REQ-066)', () => {
  const items = [
    item('a', 1, '¿Qué servicios usa y cómo se siente al usarlos?', { researchQuestionId: RQ1 }),
    item('b', 2, '¿Usa la banca en línea?'),
    item('c', 3, '¿Hay algo más que quiera añadir?', { itemType: 'closing' }),
    item('d', 4, '¿Qué servicios digitales utiliza con más frecuencia?'),
    item('e', 5, '¿Qué servicios digitales usa con más frecuencia?'),
  ];

  it('genera dividir, revisar, mover, eliminar duplicados y añadir para vacíos', () => {
    const { changes, diagnosis } = proposeChanges(items, [RQ1, RQ2], { availableDuration: '20 minutos', sensitiveTopics: null });
    const kinds = changes.map((c) => `${c.changeKind}:${c.guideItemId ?? c.researchQuestionId}`);
    expect(kinds).toEqual(['delete:e', 'split:a', 'revise:b', 'revise:c', 'move:c', `add:${RQ2}`]);
    expect(changes[1]!.proposedText).toBe('¿Qué servicios usa?\n¿Cómo se siente al usarlos?');
    expect(changes[2]!.proposedText).toBeNull();
    expect(diagnosis).toMatchObject({ itemCount: 5, duplicates: 1, uncoveredQuestions: 1, availableMinutes: 20, exceedsAvailable: true });
  });

  it('aplica solo lo aceptado o editado y no toca la base', () => {
    const { changes } = proposeChanges(items, [RQ1, RQ2], { availableDuration: null, sensitiveTopics: null });
    const decided: DecidedChange[] = changes.map((c) => {
      if (c.changeKind === 'split') return { ...c, decision: 'accepted', finalText: null };
      if (c.changeKind === 'revise' && c.guideItemId === 'b') return { ...c, decision: 'modified', finalText: '¿Cómo usa la banca en línea?' };
      if (c.changeKind === 'add') return { ...c, decision: 'modified', finalText: '¿Qué estrategias usa cuando falla?' };
      if (c.changeKind === 'delete' || c.changeKind === 'move') return { ...c, decision: 'accepted', finalText: null };
      return { ...c, decision: 'rejected', finalText: null };
    });
    const before = JSON.stringify(items);
    const out = applyDecisions(items, decided);
    expect(JSON.stringify(items)).toBe(before);
    expect(out.map((i) => i.text)).toEqual([
      '¿Qué servicios usa?',
      '¿Cómo se siente al usarlos?',
      '¿Cómo usa la banca en línea?',
      '¿Qué servicios digitales utiliza con más frecuencia?',
      '¿Qué estrategias usa cuando falla?',
      '¿Hay algo más que quiera añadir?',
    ]);
    expect(out[4]!.researchQuestionId).toBe(RQ2);
    expect(out.map((i) => i.position)).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('no aplica con cambios pendientes ni acepta cambios sin texto', () => {
    const { changes } = proposeChanges(items, [], { availableDuration: null, sensitiveTopics: null });
    expect(() => applyDecisions(items, changes.map((c) => ({ ...c, decision: 'pending', finalText: null })))).toThrow(/sin decidir/);
    expect(() => applyDecisions(items, changes.map((c) => ({ ...c, decision: 'accepted', finalText: null })))).toThrow(/no tiene texto/);
  });
});
