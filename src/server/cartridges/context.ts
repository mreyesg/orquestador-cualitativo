import type { Db } from '../db/index.ts';
import type { CartridgeManifest } from '../../shared/cartridge.ts';
import type { DossierFieldKey, FieldStatus } from '../../shared/dossier.ts';
import { getFields, setFields } from '../repositories/projects.ts';

export class CartridgeAccessError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CartridgeAccessError';
  }
}

/**
 * Acceso de un cartucho al expediente, limitado a lo que declara en su manifiesto.
 * Cada escritura queda en la bitácora a nombre del cartucho y de la persona que la inició.
 */
export interface CartridgeContext {
  readonly projectId: string;
  readField(key: DossierFieldKey): { value: string | null; status: FieldStatus };
  writeField(key: DossierFieldKey, value: string | null, status: FieldStatus): void;
}

export function createCartridgeContext(db: Db, manifest: CartridgeManifest, projectId: string): CartridgeContext {
  return {
    projectId,
    readField(key) {
      if (!manifest.reads.fields.includes(key)) {
        throw new CartridgeAccessError(`El cartucho «${manifest.id}» no declara lectura del campo «${key}»`);
      }
      const f = getFields(db, projectId).find((x) => x.key === key);
      return { value: f?.value ?? null, status: f?.status ?? 'unknown' };
    },
    writeField(key, value, status) {
      if (!manifest.writes.fields.includes(key)) {
        throw new CartridgeAccessError(`El cartucho «${manifest.id}» no declara escritura del campo «${key}»`);
      }
      setFields(db, projectId, [{ key, value, status }], { actor: 'human', actorLabel: `cartridge:${manifest.id}` });
    },
  };
}
