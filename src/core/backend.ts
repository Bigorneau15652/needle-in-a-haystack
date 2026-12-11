import { SearchEngine } from "./engine";
import type { DocMeta, FromWorker, ToWorker } from "./protocol";
import { WorkerCore } from "./worker-core";
import type { DocRecord, SearchRequest, SearchResponse } from "./types";

/** Le moteur qui connait le texte des fichiers : dans un processus separe, ou sur place en secours. */
export interface SearchBackend {
  upsert(doc: DocRecord): void;
  remove(path: string): void;
  updateMeta(path: string, meta: DocMeta): void;
  setBookmarks(paths: string[]): void;
  clear(): void;
  search(req: SearchRequest): Promise<SearchResponse>;
  matchingPaths(req: SearchRequest): Promise<Set<string>>;
  contentOf(path: string): Promise<string>;
  /** Se resout quand toutes les modifications envoyees ont ete appliquees. */
  flush(): Promise<void>;
  /** Appele quand toutes les modifications envoyees ont ete appliquees. */
  onIdle(cb: () => void): void;
  /** Appele si le moteur ne repond plus (processus separe arrete ou bloque). */
  onDead?(cb: () => void): void;
  dispose(): void;
}

/** Version sans processus separe (mobile, ou si le navigateur refuse de le creer) : memes resultats, sur le fil principal. */
export class LocalBackend implements SearchBackend {
  readonly engine = new SearchEngine();

  upsert(doc: DocRecord): void {
    this.engine.upsert(doc);
  }
  remove(path: string): void {
    this.engine.remove(path);
  }
  updateMeta(path: string, meta: DocMeta): void {
    this.engine.updateMeta(path, meta);
  }
  setBookmarks(paths: string[]): void {
    this.engine.setBookmarks(paths);
  }
  clear(): void {
    this.engine.clear();
  }
  search(req: SearchRequest): Promise<SearchResponse> {
    return new Promise((resolve, reject) => {
      try {
        resolve(this.engine.search(req));
      } catch (e) {
        reject(e instanceof Error ? e : new Error(String(e)));
      }
    });
  }
  matchingPaths(req: SearchRequest): Promise<Set<string>> {
    return Promise.resolve(this.engine.matchingPaths(req));
  }
  contentOf(path: string): Promise<string> {
    return Promise.resolve(this.engine.contentOf(path));
  }
  flush(): Promise<void> {
    return Promise.resolve();
  }
  onIdle(): void {
    // les modifications sont appliquees sur le champ : rien a attendre
  }
  dispose(): void {
    this.engine.clear();
  }
}

/** Ce que WorkerBackend attend d un Worker (le vrai, ou une maquette dans les tests). */
export interface WorkerLike {
  postMessage(msg: ToWorker): void;
  onmessage: ((e: { data: FromWorker }) => void) | null;
  onerror: ((e: unknown) => void) | null;
  terminate(): void;
}

interface Pending {
  resolve: (v: unknown) => void;
  reject: (e: Error) => void;
}

export class WorkerBackend implements SearchBackend {
  private nextId = 1;
  private pending = new Map<number, Pending>();
  private dead = false;
  private idleCb: (() => void) | null = null;
  private deadCb: (() => void) | null = null;
  private closed = false;

  constructor(private readonly worker: WorkerLike) {
    worker.onmessage = (e) => {
      const m = e.data;
      if (m && m.kind === `idle`) {
        this.idleCb?.();
        return;
      }
      if (!m || m.kind !== `result`) return;
      const p = this.pending.get(m.id);
      if (!p) return;
      this.pending.delete(m.id);
      if (m.ok) p.resolve(m.value);
      else p.reject(new Error(m.error));
    };
    worker.onerror = () => this.fail(new Error(`Le processus de recherche s est arrete.`));
  }

  private fail(err: Error): void {
    const wasDead = this.dead;
    this.dead = true;
    for (const p of this.pending.values()) p.reject(err);
    this.pending.clear();
    if (!wasDead && !this.closed) this.deadCb?.();
  }

  onDead(cb: () => void): void {
    this.deadCb = cb;
  }

  /** Verifie que le processus repond ; sinon il est considere comme arrete (par exemple si Obsidian refuse de l executer). */
  watch(timeoutMs: number): void {
    const timer = window.setTimeout(() => this.fail(new Error(`Le processus de recherche ne repond pas.`)), timeoutMs);
    this.ask<boolean>((id) => ({ kind: `ping`, id })).then(
      () => window.clearTimeout(timer),
      () => window.clearTimeout(timer),
    );
  }

  private send(msg: ToWorker): void {
    if (!this.dead) this.worker.postMessage(msg);
  }

  private ask<T>(make: (id: number) => ToWorker): Promise<T> {
    if (this.dead) return Promise.reject(new Error(`Le processus de recherche est arrete.`));
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
      this.worker.postMessage(make(id));
    });
  }

  get alive(): boolean {
    return !this.dead;
  }

  upsert(doc: DocRecord): void {
    this.send({ kind: `upsert`, doc });
  }
  remove(path: string): void {
    this.send({ kind: `remove`, path });
  }
  updateMeta(path: string, meta: DocMeta): void {
    this.send({ kind: `meta`, path, meta });
  }
  setBookmarks(paths: string[]): void {
    this.send({ kind: `bookmarks`, paths });
  }
  clear(): void {
    this.send({ kind: `clear` });
  }
  search(req: SearchRequest): Promise<SearchResponse> {
    return this.ask((id) => ({ kind: `search`, id, req }));
  }
  async matchingPaths(req: SearchRequest): Promise<Set<string>> {
    return new Set(await this.ask<string[]>((id) => ({ kind: `matching`, id, req })));
  }
  contentOf(path: string): Promise<string> {
    return this.ask((id) => ({ kind: `content`, id, path }));
  }
  async flush(): Promise<void> {
    await this.ask<boolean>((id) => ({ kind: `flush`, id }));
  }
  onIdle(cb: () => void): void {
    this.idleCb = cb;
  }
  dispose(): void {
    this.closed = true;
    this.fail(new Error(`Le processus de recherche a ete ferme.`));
    this.worker.terminate();
  }
}

/** Maquette de Worker pour les tests : relie directement un WorkerBackend a un WorkerCore, avec une livraison asynchrone. */
export function loopbackWorker(core?: (post: (m: FromWorker) => void) => WorkerCore): WorkerLike {
  const w: WorkerLike = {
    onmessage: null,
    onerror: null,
    postMessage(msg) {
      window.setTimeout(() => inner.handle(msg), 0);
    },
    terminate() {},
  };
  const post = (m: FromWorker) => window.setTimeout(() => w.onmessage?.({ data: m }), 0);
  const inner = core ? core(post) : new WorkerCore(post);
  return w;
}
