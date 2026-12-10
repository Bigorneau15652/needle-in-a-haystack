import type { GraphNode, Neighborhood } from "../core/types";
import { clear } from "./dom";

const SVG = `http://www.w3.org/2000/svg`;

export interface GraphOptions {
  width: number;
  height: number;
  matches: Set<string>;
  label: (path: string) => string;
  onSelect?: (path: string) => void;
  onOpen?: (path: string) => void;
  zoomable?: boolean;
  /** tags a afficher comme noeuds (chemin de note -> tags) */
  tags?: Map<string, string[]>;
}

interface Placed {
  node: GraphNode;
  x: number;
  y: number;
  angle: number;
  isTag?: boolean;
}

export function layout(nb: Neighborhood, w: number, h: number, tags?: Map<string, string[]>): Map<string, Placed> {
  const cx = w / 2;
  const cy = h / 2;
  const maxLevel = Math.max(1, ...nb.nodes.map((n) => n.level));
  const ringBase = Math.min(w, h) / 2 - 46;
  const step = ringBase / maxLevel;
  const placed = new Map<string, Placed>();
  const center = nb.nodes.find((n) => n.level === 0);
  if (!center) return placed;
  placed.set(center.path, { node: center, x: cx, y: cy, angle: 0 });
  const parentOf = new Map<string, string>();
  for (const e of nb.edges) {
    for (const [a, b] of [
      [e.from, e.to],
      [e.to, e.from],
    ]) {
      const na = nb.nodes.find((n) => n.path === a);
      const nbn = nb.nodes.find((n) => n.path === b);
      if (na && nbn && nbn.level === na.level + 1 && !parentOf.has(b)) parentOf.set(b, a);
    }
  }
  const byLevel = new Map<number, GraphNode[]>();
  for (const n of nb.nodes) {
    if (n.level === 0) continue;
    const l = byLevel.get(n.level) ?? [];
    l.push(n);
    byLevel.set(n.level, l);
  }
  for (let level = 1; level <= maxLevel; level++) {
    const nodes = byLevel.get(level) ?? [];
    if (level === 1) {
      nodes.sort((a, b) => a.direction.localeCompare(b.direction) || a.path.localeCompare(b.path));
      nodes.forEach((n, i) => {
        const a = (2 * Math.PI * i) / Math.max(1, nodes.length) - Math.PI / 2;
        placed.set(n.path, { node: n, x: cx + Math.cos(a) * step * 1.0 * 1.35, y: cy + Math.sin(a) * step * 1.0, angle: a });
      });
    } else {
      const groups = new Map<string, GraphNode[]>();
      for (const n of nodes) {
        const p = parentOf.get(n.path) ?? ``;
        const g = groups.get(p) ?? [];
        g.push(n);
        groups.set(p, g);
      }
      for (const [p, kids] of groups) {
        const base = placed.get(p)?.angle ?? 0;
        const spread = Math.min(0.5, (2 * Math.PI) / Math.max(8, nodes.length));
        kids.forEach((n, j) => {
          const a = base + (j - (kids.length - 1) / 2) * spread;
          placed.set(n.path, { node: n, x: cx + Math.cos(a) * step * level * 1.35, y: cy + Math.sin(a) * step * level, angle: a });
        });
      }
    }
  }
  if (tags) {
    const tagNodes = new Map<string, string[]>();
    for (const [path, list] of tags) for (const t of list) tagNodes.set(t, [...(tagNodes.get(t) ?? []), path]);
    let i = 0;
    const total = tagNodes.size;
    for (const [t, owners] of tagNodes) {
      const a = (2 * Math.PI * i) / Math.max(1, total) - Math.PI / 2 + 0.2;
      const rr = Math.min(w, h) / 2 - 18;
      placed.set(`#` + t, {
        node: { path: `#` + t, level: maxLevel + 1, direction: `out` },
        x: cx + Math.cos(a) * rr * 1.35,
        y: cy + Math.sin(a) * rr,
        angle: a,
        isTag: true,
      });
      void owners;
      i++;
    }
  }
  // limite aux bords de la zone
  for (const p of placed.values()) {
    p.x = Math.max(40, Math.min(w - 40, p.x));
    p.y = Math.max(24, Math.min(h - 30, p.y));
  }
  return placed;
}

function svgEl<K extends keyof SVGElementTagNameMap>(parent: Element, tag: K, attrs: Record<string, string> = {}): SVGElementTagNameMap[K] {
  const e = parent.ownerDocument.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  parent.appendChild(e);
  return e;
}

function shorten(s: string, n = 26): string {
  return s.length > n ? s.slice(0, n - 1) + `…` : s;
}

/** Dessine le graphique dans le conteneur (SVG pur, aucune bibliotheque). */
export function renderGraph(container: HTMLElement, nb: Neighborhood, opts: GraphOptions): void {
  clear(container);
  const { width: w, height: hgt } = opts;
  const svg = svgEl(container, `svg`, {
    class: `needle-graph-svg`,
    viewBox: `0 0 ${w} ${hgt}`,
    role: `img`,
    "aria-label": `Graphique des liens`,
  });
  const defs = svgEl(svg, `defs`);
  const marker = svgEl(defs, `marker`, { id: `needle-arrow`, viewBox: `0 0 10 10`, refX: `9`, refY: `5`, markerWidth: `6`, markerHeight: `6`, orient: `auto-start-reverse` });
  svgEl(marker, `path`, { d: `M0 0L10 5L0 10z`, class: `needle-g-arrow` });
  const world = svgEl(svg, `g`, { class: `needle-g-world` });
  const placed = layout(nb, w, hgt, opts.tags);

  for (const e of nb.edges) {
    const a = placed.get(e.from);
    const b = placed.get(e.to);
    if (!a || !b) continue;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy) || 1;
    const rb = b.node.level === 0 ? 24 : 14;
    const ra = a.node.level === 0 ? 24 : 14;
    const hot = opts.matches.has(e.from) && opts.matches.has(e.to);
    svgEl(world, `line`, {
      x1: String(a.x + (dx / len) * ra),
      y1: String(a.y + (dy / len) * ra),
      x2: String(b.x - (dx / len) * rb),
      y2: String(b.y - (dy / len) * rb),
      class: `needle-g-edge` + (hot ? ` is-hot` : ``),
      "marker-end": `url(#needle-arrow)`,
    });
  }
  if (opts.tags) {
    for (const [path, list] of opts.tags) {
      const a = placed.get(path);
      if (!a) continue;
      for (const t of list) {
        const b = placed.get(`#` + t);
        if (b) svgEl(world, `line`, { x1: String(a.x), y1: String(a.y), x2: String(b.x), y2: String(b.y), class: `needle-g-edge is-tag` });
      }
    }
  }

  for (const p of placed.values()) {
    const path = p.node.path;
    const center = p.node.level === 0;
    const match = opts.matches.has(path);
    const cls = `needle-g-node` + (center ? ` is-center` : ``) + (match ? ` is-match` : ``) + (p.isTag ? ` is-tag` : ``);
    const g = svgEl(world, `g`, { class: cls, transform: `translate(${p.x} ${p.y})`, tabindex: `0` });
    const r = center ? 24 : match ? 12 : 9;
    if (p.isTag) svgEl(g, `rect`, { x: String(-9), y: String(-9), width: `18`, height: `18`, rx: `4`, class: `needle-g-dot` });
    else svgEl(g, `circle`, { r: String(r), class: `needle-g-dot` });
    const label = p.isTag ? path : opts.label(path);
    const text = svgEl(g, `text`, { y: String(r + 15), "text-anchor": `middle`, class: `needle-g-label` });
    text.textContent = shorten(label);
    const title = svgEl(g, `title`);
    title.textContent = label;
    if (!p.isTag) {
      g.addEventListener(`click`, (ev) => {
        ev.stopPropagation();
        opts.onSelect?.(path);
      });
      g.addEventListener(`dblclick`, (ev) => {
        ev.stopPropagation();
        opts.onOpen?.(path);
      });
      g.addEventListener(`keydown`, (ev) => {
        if ((ev as KeyboardEvent).key === `Enter`) opts.onOpen?.(path);
      });
    }
  }

  if (opts.zoomable) {
    let scale = 1;
    let tx = 0;
    let ty = 0;
    const apply = () => world.setAttribute(`transform`, `translate(${tx} ${ty}) scale(${scale})`);
    svg.addEventListener(`wheel`, (ev) => {
      ev.preventDefault();
      const k = (ev as WheelEvent).deltaY < 0 ? 1.1 : 0.9;
      scale = Math.max(0.3, Math.min(4, scale * k));
      apply();
    });
    let drag: { x: number; y: number } | null = null;
    svg.addEventListener(`pointerdown`, (ev) => {
      const e = ev as PointerEvent;
      if ((e.target as Element).closest(`.needle-g-node`)) return;
      drag = { x: e.clientX, y: e.clientY };
      svg.setPointerCapture(e.pointerId);
    });
    svg.addEventListener(`pointermove`, (ev) => {
      if (!drag) return;
      const e = ev as PointerEvent;
      const box = svg.getBoundingClientRect();
      const k = w / Math.max(1, box.width);
      tx += (e.clientX - drag.x) * k;
      ty += (e.clientY - drag.y) * k;
      drag = { x: e.clientX, y: e.clientY };
      apply();
    });
    const end = () => {
      drag = null;
    };
    svg.addEventListener(`pointerup`, end);
    svg.addEventListener(`pointercancel`, end);
  }
}
