import { groupConditions } from "./query";
import type { Condition } from "./types";

const NUMBER = /^-?\d+(\.\d+)?$/;

function q(s: string): string {
  return JSON.stringify(s);
}

function yamlStr(expr: string): string {
  return `'` + expr.replace(/'/g, `''`) + `'`;
}

function prop(key: string): string {
  return `note[` + q(key) + `]`;
}

/** Traduit une ligne en expression du plugin Bases ; null si Bases ne sait pas l exprimer. */
export function toBaseExpression(c: Condition): string | null {
  const v = c.value ?? ``;
  switch (c.field) {
    case `name`:
      if (c.op === `isExact`) return `file.name == ` + q(v);
      if (c.op === `is`) return `file.name.lower() == ` + q(v.toLowerCase());
      if (c.op === `startsWith`) return `file.name.lower().startsWith(` + q(v.toLowerCase()) + `)`;
      return `file.name.lower().contains(` + q(v.toLowerCase()) + `)`;
    case `tag`:
      return `file.hasTag(` + q(v.replace(/^#/, ``)) + `)`;
    case `folder`:
      return c.op === `is` ? `file.folder == ` + q(v) : `file.inFolder(` + q(v) + `)`;
    case `ext`:
      return `file.ext == ` + q(v.replace(/^\./, ``).toLowerCase());
    case `created`:
    case `modified`: {
      const f = c.field === `created` ? `file.ctime` : `file.mtime`;
      if (c.op === `lastDays`) return f + ` > now() - ` + q(v + `d`);
      if (c.op === `before`) return f + ` < date(` + q(v) + `)`;
      if (c.op === `after`) return f + ` >= date(` + q(v) + `) + "1d"`;
      if (c.op === `between`) return `(` + f + ` >= date(` + q(v) + `) && ` + f + ` < date(` + q(c.value2 ?? v) + `) + "1d")`;
      return null;
    }
    case `property`: {
      const p = prop(c.key ?? ``);
      switch (c.op) {
        case `isExact`:
          return /^-?\d+(\.\d+)?$/.test(v) ? p + ` == ` + v : p + ` == ` + q(v);
        case `is`:
          return /^-?\d+(\.\d+)?$/.test(v) ? p + ` == ` + v : p + `.lower() == ` + q(v.toLowerCase());
        case `contains`:
          return p + `.contains(` + q(v) + `)`;
        case `startsWith`:
          return p + `.startsWith(` + q(v) + `)`;
        case `isEmpty`:
          return p + `.isEmpty()`;
        case `isTrue`:
          return p + ` == true`;
        case `isFalse`:
          return p + ` == false`;
        case `gt`:
          return NUMBER.test(v.trim()) ? p + ` > ` + v.trim() : null;
        case `lt`:
          return NUMBER.test(v.trim()) ? p + ` < ` + v.trim() : null;
        case `before`:
          return `date(` + p + `) < date(` + q(v) + `)`;
        case `after`:
          return `date(` + p + `) >= date(` + q(v) + `) + "1d"`;
        default:
          return null;
      }
    }
    case `links`:
      return c.op === `linksTo` ? `file.hasLink(` + q(v) + `)` : null;
    default:
      return null;
  }
}

/** Produit le contenu d un fichier .base (plugin Bases) a partir des lignes de filtre. */
export function toBaseFile(conditions: Condition[], opts: { name: string; query?: string }): string {
  const { clauses, negatives } = groupConditions(conditions);
  const skipped: string[] = [];
  const lines: string[] = [];
  if (opts.query && opts.query.trim()) {
    lines.push(`# Le texte recherche (` + opts.query.trim().replace(/[\r\n]+/g, ` `) + `) ne peut pas etre exprime dans Bases et n est pas exporte.`);
  }
  const andItems: string[][] = [];
  for (const clause of clauses) {
    const exprs = clause.map((c) => ({ c, e: toBaseExpression(c) }));
    for (const x of exprs) if (x.e === null) skipped.push(x.c.field + `:` + x.c.op);
    const ok = exprs.filter((x) => x.e !== null).map((x) => x.e as string);
    if (ok.length === 1) andItems.push([`- ` + yamlStr(ok[0])]);
    else if (ok.length > 1) andItems.push([`- or:`, ...ok.map((e) => `    - ` + yamlStr(e))]);
  }
  const notExprs: string[] = [];
  for (const c of negatives) {
    const e = toBaseExpression(c);
    if (e === null) skipped.push(c.field + `:` + c.op);
    else notExprs.push(e);
  }
  if (notExprs.length) andItems.push([`- not:`, ...notExprs.map((e) => `    - ` + yamlStr(e))]);
  if (skipped.length) lines.push(`# Lignes non exportables vers Bases : ` + skipped.join(`, `).replace(/[\r\n]+/g, ` `));
  if (andItems.length) {
    lines.push(`filters:`, `  and:`);
    for (const item of andItems) for (const l of item) lines.push(`    ` + l);
  }
  lines.push(
    `views:`,
    `  - type: table`,
    `    name: ` + yamlStr(opts.name),
    `    order:`,
    `      - file.name`,
    `      - file.folder`,
    `      - file.mtime`,
  );
  return lines.join(`\n`) + `\n`;
}
