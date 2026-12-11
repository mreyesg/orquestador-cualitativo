import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { projectRoot, resolveProjectPath } from './paths.ts';

/** Adaptador de almacenamiento de archivos por proyecto (§4.1). */
export interface StorageAdapter {
  write(projectId: string, relPath: string, data: Uint8Array | string): Promise<void>;
  read(projectId: string, relPath: string): Promise<Buffer>;
  remove(projectId: string, relPath: string): Promise<void>;
  removeProject(projectId: string): Promise<void>;
  /** Ruta absoluta validada, para herramientas locales que leen el archivo (p. ej. transcripción local). */
  absolutePath(projectId: string, relPath: string): string;
}

export class LocalStorageAdapter implements StorageAdapter {
  constructor(private readonly dataDir: string) {}

  async write(projectId: string, relPath: string, data: Uint8Array | string) {
    const full = resolveProjectPath(this.dataDir, projectId, relPath);
    await mkdir(dirname(full), { recursive: true });
    await writeFile(full, data);
  }

  read(projectId: string, relPath: string) {
    return readFile(resolveProjectPath(this.dataDir, projectId, relPath));
  }

  async remove(projectId: string, relPath: string) {
    await rm(resolveProjectPath(this.dataDir, projectId, relPath), { force: true });
  }

  absolutePath(projectId: string, relPath: string) {
    return resolveProjectPath(this.dataDir, projectId, relPath);
  }

  async removeProject(projectId: string) {
    await rm(projectRoot(this.dataDir, projectId), { recursive: true, force: true });
  }
}
