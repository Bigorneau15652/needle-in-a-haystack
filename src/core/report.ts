/** Rapport d indexation : duree par type de fichier et fichiers les plus lents. Sans aucune dependance a Obsidian. */

export interface ExtStat {
  ext: string;
  count: number;
  ms: number;
  bytes: number;
}

export interface SlowFile {
  path: string;
  ext: string;
  ms: number;
  size: number;
}

export interface IndexReport {
  when: number;
  totalMs: number;
  files: number;
  extracted: number;
  fromCache: number;
  byExt: ExtStat[];
  slowest: SlowFile[];
}

const KEEP_SLOWEST = 10;

export class ReportBuilder {
  private byExt = new Map<string, ExtStat>();
  private slow: SlowFile[] = [];
  private extracted = 0;
  private cached = 0;

  /** Un fichier dont le texte a ete extrait (lecture reelle). */
  addExtracted(path: string, ext: string, ms: number, size: number): void {
    this.extracted++;
    const st = this.byExt.get(ext) ?? { ext, count: 0, ms: 0, bytes: 0 };
    st.count++;
    st.ms += ms;
    st.bytes += size;
    this.byExt.set(ext, st);
    this.slow.push({ path, ext, ms, size });
    if (this.slow.length > KEEP_SLOWEST * 4) {
      this.slow.sort((a, b) => b.ms - a.ms);
      this.slow.length = KEEP_SLOWEST;
    }
  }

  /** Un fichier dont le texte venait du cache. */
  addCached(): void {
    this.cached++;
  }

  build(totalMs: number, files: number, now = Date.now()): IndexReport {
    const slowest = [...this.slow].sort((a, b) => b.ms - a.ms).slice(0, KEEP_SLOWEST);
    const byExt = [...this.byExt.values()].sort((a, b) => b.ms - a.ms);
    return { when: now, totalMs, files, extracted: this.extracted, fromCache: this.cached, byExt, slowest };
  }
}

const num = (v: unknown): number => (typeof v === `number` && Number.isFinite(v) && v >= 0 ? v : 0);
const str = (v: unknown): string => (typeof v === `string` ? v.slice(0, 500) : ``);

/** Relit un rapport enregistre dans les reglages : tout ce qui n a pas la bonne forme est ecarte. */
export function cleanReport(raw: unknown): IndexReport | null {
  if (!raw || typeof raw !== `object`) return null;
  const r = raw as Record<string, unknown>;
  const byExt = Array.isArray(r.byExt)
    ? r.byExt
        .filter((x): x is Record<string, unknown> => !!x && typeof x === `object`)
        .slice(0, 40)
        .map((x) => ({ ext: str(x.ext), count: num(x.count), ms: num(x.ms), bytes: num(x.bytes) }))
    : [];
  const slowest = Array.isArray(r.slowest)
    ? r.slowest
        .filter((x): x is Record<string, unknown> => !!x && typeof x === `object`)
        .slice(0, KEEP_SLOWEST)
        .map((x) => ({ path: str(x.path), ext: str(x.ext), ms: num(x.ms), size: num(x.size) }))
    : [];
  return { when: num(r.when), totalMs: num(r.totalMs), files: num(r.files), extracted: num(r.extracted), fromCache: num(r.fromCache), byExt, slowest };
}

export function formatDuration(ms: number, lang: `fr` | `en`): string {
  const s = ms / 1000;
  const dec = (n: number) => (lang === `fr` ? n.toFixed(1).replace(`.`, `,`) : n.toFixed(1));
  if (s < 60) return dec(s) + ` s`;
  const m = Math.floor(s / 60);
  return m + ` min ` + Math.round(s - m * 60) + ` s`;
}

export function formatSize(bytes: number, lang: `fr` | `en`): string {
  const dec = (n: number) => (lang === `fr` ? n.toFixed(1).replace(`.`, `,`) : n.toFixed(1));
  if (bytes < 1024) return Math.round(bytes) + (lang === `fr` ? ` o` : ` B`);
  if (bytes < 1024 * 1024) return dec(bytes / 1024) + (lang === `fr` ? ` Ko` : ` KB`);
  return dec(bytes / 1024 / 1024) + (lang === `fr` ? ` Mo` : ` MB`);
}

/** Texte brut du rapport, pret a etre copie. */
export function formatReport(r: IndexReport, lang: `fr` | `en`): string {
  const fr = lang === `fr`;
  const lines: string[] = [];
  lines.push((fr ? `Indexation complete en ` : `Full indexing in `) + formatDuration(r.totalMs, lang) + (fr ? ` pour ` : ` for `) + r.files + (fr ? ` fichiers` : ` files`));
  lines.push((fr ? `Texte extrait : ` : `Text extracted: `) + r.extracted + (fr ? `, repris du cache : ` : `, from cache: `) + r.fromCache);
  lines.push(``);
  lines.push(fr ? `Duree par type de fichier (extraction)` : `Time by file type (extraction)`);
  for (const e of r.byExt) {
    const avg = e.count > 0 ? e.ms / e.count : 0;
    lines.push(`.` + e.ext + ` : ` + e.count + (fr ? ` fichiers, ` : ` files, `) + formatDuration(e.ms, lang) + (fr ? ` au total, ` : ` in total, `) + formatDuration(avg, lang) + (fr ? ` en moyenne, ` : ` on average, `) + formatSize(e.bytes, lang));
  }
  lines.push(``);
  lines.push(fr ? `Fichiers les plus lents` : `Slowest files`);
  for (const f of r.slowest) lines.push(formatDuration(f.ms, lang) + ` : ` + f.path + ` (` + formatSize(f.size, lang) + `)`);
  return lines.join(`\n`);
}
