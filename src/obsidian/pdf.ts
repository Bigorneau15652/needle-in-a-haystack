import { loadPdfJs } from "obsidian";

const MAX_PAGES = 400;

interface PdfTextItem {
  str?: string;
}

interface PdfPage {
  getTextContent(): Promise<{ items: PdfTextItem[] }>;
  cleanup?: () => void;
}

interface PdfDocument {
  numPages: number;
  getPage(n: number): Promise<PdfPage>;
  destroy?: () => Promise<void>;
}

interface PdfJsLib {
  getDocument(src: { data: Uint8Array }): { promise: Promise<PdfDocument> };
}

/** Lit le texte d un PDF avec le lecteur PDF deja integre a Obsidian (aucune dependance en plus). */
export async function readPdf(data: ArrayBuffer): Promise<string> {
  const pdfjs = (await loadPdfJs()) as PdfJsLib;
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
  try {
    const pages = Math.min(pdf.numPages, MAX_PAGES);
    const parts: string[] = [];
    for (let i = 1; i <= pages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      parts.push(content.items.map((it) => it.str ?? ``).join(` `));
      page.cleanup?.();
    }
    return parts.join(`\n`);
  } finally {
    await pdf.destroy?.();
  }
}
