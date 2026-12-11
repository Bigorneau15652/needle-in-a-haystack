import type { Condition, Neighborhood } from "../core/types";
import { clear, h } from "./dom";
import { renderGraph } from "./graph";
import type { UiHost } from "./host";
import { s } from "./strings";

export interface GraphState {
  path: string;
  depth: number;
  query: string;
  conditions: Condition[];
}

/** Onglet du graphique des liens : niveaux 1 a 3, sens des liens, tags en option. */
export class GraphUI {
  readonly root: HTMLElement;
  private state: GraphState;
  private showOut = true;
  private showIn = true;
  private showTags = false;
  private info!: HTMLElement;
  private box!: HTMLElement;
  private seg!: HTMLElement;

  constructor(parent: HTMLElement, private readonly host: UiHost, state: GraphState) {
    this.state = state;
    this.root = h(`div`, parent, { cls: `needle-graph-ui` });
    this.build();
    this.draw();
  }

  setState(state: GraphState): void {
    this.state = state;
    this.draw();
  }

  destroy(): void {
    this.root.remove();
  }

  private nameOf = (p: string): string => this.host.engine.get(p)?.name ?? p.slice(p.lastIndexOf(`/`) + 1).replace(/\.[^.]+$/, ``);

  private build(): void {
    const bar = h(`div`, this.root, { cls: `needle-g-bar` });
    const lv = h(`span`, bar, { cls: `needle-g-ctl` });
    h(`span`, lv, { cls: `needle-muted`, text: s(`levels`) });
    this.seg = h(`div`, lv, { cls: `needle-seg`, attrs: { role: `group`, "aria-label": s(`levels`) } });
    for (const [label, get, set] of [
      [s(`showOut`), () => this.showOut, (v: boolean) => (this.showOut = v)],
      [s(`showIn`), () => this.showIn, (v: boolean) => (this.showIn = v)],
      [s(`showTags`), () => this.showTags, (v: boolean) => (this.showTags = v)],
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
    h(`span`, bar, { cls: `needle-grow` });
    this.info = h(`span`, bar, { cls: `needle-muted` });
    this.box = h(`div`, this.root, { cls: `needle-g-area` });
    const leg = h(`div`, this.root, { cls: `needle-g-legend` });
    h(`span`, leg, { cls: `needle-g-dot is-match`, text: `` });
    h(`span`, leg, { text: s(`legendMatch`) });
    h(`span`, leg, { cls: `needle-g-dot`, text: `` });
    h(`span`, leg, { text: s(`legendOther`) });
    h(`span`, leg, { text: s(`legendArrow`) });
    h(`span`, leg, { cls: `needle-grow` });
    h(`span`, leg, { cls: `needle-muted`, text: s(`graphHelp`) });
  }

  private draw(): void {
    clear(this.seg);
    for (const d of [1, 2, 3]) {
      const b = h(`button`, this.seg, { cls: d === this.state.depth ? `is-on` : ``, text: String(d), attrs: { type: `button`, "aria-pressed": String(d === this.state.depth) } });
      b.addEventListener(`click`, () => {
        this.state.depth = d;
        this.draw();
      });
    }
    if (!this.state.path) {
      clear(this.box);
      h(`div`, this.box, { cls: `needle-empty`, text: s(`noGraphNote`) });
      return;
    }
    const nb = this.host.engine.neighborhood(this.state.path, this.state.depth, { incoming: this.showIn, outgoing: this.showOut });
    const token = ++this.drawToken;
    const path = this.state.path;
    void this.host.engine.matchingPaths({ query: this.state.query, conditions: this.state.conditions }).then((matches) => {
      if (token !== this.drawToken) return;
      this.paint(nb, matches, path);
    });
  }

  private drawToken = 0;

  private paint(nb: Neighborhood, matches: Set<string>, path: string): void {
    const linked = nb.nodes.length - 1;
    const matched = nb.nodes.filter((n) => n.level > 0 && matches.has(n.path)).length;
    this.info.textContent = `${linked} ${s(`linkedFiles`)}${this.state.query.trim() || this.state.conditions.length ? `, ${s(`matchCount`)} ${matched} ${s(`containSearch`)}` : ``}${nb.truncated ? ` (${s(`graphLimited`)})` : ``}`;
    let tags: Map<string, string[]> | undefined;
    if (this.showTags) {
      tags = new Map();
      for (const n of nb.nodes) {
        const d = this.host.engine.get(n.path);
        if (d && d.tags.length) tags.set(n.path, d.tags.slice(0, 5));
      }
    }
    renderGraph(this.box, nb, {
      width: 1100,
      height: 640,
      matches: new Set([...matches, path]),
      label: this.nameOf,
      zoomable: true,
      tags,
      onSelect: (p) => {
        this.state.path = p;
        this.draw();
      },
      onOpen: (p) => this.host.open(p, false),
    });
  }
}
