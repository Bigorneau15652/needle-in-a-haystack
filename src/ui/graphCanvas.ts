import type { GraphEdge, GraphNode, Neighborhood } from "../core/types";
import { clear, h } from "./dom";
import { bounds, forceLayout, type Kind, type LayoutNode } from "./graphModel";
import { s } from "./strings";

const SVG = `http://www.w3.org/2000/svg`;
const K_MIN = 0.15;
const K_MAX = 6;
/** Au-dessus de ce zoom, les noms des fichiers eloignes s affichent aussi. */
const LABELS_ALL_FROM = 1.6;

export interface CanvasOptions {
  label: (path: string) => string;
  kind: (path: string) => Kind;
  onSelect: (path: string) => void;
  onOpen: (path: string) => void;
  /** Echelle de la taille des points (1 = normale). */
  pointScale?: () => number;
}

function svgEl<K extends keyof SVGElementTagNameMap>(parent: Element, tag: K, attrs: Record<string, string> = {}): SVGElementTagNameMap[K] {
  const e = parent.ownerDocument.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  parent.appendChild(e);
  return e;
}

function shorten(text: string, n = 28): string {
  return text.length > n ? text.slice(0, n - 1) + `…` : text;
}

/** Rayon de base d un point, avant l echelle choisie dans les reglages. */
function radiusOf(level: number, scale = 1): number {
  return (level === 0 ? 5 : level === 1 ? 3 : 2.2) * scale;
}

interface Drawn {
  data: LayoutNode;
  kind: Kind | `tag`;
  g: SVGGElement;
}

/**
 * Vue du graphique : petits points colores par type de fichier, zoom (Ctrl + molette,
 * boutons ou curseur), deplacement par glisser, comme le graphique d Obsidian.
 */
export class GraphCanvas {
  readonly root: HTMLElement;
  private svg!: SVGSVGElement;
  private world!: SVGGElement;
  private pct!: HTMLElement;
  private knob!: HTMLElement;
  private track!: HTMLElement;
  private k = 1;
  private tx = 0;
  private ty = 0;
  private drawn = new Map<string, Drawn>();
  private edgeEls: Array<{ el: SVGElement; from: string; to: string }> = [];
  private neighbours = new Map<string, Set<string>>();
  private kinds: ReadonlySet<Kind> = new Set();
  private pendingSelect: number | null = null;
  private fitTries = 0;
  private empty: HTMLElement | null = null;
  private scale = 1;

  constructor(parent: HTMLElement, private readonly opts: CanvasOptions) {
    this.root = h(`div`, parent, { cls: `needle-gc` });
    this.build();
  }

  destroy(): void {
    if (this.pendingSelect !== null) window.clearTimeout(this.pendingSelect);
    this.root.remove();
  }

  private build(): void {
    this.svg = svgEl(this.root, `svg`, { class: `needle-gc-svg`, role: `img`, "aria-label": s(`graphTitle`) });
    const defs = svgEl(this.svg, `defs`);
    const marker = svgEl(defs, `marker`, { id: `needle-gc-arrow`, viewBox: `0 0 10 10`, refX: `9`, refY: `5`, markerWidth: `5`, markerHeight: `5`, orient: `auto` });
    svgEl(marker, `path`, { d: `M0 0L10 5L0 10z`, class: `needle-gc-arrowhead` });
    this.world = svgEl(this.svg, `g`, { class: `needle-gc-world` });
    h(`div`, this.root, { cls: `needle-gc-hint`, text: s(`graphHelp2`) });
    this.buildControls();
    this.bindGestures();
  }

  private buildControls(): void {
    const box = h(`div`, this.root, { cls: `needle-gc-zoom` });
    const plus = h(`button`, box, { cls: `needle-gc-zbtn`, text: `+`, title: s(`zoomIn`), attrs: { type: `button`, "aria-label": s(`zoomIn`) } });
    plus.addEventListener(`click`, () => this.zoomBy(1.25));
    this.track = h(`div`, box, { cls: `needle-gc-track`, attrs: { role: `slider`, tabindex: `0`, "aria-label": s(`zoom`), "aria-orientation": `vertical`, "aria-valuemin": `0`, "aria-valuemax": `100` } });
    this.knob = h(`div`, this.track, { cls: `needle-gc-knob` });
    const minus = h(`button`, box, { cls: `needle-gc-zbtn`, text: `−`, title: s(`zoomOut`), attrs: { type: `button`, "aria-label": s(`zoomOut`) } });
    minus.addEventListener(`click`, () => this.zoomBy(0.8));
    this.pct = h(`div`, box, { cls: `needle-gc-pct` });
    const fit = h(`button`, box, { cls: `needle-gc-zbtn is-fit`, title: s(`zoomFit`), attrs: { type: `button`, "aria-label": s(`zoomFit`) } });
    fit.textContent = `⤢`;
    fit.addEventListener(`click`, () => this.fit());
    const setFromPointer = (ev: PointerEvent) => {
      const r = this.track.getBoundingClientRect();
      const t = 1 - Math.max(0, Math.min(1, (ev.clientY - r.top) / Math.max(1, r.height)));
      this.zoomTo(K_MIN * Math.pow(K_MAX / K_MIN, t));
    };
    let down = false;
    this.track.addEventListener(`pointerdown`, (ev) => {
      down = true;
      this.track.setPointerCapture(ev.pointerId);
      setFromPointer(ev);
    });
    this.track.addEventListener(`pointermove`, (ev) => down && setFromPointer(ev));
    const up = () => {
      down = false;
    };
    this.track.addEventListener(`pointerup`, up);
    this.track.addEventListener(`pointercancel`, up);
    this.track.addEventListener(`keydown`, (ev) => {
      if (ev.key === `ArrowUp` || ev.key === `ArrowRight`) this.zoomBy(1.15);
      else if (ev.key === `ArrowDown` || ev.key === `ArrowLeft`) this.zoomBy(0.87);
      else return;
      ev.preventDefault();
    });
  }

  private bindGestures(): void {
    this.svg.addEventListener(
      `wheel`,
      (ev) => {
        ev.preventDefault();
        if (ev.ctrlKey || ev.metaKey) {
          const r = this.svg.getBoundingClientRect();
          this.zoomBy(Math.exp(-ev.deltaY * 0.0018), ev.clientX - r.left, ev.clientY - r.top);
        } else {
          this.tx -= ev.deltaX;
          this.ty -= ev.deltaY;
          this.apply();
        }
      },
      { passive: false },
    );
    let drag: { x: number; y: number } | null = null;
    this.svg.addEventListener(`pointerdown`, (ev) => {
      if ((ev.target as Element).closest(`.needle-gc-node`)) return;
      drag = { x: ev.clientX, y: ev.clientY };
      this.svg.setPointerCapture(ev.pointerId);
      this.root.classList.add(`is-panning`);
    });
    this.svg.addEventListener(`pointermove`, (ev) => {
      if (!drag) return;
      this.tx += ev.clientX - drag.x;
      this.ty += ev.clientY - drag.y;
      drag = { x: ev.clientX, y: ev.clientY };
      this.apply();
    });
    const end = () => {
      drag = null;
      this.root.classList.remove(`is-panning`);
    };
    this.svg.addEventListener(`pointerup`, end);
    this.svg.addEventListener(`pointercancel`, end);
  }

  /** Remplace le contenu : calcule la disposition, dessine, ajuste la vue. */
  setData(nb: Neighborhood, tags?: Map<string, string[]>): void {
    clear(this.world);
    this.drawn.clear();
    this.edgeEls = [];
    this.neighbours.clear();
    this.empty?.remove();
    this.empty = null;
    this.scale = Math.max(0.3, Math.min(2, this.opts.pointScale?.() ?? 1));
    const nodes: GraphNode[] = [...nb.nodes];
    const edges: GraphEdge[] = [...nb.edges];
    const tagEdges = new Set<string>();
    if (tags) {
      const maxLevel = Math.max(1, ...nb.nodes.map((n) => n.level));
      for (const [path, list] of tags) {
        for (const tg of list) {
          const id = `#` + tg;
          if (!nodes.some((n) => n.path === id)) nodes.push({ path: id, level: maxLevel + 1, direction: `out` });
          edges.push({ from: path, to: id });
          tagEdges.add(path + `\u0000` + id);
        }
      }
    }
    const laid = forceLayout(nodes, edges);
    const at = new Map(laid.map((p) => [p.path, p]));
    for (const e of edges) {
      const a = at.get(e.from);
      const b = at.get(e.to);
      if (!a || !b) continue;
      const isTag = tagEdges.has(e.from + `\u0000` + e.to);
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const len = Math.hypot(dx, dy) || 1;
      const ra = radiusOf(a.level, this.scale) + 1;
      const rb = radiusOf(b.level, this.scale) + (isTag ? 1 : 3 * Math.max(0.6, this.scale));
      const line = svgEl(this.world, `line`, {
        x1: String(a.x + (dx / len) * ra),
        y1: String(a.y + (dy / len) * ra),
        x2: String(b.x - (dx / len) * rb),
        y2: String(b.y - (dy / len) * rb),
        class: `needle-gc-edge` + (isTag ? ` is-tag` : ``),
      });
      if (!isTag) line.setAttribute(`marker-end`, `url(#needle-gc-arrow)`);
      this.edgeEls.push({ el: line, from: e.from, to: e.to });
      for (const [x, y] of [
        [e.from, e.to],
        [e.to, e.from],
      ]) {
        const set = this.neighbours.get(x) ?? new Set<string>();
        set.add(y);
        this.neighbours.set(x, set);
      }
    }
    for (const p of laid) this.drawNode(p);
    // le centre est dessine en dernier pour rester au premier plan
    const c = this.drawn.get(nodes[0]?.path ?? ``);
    if (c) this.world.appendChild(c.g);
    this.applyKinds();
    this.fitTries = 0;
    this.fit();
  }

  showEmpty(message: string): void {
    clear(this.world);
    this.drawn.clear();
    this.edgeEls = [];
    this.empty?.remove();
    this.empty = h(`div`, this.root, { cls: `needle-gc-empty`, text: message });
  }

  private drawNode(p: LayoutNode): void {
    const isTag = p.path.startsWith(`#`);
    const kind: Kind | `tag` = isTag ? `tag` : this.opts.kind(p.path);
    const center = p.level === 0;
    const r = isTag ? 2.6 * this.scale : radiusOf(p.level, this.scale);
    const g = svgEl(this.world, `g`, {
      class: `needle-gc-node kind-${kind}` + (center ? ` is-center` : ``) + (p.level >= 2 ? ` is-far` : ``) + (isTag ? ` is-tag` : ``),
      transform: `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`,
    });
    if (!isTag) {
      g.setAttribute(`tabindex`, `0`);
      g.setAttribute(`role`, `button`);
    }
    svgEl(g, `circle`, { r: String(Math.max(r + 4, 8)), class: `needle-gc-hit` });
    if (center) svgEl(g, `circle`, { r: String(r + 3.5), class: `needle-gc-ring` });
    if (isTag) svgEl(g, `rect`, { x: String(-r), y: String(-r), width: String(r * 2), height: String(r * 2), rx: `1.5`, class: `needle-gc-dot` });
    else svgEl(g, `circle`, { r: String(r), class: `needle-gc-dot` });
    const name = isTag ? p.path : this.opts.label(p.path);
    const text = svgEl(g, `text`, { y: String(r + 4), class: `needle-gc-label`, "text-anchor": `middle` });
    text.textContent = shorten(name);
    svgEl(g, `title`).textContent = name;
    this.drawn.set(p.path, { data: p, kind, g });
    g.addEventListener(`pointerenter`, () => this.hover(p.path, true));
    g.addEventListener(`pointerleave`, () => this.hover(p.path, false));
    if (isTag) return;
    g.addEventListener(`click`, (ev) => {
      ev.stopPropagation();
      // un clic simple attend de savoir s il s agit du debut d un double-clic
      if (this.pendingSelect !== null) window.clearTimeout(this.pendingSelect);
      this.pendingSelect = window.setTimeout(() => {
        this.pendingSelect = null;
        this.opts.onSelect(p.path);
      }, 230);
    });
    g.addEventListener(`dblclick`, (ev) => {
      ev.stopPropagation();
      if (this.pendingSelect !== null) window.clearTimeout(this.pendingSelect);
      this.pendingSelect = null;
      this.opts.onOpen(p.path);
    });
    g.addEventListener(`keydown`, (ev) => {
      if (ev.key === `Enter`) this.opts.onOpen(p.path);
      else if (ev.key === ` `) {
        ev.preventDefault();
        this.opts.onSelect(p.path);
      }
    });
  }

  private hover(path: string, on: boolean): void {
    this.svg.classList.toggle(`has-hover`, on);
    const near = this.neighbours.get(path) ?? new Set<string>();
    for (const [id, d] of this.drawn) d.g.classList.toggle(`is-hl`, on && (id === path || near.has(id)));
    for (const e of this.edgeEls) e.el.classList.toggle(`is-hl`, on && (e.from === path || e.to === path));
  }

  /** Types affiches ; un ensemble vide veut dire « tous ». Le fichier central reste toujours visible. */
  setKinds(kinds: ReadonlySet<Kind>, refit = false): void {
    this.kinds = kinds;
    this.applyKinds();
    if (refit) this.fit();
  }

  /** Nombre de fichiers de chaque type dans le graphique courant (centre compris). */
  counts(): Map<Kind, number> {
    const out = new Map<Kind, number>();
    for (const d of this.drawn.values()) if (d.kind !== `tag`) out.set(d.kind, (out.get(d.kind) ?? 0) + 1);
    return out;
  }

  private applyKinds(): void {
    const all = this.kinds.size === 0;
    const hidden = new Set<string>();
    for (const [id, d] of this.drawn) {
      const show = all || d.data.level === 0 || (d.kind !== `tag` && this.kinds.has(d.kind));
      d.g.classList.toggle(`needle-hidden`, !show);
      if (!show) hidden.add(id);
    }
    for (const e of this.edgeEls) e.el.classList.toggle(`needle-hidden`, hidden.has(e.from) || hidden.has(e.to));
  }

  private viewSize(): { w: number; h: number } {
    const r = this.svg.getBoundingClientRect();
    return { w: r.width || 600, h: r.height || 280 };
  }

  /** Ajuste le zoom et la position pour voir tout le graphique. */
  fit(): void {
    const r = this.svg.getBoundingClientRect();
    if ((r.width === 0 || r.height === 0) && this.fitTries < 20) {
      this.fitTries++;
      window.setTimeout(() => this.fit(), 50);
    }
    const { w, h: hh } = this.viewSize();
    const list = [...this.drawn.values()].filter((d) => !d.g.classList.contains(`needle-hidden`)).map((d) => d.data);
    const b = bounds(list);
    const bw = Math.max(40, b.maxX - b.minX);
    const bh = Math.max(40, b.maxY - b.minY);
    const k = Math.max(K_MIN, Math.min(2.2, Math.min((w - 90) / bw, (hh - 50) / bh)));
    this.k = k;
    this.tx = w / 2 - ((b.minX + b.maxX) / 2) * k;
    this.ty = hh / 2 - ((b.minY + b.maxY) / 2) * k;
    this.apply();
  }

  zoomTo(k: number, cx?: number, cy?: number): void {
    const next = Math.max(K_MIN, Math.min(K_MAX, k));
    const { w, h: hh } = this.viewSize();
    const px = cx ?? w / 2;
    const py = cy ?? hh / 2;
    this.tx = px - ((px - this.tx) / this.k) * next;
    this.ty = py - ((py - this.ty) / this.k) * next;
    this.k = next;
    this.apply();
  }

  zoomBy(factor: number, cx?: number, cy?: number): void {
    this.zoomTo(this.k * factor, cx, cy);
  }

  get zoomLevel(): number {
    return this.k;
  }

  private apply(): void {
    this.world.setAttribute(`transform`, `translate(${this.tx.toFixed(1)} ${this.ty.toFixed(1)}) scale(${this.k.toFixed(4)})`);
    this.svg.style.setProperty(`--needle-k`, this.k.toFixed(4));
    this.svg.classList.toggle(`show-far-labels`, this.k >= LABELS_ALL_FROM);
    this.pct.textContent = `${Math.round(this.k * 100)} %`;
    const t = Math.log(this.k / K_MIN) / Math.log(K_MAX / K_MIN);
    this.knob.style.setProperty(`--needle-knob`, `${(1 - Math.max(0, Math.min(1, t))) * 100}%`);
    this.track.setAttribute(`aria-valuenow`, String(Math.round(t * 100)));
  }
}
