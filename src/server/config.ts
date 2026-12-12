import { resolve } from 'node:path';

export interface ServerConfig {
  host: string;
  port: number;
  dataDir: string;
  /** Carpeta del cliente compilado que sirve el propio servidor (solo e2e, D-046). */
  clientDir: string | null;
}

/** Lee la configuración del entorno. Por defecto escucha solo en 127.0.0.1 (REQ-135). */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  return {
    host: env.HOST ?? '127.0.0.1',
    port: Number(env.PORT ?? 3001),
    dataDir: resolve(env.DATA_DIR ?? 'data'),
    clientDir: env.CLIENT_DIR ? resolve(env.CLIENT_DIR) : null,
  };
}
