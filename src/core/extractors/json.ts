/** Fichiers .sketchnote : les textes sont dans elements[].text et elements[].label.text. */
export function extractSketchnote(raw: string): string {
  try {
    const data = JSON.parse(raw) as { elements?: Array<{ text?: unknown; label?: { text?: unknown } }>; title?: unknown };
    const out: string[] = [];
    if (typeof data.title === `string`) out.push(data.title);
    for (const el of data.elements ?? []) {
      if (typeof el.text === `string` && el.text.trim()) out.push(el.text);
      if (el.label && typeof el.label.text === `string` && el.label.text.trim()) out.push(el.label.text);
    }
    return out.join(`\n`);
  } catch {
    return ``;
  }
}

/** Fichiers .canvas d Obsidian : textes des cartes et noms de fichiers references. */
export function extractCanvas(raw: string): string {
  try {
    const data = JSON.parse(raw) as { nodes?: Array<{ text?: unknown; file?: unknown; label?: unknown }> };
    const out: string[] = [];
    for (const n of data.nodes ?? []) {
      for (const v of [n.text, n.label, n.file]) if (typeof v === `string` && v.trim()) out.push(v);
    }
    return out.join(`\n`);
  } catch {
    return ``;
  }
}
