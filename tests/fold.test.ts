import { describe, expect, it } from "vitest";
import { fold } from "../src/core/normalize";

/** Ancienne version, caractere par caractere : sert de reference. */
function foldReference(input: string): string {
  let out = ``;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charAt(i);
    if (ch.charCodeAt(0) < 128) {
      out += ch.toLowerCase();
      continue;
    }
    const base = ch.normalize(`NFD`).charAt(0).toLowerCase();
    out += base.length === 1 ? base : ch;
  }
  return out;
}

describe(`fold`, () => {
  it(`donne le meme resultat que la version de reference`, () => {
    const samples = [`Énergie bâtiment ÇA Où ŒUVRE`, `İstanbul ﬁn Straße ǅ`, `한글 日本語 Ελληνικά Привет`, `plain ASCII Text 123`, `é combiné`, ``];
    for (const s of samples) expect(fold(s)).toBe(foldReference(s));
  });
  it(`conserve toujours la longueur`, () => {
    let seed = 5;
    const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
    for (let n = 0; n < 300; n++) {
      let s = ``;
      for (let i = 0; i < 40; i++) s += String.fromCharCode(Math.floor(rnd() * 0x3000));
      expect(fold(s).length).toBe(s.length);
      expect(fold(s)).toBe(foldReference(s));
    }
  });
});
