import { Notice, Plugin, TFile, type TAbstractFile } from "obsidian";
import { SearchEngine } from "./core/engine";
import { TextCache } from "./obsidian/cache";
import { setLanguage, t } from "./obsidian/i18n";
import { VaultIndexer } from "./obsidian/indexer";
import { SearchModal } from "./obsidian/searchModal";
import { NeedleSettingTab } from "./obsidian/settingTab";
import { DEFAULT_SETTINGS, type NeedleSettings } from "./obsidian/settings";

export default class NeedlePlugin extends Plugin {
  settings: NeedleSettings = { ...DEFAULT_SETTINGS };
  engine = new SearchEngine();
  indexer!: VaultIndexer;
  private cache!: TextCache;
  private statusEl: HTMLElement | null = null;
  private ready = false;
  private hideTimer: number | null = null;

  async onload(): Promise<void> {
    await this.loadSettings();
    setLanguage(this.settings.language);

    this.cache = new TextCache(`needle-in-a-haystack:` + this.app.vault.getName());
    await this.cache.open();
    this.indexer = new VaultIndexer(this.app, this.engine, this.cache, () => this.settings, (p) => this.showProgress(p.done, p.total));

    this.addCommand({
      id: `open-search`,
      name: t(`openSearch`),
      callback: () => this.openSearch(),
    });
    this.addCommand({
      id: `rebuild-index`,
      name: t(`reindex`),
      callback: () => void this.rebuild(),
    });
    this.addRibbonIcon(`search`, t(`openSearch`), () => this.openSearch());
    this.addSettingTab(new NeedleSettingTab(this.app, this));
    this.statusEl = this.addStatusBarItem();

    this.registerEvent(this.app.vault.on(`create`, (f) => this.onFile(f)));
    this.registerEvent(this.app.vault.on(`modify`, (f) => this.onFile(f)));
    this.registerEvent(this.app.vault.on(`delete`, (f) => this.ready && this.indexer.removePath(f.path)));
    this.registerEvent(
      this.app.vault.on(`rename`, (f, old) => {
        if (!this.ready) return;
        this.indexer.removePath(old);
        this.onFile(f);
      }),
    );
    // tags, proprietes, titres et liens : mis a jour quand Obsidian a fini d analyser la note
    this.registerEvent(this.app.metadataCache.on(`resolve`, (f) => this.ready && this.indexer.refreshMeta(f)));

    this.app.workspace.onLayoutReady(() => void this.start());
  }

  onunload(): void {
    if (this.hideTimer !== null) window.clearTimeout(this.hideTimer);
    this.cache?.close();
  }

  private async start(): Promise<void> {
    await this.indexer.loadCache();
    await this.indexer.fullScan();
    this.indexer.refreshAllMeta();
    this.ready = true;
  }

  async rebuild(): Promise<void> {
    this.engine.clear();
    await this.indexer.fullScan();
    this.indexer.refreshAllMeta();
  }

  private onFile(f: TAbstractFile): void {
    if (!this.ready || !(f instanceof TFile)) return;
    this.indexer.schedule(f);
  }

  openSearch(): void {
    if (!this.ready && this.engine.size === 0) new Notice(t(`indexing`) + `…`);
    this.indexer.refreshBookmarks();
    new SearchModal(this.app, this.engine, () => this.settings.maxResults).open();
  }

  private showProgress(done: number, total: number): void {
    if (!this.statusEl) return;
    if (this.hideTimer !== null) {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
    if (done >= total) {
      this.statusEl.setText(`Needle : ` + t(`indexDone`));
      this.hideTimer = window.setTimeout(() => this.statusEl?.setText(``), 4000);
    } else {
      this.statusEl.setText(`Needle : ` + t(`indexing`) + ` ` + done + `/` + total);
    }
  }

  async loadSettings(): Promise<void> {
    const saved = (await this.loadData()) as Partial<NeedleSettings> | null;
    this.settings = { ...DEFAULT_SETTINGS, ...(saved ?? {}) };
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }
}
