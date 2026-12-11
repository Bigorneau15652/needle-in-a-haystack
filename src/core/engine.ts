import MiniSearch from "minisearch";
import { fold, stripHash } from "./normalize";
import type { DocMeta } from "./protocol";
import { evaluateConditions } from "./query";
import { makeSnippet } from "./snippet";
import type {
  Condition,
  DocRecord,
  GraphEdge,
  GraphNode,
  Hit,
  HitDoc,
  MatchContext,
  Neighborhood,
  SearchRequest,
  SearchResponse,
  SortKey,
} from "./types";

export const MAX_CONTENT_CHARS = 400_000;
export const MAX_GRAPH_NODES = 300;

/** Plafond (en caracteres) des textes normalises gardes en memoire pour accelerer les recherches exactes. */
export const FLAT_CACHE_MAX_CHARS = 60_000_000;

interface ParsedQuery {
  terms: string;
  phrases: string[];
}

export function parseQuery(query: string): ParsedQuery {
  const phrases: string[] = [];
  const terms = query
    .replace(/"([^"]+)"/g, (_m, p: string) => {
      phrases.push(fold(squash(p.trim())));
      return ` `;
    })
    .replace(/\s+/g, ` `)
    .trim();
  return { terms, phrases: phrases.filter((p) => p.length > 0) };
}

const WORD_CHAR = /[\p{L}\p{N}_]/u;

function isWordChar(ch: string | undefined): boolean {
  if (ch === undefined) return false;
  const c = ch.charCodeAt(0);
  if (c < 128) return (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 95;
  return WORD_CHAR.test(ch);
}

function isSpace(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return c === 32 || (c >= 9 && c <= 13) || c === 160 || (c > 255 && /\s/.test(ch));
}

/**
 * Vrai si la suite de mots apparait dans hay, separee par n importe quel espace ou retour a la ligne.
 * Avec whole, le debut et la fin doivent tomber sur des limites de mot. Sans expression reguliere
 * sur le texte du document : le temps reste lineaire.
 */
export function hasSequence(hay: string, words: string[], whole: boolean): boolean {
  if (words.length === 0) return true;
  const first = words[0];
  let from = 0;
  for (;;) {
    const i = hay.indexOf(first, from);
    if (i < 0) return false;
    from = i + 1;
    if (whole && i > 0 && isWordChar(hay[i - 1])) continue;
    let j = i + first.length;
    let ok = true;
    for (let k = 1; k < words.length && ok; k++) {
      const start = j;
      while (j < hay.length && isSpace(hay[j])) j++;
      if (j === start || !hay.startsWith(words[k], j)) ok = false;
      else j += words[k].length;
    }
    if (!ok) continue;
    if (whole && j < hay.length && isWordChar(hay[j])) continue;
    return true;
  }
}

/** Vrai si needle apparait dans hay comme mot entier (ou suite de mots entiers). */
export function hasWholeWord(hay: string, needle: string): boolean {
  return hasSequence(hay, needle.split(/\s+/).filter((w) => w.length > 0), true);
}

function squash(text: string): string {
  return text.replace(/\s+/g, ` `);
}

/** Texte saisi sans les guillemets : une liste d expressions brutes (casse et accents conserves). */
export function rawNeedles(query: string): string[] {
  const out: string[] = [];
  const rest = query
    .replace(/"([^"]+)"/g, (_m, p: string) => {
      out.push(squash(p.trim()));
      return ` `;
    })
    .trim();
  if (rest.length > 0) out.unshift(squash(rest));
  return out.filter((n) => n.length > 0);
}

export interface Facets {
  tags: Map<string, number>;
  folders: Map<string, number>;
  exts: Map<string, number>;
  propertyKeys: Map<string, number>;
}

export class SearchEngine {
  private docs = new Map<string, DocRecord>();
  private backlinks = new Map<string, Set<string>>();
  private mini: MiniSearch<DocRecord>;
  private flatCache = new Map<string, string>();
  private flatChars = 0;

  constructor() {
    this.mini = new MiniSearch<DocRecord>({
      fields: [`name`, `headings`, `tags`, `content`],
      idField: `id`,
      processTerm: (term) => {
        const f = fold(term);
        return f.length > 0 ? f : null;
      },
      extractField: (doc, field) => {
        const v = (doc as unknown as Record<string, unknown>)[field];
        return Array.isArray(v) ? v.join(` `) : typeof v === `string` ? v : typeof v === `number` || typeof v === `boolean` ? String(v) : ``;
      },
    });
  }

  get size(): number {
    return this.docs.size;
  }

  has(path: string): boolean {
    return this.docs.has(path);
  }

  get(path: string): DocRecord | undefined {
    return this.docs.get(path);
  }

  paths(): string[] {
    return [...this.docs.keys()];
  }

  upsert(input: DocRecord): void {
    const doc: DocRecord = {
      ...input,
      id: input.path,
      content: input.content.length > MAX_CONTENT_CHARS ? input.content.slice(0, MAX_CONTENT_CHARS) : input.content,
      tags: input.tags.map(stripHash),
    };
    const old = this.docs.get(doc.path);
    this.dropFlat(doc.path);
    if (old) {
      this.dropLinks(old);
      this.mini.replace(doc);
    } else {
      this.mini.add(doc);
    }
    this.docs.set(doc.path, doc);
    this.addLinks(doc);
  }

  remove(path: string): void {
    const old = this.docs.get(path);
    if (!old) return;
    this.dropLinks(old);
    this.mini.discard(path);
    this.dropFlat(path);
    this.docs.delete(path);
    this.backlinks.delete(path);
  }

  setBookmarks(paths: Iterable<string>): void {
    const set = new Set(paths);
    for (const d of this.docs.values()) d.bookmarked = set.has(d.path);
  }

  clear(): void {
    this.docs.clear();
    this.backlinks.clear();
    this.flatCache.clear();
    this.flatChars = 0;
    this.mini.removeAll();
  }

  private dropFlat(path: string): void {
    const c = this.flatCache.get(path);
    if (c === undefined) return;
    this.flatChars -= c.length;
    this.flatCache.delete(path);
  }

  /** Contenu normalise (minuscules, sans accents). Memorise tant que le plafond de memoire n est pas atteint. */
  private foldedContent(doc: DocRecord): string {
    const hit = this.flatCache.get(doc.path);
    if (hit !== undefined) return hit;
    const value = fold(doc.content);
    if (this.flatChars + value.length <= FLAT_CACHE_MAX_CHARS) {
      this.flatCache.set(doc.path, value);
      this.flatChars += value.length;
    }
    return value;
  }

  /** Vrai si chaque expression est trouvee dans le titre, les titres de section ou le contenu. */
  private containsAll(doc: DocRecord, needles: string[], folded: boolean, whole: boolean): boolean {
    const headings = doc.headings.join(`\n`);
    const parts = folded ? [fold(doc.name), fold(headings), this.foldedContent(doc)] : [doc.name, headings, doc.content];
    return needles.every((n) => {
      const words = n.split(/\s+/).filter((w) => w.length > 0);
      return parts.some((part) => hasSequence(part, words, whole));
    });
  }

  private addLinks(doc: DocRecord): void {
    for (const target of doc.links) {
      let set = this.backlinks.get(target);
      if (!set) {
        set = new Set();
        this.backlinks.set(target, set);
      }
      set.add(doc.path);
    }
  }

  private dropLinks(doc: DocRecord): void {
    for (const target of doc.links) {
      const set = this.backlinks.get(target);
      if (!set) continue;
      set.delete(doc.path);
      if (set.size === 0) this.backlinks.delete(target);
    }
  }

  private context(): MatchContext {
    return { backlinks: this.backlinks, now: Date.now() };
  }

  private collect(req: SearchRequest): { scored: Array<{ doc: DocRecord; score: number; terms: string[] }>; terms: string; sort: SortKey } {
    const ctx = this.context();
    const { terms, phrases } = parseQuery(req.query);
    const sort: SortKey = req.sort ?? (terms.length > 0 ? `relevance` : `modified`);

    let scored: Array<{ doc: DocRecord; score: number; terms: string[] }> = [];

    // les expressions entre guillemets : l index donne d abord les documents qui contiennent tous leurs mots
    let phraseCandidates = null as Set<string> | null;
    for (const p of phrases) {
      if (!/[\p{L}\p{N}]/u.test(p)) continue;
      const found = new Set(this.mini.search(p, { prefix: false, fuzzy: false, combineWith: `AND` }).map((r) => String(r.id)));
      phraseCandidates = phraseCandidates ? new Set([...phraseCandidates].filter((id) => found.has(id))) : found;
    }

    if (terms.length > 0) {
      const results = this.mini.search(terms, {
        prefix: true,
        fuzzy: (term) => (term.length > 4 ? 0.15 : false),
        boost: { name: 4, headings: 2, tags: 2 },
        combineWith: `AND`,
      });
      for (const r of results) {
        if (phraseCandidates && !phraseCandidates.has(String(r.id))) continue;
        const doc = this.docs.get(String(r.id));
        if (doc) scored.push({ doc, score: r.score, terms: r.terms });
      }
    } else if (phraseCandidates) {
      for (const id of phraseCandidates) {
        const doc = this.docs.get(id);
        if (doc) scored.push({ doc, score: 0, terms: [] });
      }
    } else {
      for (const doc of this.docs.values()) scored.push({ doc, score: 0, terms: [] });
    }

    scored = scored.filter(({ doc }) => evaluateConditions(doc, req.conditions, ctx));

    if (req.textLevel && req.textLevel !== `contains` && req.query.trim().length > 0) {
      const needles = rawNeedles(req.query);
      const exact = req.textLevel === `isExact`;
      const wanted = exact ? needles : needles.map(fold);
      scored = scored.filter(({ doc }) => this.containsAll(doc, wanted, !exact, true));
    }

    if (phrases.length > 0) {
      scored = scored.filter(({ doc }) => this.containsAll(doc, phrases, true, false));
      for (const s of scored) s.terms = [...s.terms, ...phrases];
    }
    return { scored, terms, sort };
  }

  /** Texte complet d un document ou chaine vide. */
  contentOf(path: string): string {
    return this.docs.get(path)?.content ?? ``;
  }

  /** Met a jour tags, proprietes, titres et liens sans toucher au texte ; ne fait rien si rien n a change. */
  updateMeta(path: string, meta: DocMeta): boolean {
    const d = this.docs.get(path);
    if (!d) return false;
    const tags = meta.tags.map(stripHash);
    if (JSON.stringify([d.tags, d.properties, d.links, d.headings]) === JSON.stringify([tags, meta.properties, meta.links, meta.headings])) return false;
    this.upsert({ ...d, ...meta });
    return true;
  }

  /** Chemins de tous les documents qui correspondent (sans extraits), pour colorer le graphique. */
  matchingPaths(req: SearchRequest): Set<string> {
    return new Set(this.collect(req).scored.map((s) => s.doc.path));
  }

  search(req: SearchRequest): SearchResponse {
    const t0 = performance.now();
    const limit = req.limit ?? 100;
    const { scored, terms, sort } = this.collect(req);

    const natural: Record<SortKey, `asc` | `desc`> = { relevance: `desc`, modified: `desc`, created: `desc`, name: `asc`, size: `desc`, ext: `asc` };
    const dir = req.sortDir ?? natural[sort];
    const asc = (x: { doc: DocRecord; score: number }, y: { doc: DocRecord; score: number }): number => {
      switch (sort) {
        case `modified`:
          return x.doc.mtime - y.doc.mtime;
        case `created`:
          return x.doc.ctime - y.doc.ctime;
        case `size`:
          return x.doc.size - y.doc.size;
        case `ext`:
          return x.doc.ext.localeCompare(y.doc.ext) || x.doc.name.localeCompare(y.doc.name, undefined, { sensitivity: `base` });
        case `name`:
          return x.doc.name.localeCompare(y.doc.name, undefined, { sensitivity: `base` });
        case `relevance`:
        default:
          return x.score - y.score || x.doc.mtime - y.doc.mtime;
      }
    };
    scored.sort((x, y) => (dir === `asc` ? asc(x, y) : asc(y, x)));

    const total = scored.length;
    const hits: Hit[] = scored.slice(0, limit).map(({ doc, score, terms: matched }) => {
      const { content, ...light } = doc;
      void content;
      const hitDoc: HitDoc = light;
      return { doc: hitDoc, score, terms: matched, snippet: makeSnippet(doc.content, matched.length ? matched : [terms]) };
    });
    return { hits, total, elapsedMs: performance.now() - t0 };
  }

  /** Comptes pour alimenter les menus deroulants (sur tous les documents ou sur une selection). */
  facets(paths?: Iterable<string>): Facets {
    const f: Facets = { tags: new Map(), folders: new Map(), exts: new Map(), propertyKeys: new Map() };
    const bump = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
    const list = paths ? [...paths].map((p) => this.docs.get(p)).filter((d): d is DocRecord => !!d) : [...this.docs.values()];
    for (const d of list) {
      for (const t of d.tags) {
        bump(f.tags, t);
        // les tags parents sont comptes aussi : #a/b compte pour #a
        let i = t.lastIndexOf(`/`);
        while (i > 0) {
          bump(f.tags, t.slice(0, i));
          i = t.lastIndexOf(`/`, i - 1);
        }
      }
      if (d.folder) bump(f.folders, d.folder);
      bump(f.exts, d.ext);
      for (const k of Object.keys(d.properties)) bump(f.propertyKeys, k);
    }
    return f;
  }

  propertyValues(key: string): Map<string, number> {
    const wanted = fold(key);
    const out = new Map<string, number>();
    for (const d of this.docs.values()) {
      for (const [k, v] of Object.entries(d.properties)) {
        if (fold(k) !== wanted) continue;
        const vals = Array.isArray(v) ? v : [v];
        for (const x of vals) {
          if (x === null || x === ``) continue;
          const s = String(x);
          out.set(s, (out.get(s) ?? 0) + 1);
        }
      }
    }
    return out;
  }

  /** Voisinage de liens (entrants et sortants) jusqu a 3 niveaux. */
  neighborhood(path: string, depth: number, opts: { incoming?: boolean; outgoing?: boolean } = {}): Neighborhood {
    const levels = Math.max(1, Math.min(3, Math.floor(depth)));
    const useOut = opts.outgoing !== false;
    const useIn = opts.incoming !== false;
    const nodes = new Map<string, GraphNode>();
    const edges = new Map<string, GraphEdge>();
    nodes.set(path, { path, level: 0, direction: `center` });
    let truncated = false;
    let frontier = [path];
    for (let level = 1; level <= levels; level++) {
      const next: string[] = [];
      for (const p of frontier) {
        const doc = this.docs.get(p);
        const targets: Array<[string, `out` | `in`]> = [];
        if (useOut && doc) for (const t of doc.links) targets.push([t, `out`]);
        if (useIn) for (const s of this.backlinks.get(p) ?? []) targets.push([s, `in`]);
        for (const [other, dir] of targets) {
          if (other === p) continue;
          if (!nodes.has(other) && nodes.size >= MAX_GRAPH_NODES) {
            truncated = true;
            continue;
          }
          const from = dir === `out` ? p : other;
          const to = dir === `out` ? other : p;
          edges.set(from + `\u0000` + to, { from, to });
          const known = nodes.get(other);
          if (!known) {
            nodes.set(other, { path: other, level, direction: dir });
            next.push(other);
          } else if (known.direction !== dir && known.direction !== `center` && known.direction !== `both`) {
            known.direction = `both`;
          }
        }
      }
      frontier = next;
    }
    return { nodes: [...nodes.values()], edges: [...edges.values()], truncated };
  }

  conditionsMatchCount(conditions: Condition[]): number {
    const ctx = this.context();
    let n = 0;
    for (const d of this.docs.values()) if (evaluateConditions(d, conditions, ctx)) n++;
    return n;
  }
}
