import { describe, expect, it } from "vitest";
import { extractContent, isIndexable } from "../src/core/extractors";
import { extractMarkdown } from "../src/core/extractors/markdown";
import { extractSketchnote } from "../src/core/extractors/json";
import { extractDocx, extractXlsx } from "../src/core/extractors/office";
import { decodeEntities } from "../src/core/extractors/xml";
import { makeDocx, makeXlsx } from "./helpers";

const fakeBlob = Array.from({ length: 40 }, (_, i) => `N4KAkARALgngDgUwgLgAQQQDwMYEMA2AlgCYBOuA7hADTgQBuCpAzoQPYB2KqATLZMzYBXUtiRoIA${i}`).join(`\n`);

const EXCALIDRAW = `---

excalidraw-plugin: parsed
tags: [excalidraw]

---
==⚠  Switch to EXCALIDRAW VIEW in the MORE OPTIONS menu of this document. ⚠==

# Excalidraw Data

## Text Elements
Titre du schema ^ABCD1234

Une table par feuille
- Chaque ligne par batiment ^EFGH5678

%%
## Drawing
\`\`\`compressed-json
${fakeBlob}
\`\`\`
%%`;

describe(`markdown`, () => {
  it(`extrait titres et texte, retire frontmatter et liens`, () => {
    const r = extractMarkdown(`---\ntags: [a]\n---\n# Titre un\nTexte avec [[Note liee|alias]] et [lien](http://x.y).\n## Sous titre\n`);
    expect(r.headings).toEqual([`Titre un`, `Sous titre`]);
    expect(r.text).toContain(`alias`);
    expect(r.text).not.toContain(`tags:`);
    expect(r.text).not.toContain(`http`);
  });
  it(`un dessin Excalidraw : garde les textes, jette le bloc compresse`, () => {
    const r = extractMarkdown(EXCALIDRAW);
    expect(r.text).toContain(`Titre du schema`);
    expect(r.text).toContain(`Chaque ligne par batiment`);
    expect(r.text).not.toContain(`N4KAkAR`);
    expect(r.text).not.toContain(`^ABCD1234`);
    expect(r.text.length).toBeLessThan(200);
  });
  it(`retire les blocs compresses d une note normale`, () => {
    const r = extractMarkdown(`Texte\n\`\`\`compressed-json\n${fakeBlob}\n\`\`\`\nSuite`);
    expect(r.text).toContain(`Suite`);
    expect(r.text).not.toContain(`N4KAkAR`);
  });
});

describe(`sketchnote`, () => {
  it(`lit les textes des elements et des etiquettes`, () => {
    const raw = JSON.stringify({
      format: `sketchnote`,
      elements: [
        { id: `e1`, type: `triangle`, label: { text: `Solution`, font: `caveat` } },
        { id: `e2`, type: `text`, text: `Sélection de forme` },
        { id: `e3`, type: `arrow`, points: [[0, 0], [1, 1]] },
        { id: `e4`, type: `rect`, label: { text: `Intégration` } },
      ],
    });
    expect(extractSketchnote(raw).split(`\n`)).toEqual([`Solution`, `Sélection de forme`, `Intégration`]);
  });
  it(`un JSON invalide donne un texte vide`, () => {
    expect(extractSketchnote(`{pas du json`)).toBe(``);
  });
});

describe(`documents Office`, () => {
  it(`docx`, () => {
    const t = extractDocx(makeDocx([`Contrat de maintenance`, `Entretien du chauffage &amp; ventilation`]));
    expect(t).toContain(`Contrat de maintenance`);
    expect(t).toContain(`chauffage & ventilation`);
  });
  it(`xlsx`, () => {
    const t = extractXlsx(makeXlsx(`Consommations`, [`Compteur général`, `Température`]));
    expect(t).toContain(`Consommations`);
    expect(t).toContain(`Compteur général`);
  });
  it(`archive corrompue : pas de plantage`, async () => {
    const r = await extractContent({ ext: `docx`, readText: async () => ``, readBinary: async () => new ArrayBuffer(10) });
    expect(r.text).toBe(``);
  });
  it(`entites XML`, () => {
    expect(decodeEntities(`a &lt; b &#233; &#x41; &inconnue;`)).toBe(`a < b é A &inconnue;`);
  });
});

describe(`types de fichiers`, () => {
  it(`reconnait les extensions utiles`, () => {
    for (const e of [`md`, `pdf`, `docx`, `xlsx`, `sketchnote`, `canvas`]) expect(isIndexable(e)).toBe(true);
    expect(isIndexable(`png`)).toBe(false);
  });
  it(`pdf lu par le lecteur injecte`, async () => {
    const r = await extractContent(
      { ext: `pdf`, readText: async () => ``, readBinary: async () => new ArrayBuffer(1) },
      async () => `texte du pdf`,
    );
    expect(r.text).toBe(`texte du pdf`);
  });
});
