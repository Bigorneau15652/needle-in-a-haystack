import { extractCanvas, extractSketchnote } from "./json";
import { extractMarkdown, type Extracted } from "./markdown";
import { extractDocx, extractPptx, extractXlsx } from "./office";

export type { Extracted } from "./markdown";

export const TEXT_EXTS = new Set([`md`, `markdown`, `txt`, `csv`]);
export const JSON_EXTS = new Set([`sketchnote`, `canvas`]);
export const OFFICE_EXTS = new Set([`docx`, `xlsx`, `pptx`]);
export const PDF_EXTS = new Set([`pdf`]);

export type PdfReader = (data: ArrayBuffer) => Promise<string>;

export interface Source {
  ext: string;
  readText: () => Promise<string>;
  readBinary: () => Promise<ArrayBuffer>;
}

export function isIndexable(ext: string): boolean {
  return TEXT_EXTS.has(ext) || JSON_EXTS.has(ext) || OFFICE_EXTS.has(ext) || PDF_EXTS.has(ext);
}

export function isDocumentExt(ext: string): boolean {
  return OFFICE_EXTS.has(ext) || PDF_EXTS.has(ext);
}

export async function extractContent(src: Source, pdf?: PdfReader): Promise<Extracted> {
  const ext = src.ext.toLowerCase();
  try {
    if (ext === `md` || ext === `markdown`) return extractMarkdown(await src.readText());
    if (ext === `txt` || ext === `csv`) return { text: await src.readText(), headings: [] };
    if (ext === `sketchnote`) return { text: extractSketchnote(await src.readText()), headings: [] };
    if (ext === `canvas`) return { text: extractCanvas(await src.readText()), headings: [] };
    if (ext === `docx`) return { text: extractDocx(await src.readBinary()), headings: [] };
    if (ext === `xlsx`) return { text: extractXlsx(await src.readBinary()), headings: [] };
    if (ext === `pptx`) return { text: extractPptx(await src.readBinary()), headings: [] };
    if (ext === `pdf` && pdf) return { text: await pdf(await src.readBinary()), headings: [] };
  } catch {
    // un fichier illisible ne doit jamais bloquer l indexation des autres
  }
  return { text: ``, headings: [] };
}
