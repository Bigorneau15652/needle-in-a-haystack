import { describe, expect, it } from "vitest";
import { SearchEngine, MAX_GRAPH_NODES } from "../src/core/engine";
import { safeFolder } from "../src/core/paths";
import { toBaseExpression } from "../src/core/base";
import { makeCondition } from "../src/core/conditions";
import { doc } from "./helpers";

describe(`securite`, () => {
  it(`le dossier des favoris reste dans le coffre`, () => {
    const d = `Needle in a haystack`;
    expect(safeFolder(`../../etc`, d)).toBe(`etc`);
    expect(safeFolder(`a/../b`, d)).toBe(`a/b`);
    expect(safeFolder(`..`, d)).toBe(d);
    expect(safeFolder(`/`, d)).toBe(d);
    expect(safeFolder(`.obsidian/plugins`, d)).toBe(d);
    expect(safeFolder(`Mes recherches\\sous dossier`, d)).toBe(`Mes recherches/sous dossier`);
  });
  it(`l export Bases refuse une valeur non numerique pour supérieur et inférieur`, () => {
    const c = makeCondition(`property`, `gt`, { key: `surface`, value: `1 || true` });
    expect(toBaseExpression(c)).toBeNull();
    expect(toBaseExpression(makeCondition(`property`, `gt`, { key: `surface`, value: `120.5` }))).toContain(`> 120.5`);
  });
  it(`le graphique est borne pour une note tres liee`, () => {
    const e = new SearchEngine();
    const links: string[] = [];
    for (let i = 0; i < 2000; i++) links.push(`n${i}.md`);
    e.upsert(doc(`hub.md`, { links }));
    for (const l of links) e.upsert(doc(l, { links: [`hub.md`] }));
    const nb = e.neighborhood(`hub.md`, 3);
    expect(nb.nodes.length).toBeLessThanOrEqual(MAX_GRAPH_NODES);
    expect(nb.truncated).toBe(true);
  });
});

import { cleanSaved, parseFavorites } from "../src/core/favorites";
import { evaluateConditions } from "../src/core/query";

describe(`fichiers modifies a la main`, () => {
  it(`une valeur de mauvais type ne fait pas echouer la recherche`, () => {
    const md = "## Test\n\n```needle\n" + JSON.stringify({ query: `a`, level: `contains`, sort: `relevance`, conditions: [{ id: `x`, field: `name`, op: `contains`, mode: `AND`, value: 42, key: { a: 1 }, off: `oui` }] }) + "\n```\n";
    const list = parseFavorites(md);
    expect(list).toHaveLength(1);
    const c = list[0].conditions[0];
    expect(c.value).toBe(`42`);
    expect(c.key).toBeUndefined();
    expect(c.off).toBeUndefined();
    const ctx = { backlinks: new Map<string, Set<string>>(), now: Date.now() };
    expect(() => evaluateConditions(doc(`n.md`, {}), list[0].conditions, ctx)).not.toThrow();
  });
  it(`l historique des reglages est nettoye`, () => {
    expect(cleanSaved(`n importe quoi`)).toEqual([]);
    expect(cleanSaved([null, 3, { query: 5, conditions: `x` }])).toHaveLength(1);
    expect(cleanSaved(Array.from({ length: 50 }, () => ({ query: `a` })))).toHaveLength(10);
  });
});
