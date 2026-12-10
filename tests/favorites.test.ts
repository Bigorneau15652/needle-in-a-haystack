import { describe, expect, it } from "vitest";
import { makeCondition } from "../src/core/conditions";
import { HISTORY_MAX, parseFavorites, pushHistory, searchKey, serializeFavorites, type SavedSearch } from "../src/core/favorites";
import { SearchEngine } from "../src/core/engine";
import { doc } from "./helpers";

const labels = { title: `Recherches favorites`, text: `Texte`, level: `Niveau`, criteria: `Critères`, hint: `Fichier géré par le plugin.` };
const fav = (name: string, query = `solutions`): SavedSearch => ({ name, query, level: `is`, sort: `name`, sortDir: `asc`, conditions: [makeCondition(`tag`, `is`, { value: `énergie` }), makeCondition(`folder`, `contains`, { value: `Archives` }, `NOT`)] });

describe(`favoris en fichier Markdown`, () => {
  it(`ecrit puis relit sans perte`, () => {
    const list = [fav(`Audits récents`), fav(`Contrats`, `maintenance`)];
    const md = serializeFavorites(list, (c) => c.field + ` ` + (c.value ?? ``), labels);
    expect(md).toContain(`## Audits récents`);
    expect(parseFavorites(md)).toEqual(list);
  });

  it(`ignore un bloc illisible et garde les autres`, () => {
    const md = serializeFavorites([fav(`A`), fav(`B`)], () => `x`, labels).replace(/```needle\n[^\n]*\n```/, "```needle\n{pas du json\n```");
    expect(parseFavorites(md).map((f) => f.name)).toEqual([`B`]);
  });

  it(`un nom sur plusieurs lignes reste sur une ligne`, () => {
    const md = serializeFavorites([fav(`Ligne1\nLigne2`)], () => `x`, labels);
    expect(parseFavorites(md)[0].name).toBe(`Ligne1 Ligne2`);
  });
});

describe(`historique`, () => {
  it(`garde 10 recherches sans doublon, la plus recente en tete`, () => {
    let list: SavedSearch[] = [];
    for (let i = 0; i < 14; i++) list = pushHistory(list, { ...fav(``, `q${i}`) });
    expect(list).toHaveLength(HISTORY_MAX);
    expect(list[0].query).toBe(`q13`);
    list = pushHistory(list, fav(``, `q10`));
    expect(list[0].query).toBe(`q10`);
    expect(list.filter((x) => x.query === `q10`)).toHaveLength(1);
  });

  it(`la cle ignore le nom`, () => {
    expect(searchKey(fav(`a`))).toBe(searchKey(fav(`b`)));
  });
});

describe(`niveaux de comparaison du texte saisi`, () => {
  const e = new SearchEngine();
  e.upsert(doc(`a.md`, { content: `Les Solutions techniques sont prêtes.` }));
  e.upsert(doc(`b.md`, { content: `Une solution simple.` }));
  e.upsert(doc(`c.md`, { content: `Des solutionnements divers, SOLUTIONS partout.` }));
  const run = (query: string, textLevel: `contains` | `is` | `isExact`) =>
    e.search({ query, conditions: [], textLevel }).hits.map((h) => h.doc.path).sort();

  it(`contient accepte un mot plus long`, () => {
    expect(run(`solution`, `contains`)).toEqual([`a.md`, `b.md`, `c.md`]);
  });

  it(`est veut le mot entier sans tenir compte de la casse`, () => {
    expect(run(`solutions`, `is`)).toEqual([`a.md`, `c.md`]);
    expect(run(`solution`, `is`)).toEqual([`b.md`]);
  });

  it(`est = veut aussi la meme casse`, () => {
    expect(run(`Solutions`, `isExact`)).toEqual([`a.md`]);
    expect(run(`SOLUTIONS`, `isExact`)).toEqual([`c.md`]);
  });

  it(`plusieurs mots forment une expression`, () => {
    expect(run(`solutions techniques`, `is`)).toEqual([`a.md`]);
    expect(run(`techniques solutions`, `is`)).toEqual([]);
  });
});

describe(`tri et pastilles desactivees`, () => {
  const e = new SearchEngine();
  e.upsert(doc(`b.pdf`, { size: 300, mtime: 2 }));
  e.upsert(doc(`a.md`, { size: 100, mtime: 3 }));
  e.upsert(doc(`c.docx`, { size: 200, mtime: 1 }));
  const order = (sort: `size` | `name` | `modified` | `ext`, sortDir?: `asc` | `desc`) => e.search({ query: ``, conditions: [], sort, sortDir }).hits.map((h) => h.doc.path);

  it(`taille et titre dans les deux sens`, () => {
    expect(order(`size`)).toEqual([`b.pdf`, `c.docx`, `a.md`]);
    expect(order(`size`, `asc`)).toEqual([`a.md`, `c.docx`, `b.pdf`]);
    expect(order(`name`)).toEqual([`a.md`, `b.pdf`, `c.docx`]);
    expect(order(`name`, `desc`)).toEqual([`c.docx`, `b.pdf`, `a.md`]);
    expect(order(`ext`)).toEqual([`c.docx`, `a.md`, `b.pdf`]);
  });

  it(`une pastille desactivee est ignoree`, () => {
    const on = makeCondition(`ext`, `is`, { value: `pdf` });
    expect(e.search({ query: ``, conditions: [on] }).hits).toHaveLength(1);
    expect(e.search({ query: ``, conditions: [{ ...on, off: true }] }).hits).toHaveLength(3);
  });
});
