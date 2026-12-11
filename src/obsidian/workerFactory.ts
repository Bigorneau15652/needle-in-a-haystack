import { LocalBackend, WorkerBackend, type SearchBackend, type WorkerLike } from "../core/backend";

/** Code du processus de recherche, fabrique a la construction du plugin et embarque dans main.js. */
declare const __NEEDLE_WORKER__: string;

export interface Backend {
  backend: SearchBackend;
  /** Vrai si la recherche tourne dans un processus separe. */
  separate: boolean;
}

/** Cree le processus separe ; en cas d echec (ou si on ne veut pas de processus), la recherche reste sur le fil principal. */
export function createBackend(wantWorker: boolean): Backend {
  if (wantWorker && typeof Worker !== `undefined` && typeof Blob !== `undefined` && typeof URL !== `undefined` && typeof __NEEDLE_WORKER__ === `string` && __NEEDLE_WORKER__.length > 0) {
    try {
      const url = URL.createObjectURL(new Blob([__NEEDLE_WORKER__], { type: `text/javascript` }));
      const worker = new Worker(url);
      const like = worker as unknown as WorkerLike;
      const backend = new WorkerBackend({
        postMessage: (m) => like.postMessage(m),
        get onmessage() {
          return like.onmessage;
        },
        set onmessage(f) {
          like.onmessage = f;
        },
        get onerror() {
          return like.onerror;
        },
        set onerror(f) {
          like.onerror = f;
        },
        terminate: () => {
          worker.terminate();
          URL.revokeObjectURL(url);
        },
      });
      backend.watch(8000);
      return { backend, separate: true };
    } catch (e) {
      console.warn(`Needle : processus de recherche indisponible, la recherche reste sur le fil principal.`, e);
    }
  }
  return { backend: new LocalBackend(), separate: false };
}
