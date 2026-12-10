const ENTITIES: Record<string, string> = {
  amp: `&`,
  lt: `<`,
  gt: `>`,
  quot: `"`,
  apos: `'`,
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|[a-z]+);/g, (m, g: string) => {
    if (g.startsWith(`#x`)) return safeChar(parseInt(g.slice(2), 16), m);
    if (g.startsWith(`#`)) return safeChar(parseInt(g.slice(1), 10), m);
    return ENTITIES[g] ?? m;
  });
}

function safeChar(code: number, fallback: string): string {
  if (!Number.isFinite(code) || code < 0 || code > 0x10ffff) return fallback;
  try {
    return String.fromCodePoint(code);
  } catch {
    return fallback;
  }
}

/** Texte de toutes les balises <tag ...>texte</tag> d un fragment XML. */
export function textOfTag(xml: string, tag: string): string[] {
  const out: string[] = [];
  const re = new RegExp(`<${tag}(?:\\s[^>]*)?>([^<]*)</${tag}>`, `g`);
  let m: RegExpExecArray | null;
  while ((m = re.exec(xml)) !== null) out.push(decodeEntities(m[1]));
  return out;
}
