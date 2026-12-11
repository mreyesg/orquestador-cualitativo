import { describe, expect, it } from 'vitest';
import { join, resolve } from 'node:path';
import { resolveProjectPath, UnsafePathError } from '../../src/server/storage/paths.ts';

const DATA = resolve('tmp-data');
const PID = '3f2b8c1e-1d2a-4b5c-9e8f-0a1b2c3d4e5f';

describe('rutas de archivos de proyecto (REQ-132)', () => {
  it('AC-014 resuelve rutas relativas dentro de data/projects/<projectId>/', () => {
    expect(resolveProjectPath(DATA, PID, 'audio/s1.webm')).toBe(join(DATA, 'projects', PID, 'audio', 's1.webm'));
  });

  it.each([
    '../otro/archivo.txt',
    'audio/../../escape.txt',
    '..\\..\\windows\\system.ini',
    '/etc/passwd',
    'C:\\Windows\\win.ini',
    'C:/Windows/win.ini',
    'c:relativo-a-unidad.txt',
    '\\\\servidor\\recurso\\f.txt',
    '..',
    'a/\0b',
    '',
    '.',
  ])('AC-014 rechaza la ruta %j', (p) => {
    expect(() => resolveProjectPath(DATA, PID, p)).toThrow(UnsafePathError);
  });

  it('AC-014 rechaza identificadores de proyecto que no son UUID', () => {
    expect(() => resolveProjectPath(DATA, '../x', 'a.txt')).toThrow(UnsafePathError);
    expect(() => resolveProjectPath(DATA, '..', 'a.txt')).toThrow(UnsafePathError);
  });
});
