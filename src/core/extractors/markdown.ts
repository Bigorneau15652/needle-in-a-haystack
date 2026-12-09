export interface Extracted {
  text: string;
  headings: string[];
}

const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/;

/**
 * Cas particulier des dessins Excalidraw enregistres en .md : la fin du
 * fichier contient un bloc compresse illisible. On ne garde que la section
 * Text Elements et on retire les identifiants techniques (^AbCd1234).
 */
function excalidrawText(raw: string): string | null {
  const start = raw.indexOf(`## Text Elements`);
  if (start < 0) return null;
  if (!/(^|\n)##? Drawing\b/.test(raw) && !raw.includes(`excalidraw-plugin`)) return null;
  let end = raw.indexOf(`%%\n## Drawing`, start);
  if (end < 0) end = raw.indexOf(`## Drawing`, start);
  const section = raw.slice(start + `## Text Elements`.length, end < 0 ? undefined : end);
  return section
    .replace(/\s\^[A-Za-z0-9]{6,12}\s*$/gm, ``)
    .replace(/^%%\s*$/gm, ``)
    .replace(/\n{3,}/g, `\n\n`)
    .trim();
}

export function extractMarkdown(raw: string): Extracted {
  const headings: string[] = [];
  const excal = excalidrawText(raw);
  if (excal !== null) {
    const fm = FRONTMATTER.exec(raw);
    const title = fm ? `` : ``;
    return { text: (title + excal).trim(), headings };
  }
  let body = raw.replace(FRONTMATTER, ``);
  // blocs compresses (Excalidraw, Kanban, etc.) : jamais utiles pour la recherche
  body = body.replace(/```(?:compressed-json|json-compressed)[\s\S]*?```/g, ` `);
  for (const line of body.split(/\r?\n/)) {
    const m = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
    if (m) headings.push(m[1]);
  }
  const text = body
    .replace(/!\[\[[^\]]*\]\]/g, ` `)
    .replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, `$2`)
    .replace(/\[\[([^\]]*)\]\]/g, `$1`)
    .replace(/\[([^\]]*)\]\([^)]*\)/g, `$1`)
    .replace(/<[^>\n]+>/g, ` `)
    .replace(/[ \t]+/g, ` `)
    .replace(/\n{3,}/g, `\n\n`)
    .trim();
  return { text, headings };
}
