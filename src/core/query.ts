import { fold, stripHash } from "./normalize";
import type { Condition, DocRecord, MatchContext, PropValue } from "./types";

const DAY = 86_400_000;

function parseDate(value: string | undefined): number | null {
  if (!value) return null;
  const t = Date.parse(value);
  return Number.isNaN(t) ? null : t;
}

function startOfDay(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function matchDate(time: number, c: Condition, ctx: MatchContext): boolean {
  switch (c.op) {
    case `before`: {
      const t = parseDate(c.value);
      return t !== null && time < startOfDay(t);
    }
    case `after`: {
      const t = parseDate(c.value);
      return t !== null && time >= startOfDay(t) + DAY;
    }
    case `is`: {
      const t = parseDate(c.value);
      return t !== null && time >= startOfDay(t) && time < startOfDay(t) + DAY;
    }
    case `between`: {
      const a = parseDate(c.value);
      const b = parseDate(c.value2);
      return a !== null && b !== null && time >= startOfDay(a) && time < startOfDay(b) + DAY;
    }
    case `lastDays`: {
      const n = Number(c.value);
      return Number.isFinite(n) && n >= 0 && time >= ctx.now - n * DAY;
    }
    default:
      return false;
  }
}

function asArray(v: PropValue | undefined): Array<string | number | boolean | null> {
  if (v === undefined) return [];
  return Array.isArray(v) ? v : [v];
}

function matchProperty(doc: DocRecord, c: Condition, ctx: MatchContext): boolean {
  const wanted = fold(c.key ?? ``);
  const entry = Object.entries(doc.properties).find(([k]) => fold(k) === wanted);
  const raw = entry ? entry[1] : undefined;
  const values = asArray(raw);
  const target = fold(c.value ?? ``);
  switch (c.op) {
    case `isEmpty`:
      return raw === undefined || raw === null || raw === `` || (Array.isArray(raw) && raw.length === 0);
    case `isTrue`:
      return values.some((v) => v === true || fold(String(v)) === `true` || fold(String(v)) === `oui`);
    case `isFalse`:
      return values.some((v) => v === false || fold(String(v)) === `false` || fold(String(v)) === `non`);
    case `isExact`:
      return values.some((v) => v !== null && String(v) === (c.value ?? ``));
    case `is`:
      return values.some((v) => v !== null && fold(String(v)) === target);
    case `contains`:
      return values.some((v) => v !== null && fold(String(v)).includes(target));
    case `startsWith`:
      return values.some((v) => v !== null && fold(String(v)).startsWith(target));
    case `gt`:
    case `lt`: {
      const n = Number(c.value);
      if (!Number.isFinite(n)) return false;
      return values.some((v) => {
        const x = Number(v);
        return Number.isFinite(x) && (c.op === `gt` ? x > n : x < n);
      });
    }
    case `before`:
    case `after`:
    case `between`:
    case `lastDays`:
      return values.some((v) => {
        const t = Date.parse(String(v));
        return !Number.isNaN(t) && matchDate(t, c, ctx);
      });
    default:
      return false;
  }
}

function matchTag(doc: DocRecord, c: Condition): boolean {
  const v = stripHash(c.value ?? ``);
  const tags = doc.tags.map(stripHash);
  switch (c.op) {
    case `isEmpty`:
      return tags.length === 0;
    case `contains`:
      return tags.some((t) => t.includes(v));
    case `is`:
    default:
      // un tag parent correspond aussi a ses sous-tags : #chauffage couvre #chauffage/gaz
      return tags.some((t) => t === v || t.startsWith(v + `/`));
  }
}

function matchText(value: string, c: Condition): boolean {
  const v = fold(c.value ?? ``);
  const x = fold(value);
  switch (c.op) {
    case `isExact`:
      return value === (c.value ?? ``);
    case `is`:
      return x === v;
    case `startsWith`:
      return x.startsWith(v);
    case `isEmpty`:
      return x.length === 0;
    case `contains`:
    default:
      return x.includes(v);
  }
}

export function matchCondition(doc: DocRecord | Omit<DocRecord, `content`>, c: Condition, ctx: MatchContext): boolean {
  const d = doc as DocRecord;
  switch (c.field) {
    case `name`:
      return matchText(d.name, c);
    case `tag`:
      return matchTag(d, c);
    case `bookmark`:
      return c.op === `isFalse` ? !d.bookmarked : d.bookmarked;
    case `folder`: {
      const v = fold(c.value ?? ``).replace(/\/+$/, ``);
      const f = fold(d.folder);
      return c.op === `is` ? f === v : f === v || f.startsWith(v + `/`);
    }
    case `ext`:
      return fold(d.ext) === fold((c.value ?? ``).replace(/^\./, ``));
    case `created`:
      return matchDate(d.ctime, c, ctx);
    case `modified`:
      return matchDate(d.mtime, c, ctx);
    case `property`:
      return matchProperty(d, c, ctx);
    case `links`: {
      const incoming = ctx.backlinks.get(d.path);
      switch (c.op) {
        case `linksTo`:
          return d.links.includes(c.value ?? ``);
        case `linkedFrom`:
          return incoming?.has(c.value ?? ``) ?? false;
        case `orphan`:
          return d.links.length === 0 && (incoming?.size ?? 0) === 0;
        default:
          return false;
      }
    }
    default:
      return false;
  }
}

/** Regroupe les lignes : exigences (ET de groupes OU) et exclusions. */
export function groupConditions(conditions: Condition[]): { clauses: Condition[][]; negatives: Condition[] } {
  const clauses: Condition[][] = [];
  const negatives: Condition[] = [];
  for (const c of conditions) {
    if (c.off) continue;
    if (c.mode === `NOT`) negatives.push(c);
    else if (c.mode === `OR` && clauses.length > 0) clauses[clauses.length - 1].push(c);
    else clauses.push([c]);
  }
  return { clauses, negatives };
}

/**
 * Combine les lignes de filtre :
 * - une ligne ET commence une nouvelle exigence,
 * - les lignes OU qui suivent se rattachent a l exigence precedente (groupe),
 * - les lignes EXCLURE interdisent tout document qui leur correspond.
 * Exemple : A ET B OU C EXCLURE D  =>  A et (B ou C), sauf D.
 */
export function evaluateConditions(
  doc: DocRecord | Omit<DocRecord, `content`>,
  conditions: Condition[],
  ctx: MatchContext,
): boolean {
  const { clauses, negatives } = groupConditions(conditions);
  for (const clause of clauses) {
    if (!clause.some((c) => matchCondition(doc, c, ctx))) return false;
  }
  for (const c of negatives) {
    if (matchCondition(doc, c, ctx)) return false;
  }
  return true;
}
