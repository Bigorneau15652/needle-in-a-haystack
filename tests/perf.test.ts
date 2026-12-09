import { describe, expect, it } from "vitest";
import { SearchEngine } from "../src/core/engine";
import { doc } from "./helpers";

const WORDS = `chauffage ventilation compteur énergie bâtiment audit réunion contrat maintenance travaux financement diagnostic simulation thermique isolation toiture menuiserie éclairage pompe chaudière plancher température consommation relevé facture`.split(` `);

function rnd(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

describe(`performance (indicative)`, () => {
  it(`5000 documents de 4000 caracteres`, () => {
    const r = rnd(42);
    const e = new SearchEngine();
    const t0 = performance.now();
    for (let i = 0; i < 5000; i++) {
      let text = ``;
      while (text.length < 4000) text += WORDS[Math.floor(r() * WORDS.length)] + (r() < 0.05 ? `${Math.floor(r() * 9000)} ` : ` `);
      e.upsert(doc(`dossier${i % 40}/note ${i}.md`, { content: text, tags: [`t${i % 25}`], links: [`dossier${(i + 1) % 40}/note ${(i + 1) % 5000}.md`] }));
    }
    const tIndex = performance.now() - t0;
    const t1 = performance.now();
    let total = 0;
    for (const q of [`chauffage`, `audit toiture`, `consomation`, `pompe chaudière`, `"relevé facture"`]) total += e.search({ query: q, conditions: [] }).elapsedMs;
    const tQuery = total / 5;
    console.log(`Index : ${tIndex.toFixed(0)} ms pour 5000 docs ; requete moyenne : ${tQuery.toFixed(1)} ms ; recherche totale ${(performance.now() - t1).toFixed(0)} ms`);
    expect(tIndex).toBeLessThan(60_000);
    expect(tQuery).toBeLessThan(1500);
  }, 120_000);
});
