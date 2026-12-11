const NON_ASCII = /[\u0080-\uffff]/;
const NEEDS_FOLD = /[A-Z\u0080-\uffff]/g;
const accentCache = new Map<string, string>();

function foldChar(ch: string): string {
  if (ch.charCodeAt(0) < 128) return ch.toLowerCase();
  let r = accentCache.get(ch);
  if (r === undefined) {
    const base = ch.normalize(`NFD`).charAt(0).toLowerCase();
    r = base.length === 1 ? base : ch;
    if (accentCache.size < 5000) accentCache.set(ch, r);
  }
  return r;
}

/**
 * Met en minuscules et retire les accents, sans jamais changer la longueur
 * de la chaine : cela permet de reutiliser les positions trouvees dans le
 * texte normalise pour surligner le texte d origine.
 */
export function fold(input: string): string {
  if (!NON_ASCII.test(input)) return input.toLowerCase();
  return input.replace(NEEDS_FOLD, foldChar);
}

export function stripHash(tag: string): string {
  return fold(tag.trim().replace(/^#+/, ``));
}

export function folderOf(path: string): string {
  const i = path.lastIndexOf(`/`);
  return i < 0 ? `` : path.slice(0, i);
}

export function extOf(path: string): string {
  const base = path.slice(path.lastIndexOf(`/`) + 1);
  const i = base.lastIndexOf(`.`);
  return i <= 0 ? `` : base.slice(i + 1).toLowerCase();
}

export function nameOf(path: string): string {
  const base = path.slice(path.lastIndexOf(`/`) + 1);
  const i = base.lastIndexOf(`.`);
  return i <= 0 ? base : base.slice(0, i);
}
