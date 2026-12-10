import { readZipEntries } from "./zip";
import { decodeEntities, textOfTag } from "./xml";

export function extractDocx(data: ArrayBuffer | Uint8Array): string {
  const entries = readZipEntries(data, (n) => /^word\/(document|footnotes|endnotes|header\d*|footer\d*|comments)\.xml$/.test(n));
  const parts: string[] = [];
  const main = entries.get(`word/document.xml`);
  if (main) parts.push(paragraphsOf(main));
  for (const [name, xml] of entries) if (name !== `word/document.xml`) parts.push(paragraphsOf(xml));
  return parts.filter((p) => p.length > 0).join(`\n`);
}

function paragraphsOf(xml: string): string {
  return xml
    .split(`</w:p>`)
    .map((p) => textOfTag(p, `w:t`).join(``))
    .filter((p) => p.trim().length > 0)
    .join(`\n`);
}

export function extractXlsx(data: ArrayBuffer | Uint8Array): string {
  const entries = readZipEntries(data, (n) => n === `xl/sharedStrings.xml` || n === `xl/workbook.xml` || /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
  const out: string[] = [];
  const wb = entries.get(`xl/workbook.xml`);
  if (wb) {
    const re = /<sheet\s[^>]*?name="([^"]*)"/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(wb)) !== null) out.push(decodeEntities(m[1]));
  }
  const shared = entries.get(`xl/sharedStrings.xml`);
  if (shared) {
    for (const si of shared.split(`</si>`)) {
      const text = textOfTag(si, `t`).join(``);
      if (text.trim().length > 0) out.push(text);
    }
  }
  for (const [name, xml] of entries) {
    if (!name.startsWith(`xl/worksheets/`)) continue;
    // chaines directement ecrites dans les cellules
    const re = /<is>([\s\S]*?)<\/is>/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(xml)) !== null) {
      const t = textOfTag(m[1], `t`).join(``);
      if (t.trim().length > 0) out.push(t);
    }
  }
  return out.join(`\n`);
}

export function extractPptx(data: ArrayBuffer | Uint8Array): string {
  const entries = readZipEntries(data, (n) => /^ppt\/(slides\/slide\d+|notesSlides\/notesSlide\d+)\.xml$/.test(n));
  const names = [...entries.keys()].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const out: string[] = [];
  for (const n of names) {
    const xml = entries.get(n) ?? ``;
    const text = xml
      .split(`</a:p>`)
      .map((p) => textOfTag(p, `a:t`).join(``))
      .filter((p) => p.trim().length > 0)
      .join(`\n`);
    if (text) out.push(text);
  }
  return out.join(`\n`);
}
