import { describe, expect, it } from 'vitest';
import { computeIndicator } from '../../src/shared/indicator.ts';
import { FieldStatus, DOSSIER_FIELD_KEYS } from '../../src/shared/dossier.ts';
import { openDatabase } from '../../src/server/db/index.ts';
import { addListItem, createProject, getProject, setFields } from '../../src/server/repositories/projects.ts';

describe('estados de campo e indicador metodológico (REQ-031, REQ-032)', () => {
  it('AC-012 los estados admitidos son exactamente unknown, not_applicable, pending y confirmed', () => {
    expect(FieldStatus.options).toEqual(['unknown', 'not_applicable', 'pending', 'confirmed']);
  });

  it('AC-012 cada campo escalar del expediente acepta los cuatro estados', () => {
    const db = openDatabase(':memory:');
    const p = createProject(db, { title: 'Proyecto sintético' });
    expect(p.fields.map((f) => f.key)).toEqual([...DOSSIER_FIELD_KEYS]);
    for (const key of DOSSIER_FIELD_KEYS) {
      for (const status of FieldStatus.options) {
        const fields = setFields(db, p.id, [{ key, value: status === 'unknown' ? null : 'texto', status }]);
        expect(fields.find((f) => f.key === key)?.status).toBe(status);
      }
    }
  });

  it('AC-012 el indicador se calcula desde los estados y nunca bloquea', () => {
    expect(computeIndicator(['unknown', 'unknown'])).toMatchObject({ level: 'not_started', resolved: 0, blocking: false });
    expect(computeIndicator(['confirmed', 'pending', 'unknown'])).toMatchObject({
      level: 'in_progress', resolved: 1, total: 3, counts: { confirmed: 1, pending: 1, unknown: 1, not_applicable: 0 }, blocking: false,
    });
    expect(computeIndicator(['confirmed', 'not_applicable'])).toMatchObject({ level: 'documented', resolved: 2, blocking: false });
    expect(computeIndicator([])).toMatchObject({ level: 'not_started', blocking: false });
  });

  it('AC-012 un expediente sin completar permite seguir operando y el indicador refleja los cambios', () => {
    const db = openDatabase(':memory:');
    const p = createProject(db, { title: 'Proyecto sintético' });
    expect(p.indicator.level).toBe('not_started');
    setFields(db, p.id, [{ key: 'purpose', value: 'x', status: 'pending' }]);
    const after = getProject(db, p.id);
    expect(after.indicator.level).toBe('in_progress');
    expect(after.pendingDecisions).toBe(1);
    addListItem(db, 'research-questions', p.id, { text: '¿Cómo…?' });
    expect(getProject(db, p.id).pendingDecisions).toBe(2);
  });
});
