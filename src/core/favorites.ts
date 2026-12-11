import type { Condition, SortDir, SortKey, TextLevel } from "./types";

/** Une recherche memorisee : historique (sans nom) ou favori (avec nom). */
export interface SavedSearch {
  name: string;
  query: string;
  conditions: Condition[];
  level: TextLevel;
  sort: SortKey;
  sortDir?: SortDir;
}

export const FAVORITES_FILE = `Recherches.md`;
export const HISTORY_MAX = 10;

const FENCE = "```";

/** Cle de comparaison : deux recherches identiques (hors nom) ont la meme cle. */
export function searchKey(x: Pick<SavedSearch, `query` | `conditions` | `level` | `sort` | `sortDir`>): string {
  return JSON.stringify([x.query.trim(), x.level, x.sort, x.sortDir ?? ``, x.conditions.map((c) => [c.field, c.op, c.mode, c.key ?? ``, c.value ?? ``, c.value2 ?? ``, c.off ? 1 : 0])]);
}

function oneLine(text: string): string {
  return text.replace(/[\r\n]+/g, ` `).trim();
}

/** Ajoute une recherche en tete de l historique, sans doublon, limite a HISTORY_MAX. */
export function pushHistory(list: SavedSearch[], entry: SavedSearch): SavedSearch[] {
  const key = searchKey(entry);
  const rest = list.filter((x) => searchKey(x) !== key);
  return [{ ...entry, name: `` }, ...rest].slice(0, HISTORY_MAX);
}

/** Ecrit le fichier .md des favoris : lisible dans Obsidian, avec un bloc technique relu par le plugin. */
export function serializeFavorites(list: SavedSearch[], describe: (c: Condition) => string, labels: { title: string; text: string; level: string; criteria: string; hint: string }): string {
  const out: string[] = [`# ` + labels.title, ``, labels.hint, ``];
  for (const f of list) {
    out.push(`## ` + oneLine(f.name), ``);
    out.push(`- ${labels.text} : ${oneLine(f.query) || `-`}`);
    out.push(`- ${labels.level} : ${f.level}`);
    out.push(`- ${labels.criteria} : ${f.conditions.length > 0 ? f.conditions.map((c) => describe(c)).join(` ; `) : `-`}`, ``);
    out.push(FENCE + `needle`, JSON.stringify({ query: f.query, conditions: f.conditions, level: f.level, sort: f.sort, sortDir: f.sortDir }), FENCE, ``);
  }
  return out.join(`\n`);
}

function isCondition(x: unknown): x is Condition {
  if (typeof x !== `object` || x === null) return false;
  const c = x as Record<string, unknown>;
  return typeof c.id === `string` && typeof c.field === `string` && typeof c.op === `string` && (c.mode === `AND` || c.mode === `OR` || c.mode === `NOT`);
}

/** Ne garde d une condition que des valeurs du bon type : un fichier modifie a la main ne peut pas faire echouer une recherche. */
export function cleanCondition(c: Condition): Condition {
  const str = (v: unknown): string | undefined => (typeof v === `string` ? v : typeof v === `number` || typeof v === `boolean` ? String(v) : undefined);
  const out: Condition = { id: c.id, field: c.field, op: c.op, mode: c.mode };
  const key = str(c.key);
  const value = str(c.value);
  const value2 = str(c.value2);
  if (key !== undefined) out.key = key;
  if (value !== undefined) out.value = value;
  if (value2 !== undefined) out.value2 = value2;
  if (c.off === true) out.off = true;
  return out;
}

/** Rend sures les recherches relues depuis les reglages du plugin (fichier data.json modifiable a la main). */
export function cleanSaved(list: unknown): SavedSearch[] {
  if (!Array.isArray(list)) return [];
  const out: SavedSearch[] = [];
  for (const x of list.slice(0, HISTORY_MAX)) {
    if (typeof x !== `object` || x === null) continue;
    const j = x as Record<string, unknown>;
    const level = j.level === `is` || j.level === `isExact` ? j.level : `contains`;
    const sortKeys = [`relevance`, `modified`, `created`, `name`, `size`, `ext`];
    const sort = typeof j.sort === `string` && sortKeys.includes(j.sort) ? (j.sort as SortKey) : `relevance`;
    const conditions = Array.isArray(j.conditions) ? (j.conditions as unknown[]).filter(isCondition).map(cleanCondition) : [];
    out.push({ name: typeof j.name === `string` ? j.name : ``, query: typeof j.query === `string` ? j.query : ``, conditions, level, sort, ...(j.sortDir === `asc` || j.sortDir === `desc` ? { sortDir: j.sortDir } : {}) });
  }
  return out;
}

/** Relit le fichier des favoris ; ignore sans erreur tout bloc illisible. */
export function parseFavorites(markdown: string): SavedSearch[] {
  const out: SavedSearch[] = [];
  const parts = markdown.split(/^## /m).slice(1);
  for (const part of parts) {
    const nl = part.indexOf(`\n`);
    const name = (nl < 0 ? part : part.slice(0, nl)).trim();
    const m = part.match(/```needle\n([^\n]*)\n```/);
    if (!name || !m) continue;
    try {
      const j = JSON.parse(m[1]) as Record<string, unknown>;
      const conditions = Array.isArray(j.conditions) ? (j.conditions as unknown[]).filter(isCondition).map(cleanCondition) : [];
      const level = j.level === `is` || j.level === `isExact` ? j.level : `contains`;
      const sortKeys = [`relevance`, `modified`, `created`, `name`, `size`, `ext`];
      const sort = typeof j.sort === `string` && sortKeys.includes(j.sort) ? (j.sort as SortKey) : `relevance`;
      const sortDir = j.sortDir === `asc` || j.sortDir === `desc` ? j.sortDir : undefined;
      out.push({ name, query: typeof j.query === `string` ? j.query : ``, conditions, level, sort, ...(sortDir ? { sortDir } : {}) });
    } catch {
      // bloc modifie a la main et devenu illisible : ignore
    }
  }
  return out;
}
