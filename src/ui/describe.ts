import { groupConditions } from "../core/query";
import type { Condition, Field, Op } from "../core/types";
import { s, tryS } from "./strings";

export function fieldLabel(c: Pick<Condition, `field` | `key`>): string {
  const base: Record<Field, string> = {
    name: s(`f_name`),
    tag: s(`f_tag`),
    bookmark: s(`f_bookmark`),
    folder: s(`f_folder`),
    ext: s(`f_ext`),
    created: s(`f_created`),
    modified: s(`f_modified`),
    property: s(`f_property`),
    links: s(`f_links`),
  };
  return c.field === `property` ? base.property + ` : ` + (c.key ?? ``) : base[c.field];
}

export function opText(field: Field, op: Op): string {
  if (field === `folder` && op === `contains`) return s(`inFolder`);
  if (field === `bookmark`) return op === `isFalse` ? s(`notInBookmarks`) : s(`inBookmarks`);
  return s(op);
}

/** Explication courte d un operateur, affichee au survol. */
export function opTip(field: Field, op: Op): string {
  const specific = field === `tag` || field === `folder` ? tryS(`tip_` + field + `_` + op) : ``;
  return specific || tryS(`tip_` + op);
}

export function opLabel(c: Condition): string {
  if (c.field === `bookmark`) return c.op === `isFalse` ? s(`notInBookmarks`) : s(`inBookmarks`);
  return opText(c.field, c.op);
}

export function valueLabel(c: Condition, nameOf?: (path: string) => string): string {
  const v = c.value ?? ``;
  if (c.field === `tag`) return `#` + v.replace(/^#/, ``);
  if (c.field === `links` && (c.op === `linksTo` || c.op === `linkedFrom`)) return nameOf ? nameOf(v) : v;
  if (c.op === `between`) return v + ` ` + s(`and2`) + ` ` + (c.value2 ?? ``);
  if (c.op === `lastDays`) return v + ` j`;
  return v;
}

/** Texte court d une ligne, pour les pastilles. */
export interface ChipParts {
  field: string;
  op: string;
  value: string;
}

/** Les trois morceaux d une pastille : critere, comparaison, valeur (vides si sans objet). */
export function describeParts(c: Condition, nameOf?: (path: string) => string): ChipParts {
  if (c.field === `bookmark`) return { field: ``, op: ``, value: opLabel(c) };
  if (c.field === `links` && c.op === `orphan`) return { field: ``, op: ``, value: s(`orphanNotes`) };
  return { field: fieldLabel(c), op: opLabel(c), value: valueLabel(c, nameOf) ?? `` };
}

export function describeShort(c: Condition, nameOf?: (path: string) => string): string {
  if (c.field === `bookmark`) return opLabel(c);
  if (c.field === `links` && c.op === `orphan`) return s(`orphanNotes`);
  const parts = [fieldLabel(c), opLabel(c)];
  const v = valueLabel(c, nameOf);
  if (v) parts.push(v);
  return parts.join(` `);
}

export interface Segment {
  text: string;
  kind: `plain` | `and` | `or` | `not`;
}

/** Phrase de lecture : A ET (B OU C) SAUF D. */
export function readSentence(conditions: Condition[], nameOf?: (path: string) => string): Segment[] {
  const { clauses, negatives } = groupConditions(conditions);
  const out: Segment[] = [];
  clauses.forEach((clause, i) => {
    if (i > 0) out.push({ text: ` ` + s(`and`) + ` `, kind: `and` });
    const multi = clause.length > 1;
    if (multi) out.push({ text: `(`, kind: `plain` });
    clause.forEach((c, j) => {
      if (j > 0) out.push({ text: ` ` + s(`or`) + ` `, kind: `or` });
      out.push({ text: describeShort(c, nameOf), kind: `plain` });
    });
    if (multi) out.push({ text: `)`, kind: `plain` });
  });
  negatives.forEach((c, i) => {
    if (out.length > 0 || i > 0) out.push({ text: ` ` + s(`except`) + ` `, kind: `not` });
    else out.push({ text: s(`not`) + ` `, kind: `not` });
    out.push({ text: describeShort(c, nameOf), kind: `plain` });
  });
  return out;
}
