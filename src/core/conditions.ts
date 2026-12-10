import type { Condition, Field, Mode, Op } from "./types";

let counter = 0;

export function newId(): string {
  counter += 1;
  return `c` + Date.now().toString(36) + counter.toString(36);
}

export function makeCondition(field: Field, op: Op, extra: Partial<Condition> = {}, mode: Mode = `AND`): Condition {
  return { id: newId(), field, op, mode, ...extra };
}

export function sameCondition(a: Condition, b: Condition): boolean {
  return a.field === b.field && a.op === b.op && (a.key ?? ``) === (b.key ?? ``) && (a.value ?? ``) === (b.value ?? ``) && (a.value2 ?? ``) === (b.value2 ?? ``);
}

function sameFamily(a: Condition, b: Condition): boolean {
  return a.field === b.field && (a.key ?? ``).toLowerCase() === (b.key ?? ``).toLowerCase();
}

/**
 * Ajoute une ligne. Une valeur du meme filtre que des lignes deja presentes est rangee juste
 * apres elles, avec la combinaison par defaut (OU ou ET). Un autre filtre s ajoute avec ET.
 * Une exclusion va toujours a la fin.
 */
export function addCondition(list: Condition[], c: Condition, join: `OR` | `AND` = `OR`): Condition[] {
  if (list.some((x) => sameCondition(x, c) && x.mode === c.mode)) return list;
  if (c.mode === `NOT`) return [...list, c];
  let last = -1;
  list.forEach((x, i) => {
    if (x.mode !== `NOT` && sameFamily(x, c)) last = i;
  });
  if (last < 0) {
    const firstNeg = list.findIndex((x) => x.mode === `NOT`);
    const at = firstNeg < 0 ? list.length : firstNeg;
    return [...list.slice(0, at), { ...c, mode: `AND` }, ...list.slice(at)];
  }
  return [...list.slice(0, last + 1), { ...c, mode: join }, ...list.slice(last + 1)];
}

export function removeCondition(list: Condition[], id: string): Condition[] {
  return list.filter((x) => x.id !== id);
}

export function removeFamily(list: Condition[], field: Field, key?: string): Condition[] {
  return list.filter((x) => !(x.field === field && (key === undefined || (x.key ?? ``).toLowerCase() === key.toLowerCase())));
}

/** ET, OU puis EXCLURE ; la premiere ligne alterne seulement entre Si et EXCLURE. */
export function cycleMode(list: Condition[], id: string): Condition[] {
  const idx = list.findIndex((x) => x.id === id);
  if (idx < 0) return list;
  const c = list[idx];
  const hasPrev = list.slice(0, idx).some((x) => x.mode !== `NOT`);
  let next: Mode;
  if (!hasPrev) next = c.mode === `NOT` ? `AND` : `NOT`;
  else next = c.mode === `AND` ? `OR` : c.mode === `OR` ? `NOT` : `AND`;
  return list.map((x) => (x.id === id ? { ...x, mode: next } : x));
}

/** Reordonne pour que les exclusions restent a la fin (lecture plus claire). */
export function normalizeOrder(list: Condition[]): Condition[] {
  return [...list.filter((x) => x.mode !== `NOT`), ...list.filter((x) => x.mode === `NOT`)];
}
