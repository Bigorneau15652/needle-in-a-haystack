import { strToU8, zipSync } from "fflate";
import type { DocRecord } from "../src/core/types";
import { extOf, folderOf, nameOf } from "../src/core/normalize";

export function doc(path: string, extra: Partial<DocRecord> = {}): DocRecord {
  return {
    id: path,
    path,
    name: nameOf(path),
    ext: extOf(path),
    folder: folderOf(path),
    ctime: Date.parse(`2026-01-10T10:00:00`),
    mtime: Date.parse(`2026-06-10T10:00:00`),
    size: 1000,
    tags: [],
    properties: {},
    links: [],
    headings: [],
    bookmarked: false,
    content: ``,
    ...extra,
  };
}

export function makeDocx(paragraphs: string[]): Uint8Array {
  const body = paragraphs.map((p) => `<w:p><w:r><w:t xml:space="preserve">${p}</w:t></w:r></w:p>`).join(``);
  const xml = `<?xml version="1.0"?><w:document xmlns:w="x"><w:body>${body}</w:body></w:document>`;
  return zipSync({ [`word/document.xml`]: strToU8(xml) });
}

export function makeXlsx(sheet: string, strings: string[]): Uint8Array {
  const wb = `<workbook><sheets><sheet name="${sheet}" sheetId="1"/></sheets></workbook>`;
  const ss = `<sst>${strings.map((s) => `<si><t>${s}</t></si>`).join(``)}</sst>`;
  return zipSync({ [`xl/workbook.xml`]: strToU8(wb), [`xl/sharedStrings.xml`]: strToU8(ss) });
}
