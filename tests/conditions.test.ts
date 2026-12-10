import { describe, expect, it } from "vitest";
import { addCondition, cycleMode, makeCondition, normalizeOrder, removeCondition } from "../src/core/conditions";
import { toBaseFile } from "../src/core/base";

const tag = (v: string, mode: `AND` | `NOT` = `AND`) => makeCondition(`tag`, `is`, { value: v }, mode);

describe(`ajout de lignes`, () => {
  it(`deux tags : le second se range en OU juste apres le premier`, () => {
    let l = addCondition([], tag(`a`));
    l = addCondition(l, makeCondition(`ext`, `is`, { value: `pdf` }));
    l = addCondition(l, tag(`b`), `OR`);
    expect(l.map((x) => x.field + `:` + x.mode)).toEqual([`tag:AND`, `tag:OR`, `ext:AND`]);
  });
  it(`la combinaison par defaut ET est respectee`, () => {
    let l = addCondition([], tag(`a`));
    l = addCondition(l, tag(`b`), `AND`);
    expect(l[1].mode).toBe(`AND`);
  });
  it(`les exclusions restent a la fin et pas de doublon`, () => {
    let l = addCondition([], tag(`x`, `NOT`));
    l = addCondition(l, tag(`a`));
    l = addCondition(l, tag(`a`));
    expect(l.map((x) => x.mode)).toEqual([`AND`, `NOT`]);
    expect(normalizeOrder(l)).toHaveLength(2);
  });
  it(`cycle ET, OU, EXCLURE`, () => {
    let l = addCondition(addCondition([], tag(`a`)), tag(`b`), `AND`);
    const id = l[1].id;
    l = cycleMode(l, id);
    expect(l[1].mode).toBe(`OR`);
    l = cycleMode(l, id);
    expect(l[1].mode).toBe(`NOT`);
    l = cycleMode(l, id);
    expect(l[1].mode).toBe(`AND`);
    l = cycleMode(l, l[0].id);
    expect(l[0].mode).toBe(`NOT`);
    expect(removeCondition(l, id)).toHaveLength(1);
  });
});

describe(`export Bases`, () => {
  it(`produit des filtres et, ou, non`, () => {
    const list = [
      makeCondition(`modified`, `after`, { value: `2026-06-09` }),
      makeCondition(`tag`, `is`, { value: `#energie` }),
      makeCondition(`tag`, `is`, { value: `audit` }, `OR`),
      makeCondition(`folder`, `contains`, { value: `Archives` }, `NOT`),
      makeCondition(`bookmark`, `isTrue`),
    ];
    const out = toBaseFile(list, { name: `Ma recherche`, query: `chauffage` });
    expect(out).toContain(`filters:`);
    expect(out).toContain(`- or:`);
    expect(out).toContain(`file.hasTag("energie")`);
    expect(out).toContain(`- not:`);
    expect(out).toContain(`file.inFolder("Archives")`);
    expect(out).toContain(`Lignes non exportables`);
    expect(out).toContain(`name: 'Ma recherche'`);
  });
  it(`echappe les apostrophes`, () => {
    const out = toBaseFile([makeCondition(`name`, `contains`, { value: `l'audit` })], { name: `x` });
    expect(out).toContain(`l''audit`);
  });
});

describe(`export Bases des niveaux de comparaison`, () => {
  it(`distingue est = et est`, async () => {
    const { toBaseExpression } = await import(`../src/core/base`);
    const { makeCondition } = await import(`../src/core/conditions`);
    expect(toBaseExpression(makeCondition(`name`, `isExact`, { value: `Solution` }))).toBe(`file.name == "Solution"`);
    expect(toBaseExpression(makeCondition(`name`, `is`, { value: `Solution` }))).toBe(`file.name.lower() == "solution"`);
  });
});
