import { getAllTags, Platform, type App, type TFile } from "obsidian";
import type { SearchHub } from "../core/hub";
import { extractContent, isDocumentExt, isIndexable, type Extracted } from "../core/extractors";
import { extOf, folderOf, nameOf } from "../core/normalize";
import type { DocRecord, PropValue } from "../core/types";
import { bookmarkedPaths } from "./bookmarks";
import type { CacheEntry, TextCache } from "./cache";
import { readPdf } from "./pdf";
import type { NeedleSettings } from "./settings";
import { ReportBuilder, type IndexReport } from "../core/report";

export interface Progress {
  done: number;
  total: number;
}

function toPropValue(v: unknown): PropValue | undefined {
  if (v === null || typeof v === `string` || typeof v === `number` || typeof v === `boolean`) return v;
  if (Array.isArray(v)) {
    const out = v.filter((x): x is string | number | boolean => typeof x === `string` || typeof x === `number` || typeof x === `boolean`);
    return out;
  }
  return undefined;
}

const tick = () => new Promise<void>((r) => window.setTimeout(r, 0));

export class VaultIndexer {
  private cacheMap = new Map<string, CacheEntry>();
  private running = false;
  private pending = new Map<string, number>();
  private recorder: ReportBuilder | null = null;

  constructor(
    private readonly app: App,
    readonly engine: SearchHub,
    private readonly cache: TextCache,
    private readonly settings: () => NeedleSettings,
    private readonly onProgress: (p: Progress) => void,
    /** Fichiers propres au plugin (liste des favoris) : jamais indexes. */
    private readonly reserved: (path: string) => boolean = () => false,
  ) {}

  /** Vrai pendant une indexation complete. */
  get busy(): boolean {
    return this.running;
  }

  isExcluded(path: string): boolean {
    return this.settings().excludedFolders.some((f) => {
      const p = f.trim().replace(/^\/+|\/+$/g, ``);
      return p.length > 0 && (path === p || path.startsWith(p + `/`));
    });
  }

  private wantsContent(ext: string): boolean {
    const s = this.settings();
    if (!isIndexable(ext)) return false;
    if (isDocumentExt(ext)) {
      if (!s.indexDocuments) return false;
      if (Platform.isMobile && !s.indexDocumentsOnMobile) return false;
    }
    return true;
  }

  private shouldIndex(file: TFile): boolean {
    if (this.isExcluded(file.path) || this.reserved(file.path)) return false;
    return isIndexable(file.extension.toLowerCase()) || this.settings().indexOtherFilesByName;
  }

  async loadCache(): Promise<void> {
    this.cacheMap = await this.cache.loadAll();
  }

  async clearCache(): Promise<void> {
    this.cacheMap.clear();
    await this.cache.clear();
  }

  /** Premiere indexation ou reconstruction complete. */
  async fullScan(): Promise<void> {
    if (this.running) return;
    this.running = true;
    this.recorder = new ReportBuilder();
    try {
      const files = this.app.vault.getFiles().filter((f) => this.shouldIndex(f));
      const known = new Set(files.map((f) => f.path));
      for (const p of this.engine.paths()) if (!known.has(p)) this.engine.remove(p);
      for (const p of [...this.cacheMap.keys()]) {
        if (!known.has(p)) {
          this.cacheMap.delete(p);
          this.cache.delete(p);
        }
      }
      const total = files.length;
      let done = 0;
      this.onProgress({ done, total });
      // les notes d abord (rapides), les documents lourds ensuite
      files.sort((a, b) => Number(isDocumentExt(a.extension)) - Number(isDocumentExt(b.extension)));
      const queue = [...files];
      const worker = async () => {
        for (;;) {
          const f = queue.shift();
          if (!f) return;
          await this.indexFile(f);
          done++;
          if (done % 20 === 0) {
            this.onProgress({ done, total });
            await tick();
          }
        }
      };
      await Promise.all([worker(), worker(), worker()]);
      this.refreshBookmarks();
      this.onProgress({ done: total, total });
    } finally {
      this.running = false;
    }
  }

  /** Rapport de la derniere indexation complete (duree totale fournie par l appelant). */
  report(totalMs: number, files: number): IndexReport | null {
    return this.recorder ? this.recorder.build(totalMs, files) : null;
  }

  private metaOf(file: TFile): Pick<DocRecord, `tags` | `properties` | `links` | `headings`> {
    const fc = this.app.metadataCache.getFileCache(file);
    const tags = fc ? (getAllTags(fc) ?? []) : [];
    const properties: Record<string, PropValue> = {};
    for (const [k, v] of Object.entries(fc?.frontmatter ?? {})) {
      if (k === `position`) continue;
      const pv = toPropValue(v);
      if (pv !== undefined) properties[k] = pv;
    }
    const links = Object.keys(this.app.metadataCache.resolvedLinks[file.path] ?? {});
    const headings = (fc?.headings ?? []).map((h) => h.heading);
    return { tags, properties, links, headings };
  }

  private async content(file: TFile): Promise<Extracted> {
    const ext = file.extension.toLowerCase();
    if (!this.wantsContent(ext)) return { text: ``, headings: [] };
    const maxBytes = this.settings().maxFileSizeMB * 1024 * 1024;
    // un fichier trop gros n est indexe que par son nom, quel que soit son type : il ne doit jamais etre charge en memoire
    if (file.stat.size > maxBytes) return { text: ``, headings: [] };
    const hit = this.cacheMap.get(file.path);
    if (hit && hit.mtime === file.stat.mtime && hit.size === file.stat.size) {
      this.recorder?.addCached();
      return { text: hit.text, headings: hit.headings };
    }
    const t0 = performance.now();
    const result = await extractContent(
      {
        ext,
        readText: () => this.app.vault.cachedRead(file),
        readBinary: () => this.app.vault.readBinary(file),
      },
      readPdf,
    );
    this.recorder?.addExtracted(file.path, ext, performance.now() - t0, file.stat.size);
    const entry: CacheEntry = { path: file.path, mtime: file.stat.mtime, size: file.stat.size, text: result.text, headings: result.headings };
    this.cacheMap.set(file.path, entry);
    this.cache.put(entry);
    return result;
  }

  async indexFile(file: TFile): Promise<void> {
    if (!this.shouldIndex(file)) {
      this.removePath(file.path);
      return;
    }
    const extracted = await this.content(file);
    const meta = this.metaOf(file);
    this.engine.upsert({
      id: file.path,
      path: file.path,
      name: nameOf(file.path),
      ext: extOf(file.path),
      folder: folderOf(file.path),
      ctime: file.stat.ctime,
      mtime: file.stat.mtime,
      size: file.stat.size,
      tags: meta.tags,
      properties: meta.properties,
      links: meta.links,
      headings: meta.headings.length ? meta.headings : extracted.headings,
      bookmarked: false,
      content: extracted.text,
    });
  }

  /** Planifie la mise a jour d un fichier apres une courte pause (evite de relire a chaque frappe). */
  schedule(file: TFile, delay = 800): void {
    const old = this.pending.get(file.path);
    if (old !== undefined) window.clearTimeout(old);
    this.pending.set(
      file.path,
      window.setTimeout(() => {
        this.pending.delete(file.path);
        void this.indexFile(file).then(() => this.refreshBookmarks());
      }, delay),
    );
  }

  /** Met a jour tags, proprietes, titres et liens sans relire le contenu du fichier. */
  refreshMeta(file: TFile): void {
    const doc = this.engine.get(file.path);
    if (!doc) {
      this.schedule(file, 200);
      return;
    }
    const meta = this.metaOf(file);
    this.engine.updateMeta(file.path, { ...meta, headings: meta.headings.length ? meta.headings : doc.headings });
  }

  refreshAllMeta(): void {
    for (const p of this.engine.paths()) {
      const f = this.app.vault.getFileByPath(p);
      if (f) this.refreshMeta(f);
    }
  }

  removePath(path: string): void {
    this.engine.remove(path);
    this.cacheMap.delete(path);
    this.cache.delete(path);
  }

  refreshBookmarks(): void {
    this.engine.setBookmarks(bookmarkedPaths(this.app));
  }
}
