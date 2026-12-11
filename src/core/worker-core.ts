import { SearchEngine } from "./engine";
import type { FromWorker, ToWorker } from "./protocol";

type Mutation = Extract<ToWorker, { kind: `upsert` | `remove` | `meta` | `bookmarks` | `clear` }>;

/** Temps maximal passe a appliquer des modifications avant de rendre la main aux recherches. */
const SLICE_MS = 12;

/** Avant de repondre a une recherche, on applique les modifications deja recues dans la limite de ce temps : le resultat est a jour tant que la file est courte. */
const FRESH_MS = 30;

function defaultYield(): (cb: () => void) => void {
  if (typeof MessageChannel !== `undefined`) {
    const ch = new MessageChannel();
    let next: (() => void) | null = null;
    ch.port1.onmessage = () => {
      const cb = next;
      next = null;
      if (cb) cb();
    };
    return (cb) => {
      next = cb;
      ch.port2.postMessage(0);
    };
  }
  return (cb) => void self.setTimeout(cb, 0);
}

/**
 * Le moteur de recherche complet (index et texte des fichiers), tel qu il tourne dans le processus separe.
 * Les modifications sont mises en file et appliquees par petites tranches : une recherche recue entre deux tranches
 * est traitee aussitot, sans attendre la fin de l indexation.
 */
export class WorkerCore {
  readonly engine = new SearchEngine();
  private queue: Mutation[] = [];
  private head = 0;
  private scheduled = false;
  private dirty = false;
  private flushWaiters: number[] = [];

  constructor(
    private readonly post: (msg: FromWorker) => void,
    private readonly yieldNow: (cb: () => void) => void = defaultYield(),
    private readonly now: () => number = () => performance.now(),
  ) {}

  /** Nombre de modifications encore en attente. */
  get pending(): number {
    return this.queue.length - this.head;
  }

  handle(msg: ToWorker): void {
    switch (msg.kind) {
      case `upsert`:
      case `remove`:
      case `meta`:
      case `bookmarks`:
      case `clear`:
        this.queue.push(msg);
        this.schedule();
        return;
      case `flush`:
        if (this.pending === 0) this.reply(msg.id, () => true);
        else this.flushWaiters.push(msg.id);
        return;
      case `ping`:
        this.reply(msg.id, () => true);
        return;
      case `search`:
        this.applyFor(FRESH_MS);
        this.reply(msg.id, () => this.engine.search(msg.req));
        return;
      case `matching`:
        this.applyFor(FRESH_MS);
        this.reply(msg.id, () => [...this.engine.matchingPaths(msg.req)]);
        return;
      case `content`:
        this.applyFor(FRESH_MS);
        this.reply(msg.id, () => this.engine.contentOf(msg.path));
        return;
    }
  }

  private reply(id: number, work: () => unknown): void {
    try {
      this.post({ kind: `result`, id, ok: true, value: work() });
    } catch (e) {
      this.post({ kind: `result`, id, ok: false, error: e instanceof Error ? e.message : String(e) });
    }
  }

  private schedule(): void {
    if (this.scheduled) return;
    this.scheduled = true;
    this.yieldNow(() => this.drain());
  }

  private drain(): void {
    this.scheduled = false;
    this.applyFor(SLICE_MS);
    if (this.head < this.queue.length) this.schedule();
  }

  /** Applique des modifications en attente pendant au plus `budget` millisecondes (au moins une, s il y en a). */
  private applyFor(budget: number): void {
    const start = this.now();
    while (this.head < this.queue.length) {
      this.apply(this.queue[this.head]);
      this.head++;
      if (this.now() - start >= budget) break;
    }
    if (this.head >= this.queue.length) {
      this.queue = [];
      this.head = 0;
      for (const id of this.flushWaiters.splice(0)) this.reply(id, () => true);
      if (this.dirty) {
        this.dirty = false;
        this.post({ kind: `idle` });
      }
    }
  }

  private apply(m: Mutation): void {
    this.dirty = true;
    try {
      switch (m.kind) {
        case `upsert`:
          this.engine.upsert(m.doc);
          break;
        case `remove`:
          this.engine.remove(m.path);
          break;
        case `meta`:
          this.engine.updateMeta(m.path, m.meta);
          break;
        case `bookmarks`:
          this.engine.setBookmarks(m.paths);
          break;
        case `clear`:
          this.engine.clear();
          break;
      }
    } catch {
      // un document qui pose probleme ne doit pas arreter les suivants
    }
  }
}
