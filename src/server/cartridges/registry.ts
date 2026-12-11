import { CORE_VERSION, CartridgeManifest, satisfies } from '../../shared/cartridge.ts';
import { SOURCE_IDS } from '../../methodology/library.ts';
import type { CartridgeContext } from './context.ts';

export type CartridgeAction = (ctx: CartridgeContext, input: unknown) => unknown;

/** Un cartucho: manifiesto declarativo (validado con Zod) + acciones que implementan sus capacidades. */
export interface Cartridge {
  manifest: CartridgeManifest;
  actions: Record<string, CartridgeAction>;
}

export class CartridgeValidationError extends Error {
  constructor(
    readonly cartridgeId: string,
    readonly issues: string[],
  ) {
    super(`Cartucho «${cartridgeId}» rechazado:\n  - ${issues.join('\n  - ')}`);
    this.name = 'CartridgeValidationError';
  }
}

/** Registro de cartuchos: valida cada cartucho contra el contrato al cargarlo (REQ-021). */
export class CartridgeRegistry {
  private readonly items = new Map<string, Cartridge>();

  constructor(private readonly coreVersion: string = CORE_VERSION) {}

  register(candidate: unknown): Cartridge {
    const c = candidate as Partial<Cartridge> | null | undefined;
    const rawId = (c?.manifest as { id?: unknown } | undefined)?.id;
    const label = typeof rawId === 'string' ? rawId : '(sin id)';
    const parsed = CartridgeManifest.safeParse(c?.manifest);
    if (!parsed.success) {
      throw new CartridgeValidationError(
        label,
        parsed.error.issues.map((i) => `${i.path.join('.') || 'manifest'}: ${i.message}`),
      );
    }
    const m = parsed.data;
    const issues: string[] = [];
    if (this.items.has(m.id)) issues.push(`ya existe un cartucho registrado con id «${m.id}»`);
    if (!satisfies(this.coreVersion, m.compatibility.core)) {
      issues.push(`compatibility.core: requiere núcleo ${m.compatibility.core}, el núcleo es ${this.coreVersion}`);
    }
    const allRefs = [...m.methodologyRefs, ...m.tutorial.flatMap((t) => t.sourceIds)];
    for (const ref of new Set(allRefs)) {
      if (!SOURCE_IDS.has(ref)) issues.push(`fuente metodológica desconocida: «${ref}»`);
    }
    for (const ep of m.entryPoints) {
      for (const f of ep.minimalFields) {
        if (!m.inputRequirements.some((r) => r.field === f)) issues.push(`entryPoints.${ep.id}: «${f}» no figura en inputRequirements`);
      }
    }
    for (const { field } of m.inputRequirements) {
      if (!m.reads.fields.includes(field)) issues.push(`inputRequirements: «${field}» no figura en reads.fields`);
    }
    const actions = c?.actions;
    if (!actions || typeof actions !== 'object') {
      issues.push('actions: falta el objeto de acciones');
    } else {
      for (const cap of m.capabilities) {
        if (typeof actions[cap.id] !== 'function') issues.push(`actions: falta la acción de la capacidad «${cap.id}»`);
      }
      for (const key of Object.keys(actions)) {
        if (!m.capabilities.some((cap) => cap.id === key)) issues.push(`actions: «${key}» no está declarada en capabilities`);
      }
    }
    for (const dep of m.compatibility.cartridges) {
      const other = this.items.get(dep.id);
      if (other && !satisfies(other.manifest.version, dep.versionRange)) {
        issues.push(`compatibility.cartridges: requiere ${dep.id} ${dep.versionRange}, registrado ${other.manifest.version}`);
      }
    }
    if (issues.length) throw new CartridgeValidationError(m.id, issues);
    const cartridge: Cartridge = { manifest: m, actions: actions as Record<string, CartridgeAction> };
    this.items.set(m.id, cartridge);
    return cartridge;
  }

  get(id: string): Cartridge | undefined {
    return this.items.get(id);
  }

  list(): Cartridge[] {
    return [...this.items.values()];
  }
}
