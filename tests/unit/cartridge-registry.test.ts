import { describe, expect, it } from 'vitest';
import { CartridgeRegistry, CartridgeValidationError } from '../../src/server/cartridges/registry.ts';
import { createProductionRegistry } from '../../src/cartridges/index.ts';
import { satisfies } from '../../src/shared/cartridge.ts';
import { dummyCartridge, invalidCartridge } from '../fixtures/cartridges/dummy.ts';

describe('registro de cartuchos (REQ-020, REQ-021, REQ-022)', () => {
  it('AC-010 carga un cartucho ficticio válido desde tests/fixtures', () => {
    const registry = new CartridgeRegistry();
    registry.register(dummyCartridge);
    expect(registry.get('test_dummy')?.manifest.name).toBe('Cartucho ficticio de prueba');
    expect(registry.list().map((c) => c.manifest.id)).toEqual(['test_dummy']);
  });

  it('AC-010 rechaza un cartucho inválido con un error legible que nombra cada problema', () => {
    const registry = new CartridgeRegistry();
    let error: unknown;
    try {
      registry.register(invalidCartridge);
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(CartridgeValidationError);
    const msg = (error as Error).message;
    expect(msg).toContain('test_invalid');
    expect(msg).toMatch(/version: .*versión semántica/);
    expect(msg).toMatch(/family/);
    expect(registry.list()).toHaveLength(0);
  });

  it('AC-010 rechaza fuentes metodológicas inexistentes, acciones faltantes y ids duplicados', () => {
    const registry = new CartridgeRegistry();
    const badRefs = { ...dummyCartridge, manifest: { ...dummyCartridge.manifest, id: 'test_refs', methodologyRefs: ['inventada2099'] } };
    expect(() => registry.register(badRefs)).toThrow(/fuente metodológica desconocida: «inventada2099»/);
    const noAction = { manifest: { ...dummyCartridge.manifest, id: 'test_noaction' }, actions: {} };
    expect(() => registry.register(noAction)).toThrow(/falta la acción de la capacidad «summarize_purpose»/);
    registry.register(dummyCartridge);
    expect(() => registry.register(dummyCartridge)).toThrow(/ya existe un cartucho registrado/);
  });

  it('AC-010 rechaza un cartucho incompatible con la versión del núcleo', () => {
    const registry = new CartridgeRegistry('0.1.0');
    const future = { ...dummyCartridge, manifest: { ...dummyCartridge.manifest, compatibility: { core: '^2.0.0', cartridges: [] } } };
    expect(() => registry.register(future)).toThrow(/requiere núcleo \^2\.0\.0/);
  });

  it('el registro de producción contiene solo el cartucho de entrevista semiestructurada (REQ-003)', () => {
    expect(createProductionRegistry().list().map((c) => c.manifest.id)).toEqual(['semi_structured_interview']);
  });

  it('satisfies interpreta rangos ^X.Y.Z', () => {
    expect(satisfies('0.1.3', '^0.1.0')).toBe(true);
    expect(satisfies('0.2.0', '^0.1.0')).toBe(false);
    expect(satisfies('1.4.0', '^1.2.0')).toBe(true);
    expect(satisfies('2.0.0', '^1.2.0')).toBe(false);
    expect(satisfies('1.2.0', '1.2.0')).toBe(true);
  });
});
