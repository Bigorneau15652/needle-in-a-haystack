import type { Condition, Field, Mode, Op } from "./types";

let counter = 0;

export function newId(): string {
  counter += 1;
  return `c` + Date.now().toString(36) + counter.toString(36);
}

export function makeCondition(field: Field, op: Op, extra: Partial<Condition> = {}, mode: Mode = `AND`): Condition {
  return { id: newId(), field, op, mode, ...extra };
}

/**
 * Date complete et plausible (AAAA-MM-JJ, annee a quatre chiffres, jour existant).
 * Le champ date du navigateur annonce une valeur des le premier chiffre tape dans l annee (0002, 0020, 0202...) :
 * seule une date complete doit etre enregistree.
 */
export function isCompleteDate(v: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return false;
  const y = Number(m[1]);
  if (y < 1000) return false;
  const mo = Number(m[2]);
  const d = new Date(Date.UTC(y, mo - 1, Number(m[3])));
  return d.getUTCMonth() === mo - 1 && d.getUTCDate() === Number(m[3]);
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

/** La premiere ligne non exclue ne peut pas etre en OU : il n y a rien a quoi la relier. */
function fixFirst(list: Condition[]): Condition[] {
  const first = list.findIndex((x) => x.mode !== `NOT`);
  if (first >= 0 && list[first].mode === `OR`) return list.map((x, i) => (i === first ? { ...x, mode: `AND` } : x));
  return list;
}

/** Fixe directement la combinaison d une ligne : ET, OU ou NON. */
export function setMode(list: Condition[], id: string, mode: Mode): Condition[] {
  return fixFirst(normalizeOrder(list.map((x) => (x.id === id ? { ...x, mode } : x))));
}

/** Deplace une ligne juste avant ou juste apres une autre (glisser-deposer ou boutons). */
export function moveCondition(list: Condition[], id: string, targetId: string, after = false): Condition[] {
  if (id === targetId) return list;
  const moving = list.find((x) => x.id === id);
  if (!moving || !list.some((x) => x.id === targetId)) return list;
  const rest = list.filter((x) => x.id !== id);
  const at = rest.findIndex((x) => x.id === targetId) + (after ? 1 : 0);
  return fixFirst(normalizeOrder([...rest.slice(0, at), moving, ...rest.slice(at)]));
}

/** Avance ou recule une ligne d un cran. */
export function shiftCondition(list: Condition[], id: string, delta: -1 | 1): Condition[] {
  const i = list.findIndex((x) => x.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= list.length) return list;
  return moveCondition(list, id, list[j].id, delta === 1);
}
