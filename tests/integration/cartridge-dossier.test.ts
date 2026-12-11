import { afterEach, describe, expect, it } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { CartridgeRegistry } from '../../src/server/cartridges/registry.ts';
import { createCartridgeContext, CartridgeAccessError } from '../../src/server/cartridges/context.ts';
import { createProject, setFields } from '../../src/server/repositories/projects.ts';
import { listAudit } from '../../src/server/audit.ts';
import { dummyCartridge } from '../fixtures/cartridges/dummy.ts';
import { makeTestApp } from '../helpers.ts';

let ctx: ReturnType<typeof makeTestApp> | undefined;
afterEach(async () => {
  await ctx?.close();
  ctx = undefined;
});

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

describe('cartucho ficticio y expediente (REQ-022, REQ-003)', () => {
  it('AC-011 el núcleo descubre el cartucho y este lee y escribe el expediente a través del contrato', () => {
    ctx = makeTestApp();
    const registry = new CartridgeRegistry();
    registry.register(dummyCartridge);
    const cartridge = registry.get('test_dummy')!;
    const project = createProject(ctx.db, { title: 'Proyecto sintético' });
    setFields(ctx.db, project.id, [{ key: 'purpose', value: 'Comprender experiencias con servicios digitales', status: 'confirmed' }]);

    const context = createCartridgeContext(ctx.db, cartridge.manifest, project.id);
    const result = cartridge.actions.summarize_purpose!(context, undefined);
    expect(result).toEqual({ value: 'Resumen: Comprender experiencias con servicios digitales', status: 'pending' });

    const audit = listAudit(ctx.db, project.id);
    const write = audit.find((e) => e.action === 'dossier.field_updated' && e.entityId === 'summary');
    expect(write?.actorLabel).toBe('cartridge:test_dummy');
  });

  it('AC-011 el contrato impide leer o escribir campos no declarados', () => {
    ctx = makeTestApp();
    const project = createProject(ctx.db, { title: 'Proyecto sintético' });
    const context = createCartridgeContext(ctx.db, dummyCartridge.manifest, project.id);
    expect(() => context.readField('population')).toThrow(CartridgeAccessError);
    expect(() => context.writeField('purpose', 'x', 'confirmed')).toThrow(/no declara escritura/);
  });

  it('AC-011 el cartucho ficticio no aparece en la interfaz de producción', async () => {
    ctx = makeTestApp();
    const res = await ctx.app.inject({ method: 'GET', url: '/api/cartridges' });
    const ids = (res.json() as { id: string }[]).map((c) => c.id);
    expect(ids).toEqual(['semi_structured_interview']);
    for (const file of walk('src')) {
      const text = readFileSync(file, 'utf8');
      expect(text, file).not.toContain('test_dummy');
      expect(text, file).not.toMatch(/tests[\\/]fixtures/);
    }
  });

  it('la capacidad del cartucho de entrevista informa el contexto mínimo faltante sin bloquear', async () => {
    ctx = makeTestApp();
    const { createProductionRegistry } = await import('../../src/cartridges/index.ts');
    const interview = createProductionRegistry().get('semi_structured_interview')!;
    const project = createProject(ctx.db, { title: 'Proyecto sintético' });
    setFields(ctx.db, project.id, [{ key: 'purpose', value: 'p', status: 'confirmed' }, { key: 'population', value: null, status: 'not_applicable' }]);
    const missing = interview.actions['context.missing_inputs']!(createCartridgeContext(ctx.db, interview.manifest, project.id), undefined);
    expect((missing as { field: string }[]).map((m) => m.field)).toEqual(['problem']);
  });
});
