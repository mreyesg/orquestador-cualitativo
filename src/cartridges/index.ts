import { CartridgeRegistry } from '../server/cartridges/registry.ts';
import { semiStructuredInterview } from './semi_structured_interview/index.ts';

/** Cartuchos de producción. Solo existe uno funcional (REQ-003). */
export const PRODUCTION_CARTRIDGES = [semiStructuredInterview];

export function createProductionRegistry(): CartridgeRegistry {
  const registry = new CartridgeRegistry();
  for (const c of PRODUCTION_CARTRIDGES) registry.register(c);
  return registry;
}
