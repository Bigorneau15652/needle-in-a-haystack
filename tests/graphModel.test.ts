import { describe, expect, it } from "vitest";
import { bounds, forceLayout, kindOf, NavHistory, toggleKind, type Kind } from "../src/ui/graphModel";
import type { GraphEdge, GraphNode } from "../src/core/types";

function star(n: number): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const nodes: GraphNode[] = [{ path: `c.md`, level: 0, direction: `center` }];
  const edges: GraphEdge[] = [];
  for (let i = 0; i < n; i++) {
    nodes.push({ path: `n${i}.md`, level: 1, direction: `out` });
    edges.push({ from: `c.md`, to: `n${i}.md` });
  }
  return { nodes, edges };
}

describe(`types de fichiers`, () => {
  it(`classe les extensions courantes`, () => {
    expect(kindOf(`MD`)).toBe(`md`);
    expect(kindOf(`pdf`)).toBe(`pdf`);
    expect(kindOf(`docx`)).toBe(`docx`);
    expect(kindOf(`xlsx`)).toBe(`xlsx`);
    expect(kindOf(`png`)).toBe(`img`);
    expect(kindOf(`jpeg`)).toBe(`img`);
    expect(kindOf(`canvas`)).toBe(`canvas`);
    expect(kindOf(`sketchnote`)).toBe(`sketch`);
    expect(kindOf(`zip`)).toBe(`other`);
  });
});

describe(`disposition par forces`, () => {
  it(`est deterministe`, () => {
    const g = star(12);
    expect(forceLayout(g.nodes, g.edges)).toEqual(forceLayout(g.nodes, g.edges));
  });

  it(`garde le fichier central au milieu et ne produit aucune valeur invalide`, () => {
    const g = star(40);
    const out = forceLayout(g.nodes, g.edges);
    expect(out).toHaveLength(41);
    expect(out[0].x).toBe(0);
    expect(out[0].y).toBe(0);
    for (const p of out) {
      expect(Number.isFinite(p.x)).toBe(true);
      expect(Number.isFinite(p.y)).toBe(true);
    }
  });

  it(`ecarte les points les uns des autres`, () => {
    const g = star(30);
    const out = forceLayout(g.nodes, g.edges);
    let min = Infinity;
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) min = Math.min(min, Math.hypot(out[i].x - out[j].x, out[i].y - out[j].y));
    expect(min).toBeGreaterThan(6);
  });

  it(`reste borne pour 300 points`, () => {
    const g = star(299);
    const t = Date.now();
    const out = forceLayout(g.nodes, g.edges);
    expect(Date.now() - t).toBeLessThan(3000);
    const b = bounds(out);
    expect(b.maxX - b.minX).toBeLessThan(4000);
  });

  it(`accepte un graphique vide ou un point isole`, () => {
    expect(forceLayout([], [])).toEqual([]);
    expect(forceLayout([{ path: `a.md`, level: 0, direction: `center` }], [])).toHaveLength(1);
  });
});

describe(`filtre par type`, () => {
  it(`un clic isole un type, un second clic le libere`, () => {
    let s = new Set<Kind>();
    s = toggleKind(s, `pdf`, false);
    expect([...s]).toEqual([`pdf`]);
    s = toggleKind(s, `md`, false);
    expect([...s]).toEqual([`md`]);
    s = toggleKind(s, `md`, false);
    expect(s.size).toBe(0);
  });

  it(`Ctrl + clic ajoute ou retire un type`, () => {
    let s = new Set<Kind>();
    s = toggleKind(s, `pdf`, true);
    s = toggleKind(s, `docx`, true);
    expect([...s].sort()).toEqual([`docx`, `pdf`]);
    s = toggleKind(s, `pdf`, true);
    expect([...s]).toEqual([`docx`]);
  });
});

describe(`historique de navigation`, () => {
  it(`recule et avance comme un navigateur`, () => {
    const h = new NavHistory();
    h.reset(`a`);
    h.visit(`b`);
    h.visit(`c`);
    expect(h.current).toBe(`c`);
    expect(h.back()).toBe(`b`);
    expect(h.back()).toBe(`a`);
    expect(h.canBack).toBe(false);
    expect(h.forward()).toBe(`b`);
    expect(h.canForward).toBe(true);
  });

  it(`efface l historique avant quand on visite un nouveau fichier`, () => {
    const h = new NavHistory();
    h.reset(`a`);
    h.visit(`b`);
    h.visit(`c`);
    h.back();
    h.visit(`d`);
    expect(h.canForward).toBe(false);
    expect(h.back()).toBe(`b`);
  });

  it(`ignore une visite du fichier deja courant et repart de zero avec reset`, () => {
    const h = new NavHistory();
    h.reset(`a`);
    h.visit(`a`);
    expect(h.canBack).toBe(false);
    h.visit(`b`);
    h.reset(`z`);
    expect(h.current).toBe(`z`);
    expect(h.canBack).toBe(false);
    expect(h.trail()).toEqual([`z`]);
  });
});
