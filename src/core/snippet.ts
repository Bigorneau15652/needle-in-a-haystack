import { fold } from "./normalize";
import type { Snippet } from "./types";

const WINDOW = 200;
const BEFORE = 70;

/**
 * Construit un extrait centre sur la premiere occurrence d un des termes.
 * Les positions retournees sont relatives a l extrait (pour un surlignage
 * fait avec des noeuds de texte, jamais avec du HTML brut).
 */
export function makeSnippet(content: string, terms: string[], windowSize = WINDOW): Snippet {
  const cleanTerms = terms.map((t) => fold(t)).filter((t) => t.length > 0);
  if (content.length === 0) return { text: ``, ranges: [] };
  const folded = fold(content);
  let first = -1;
  for (const t of cleanTerms) {
    const i = folded.indexOf(t);
    if (i >= 0 && (first < 0 || i < first)) first = i;
  }
  if (first < 0) {
    const head = content.slice(0, windowSize).replace(/\s+/g, ` `).trim();
    return { text: head + (content.length > windowSize ? `…` : ``), ranges: [] };
  }
  let start = Math.max(0, first - BEFORE);
  if (start > 0) {
    const space = content.indexOf(` `, start);
    if (space >= 0 && space < first) start = space + 1;
  }
  let end = Math.min(content.length, start + windowSize);
  if (end < content.length) {
    const space = content.lastIndexOf(` `, end);
    if (space > first) end = space;
  }
  const raw = content.slice(start, end);
  const flatFolded = folded.slice(start, end);
  // on remplace les retours a la ligne par des espaces sans changer la longueur
  const text = raw.replace(/[\r\n\t]/g, ` `);
  const ranges: Array<[number, number]> = [];
  for (const t of cleanTerms) {
    let from = 0;
    for (;;) {
      const i = flatFolded.indexOf(t, from);
      if (i < 0) break;
      ranges.push([i, i + t.length]);
      from = i + t.length;
      if (ranges.length > 40) break;
    }
  }
  ranges.sort((a, b) => a[0] - b[0]);
  const merged: Array<[number, number]> = [];
  for (const r of ranges) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([r[0], r[1]]);
  }
  return {
    text: (start > 0 ? `…` : ``) + text + (end < content.length ? `…` : ``),
    ranges: merged.map(([a, b]) => [a + (start > 0 ? 1 : 0), b + (start > 0 ? 1 : 0)] as [number, number]),
  };
}
