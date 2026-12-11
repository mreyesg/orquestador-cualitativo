import { describe, expect, it } from 'vitest';
import { diffItems } from '../../src/shared/guide.ts';

describe('diff entre versiones de la guía (REQ-082)', () => {
  it('versiones iguales: todo se conserva', () => {
    expect(diffItems(['¿A?', '¿B?'], ['¿A?', '¿B?']).map((r) => r.kind)).toEqual(['same', 'same']);
  });

  it('detecta cambios, adiciones y eliminaciones en su lugar', () => {
    const rows = diffItems(['¿Uno?', '¿Usa la banca?', '¿Tres?', '¿Cuatro?'], ['¿Uno?', '¿Cómo usa la banca?', '¿Cuatro?', '¿Cinco?']);
    expect(rows).toEqual([
      { kind: 'same', before: '¿Uno?', after: '¿Uno?' },
      { kind: 'changed', before: '¿Usa la banca?', after: '¿Cómo usa la banca?' },
      { kind: 'removed', before: '¿Tres?', after: null },
      { kind: 'same', before: '¿Cuatro?', after: '¿Cuatro?' },
      { kind: 'added', before: null, after: '¿Cinco?' },
    ]);
  });

  it('ignora diferencias de mayúsculas y espacios', () => {
    expect(diffItems(['¿Qué  servicios usa?'], ['¿qué servicios usa?'])[0]!.kind).toBe('same');
  });

  it('desde y hacia listas vacías', () => {
    expect(diffItems([], ['¿A?'])).toEqual([{ kind: 'added', before: null, after: '¿A?' }]);
    expect(diffItems(['¿A?'], [])).toEqual([{ kind: 'removed', before: '¿A?', after: null }]);
  });
});
