import { safeFolder } from "./core/paths";
import { addIcon, Component, MarkdownRenderer, Notice, Platform, Plugin, setIcon, TFile, type TAbstractFile, type WorkspaceLeaf } from "obsidian";
import { LocalBackend } from "./core/backend";
import { SearchHub } from "./core/hub";
import { cleanReport } from "./core/report";
import { cleanSaved, FAVORITES_FILE, parseFavorites, pushHistory, serializeFavorites, type SavedSearch } from "./core/favorites";
import { describeShort } from "./ui/describe";
import { createBus } from "./ui/bus";
import { kindOf } from "./ui/graphModel";
import type { PreviewHandle, UiHost, UiState } from "./ui/host";
import { s as ui } from "./ui/strings";
import { TextCache } from "./obsidian/cache";
import { setLanguage, t } from "./obsidian/i18n";
import { VaultIndexer } from "./obsidian/indexer";
import { createBackend } from "./obsidian/workerFactory";
import { addEmptyStateAction, removeEmptyStateActions } from "./obsidian/emptyState";
import { LOGO_ID, LOGO_INNER } from "./obsidian/logo";
import { NeedleSettingTab } from "./obsidian/settingTab";
import { DEFAULT_SETTINGS, mergeSettings, type NeedleSettings } from "./obsidian/settings";
import { COMPACT_TYPE, CompactView, GRAPH_TYPE, GraphView, SEARCH_TYPE, SearchModal, SearchView, type HostFactory } from "./obsidian/views";

/** Types que le navigateur integre d Obsidian sait afficher ; les autres s ouvrent avec l application par defaut. */
const OBSIDIAN_TYPES = new Set([`md`, `pdf`, `png`, `jpg`, `jpeg`, `gif`, `svg`, `webp`, `bmp`, `canvas`, `base`, `mp3`, `wav`, `mp4`, `webm`, `sketchnote`, `excalidraw`]);

export default class NeedlePlugin extends Plugin {
  settings: NeedleSettings = { ...DEFAULT_SETTINGS };
  engine!: SearchHub;
  indexer!: VaultIndexer;
  private cache!: TextCache;
  private statusEl: HTMLElement | null = null;
  private ready = false;
  private hideTimer: number | null = null;
  private emptyTimer: number | null = null;
  private readonly bus = createBus();

  async onload(): Promise<void> {
    await this.loadSettings();
    setLanguage(this.settings.language);
    addIcon(LOGO_ID, LOGO_INNER);

    // la recherche tourne dans un processus separe sur ordinateur ; sur mobile elle reste sur le fil principal
    const made = createBackend(!Platform.isMobile);
    this.engine = new SearchHub(made.backend);
    made.backend.onDead?.(() => this.fallBackToMainThread());
    this.cache = new TextCache(`needle-in-a-haystack:` + this.app.vault.getName());
    await this.cache.open();
    this.indexer = new VaultIndexer(this.app, this.engine, this.cache, () => this.settings, (p) => this.showProgress(p.done, p.total), (path) => path === this.favoritesPath());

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

    // bouton de recherche sur l ecran des nouveaux onglets vides
    this.registerEvent(this.app.workspace.on(`active-leaf-change`, () => this.scheduleEmptyStateButtons()));
    this.registerEvent(this.app.workspace.on(`layout-change`, () => this.scheduleEmptyStateButtons()));

    this.app.workspace.onLayoutReady(() => {
      this.refreshEmptyStateButtons();
      void this.start();
      this.openAtStartup();
    });
  }

  onunload(): void {
    if (this.hideTimer !== null) window.clearTimeout(this.hideTimer);
    if (this.emptyTimer !== null) window.clearTimeout(this.emptyTimer);
    this.forEachEmptyLeaf((root) => removeEmptyStateActions(root));
    this.cache?.close();
    this.engine?.dispose();
  }

  private forEachEmptyLeaf(fn: (root: HTMLElement) => void): void {
    this.app.workspace.iterateAllLeaves((leaf) => {
      if (leaf.view.getViewType() === `empty`) fn(leaf.view.containerEl);
    });
  }

  /** Obsidian construit l ecran vide juste apres l evenement : on attend un instant puis on regroupe les appels. */
  private scheduleEmptyStateButtons(): void {
    if (this.emptyTimer !== null) window.clearTimeout(this.emptyTimer);
    this.emptyTimer = window.setTimeout(() => {
      this.emptyTimer = null;
      this.refreshEmptyStateButtons();
    }, 60);
  }

  /** Ajoute ou retire le bouton sur tous les onglets vides, selon le reglage. */
  refreshEmptyStateButtons(): void {
    if (!this.settings.emptyStateButton) {
      this.forEachEmptyLeaf((root) => removeEmptyStateActions(root));
      return;
    }
    this.forEachEmptyLeaf((root) => {
      addEmptyStateAction(root, { label: t(`emptyAction`), icon: LOGO_ID, setIcon, onClick: () => this.openSearch() });
    });
  }

  private async start(): Promise<void> {
    await this.indexer.loadCache();
    await this.runIndexing();
    this.ready = true;
    for (const leaf of this.app.workspace.getLeavesOfType(COMPACT_TYPE)) {
      if (leaf.view instanceof CompactView) leaf.view.refresh();
    }
  }

  async rebuild(): Promise<void> {
    this.engine.clear();
    await this.runIndexing();
  }

  /** Indexe tout le coffre et mesure la duree : lecture des fichiers, puis traitement par le moteur de recherche. */
  private async runIndexing(): Promise<void> {
    const t0 = performance.now();
    await this.indexer.fullScan();
    this.indexer.refreshAllMeta();
    const readMs = performance.now() - t0;
    await this.engine.flush();
    const totalMs = performance.now() - t0;
    const files = this.engine.size;
    console.debug(`Needle : indexation de ${files} fichiers en ${(totalMs / 1000).toFixed(1)} s (lecture et envoi ${(readMs / 1000).toFixed(1)} s, traitement par le moteur ${((totalMs - readMs) / 1000).toFixed(1)} s)`);
    this.showDone(totalMs);
    const report = this.indexer.report(totalMs, files);
    // seules les indexations qui ont reellement lu des fichiers sont gardees : un demarrage a 0,4 s n apprend rien
    if (report && report.extracted > 0) {
      this.settings.lastIndexReport = report;
      await this.saveSettings();
    }
  }

  /** Si le processus separe ne demarre pas ou s arrete, la recherche continue sur le fil principal (plus lent mais complete). */
  private fellBack = false;
  private fallBackToMainThread(): void {
    if (this.fellBack) return;
    this.fellBack = true;
    console.warn(`Needle : le processus de recherche s est arrete, la recherche continue sur le fil principal.`);
    this.engine.useBackend(new LocalBackend());
    void (async () => {
      // on attend la fin d une indexation en cours avant d en relancer une complete sur le nouveau moteur
      while (this.indexer.busy) await new Promise<void>((r) => window.setTimeout(r, 250));
      await this.rebuild();
    })();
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
      history: () => this.settings.history,
      pushHistory: (entry) => {
        this.settings.history = pushHistory(this.settings.history, entry);
        void this.saveSettings();
      },
      favorites: () => this.readFavorites(),
      saveFavorite: (entry) => this.updateFavorites((list) => [...list.filter((x) => x.name !== entry.name), entry]),
      removeFavorite: (name) => this.updateFavorites((list) => list.filter((x) => x.name !== name)),
      renameFavorite: (oldName, newName) => this.updateFavorites((list) => (list.some((x) => x.name === newName) ? list : list.map((x) => (x.name === oldName ? { ...x, name: newName } : x)))),
      open: (path, newTab) => this.openPath(path, newTab),
      openGraph: (path, depth, state) => void this.openGraph(path, depth, state),
      openGraphWindow: Platform.isMobile ? undefined : (path, depth) => void this.openGraphWindow(path, depth),
      bus: this.bus,
      graphPointScale: () => this.settings.graphPointSize / 100,
      preview: (el, path) => this.preview(el, path),
      exportBase: (content, name) => this.exportBase(content, name),
      detach: (state) => void this.detach(state),
      close: closer,
      openAdvanced: (state) => this.openSearch(state),
    };
  }

  openSearch(state?: UiState): void {
    if (!this.ready && this.engine.size === 0) new Notice(t(`indexing`) + `…`);
    this.indexer.refreshBookmarks();
    if (this.settings.openMode === `tab`) {
      void this.openTab(state);
      return;
    }
    if (this.settings.openMode === `window` && !Platform.isMobile) {
      void this.openWindow(state);
      return;
    }
    new SearchModal(this.app, (c) => this.makeHost(c), state).open();
  }

  /** Ouvre la recherche dans sa propre fenetre (deplacable sur un autre ecran), ou reprend celle qui est deja ouverte. */
  private async openWindow(state?: UiState): Promise<void> {
    const existing = this.app.workspace.getLeavesOfType(SEARCH_TYPE).find((l) => l.view.containerEl.win !== window);
    if (existing) {
      void this.app.workspace.revealLeaf(existing);
      existing.view.containerEl.querySelector<HTMLInputElement>(`.needle-input`)?.focus();
      return;
    }
    await this.detach(state ?? { query: ``, conditions: [], sort: `relevance`, level: `contains` });
  }

  /** Ouvre la recherche comme une note dans le panneau principal, ou revient sur l onglet deja ouvert. */
  private async openTab(state?: UiState): Promise<void> {
    const ws = this.app.workspace;
    const existing = ws.getLeavesOfType(SEARCH_TYPE)[0];
    const leaf = existing ?? ws.getLeaf(`tab`);
    if (!existing || state) {
      await leaf.setViewState({
        type: SEARCH_TYPE,
        active: true,
        state: state ? { query: state.query, conditions: state.conditions, sort: state.sort, sortDir: state.sortDir, level: state.level } : {},
      });
    }
    void ws.revealLeaf(leaf);
    leaf.view.containerEl.querySelector<HTMLInputElement>(`.needle-input`)?.focus();
  }

  /** Au demarrage : ouvre la recherche si le reglage le demande et si elle n est pas deja la (onglet restaure). */
  private openAtStartup(): void {
    if (!this.settings.openOnStartup) return;
    if (this.settings.openMode === `tab` && this.app.workspace.getLeavesOfType(SEARCH_TYPE).length > 0) return;
    this.openSearch();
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
    // l onglet de recherche ne doit jamais etre remplace par le fichier ouvert
    const ws = this.app.workspace;
    const recent = ws.getMostRecentLeaf(ws.rootSplit);
    const leaf = newTab || !recent || recent.view.getViewType() === SEARCH_TYPE ? ws.getLeaf(`tab`) : recent;
    void leaf.openFile(file);
  }

  private async openGraph(path: string, depth: number, state: UiState): Promise<void> {
    const leaf = this.app.workspace.getLeaf(`tab`);
    await leaf.setViewState({ type: GRAPH_TYPE, active: true, state: { path, depth, query: state.query, conditions: state.conditions } });
    void this.app.workspace.revealLeaf(leaf);
  }

  /** Graphique des liens dans sa propre fenetre, sur le meme ecran que la fenetre Obsidian active. */
  private async openGraphWindow(path: string, depth: number): Promise<void> {
    const w = typeof activeWindow !== `undefined` ? activeWindow : window;
    const width = Math.min(900, Math.max(560, w.outerWidth - 240));
    const height = Math.min(660, Math.max(420, w.outerHeight - 200));
    const x = Math.round(w.screenX + (w.outerWidth - width) / 2);
    const y = Math.round(w.screenY + (w.outerHeight - height) / 2);
    const leaf = this.app.workspace.openPopoutLeaf({ x, y, size: { width, height } });
    await leaf.setViewState({ type: GRAPH_TYPE, active: true, state: { path, depth, query: ``, conditions: [], floating: true } });
  }

  /** Apercu lisible par Obsidian : note rendue en mode lecture, PDF, image. Null pour les autres types. */
  private async preview(el: HTMLElement, path: string): Promise<PreviewHandle | null> {
    const file = this.app.vault.getFileByPath(path);
    if (!file) return null;
    const ext = file.extension.toLowerCase();
    const comp = new Component();
    comp.load();
    const fail = (): null => {
      comp.unload();
      return null;
    };
    try {
      if (ext === `md`) {
        if (file.stat.size > 1_500_000) return fail();
        await MarkdownRenderer.render(this.app, await this.app.vault.cachedRead(file), el, path, comp);
      } else if (kindOf(ext) === `img`) {
        const img = el.ownerDocument.createElement(`img`);
        img.src = this.app.vault.getResourcePath(file);
        img.alt = file.basename;
        img.className = `needle-pv-img`;
        el.appendChild(img);
      } else if (ext === `pdf` && !/[[\]|#^]/.test(path)) {
        await MarkdownRenderer.render(this.app, `![[` + path + `]]`, el, path, comp);
      } else {
        return fail();
      }
    } catch {
      return fail();
    }
    return { dispose: () => comp.unload() };
  }

  private async detach(state: UiState): Promise<void> {
    // La fenetre s ouvre au centre de la fenetre Obsidian active, donc sur le meme ecran que celle-ci.
    const w = (typeof activeWindow !== `undefined` ? activeWindow : window);
    const width = Math.min(1100, Math.max(640, w.outerWidth - 120));
    const height = Math.min(760, Math.max(480, w.outerHeight - 120));
    const x = Math.round(w.screenX + (w.outerWidth - width) / 2);
    const y = Math.round(w.screenY + (w.outerHeight - height) / 2);
    const leaf = this.app.workspace.openPopoutLeaf({ x, y, size: { width, height } });
    await leaf.setViewState({ type: SEARCH_TYPE, active: true, state: { query: state.query, conditions: state.conditions, sort: state.sort, sortDir: state.sortDir, level: state.level } });
  }

  async activateCompact(): Promise<void> {
    const existing = this.app.workspace.getLeavesOfType(COMPACT_TYPE)[0];
    const leaf = existing ?? this.app.workspace.getLeftLeaf(false);
    if (!leaf) return;
    await leaf.setViewState({ type: COMPACT_TYPE, active: true });
    void this.app.workspace.revealLeaf(leaf);
  }

  private favoritesPath(): string {
    return safeFolder(this.settings.favoritesFolder, DEFAULT_SETTINGS.favoritesFolder) + `/` + FAVORITES_FILE;
  }

  private async readFavorites(): Promise<SavedSearch[]> {
    const file = this.app.vault.getAbstractFileByPath(this.favoritesPath());
    if (!(file instanceof TFile)) return [];
    return parseFavorites(await this.app.vault.read(file));
  }

  private favQueue: Promise<void> = Promise.resolve();

  /** Relit le fichier, applique la modification, le reecrit. Les ecritures sont executees une par une. */
  private updateFavorites(change: (list: SavedSearch[]) => SavedSearch[]): Promise<void> {
    const run = async () => {
      const list = change(await this.readFavorites());
      const text = serializeFavorites(list, (c) => describeShort(c), { title: ui(`favFileTitle`), text: ui(`favFileText`), level: ui(`favFileLevel`), criteria: ui(`favFileCrit`), hint: ui(`favFileHint`) });
      const path = this.favoritesPath();
      const existing = this.app.vault.getAbstractFileByPath(path);
      if (existing instanceof TFile) {
        await this.app.vault.modify(existing, text);
        return;
      }
      const dir = path.includes(`/`) ? path.slice(0, path.lastIndexOf(`/`)) : ``;
      if (dir && !this.app.vault.getAbstractFileByPath(dir)) await this.app.vault.createFolder(dir);
      await this.app.vault.create(path, text);
    };
    this.favQueue = this.favQueue.then(run, run);
    return this.favQueue;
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

  private showDone(ms: number): void {
    if (!this.statusEl) return;
    if (this.hideTimer !== null) window.clearTimeout(this.hideTimer);
    const sec = ms < 10_000 ? (ms / 1000).toFixed(1) : String(Math.round(ms / 1000));
    this.statusEl.setText(`Needle : ` + t(`indexDoneIn`) + ` ` + sec + ` s`);
    this.hideTimer = window.setTimeout(() => this.statusEl?.setText(``), 10_000);
  }

  private showProgress(done: number, total: number): void {
    if (!this.statusEl) return;
    if (this.hideTimer !== null) {
      window.clearTimeout(this.hideTimer);
      this.hideTimer = null;
    }
    if (done >= total) {
      this.statusEl.setText(`Needle : ` + t(`indexing`) + `…`);
    } else {
      this.statusEl.setText(`Needle : ` + t(`indexing`) + ` ` + done + `/` + total);
    }
  }

  async loadSettings(): Promise<void> {
    const saved = (await this.loadData()) as Partial<NeedleSettings> | null;
    this.settings = mergeSettings(saved);
    this.settings.history = cleanSaved(this.settings.history);
    this.settings.lastIndexReport = cleanReport(this.settings.lastIndexReport);
    this.settings.favoritesFolder = safeFolder(typeof this.settings.favoritesFolder === `string` ? this.settings.favoritesFolder : ``, DEFAULT_SETTINGS.favoritesFolder);
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }
}
