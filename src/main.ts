import { addIcon, Notice, Plugin, TFile, type TAbstractFile, type WorkspaceLeaf } from "obsidian";
import { SearchEngine } from "./core/engine";
import type { UiHost, UiState } from "./ui/host";
import { TextCache } from "./obsidian/cache";
import { setLanguage, t } from "./obsidian/i18n";
import { VaultIndexer } from "./obsidian/indexer";
import { LOGO_ID, LOGO_INNER } from "./obsidian/logo";
import { NeedleSettingTab } from "./obsidian/settingTab";
import { DEFAULT_SETTINGS, type NeedleSettings } from "./obsidian/settings";
import { COMPACT_TYPE, CompactView, GRAPH_TYPE, GraphView, SEARCH_TYPE, SearchModal, SearchView, type HostFactory } from "./obsidian/views";

/** Types que le navigateur integre d Obsidian sait afficher ; les autres s ouvrent avec l application par defaut. */
const OBSIDIAN_TYPES = new Set([`md`, `pdf`, `png`, `jpg`, `jpeg`, `gif`, `svg`, `webp`, `bmp`, `canvas`, `base`, `mp3`, `wav`, `mp4`, `webm`, `sketchnote`, `excalidraw`]);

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
    addIcon(LOGO_ID, LOGO_INNER);

    this.cache = new TextCache(`needle-in-a-haystack:` + this.app.vault.getName());
    await this.cache.open();
    this.indexer = new VaultIndexer(this.app, this.engine, this.cache, () => this.settings, (p) => this.showProgress(p.done, p.total));

    const factory: HostFactory = (closer) => this.makeHost(closer);
    this.registerView(SEARCH_TYPE, (leaf: WorkspaceLeaf) => new SearchView(leaf, factory));
    this.registerView(COMPACT_TYPE, (leaf: WorkspaceLeaf) => new CompactView(leaf, factory));
    this.registerView(GRAPH_TYPE, (leaf: WorkspaceLeaf) => new GraphView(leaf, factory));

    this.addCommand({ id: `open-search`, name: t(`openSearch`), callback: () => this.openSearch() });
    this.addCommand({ id: `open-compact`, name: t(`openCompact`), callback: () => void this.activateCompact() });
    this.addCommand({ id: `rebuild-index`, name: t(`reindex`), callback: () => void this.rebuild() });
    this.addRibbonIcon(LOGO_ID, t(`openSearch`), () => this.openSearch());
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
    for (const leaf of this.app.workspace.getLeavesOfType(COMPACT_TYPE)) {
      if (leaf.view instanceof CompactView) leaf.view.refresh();
    }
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

  private makeHost(closer?: () => void): UiHost {
    return {
      engine: this.engine,
      defaultJoin: () => this.settings.defaultJoin,
      maxResults: () => this.settings.maxResults,
      saved: () => this.settings.savedSearches,
      setSaved: async (list) => {
        this.settings.savedSearches = list;
        await this.saveSettings();
      },
      open: (path, newTab) => this.openPath(path, newTab),
      openGraph: (path, depth, state) => void this.openGraph(path, depth, state),
      exportBase: (content, name) => this.exportBase(content, name),
      detach: (state) => void this.detach(state),
      close: closer,
      openAdvanced: (state) => new SearchModal(this.app, (c) => this.makeHost(c), state).open(),
    };
  }

  openSearch(state?: UiState): void {
    if (!this.ready && this.engine.size === 0) new Notice(t(`indexing`) + `…`);
    this.indexer.refreshBookmarks();
    new SearchModal(this.app, (c) => this.makeHost(c), state).open();
  }

  private openPath(path: string, newTab: boolean): void {
    const file = this.app.vault.getFileByPath(path);
    if (!file) {
      new Notice(path);
      return;
    }
    if (!OBSIDIAN_TYPES.has(file.extension.toLowerCase())) {
      const app = this.app as unknown as { openWithDefaultApp?: (p: string) => Promise<void> };
      if (app.openWithDefaultApp) {
        void app.openWithDefaultApp(path);
        return;
      }
    }
    void this.app.workspace.getLeaf(newTab ? `tab` : false).openFile(file);
  }

  private async openGraph(path: string, depth: number, state: UiState): Promise<void> {
    const leaf = this.app.workspace.getLeaf(`tab`);
    await leaf.setViewState({ type: GRAPH_TYPE, active: true, state: { path, depth, query: state.query, conditions: state.conditions } });
    void this.app.workspace.revealLeaf(leaf);
  }

  private async detach(state: UiState): Promise<void> {
    const leaf = this.app.workspace.openPopoutLeaf();
    await leaf.setViewState({ type: SEARCH_TYPE, active: true, state: { query: state.query, conditions: state.conditions, sort: state.sort } });
  }

  async activateCompact(): Promise<void> {
    const existing = this.app.workspace.getLeavesOfType(COMPACT_TYPE)[0];
    const leaf = existing ?? this.app.workspace.getLeftLeaf(false);
    if (!leaf) return;
    await leaf.setViewState({ type: COMPACT_TYPE, active: true });
    void this.app.workspace.revealLeaf(leaf);
  }

  private async exportBase(content: string, name: string): Promise<void> {
    let n = 0;
    let path = name + `.base`;
    while (this.app.vault.getAbstractFileByPath(path)) {
      n += 1;
      path = name + ` ` + n + `.base`;
    }
    const file = await this.app.vault.create(path, content);
    new Notice(t(`exportDone`) + ` : ` + path);
    void this.app.workspace.getLeaf(`tab`).openFile(file);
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
    if (!Array.isArray(this.settings.savedSearches)) this.settings.savedSearches = [];
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }
}
