import { unzipSync } from "fflate";

/** Taille maximale d une entree decompressee (protection contre les archives piegees). */
export const MAX_ENTRY_BYTES = 40 * 1024 * 1024;
export const MAX_TOTAL_BYTES = 120 * 1024 * 1024;

export function readZipEntries(data: ArrayBuffer | Uint8Array, wanted: (name: string) => boolean): Map<string, string> {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
  let total = 0;
  const files = unzipSync(bytes, {
    filter: (f) => {
      if (!wanted(f.name)) return false;
      if (f.originalSize > MAX_ENTRY_BYTES) return false;
      total += f.originalSize;
      return total <= MAX_TOTAL_BYTES;
    },
  });
  const decoder = new TextDecoder(`utf-8`);
  const out = new Map<string, string>();
  for (const [name, content] of Object.entries(files)) out.set(name, decoder.decode(content));
  return out;
}
