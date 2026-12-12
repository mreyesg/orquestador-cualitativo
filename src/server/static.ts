import { readFile, stat } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import type { FastifyInstance } from 'fastify';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.map': 'application/json; charset=utf-8',
};

/**
 * Sirve el cliente ya compilado desde el mismo proceso que la API (D-046). Solo se activa con
 * `CLIENT_DIR` (lo usan las pruebas e2e); en desarrollo el cliente lo sirve Vite. Nunca sale de
 * la carpeta indicada; cualquier ruta que no sea un archivo devuelve index.html (router con hash).
 */
export function registerStaticClient(app: FastifyInstance, clientDir: string) {
  const root = resolve(clientDir);
  app.get('/*', async (req, reply) => {
    const url = decodeURIComponent((req.params as { '*': string })['*'] ?? '');
    if (url === 'api' || url.startsWith('api/')) return reply.code(404).send({ error: 'Ruta no encontrada' });
    let file = resolve(join(root, url));
    if (file !== root && !file.startsWith(root + sep)) return reply.code(404).send({ error: 'Ruta no encontrada' });
    const isFile = await stat(file).then((s) => s.isFile(), () => false);
    if (!isFile) file = join(root, 'index.html');
    const body = await readFile(file);
    return reply.type(TYPES[extname(file)] ?? 'application/octet-stream').send(body);
  });
}
