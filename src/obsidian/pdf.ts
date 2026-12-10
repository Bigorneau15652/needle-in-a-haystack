import { loadPdfJs } from "obsidian";

const MAX_PAGES = 400;

interface PdfTextItem {
  str?: string;
}

/** Lit le texte d un PDF avec le lecteur PDF deja integre a Obsidian (aucune dependance en plus). */
export async function readPdf(data: ArrayBuffer): Promise<string> {
  const pdfjs = await loadPdfJs();
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(data) }).promise;
  try {
    const pages = Math.min(pdf.numPages as number, MAX_PAGES);
    const parts: string[] = [];
    for (let i = 1; i <= pages; i++) {
      const page = await pdf.getPage(i);
      const content = await page.getTextContent();
      parts.push((content.items as PdfTextItem[]).map((it) => it.str ?? ``).join(` `));
      page.cleanup?.();
    }
    return parts.join(`\n`);
  } finally {
    await pdf.destroy?.();
  }
}
