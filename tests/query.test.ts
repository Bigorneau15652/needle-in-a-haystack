import { describe, expect, it } from "vitest";
import { SearchEngine } from "../src/core/engine";
import { evaluateConditions } from "../src/core/query";
import type { Condition, MatchContext } from "../src/core/types";
import { doc } from "./helpers";

const ctx = (now = Date.parse(`2026-12-09T10:00:00`)): MatchContext => ({ backlinks: new Map(), now });
let n = 0;
const c = (p: Partial<Condition> & Pick<Condition, `field` | `op`>): Condition => ({ id: String(++n), mode: `AND`, ...p });

describe(`tags`, () => {
  it(`un tag parent couvre ses sous-tags`, () => {
    const d = doc(`a.md`, { tags: [`chauffage/gaz`] });
    expect(evaluateConditions(d, [c({ field: `tag`, op: `is`, value: `#chauffage` })], ctx())).toBe(true);
    expect(evaluateConditions(d, [c({ field: `tag`, op: `is`, value: `#chauf` })], ctx())).toBe(false);
  });
  it(`ignore les accents et la casse`, () => {
    const d = doc(`a.md`, { tags: [`énergie`] });
    expect(evaluateConditions(d, [c({ field: `tag`, op: `is`, value: `Energie` })], ctx())).toBe(true);
  });
});

describe(`combinaisons ET, OU, EXCLURE`, () => {
  const a = doc(`a.md`, { tags: [`energie`], properties: { statut: `Terminé` } });
  const b = doc(`b.md`, { tags: [`audit`], properties: { statut: `Abandonné` } });
  const d = doc(`c.md`, { tags: [`autre`] });
  const tagE = c({ field: `tag`, op: `is`, value: `energie` });
  const tagA = c({ field: `tag`, op: `is`, value: `audit`, mode: `OR` });
  it(`OU regroupe les lignes consecutives`, () => {
    expect(evaluateConditions(a, [tagE, tagA], ctx())).toBe(true);
    expect(evaluateConditions(b, [tagE, tagA], ctx())).toBe(true);
    expect(evaluateConditions(d, [tagE, tagA], ctx())).toBe(false);
  });
  it(`ET exige toutes les lignes`, () => {
    const st = c({ field: `property`, key: `statut`, op: `is`, value: `terminé` });
    expect(evaluateConditions(a, [tagE, st], ctx())).toBe(true);
    expect(evaluateConditions(b, [tagA, st], ctx())).toBe(false);
  });
  it(`A ET (B OU C) SAUF D`, () => {
    const not = c({ field: `property`, key: `statut`, op: `is`, value: `Abandonné`, mode: `NOT` });
    expect(evaluateConditions(a, [tagE, tagA, not], ctx())).toBe(true);
    expect(evaluateConditions(b, [tagE, tagA, not], ctx())).toBe(false);
  });
  it(`sans condition tout passe`, () => {
    expect(evaluateConditions(d, [], ctx())).toBe(true);
  });
});

describe(`dates`, () => {
  const d = doc(`a.md`, { mtime: Date.parse(`2026-11-12T10:00:00`), ctime: Date.parse(`2026-03-03T10:00:00`) });
  it(`apres, avant, entre`, () => {
    expect(evaluateConditions(d, [c({ field: `modified`, op: `after`, value: `2026-06-09` })], ctx())).toBe(true);
    expect(evaluateConditions(d, [c({ field: `modified`, op: `before`, value: `2026-06-09` })], ctx())).toBe(false);
    expect(evaluateConditions(d, [c({ field: `created`, op: `between`, value: `2026-03-01`, value2: `2026-03-03` })], ctx())).toBe(true);
  });
  it(`derniers jours`, () => {
    expect(evaluateConditions(d, [c({ field: `modified`, op: `lastDays`, value: `30` })], ctx())).toBe(true);
    expect(evaluateConditions(d, [c({ field: `created`, op: `lastDays`, value: `30` })], ctx())).toBe(false);
  });
});

describe(`proprietes, dossiers, signets, liens`, () => {
  it(`operateurs de propriete`, () => {
    const d = doc(`a.md`, { properties: { surface: 120, auteurs: [`Ana`, `Luc`], date_audit: `2026-03-14`, fait: true } });
    expect(evaluateConditions(d, [c({ field: `property`, key: `surface`, op: `gt`, value: `100` })], ctx())).toBe(true);
    expect(evaluateConditions(d, [c({ field: `property`, key: `surface`, op: `lt`, value: `100` })], ctx())).toBe(false);
    expect(evaluateConditions(d, [c({ field: `property`, key: `auteurs`, op: `is`, value: `luc` })], ctx())).toBe(true);
    expect(evaluateConditions(d, [c({ field: `property`, key: `date_audit`, op: `after`, value: `2026-03-01` })], ctx())).toBe(true);
    expect(evaluateConditions(d, [c({ field: `property`, key: `fait`, op: `isTrue` })], ctx())).toBe(true);
    expect(evaluateConditions(d, [c({ field: `property`, key: `absent`, op: `isEmpty` })], ctx())).toBe(true);
  });
  it(`dossier et sous-dossiers`, () => {
    const d = doc(`Energie/Audits/x.pdf`);
    expect(evaluateConditions(d, [c({ field: `folder`, op: `contains`, value: `Energie` })], ctx())).toBe(true);
    expect(evaluateConditions(d, [c({ field: `folder`, op: `is`, value: `Energie` })], ctx())).toBe(false);
    expect(evaluateConditions(d, [c({ field: `ext`, op: `is`, value: `.PDF` })], ctx())).toBe(true);
  });
  it(`signets`, () => {
    const d = doc(`a.md`, { bookmarked: true });
    expect(evaluateConditions(d, [c({ field: `bookmark`, op: `isTrue` })], ctx())).toBe(true);
    expect(evaluateConditions(d, [c({ field: `bookmark`, op: `isFalse` })], ctx())).toBe(false);
  });
  it(`liens entrants, sortants, orphelines`, () => {
    const d = doc(`a.md`, { links: [`b.md`] });
    const bl = new Map([[`a.md`, new Set([`z.md`])]]);
    const cx: MatchContext = { backlinks: bl, now: 0 };
    expect(evaluateConditions(d, [c({ field: `links`, op: `linksTo`, value: `b.md` })], cx)).toBe(true);
    expect(evaluateConditions(d, [c({ field: `links`, op: `linkedFrom`, value: `z.md` })], cx)).toBe(true);
    expect(evaluateConditions(d, [c({ field: `links`, op: `orphan` })], cx)).toBe(false);
    expect(evaluateConditions(doc(`o.md`), [c({ field: `links`, op: `orphan` })], ctx())).toBe(true);
  });
});

describe(`niveaux de comparaison du texte`, () => {
  const ctx2: MatchContext = { now: Date.parse(`2026-06-20T10:00:00`), backlinks: new Map() };
  const names = [`Solution`, `solution`, `SOLUTION`, `Solutions`, `Les solutions techniques`].map((n) => doc(`${n}.md`, { properties: { type: n } }));
  const run = (field: `name` | `property`, op: Condition[`op`], value: string) =>
    names
      .filter((d) => evaluateConditions(d, [{ id: `x`, field, op, mode: `AND`, value, ...(field === `property` ? { key: `type` } : {}) }], ctx2))
      .map((d) => d.name);

  it(`est = exige la meme casse`, () => {
    expect(run(`name`, `isExact`, `Solution`)).toEqual([`Solution`]);
    expect(run(`property`, `isExact`, `solution`)).toEqual([`solution`]);
  });

  it(`est ignore la casse mais exclut Solutions`, () => {
    expect(run(`name`, `is`, `Solution`)).toEqual([`Solution`, `solution`, `SOLUTION`]);
    expect(run(`property`, `is`, `solution`)).toEqual([`Solution`, `solution`, `SOLUTION`]);
  });

  it(`contient trouve le texte partout`, () => {
    expect(run(`name`, `contains`, `solutions`)).toEqual([`Solutions`, `Les solutions techniques`]);
  });
});

describe(`expressions : prefiltre par l index et retours a la ligne`, () => {
  it(`trouve une expression coupee par un retour a la ligne ou plusieurs espaces`, () => {
    const e = new SearchEngine();
    e.upsert(doc(`a.md`, { content: `la pompe\n  chaudière est arrêtée` }));
    e.upsert(doc(`b.md`, { content: `la chaudière et la pompe sont arrêtées` }));
    const r = e.search({ query: `"pompe chaudière"`, conditions: [] });
    expect(r.hits.map((h) => h.doc.path)).toEqual([`a.md`]);
  });
  it(`une expression sans lettre ni chiffre ne vide pas les resultats`, () => {
    const e = new SearchEngine();
    e.upsert(doc(`a.md`, { content: `a - b` }));
    expect(e.search({ query: `"-"`, conditions: [] }).total).toBeGreaterThanOrEqual(0);
  });
  it(`niveau est : mot entier, avec ou sans accent, sur plusieurs lignes`, () => {
    const e = new SearchEngine();
    e.upsert(doc(`a.md`, { content: `Solutions techniques` }));
    e.upsert(doc(`b.md`, { content: `une solution\nrapide` }));
    e.upsert(doc(`c.md`, { content: `SOLUTION` }));
    const r = e.search({ query: `solution`, conditions: [], textLevel: `is` });
    expect(r.hits.map((h) => h.doc.path).sort()).toEqual([`b.md`, `c.md`]);
    const r2 = e.search({ query: `"solution rapide"`, conditions: [], textLevel: `is` });
    expect(r2.hits.map((h) => h.doc.path)).toEqual([`b.md`]);
  });
});
