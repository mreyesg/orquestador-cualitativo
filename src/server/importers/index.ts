import mammoth from 'mammoth';

/** Adaptador de importación de documentos (§4.1). Convierte un archivo en texto plano. */
export interface DocumentImporter {
  readonly extensions: string[];
  toText(data: Buffer): Promise<string>;
}

export class UnsupportedFormatError extends Error {
  constructor(filename: string) {
    super(`Formato no admitido: ${filename}. Usa texto pegado, .md, .txt o .docx`);
    this.name = 'UnsupportedFormatError';
  }
}

const plainText: DocumentImporter = {
  extensions: ['.txt', '.md'],
  async toText(data) {
    return data.toString('utf8').replace(/^\uFEFF/, '');
  },
};

/** .docx mediante mammoth (REQ-061). Solo texto: se descartan imágenes y estilos. */
const docx: DocumentImporter = {
  extensions: ['.docx'],
  async toText(data) {
    const { value } = await mammoth.extractRawText({ buffer: data });
    return value;
  },
};

const IMPORTERS = [plainText, docx];

export function importerFor(filename: string): DocumentImporter {
  const lower = filename.toLowerCase();
  const found = IMPORTERS.find((i) => i.extensions.some((ext) => lower.endsWith(ext)));
  if (!found) throw new UnsupportedFormatError(filename);
  return found;
}
