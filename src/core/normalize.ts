const ASCII_ONLY = /^[\x00-\x7f]*$/;

/**
 * Met en minuscules et retire les accents, sans jamais changer la longueur
 * de la chaine : cela permet de reutiliser les positions trouvees dans le
 * texte normalise pour surligner le texte d origine.
 */
export function fold(input: string): string {
  if (ASCII_ONLY.test(input)) return input.toLowerCase();
  let out = ``;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charAt(i);
    if (ch.charCodeAt(0) < 128) {
      out += ch.toLowerCase();
      continue;
    }
    const base = ch.normalize(`NFD`).charAt(0).toLowerCase();
    out += base.length === 1 ? base : ch;
  }
  return out;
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
