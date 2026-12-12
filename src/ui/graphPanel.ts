import { clear, h, icon } from "./dom";
import { GraphCanvas } from "./graphCanvas";
import { KINDS, kindOf, NavHistory, toggleKind, type Kind } from "./graphModel";
import type { UiHost } from "./host";
import { s } from "./strings";

export interface PanelInfo {
  depth: number;
  linked: number;
  truncated: boolean;
}

export interface PanelOptions {
  /** Appele quand l utilisateur choisit un point du graphique (clic simple). */
  onNavigate?: (path: string) => void;
  /** Appele apres chaque dessin : resume pour la barre du graphique. */
  onInfo?: (info: PanelInfo) => void;
  depth?: number;
}

function extOf(path: string): string {
  const i = path.lastIndexOf(`.`);
  return i > path.lastIndexOf(`/`) ? path.slice(i + 1) : ``;
}

/** Graphique des liens complet : fleches d historique, niveaux, sens, vue zoomable et legende filtrante. */
export class GraphPanel {
  readonly root: HTMLElement;
  private readonly canvas: GraphCanvas;
  private readonly history = new NavHistory();
  private depth: number;
  private showOut = true;
  private showIn = true;
  private showTags = false;
  private kinds = new Set<Kind>();
  private backBtn!: HTMLButtonElement;
  private fwdBtn!: HTMLButtonElement;
  private crumb!: HTMLElement;
  private seg!: HTMLElement;
  private info!: HTMLElement;
  private legend!: HTMLElement;

  constructor(parent: HTMLElement, private readonly host: UiHost, private readonly opts: PanelOptions = {}) {
    this.depth = opts.depth ?? 1;
    this.root = h(`div`, parent, { cls: `needle-gp` });
    this.buildToolbar();
    this.canvas = new GraphCanvas(this.root, {
      label: (p) => this.nameOf(p),
      kind: (p) => kindOf(this.host.engine.get(p)?.ext ?? extOf(p)),
      onSelect: (p) => this.navigate(p),
      onOpen: (p) => this.host.open(p, false),
      pointScale: () => this.host.graphPointScale?.() ?? 1,
    });
    this.legend = h(`div`, this.root, { cls: `needle-gp-legend`, attrs: { role: `group`, "aria-label": s(`legendTip`) } });
    this.legend.title = s(`legendTip`);
    this.draw();
  }

  destroy(): void {
    this.canvas.destroy();
    this.root.remove();
  }

  get currentPath(): string {
    return this.history.current;
  }

  getDepth(): number {
    return this.depth;
  }

  /** Nouveau fichier de depart : l historique repart de zero. */
  setRoot(path: string): void {
    this.history.reset(path);
    this.draw();
  }

  private nameOf(path: string): string {
    return this.host.engine.get(path)?.name ?? path.slice(path.lastIndexOf(`/`) + 1).replace(/\.[^.]+$/, ``);
  }

  /** Se deplace dans les liens : recentre le graphique et previent le volet d informations. */
  private navigate(path: string): void {
    if (path === this.history.current) {
      this.opts.onNavigate?.(path);
      return;
    }
    this.history.visit(path);
    this.draw();
    this.opts.onNavigate?.(path);
  }

  private step(path: string): void {
    this.draw();
    if (path) this.opts.onNavigate?.(path);
  }

  private buildToolbar(): void {
    const bar = h(`div`, this.root, { cls: `needle-gp-bar` });
    this.backBtn = h(`button`, bar, { cls: `needle-gp-nav`, title: s(`navBack`), attrs: { type: `button`, "aria-label": s(`navBack`) } });
    icon(this.backBtn, `chevron`, 14).classList.add(`is-left`);
    this.backBtn.addEventListener(`click`, () => this.step(this.history.back()));
    this.fwdBtn = h(`button`, bar, { cls: `needle-gp-nav`, title: s(`navForward`), attrs: { type: `button`, "aria-label": s(`navForward`) } });
    icon(this.fwdBtn, `chevron`, 14).classList.add(`is-right`);
    this.fwdBtn.addEventListener(`click`, () => this.step(this.history.forward()));
    this.crumb = h(`span`, bar, { cls: `needle-gp-crumb needle-muted` });
    const lv = h(`span`, bar, { cls: `needle-g-ctl` });
    h(`span`, lv, { cls: `needle-muted`, text: s(`levels`) });
    this.seg = h(`div`, lv, { cls: `needle-seg`, attrs: { role: `group`, "aria-label": s(`levels`) } });
    for (const [label, get, set] of [
      [s(`outgoing`), () => this.showOut, (v: boolean) => (this.showOut = v)],
      [s(`incoming`), () => this.showIn, (v: boolean) => (this.showIn = v)],
      [s(`tagsShort`), () => this.showTags, (v: boolean) => (this.showTags = v)],
    ] as const) {
      const l = h(`label`, bar, { cls: `needle-g-ctl needle-check-label` });
      const cb = h(`input`, l, { attrs: { type: `checkbox` } });
      cb.checked = get();
      h(`span`, l, { text: label });
      cb.addEventListener(`change`, () => {
        set(cb.checked);
        this.draw();
      });
    }
    this.info = h(`span`, bar, { cls: `needle-gp-info needle-muted` });
  }

  private draw(): void {
    const path = this.history.current;
    this.backBtn.disabled = !this.history.canBack;
    this.fwdBtn.disabled = !this.history.canForward;
    this.crumb.textContent = this.history
      .trail(3)
      .map((p) => this.nameOf(p))
      .join(` › `);
    clear(this.seg);
    for (const d of [1, 2, 3]) {
      const b = h(`button`, this.seg, { cls: d === this.depth ? `is-on` : ``, text: String(d), attrs: { type: `button`, "aria-pressed": String(d === this.depth) } });
      b.addEventListener(`click`, () => {
        this.depth = d;
        this.draw();
      });
    }
    if (!path) {
      this.canvas.showEmpty(s(`noGraphNote`));
      this.info.textContent = ``;
      this.renderLegend();
      this.opts.onInfo?.({ depth: this.depth, linked: 0, truncated: false });
      return;
    }
    const nb = this.host.engine.neighborhood(path, this.depth, { incoming: this.showIn, outgoing: this.showOut });
    let tags: Map<string, string[]> | undefined;
    if (this.showTags) {
      tags = new Map();
      for (const n of nb.nodes) {
        const d = this.host.engine.get(n.path);
        if (d && d.tags.length) tags.set(n.path, d.tags.slice(0, 4));
      }
    }
    this.canvas.setData(nb, tags);
    this.canvas.setKinds(this.kinds);
    const linked = nb.nodes.length - 1;
    this.info.textContent = `${linked} ${s(`linkedFiles`)}${nb.truncated ? ` (${s(`graphLimited`)})` : ``}`;
    this.renderLegend();
    this.opts.onInfo?.({ depth: this.depth, linked, truncated: !!nb.truncated });
  }

  private renderLegend(): void {
    clear(this.legend);
    const counts = this.canvas.counts();
    const all = this.kinds.size === 0;
    for (const k of KINDS) {
      const n = counts.get(k) ?? 0;
      if (n === 0 && !this.kinds.has(k)) continue;
      const on = all || this.kinds.has(k);
      const b = h(`button`, this.legend, { cls: `needle-gp-key kind-${k}` + (on ? `` : ` is-off`), attrs: { type: `button`, "aria-pressed": String(this.kinds.has(k)) } });
      h(`span`, b, { cls: `needle-gp-swatch` });
      h(`span`, b, { text: `${s(`kind_` + k)} ${n}` });
      b.addEventListener(`click`, (ev) => {
        this.kinds = toggleKind(this.kinds, k, ev.ctrlKey || ev.metaKey);
        this.canvas.setKinds(this.kinds, true);
        this.renderLegend();
      });
    }
  }
}
