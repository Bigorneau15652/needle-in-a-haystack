import type { SearchBackend } from "./backend";
import { SearchEngine, type Facets } from "./engine";
import type { DocMeta } from "./protocol";
import type { Condition, DocRecord, HitDoc, Neighborhood, SearchRequest, SearchResponse } from "./types";

/**
 * Point d entree unique pour l interface.
 * Les informations legeres (titres, tags, proprietes, liens) sont gardees ici, sur le fil principal, et restent donc
 * disponibles instantanement. Le texte complet et l index de recherche vivent dans le moteur separe (backend) :
 * ni l indexation ni une recherche ne peuvent figer Obsidian.
 */
export class SearchHub {
  private readonly meta = new SearchEngine();

  private listeners = new Set<() => void>();
  private idleTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(private backend: SearchBackend) {
    this.listen(backend);
  }

  private listen(b: SearchBackend): void {
    b.onIdle(() => {
      if (this.idleTimer !== null) clearTimeout(this.idleTimer);
      this.idleTimer = setTimeout(() => {
        this.idleTimer = null;
        for (const cb of [...this.listeners]) cb();
      }, 300);
    });
  }

  /** Remplace le moteur de recherche (repli sur le fil principal si le processus separe est tombe). Il faut ensuite reindexer. */
  useBackend(next: SearchBackend): void {
    const old = this.backend;
    this.backend = next;
    this.listen(next);
    old.dispose();
  }

  /** Le moteur de recherche courant (pour brancher sa surveillance). */
  get engineBackend(): SearchBackend {
    return this.backend;
  }

  /** Previent quand l index vient d etre mis a jour (fin d une indexation, par exemple). Renvoie la fonction qui annule l abonnement. */
  onSettled(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }

  get size(): number {
    return this.meta.size;
  }
  has(path: string): boolean {
    return this.meta.has(path);
  }
  get(path: string): HitDoc | undefined {
    return this.meta.get(path);
  }
  paths(): string[] {
    return this.meta.paths();
  }
  facets(paths?: Iterable<string>): Facets {
    return this.meta.facets(paths);
  }
  propertyValues(key: string): Map<string, number> {
    return this.meta.propertyValues(key);
  }
  neighborhood(path: string, depth: number, opts: { incoming?: boolean; outgoing?: boolean } = {}): Neighborhood {
    return this.meta.neighborhood(path, depth, opts);
  }
  conditionsMatchCount(conditions: Condition[]): number {
    return this.meta.conditionsMatchCount(conditions);
  }

  upsert(doc: DocRecord): void {
    this.meta.upsert({ ...doc, content: `` });
    this.backend.upsert(doc);
  }
  remove(path: string): void {
    this.meta.remove(path);
    this.backend.remove(path);
  }
  updateMeta(path: string, meta: DocMeta): void {
    if (this.meta.updateMeta(path, meta)) this.backend.updateMeta(path, meta);
  }
  setBookmarks(paths: Iterable<string>): void {
    const list = [...paths];
    this.meta.setBookmarks(list);
    this.backend.setBookmarks(list);
  }
  clear(): void {
    this.meta.clear();
    this.backend.clear();
  }
  dispose(): void {
    if (this.idleTimer !== null) clearTimeout(this.idleTimer);
    this.listeners.clear();
    this.backend.dispose();
  }

  /** Recherche complete. Si le moteur separe est indisponible, repli sur les seuls titres, tags et proprietes. */
  async search(req: SearchRequest): Promise<SearchResponse> {
    try {
      return await this.backend.search(req);
    } catch {
      return this.meta.search(req);
    }
  }
  async matchingPaths(req: SearchRequest): Promise<Set<string>> {
    try {
      return await this.backend.matchingPaths(req);
    } catch {
      return this.meta.matchingPaths(req);
    }
  }
  /** Attend que le moteur ait fini d appliquer toutes les modifications envoyees (sans erreur si le moteur est arrete). */
  async flush(): Promise<void> {
    try {
      await this.backend.flush();
    } catch {
      // moteur arrete : le repli reconstruira l index
    }
  }
  async contentOf(path: string): Promise<string> {
    try {
      return await this.backend.contentOf(path);
    } catch {
      return ``;
    }
  }
}
