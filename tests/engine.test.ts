import { beforeEach, describe, expect, it } from "vitest";
import { SearchEngine, parseQuery } from "../src/core/engine";
import { makeSnippet } from "../src/core/snippet";
import type { Condition } from "../src/core/types";
import { doc } from "./helpers";

let e: SearchEngine;
const cond = (p: Partial<Condition> & Pick<Condition, `field` | `op`>): Condition => ({ id: `x`, mode: `AND`, ...p });

beforeEach(() => {
  e = new SearchEngine();
  e.upsert(doc(`Energie/Audits/Audit énergétique du bâtiment B.pdf`, {
    tags: [`#énergie`, `#audit`], content: `Le chauffage collectif représente 58 % des consommations de la période.`, mtime: Date.parse(`2026-11-12T10:00:00`),
    links: [`Energie/Plan de comptage.md`],
  }));
  e.upsert(doc(`Contrats/Maintenance chauffage.docx`, {
    tags: [`#contrat`, `#energie`], content: `L entretien annuel du chauffage comprend la visite des chaufferies.`, mtime: Date.parse(`2026-10-28T10:00:00`),
  }));
  e.upsert(doc(`Energie/Plan de comptage.md`, {
    tags: [`#chauffage/gaz`], headings: [`Plan de comptage`], content: `Compteurs gaz et électricité.`, mtime: Date.parse(`2026-09-01T10:00:00`),
    links: [`Contrats/Maintenance chauffage.docx`], bookmarked: true,
  }));
  e.upsert(doc(`Journal/2026/Réunion GTB.md`, { tags: [`#gtb`], content: `Relance du chauffage décalée à 5 h 30.`, mtime: Date.parse(`2026-09-17T10:00:00`) }));
});

describe(`recherche texte`, () => {
  it(`trouve sans tenir compte des accents ni de la casse`, () => {
    const r = e.search({ query: `ENERGETIQUE batiment`, conditions: [] });
    expect(r.hits.map((h) => h.doc.name)).toEqual([`Audit énergétique du bâtiment B`]);
  });
  it(`recherche par prefixe`, () => {
    expect(e.search({ query: `chauff`, conditions: [] }).total).toBe(4);
  });
  it(`tolere une faute de frappe`, () => {
    expect(e.search({ query: `chaufage`, conditions: [] }).total).toBeGreaterThan(0);
  });
  it(`le titre pese plus que le contenu`, () => {
    const r = e.search({ query: `maintenance`, conditions: [] });
    expect(r.hits[0].doc.name).toBe(`Maintenance chauffage`);
  });
  it(`phrase exacte entre guillemets`, () => {
    expect(e.search({ query: `"visite des chaufferies"`, conditions: [] }).total).toBe(1);
    expect(e.search({ query: `"chaufferies visite"`, conditions: [] }).total).toBe(0);
  });
  it(`sans texte : tri par date de modification`, () => {
    const r = e.search({ query: ``, conditions: [] });
    expect(r.hits[0].doc.name).toBe(`Audit énergétique du bâtiment B`);
    expect(r.total).toBe(4);
  });
  it(`extrait avec positions de surlignage`, () => {
    const h = e.search({ query: `chauffage`, conditions: [] }).hits[0];
    const [a, b] = h.snippet.ranges[0];
    expect(h.snippet.text.slice(a, b).toLowerCase()).toBe(`chauffage`);
  });
});

describe(`filtres combines avec le texte`, () => {
  it(`tag hierarchique`, () => {
    const r = e.search({ query: ``, conditions: [cond({ field: `tag`, op: `is`, value: `chauffage` })] });
    expect(r.hits.map((h) => h.doc.name)).toEqual([`Plan de comptage`]);
  });
  it(`texte ET tag OU tag SAUF dossier`, () => {
    const r = e.search({
      query: `chauffage`,
      conditions: [
        cond({ field: `tag`, op: `is`, value: `energie` }),
        cond({ field: `tag`, op: `is`, value: `gtb`, mode: `OR` }),
        cond({ field: `folder`, op: `is`, value: `Contrats`, mode: `NOT` }),
      ],
    });
    expect(r.hits.map((h) => h.doc.name).sort()).toEqual([`Audit énergétique du bâtiment B`, `Réunion GTB`]);
  });
  it(`signet, extension, date`, () => {
    expect(e.search({ query: ``, conditions: [cond({ field: `bookmark`, op: `isTrue` })] }).total).toBe(1);
    expect(e.search({ query: ``, conditions: [cond({ field: `ext`, op: `is`, value: `docx` })] }).total).toBe(1);
    expect(e.search({ query: ``, conditions: [cond({ field: `modified`, op: `after`, value: `2026-10-01` })] }).total).toBe(2);
  });
});

describe(`mise a jour de l index`, () => {
  it(`remplace et supprime`, () => {
    e.upsert(doc(`Journal/2026/Réunion GTB.md`, { content: `Nouveau contenu unique zygomatique` }));
    expect(e.search({ query: `zygomatique`, conditions: [] }).total).toBe(1);
    expect(e.search({ query: `décalée`, conditions: [] }).total).toBe(0);
    e.remove(`Journal/2026/Réunion GTB.md`);
    expect(e.search({ query: `zygomatique`, conditions: [] }).total).toBe(0);
    expect(e.size).toBe(3);
  });
  it(`liens entrants suivent les modifications`, () => {
    const n = e.neighborhood(`Contrats/Maintenance chauffage.docx`, 1);
    const paths = n.nodes.map((x) => x.path).sort();
    expect(paths).toEqual([`Contrats/Maintenance chauffage.docx`, `Energie/Plan de comptage.md`]);
  });
});

describe(`facettes et graphe`, () => {
  it(`compte les tags avec leurs parents`, () => {
    const f = e.facets();
    expect(f.tags.get(`chauffage`)).toBe(1);
    expect(f.tags.get(`chauffage/gaz`)).toBe(1);
    expect(f.tags.get(`energie`)).toBe(2);
    expect(f.exts.get(`md`)).toBe(2);
  });
  it(`voisinage : niveaux 1, 2 et sens des liens`, () => {
    const start = `Energie/Audits/Audit énergétique du bâtiment B.pdf`;
    const n1 = e.neighborhood(start, 1);
    expect(n1.nodes).toHaveLength(2);
    const n2 = e.neighborhood(start, 2);
    expect(n2.nodes).toHaveLength(3);
    const onlyIn = e.neighborhood(`Energie/Plan de comptage.md`, 1, { outgoing: false });
    expect(onlyIn.nodes.map((x) => x.direction)).toContain(`in`);
    expect(onlyIn.nodes.map((x) => x.direction)).not.toContain(`out`);
  });
});

describe(`utilitaires`, () => {
  it(`parseQuery`, () => {
    expect(parseQuery(`a "b c" d`)).toEqual({ terms: `a d`, phrases: [`b c`] });
  });
  it(`snippet sans correspondance`, () => {
    expect(makeSnippet(`abc def`, [`zzz`]).ranges).toEqual([]);
  });
});
