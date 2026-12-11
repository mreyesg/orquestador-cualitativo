import { isAbsolute, join, relative, resolve, sep, win32, posix } from 'node:path';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class UnsafePathError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnsafePathError';
  }
}

/** Carpeta de un proyecto: <dataDir>/projects/<projectId>. Rechaza ids que no sean UUID. */
export function projectRoot(dataDir: string, projectId: string): string {
  if (!UUID.test(projectId)) throw new UnsafePathError(`Identificador de proyecto inválido: ${projectId}`);
  return join(resolve(dataDir), 'projects', projectId.toLowerCase());
}

/**
 * Resuelve una ruta relativa dentro de data/projects/<projectId>/ (REQ-132).
 * Rechaza rutas absolutas (POSIX, unidades de Windows, UNC), segmentos «..», bytes nulos
 * y cualquier resultado que quede fuera de la carpeta del proyecto.
 */
export function resolveProjectPath(dataDir: string, projectId: string, relPath: string): string {
  const root = projectRoot(dataDir, projectId);
  if (typeof relPath !== 'string' || relPath.trim() === '') throw new UnsafePathError('Ruta vacía');
  if (relPath.includes('\0')) throw new UnsafePathError('La ruta contiene un byte nulo');
  if (isAbsolute(relPath) || posix.isAbsolute(relPath) || win32.isAbsolute(relPath) || /^[a-zA-Z]:/.test(relPath)) {
    throw new UnsafePathError(`No se admiten rutas absolutas: ${relPath}`);
  }
  if (relPath.split(/[\\/]+/).some((seg) => seg === '..')) {
    throw new UnsafePathError(`No se admite «..» en la ruta: ${relPath}`);
  }
  const full = resolve(root, relPath);
  const rel = relative(root, full);
  if (rel === '' || rel.startsWith('..') || isAbsolute(rel) || rel.split(sep)[0] === '..') {
    throw new UnsafePathError(`La ruta queda fuera del proyecto: ${relPath}`);
  }
  return full;
}
