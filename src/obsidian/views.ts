import { ItemView, Modal, type App, type WorkspaceLeaf } from "obsidian";
import { CompactUI } from "../ui/compactUI";
import { GraphUI, type GraphState } from "../ui/graphUI";
import type { UiHost, UiState } from "../ui/host";
import { SearchUI } from "../ui/searchUI";
import { LOGO_ID } from "./logo";

export const SEARCH_TYPE = `needle-search`;
export const COMPACT_TYPE = `needle-compact`;
export const GRAPH_TYPE = `needle-graph`;

export type HostFactory = (closer?: () => void) => UiHost;

/** Fenetre flottante au centre de l ecran. */
export class SearchModal extends Modal {
  private ui: SearchUI | null = null;

  constructor(
    app: App,
    private readonly makeHost: HostFactory,
    private readonly initial?: UiState,
  ) {
    super(app);
  }

  onOpen(): void {
    this.modalEl.addClass(`needle-modal`);
    this.contentEl.empty();
    this.contentEl.addClass(`needle-modal-content`);
    this.ui = new SearchUI(this.contentEl, this.makeHost(() => this.close()), this.initial);
    this.ui.focus();
  }

  onClose(): void {
    this.ui?.destroy();
    this.ui = null;
    this.contentEl.empty();
  }
}

/** Meme interface dans un onglet ou une fenetre detachee (deplacable sur un autre ecran). */
export class SearchView extends ItemView {
  private ui: SearchUI | null = null;
  private pending: UiState | undefined;

  constructor(
    leaf: WorkspaceLeaf,
    private readonly makeHost: HostFactory,
  ) {
    super(leaf);
  }

  getViewType(): string {
    return SEARCH_TYPE;
  }
  getDisplayText(): string {
    return `Needle in a haystack`;
  }
  getIcon(): string {
    return LOGO_ID;
  }

  getState(): Record<string, unknown> {
    const st = this.ui?.getState();
    return st ? { query: st.query, conditions: st.conditions, sort: st.sort, sortDir: st.sortDir, level: st.level } : {};
  }

  async setState(state: unknown, result: { history: boolean }): Promise<void> {
    const st = state as Partial<UiState> | null;
    this.pending = st && typeof st.query === `string` ? { query: st.query, conditions: (st.conditions ?? []), sort: st.sort ?? `relevance`, sortDir: st.sortDir, level: st.level ?? `contains` } : undefined;
    if (this.ui && this.pending) this.ui.setState(this.pending);
    await super.setState(state, result);
  }

  async onOpen(): Promise<void> {
    this.contentEl.empty();
    this.contentEl.addClass(`needle-view`);
    this.ui = new SearchUI(this.contentEl, { ...this.makeHost(), detach: undefined }, this.pending);
    this.ui.focus();
  }

  async onClose(): Promise<void> {
    this.ui?.destroy();
    this.ui = null;
  }
}

/** Panneau compact de la barre laterale gauche. */
export class CompactView extends ItemView {
  private ui: CompactUI | null = null;

  constructor(
    leaf: WorkspaceLeaf,
    private readonly makeHost: HostFactory,
  ) {
    super(leaf);
  }

  getViewType(): string {
    return COMPACT_TYPE;
  }
  getDisplayText(): string {
    return `Needle`;
  }
  getIcon(): string {
    return LOGO_ID;
  }

  async onOpen(): Promise<void> {
    this.contentEl.empty();
    this.contentEl.addClass(`needle-view`);
    this.ui = new CompactUI(this.contentEl, this.makeHost());
  }

  refresh(): void {
    this.ui?.refresh();
  }

  async onClose(): Promise<void> {
    this.ui?.destroy();
    this.ui = null;
  }
}

/** Onglet du graphique des liens. */
export class GraphView extends ItemView {
  private ui: GraphUI | null = null;
  private state: GraphState = { path: ``, depth: 1, query: ``, conditions: [] };

  constructor(
    leaf: WorkspaceLeaf,
    private readonly makeHost: HostFactory,
  ) {
    super(leaf);
  }

  getViewType(): string {
    return GRAPH_TYPE;
  }
  getDisplayText(): string {
    const name = this.state.path.slice(this.state.path.lastIndexOf(`/`) + 1).replace(/\.[^.]+$/, ``);
    return name ? `Liens : ` + name : `Needle : liens`;
  }
  getIcon(): string {
    return LOGO_ID;
  }

  getState(): Record<string, unknown> {
    return { ...this.state };
  }

  async setState(state: unknown, result: { history: boolean }): Promise<void> {
    const st = state as Partial<GraphState> | null;
    if (st && typeof st.path === `string`) {
      this.state = { path: st.path, depth: st.depth ?? 1, query: st.query ?? ``, conditions: st.conditions ?? [], floating: st.floating === true };
      this.ui?.setState(this.state);
    }
    await super.setState(state, result);
  }

  async onOpen(): Promise<void> {
    this.contentEl.empty();
    this.contentEl.addClass(`needle-view`);
    const host = this.makeHost();
    this.ui = new GraphUI(this.contentEl, host, this.state, () => {
      // « Replacer » : on ferme la fenetre et le graphique revient sous le volet de recherche
      host.bus?.emitDock();
      this.leaf.detach();
    });
  }

  async onClose(): Promise<void> {
    this.ui?.destroy();
    this.ui = null;
  }
}
