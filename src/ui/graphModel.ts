import type { GraphEdge, GraphNode } from "../core/types";

/** Categories de couleur du graphique : une couleur par type de fichier. */
export type Kind = `md` | `pdf` | `docx` | `xlsx` | `img` | `canvas` | `sketch` | `other`;

export const KINDS: Kind[] = [`md`, `pdf`, `docx`, `xlsx`, `img`, `canvas`, `sketch`, `other`];

const IMAGES = new Set([`png`, `jpg`, `jpeg`, `gif`, `webp`, `svg`, `bmp`, `avif`]);

export function kindOf(ext: string): Kind {
  const e = ext.toLowerCase();
  if (e === `md`) return `md`;
  if (e === `pdf`) return `pdf`;
  if (e === `docx` || e === `doc`) return `docx`;
  if (e === `xlsx` || e === `xls`) return `xlsx`;
  if (e === `canvas`) return `canvas`;
  if (e === `sketchnote`) return `sketch`;
  if (IMAGES.has(e)) return `img`;
  return `other`;
}

export interface LayoutNode {
  path: string;
  level: number;
  direction: GraphNode[`direction`];
  x: number;
  y: number;
}

/** Generateur pseudo-aleatoire deterministe (le meme voisinage donne toujours la meme disposition). */
function rng(seed: number): () => number {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

/**
 * Disposition « par forces » : les points se repoussent, les liens agissent comme des ressorts.
 * Le fichier central reste au milieu. Le calcul est borne (au plus 300 points, 120 iterations).
 * Les coordonnees rendues sont centrees sur (0, 0).
 */
export function forceLayout(nodes: GraphNode[], edges: GraphEdge[]): LayoutNode[] {
  const n = nodes.length;
  if (n === 0) return [];
  const rand = rng(hash(nodes[0].path) + n);
  const idx = new Map<string, number>();
  nodes.forEach((nd, i) => idx.set(nd.path, i));
  const x = new Float64Array(n);
  const y = new Float64Array(n);
  const vx = new Float64Array(n);
  const vy = new Float64Array(n);
  const maxLevel = Math.max(1, ...nodes.map((nd) => nd.level));
  nodes.forEach((nd, i) => {
    if (nd.level === 0) return;
    const a = rand() * Math.PI * 2;
    const r = 40 + (nd.level / maxLevel) * 70 + rand() * 30;
    x[i] = Math.cos(a) * r;
    y[i] = Math.sin(a) * r;
  });
  const links: Array<[number, number]> = [];
  for (const e of edges) {
    const a = idx.get(e.from);
    const b = idx.get(e.to);
    if (a !== undefined && b !== undefined && a !== b) links.push([a, b]);
  }
  const iterations = n > 150 ? 90 : 140;
  const rest = 34;
  for (let it = 0; it < iterations; it++) {
    const cool = 1 - it / iterations;
    // repulsion entre tous les points
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        let dx = x[i] - x[j];
        let dy = y[i] - y[j];
        let d2 = dx * dx + dy * dy;
        if (d2 < 0.01) {
          dx = rand() - 0.5;
          dy = rand() - 0.5;
          d2 = dx * dx + dy * dy + 0.01;
        }
        if (d2 > 90000) continue;
        const f = 1400 / d2;
        const d = Math.sqrt(d2);
        const fx = (dx / d) * f;
        const fy = (dy / d) * f;
        vx[i] += fx;
        vy[i] += fy;
        vx[j] -= fx;
        vy[j] -= fy;
      }
    }
    // ressorts le long des liens
    for (const [a, b] of links) {
      const dx = x[b] - x[a];
      const dy = y[b] - y[a];
      const d = Math.sqrt(dx * dx + dy * dy) || 1;
      const f = (d - rest) * 0.06;
      const fx = (dx / d) * f;
      const fy = (dy / d) * f;
      vx[a] += fx;
      vy[a] += fy;
      vx[b] -= fx;
      vy[b] -= fy;
    }
    // rappel doux vers le centre, deplacement amorti
    for (let i = 0; i < n; i++) {
      vx[i] -= x[i] * 0.012;
      vy[i] -= y[i] * 0.012;
      const max = 12 * cool + 0.5;
      const sp = Math.hypot(vx[i], vy[i]);
      const k = sp > max ? max / sp : 1;
      x[i] += vx[i] * k;
      y[i] += vy[i] * k;
      vx[i] *= 0.55;
      vy[i] *= 0.55;
    }
    const c = idx.get(nodes.find((nd) => nd.level === 0)?.path ?? ``);
    if (c !== undefined) {
      x[c] = 0;
      y[c] = 0;
      vx[c] = 0;
      vy[c] = 0;
    }
  }
  return nodes.map((nd, i) => ({ path: nd.path, level: nd.level, direction: nd.direction, x: x[i], y: y[i] }));
}

/** Etendue des points (pour ajuster la vue a la fenetre). */
export function bounds(list: Array<{ x: number; y: number }>): { minX: number; minY: number; maxX: number; maxY: number } {
  if (list.length === 0) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of list) {
    minX = Math.min(minX, p.x);
    minY = Math.min(minY, p.y);
    maxX = Math.max(maxX, p.x);
    maxY = Math.max(maxY, p.y);
  }
  return { minX, minY, maxX, maxY };
}

/** Filtre par type : un clic isole un type, Ctrl ou Cmd + clic en ajoute ou en retire un. */
export function toggleKind(current: ReadonlySet<Kind>, kind: Kind, additive: boolean): Set<Kind> {
  if (additive) {
    const next = new Set(current);
    if (next.has(kind)) next.delete(kind);
    else next.add(kind);
    return next;
  }
  if (current.size === 1 && current.has(kind)) return new Set();
  return new Set([kind]);
}

/** Historique de navigation du graphique (fleches arriere et avant). */
export class NavHistory {
  private items: string[] = [];
  private pos = -1;

  reset(path: string): void {
    this.items = path ? [path] : [];
    this.pos = path ? 0 : -1;
  }

  get current(): string {
    return this.items[this.pos] ?? ``;
  }

  get canBack(): boolean {
    return this.pos > 0;
  }

  get canForward(): boolean {
    return this.pos >= 0 && this.pos < this.items.length - 1;
  }

  /** Visite un nouveau fichier : l historique « avant » est efface, comme dans un navigateur. */
  visit(path: string): void {
    if (path === this.current) return;
    this.items = this.items.slice(0, this.pos + 1);
    this.items.push(path);
    if (this.items.length > 200) this.items.shift();
    this.pos = this.items.length - 1;
  }

  back(): string {
    if (this.canBack) this.pos--;
    return this.current;
  }

  forward(): string {
    if (this.canForward) this.pos++;
    return this.current;
  }

  /** Les derniers fichiers visites, du plus ancien au plus recent (fil d Ariane). */
  trail(max = 3): string[] {
    return this.items.slice(Math.max(0, this.pos + 1 - max), this.pos + 1);
  }
}
