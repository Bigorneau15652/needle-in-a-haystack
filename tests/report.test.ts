import { describe, expect, it } from "vitest";
import { cleanReport, formatDuration, formatReport, formatSize, ReportBuilder } from "../src/core/report";

describe(`rapport d indexation`, () => {
  it(`regroupe par extension et garde les 10 plus lents`, () => {
    const b = new ReportBuilder();
    for (let i = 0; i < 100; i++) b.addExtracted(`d/f${i}.pdf`, `pdf`, i * 10, 1000);
    b.addExtracted(`a.docx`, `docx`, 5, 200);
    b.addCached();
    const r = b.build(9000, 101, 1);
    expect(r.extracted).toBe(101);
    expect(r.fromCache).toBe(1);
    expect(r.byExt[0].ext).toBe(`pdf`);
    expect(r.byExt[0].count).toBe(100);
    expect(r.slowest).toHaveLength(10);
    expect(r.slowest[0].path).toBe(`d/f99.pdf`);
    expect(r.slowest[0].ms).toBe(990);
  });

  it(`ecarte les valeurs de mauvais type dans un rapport modifie a la main`, () => {
    expect(cleanReport(null)).toBeNull();
    expect(cleanReport(`x`)).toBeNull();
    const r = cleanReport({ totalMs: `abc`, files: -3, byExt: [1, null, { ext: 7, count: `x`, ms: Infinity }], slowest: `non` });
    expect(r).not.toBeNull();
    expect(r!.totalMs).toBe(0);
    expect(r!.files).toBe(0);
    expect(r!.byExt).toHaveLength(1);
    expect(r!.byExt[0]).toEqual({ ext: ``, count: 0, ms: 0, bytes: 0 });
    expect(r!.slowest).toEqual([]);
  });

  it(`formate les durees et tailles en francais`, () => {
    expect(formatDuration(1500, `fr`)).toBe(`1,5 s`);
    expect(formatDuration(125000, `fr`)).toBe(`2 min 5 s`);
    expect(formatSize(2.5 * 1024 * 1024, `fr`)).toBe(`2,5 Mo`);
    expect(formatSize(2.5 * 1024 * 1024, `en`)).toBe(`2.5 MB`);
  });

  it(`produit un texte lisible`, () => {
    const b = new ReportBuilder();
    b.addExtracted(`x/gros.pdf`, `pdf`, 42000, 30 * 1024 * 1024);
    const txt = formatReport(b.build(60000, 10, 1), `fr`);
    expect(txt).toContain(`1 min 0 s`);
    expect(txt).toContain(`.pdf : 1 fichiers`);
    expect(txt).toContain(`42,0 s : x/gros.pdf (30,0 Mo)`);
  });
});
