import type { GraphBus } from "./host";

type Handlers = Parameters<GraphBus[`subscribe`]>[0];

/** Petit canal de messages entre la recherche et la fenetre flottante du graphique. */
export function createBus(): GraphBus {
  const subs = new Set<Handlers>();
  const each = (fn: (h: Handlers) => void) => {
    for (const h of [...subs]) fn(h);
  };
  return {
    emitSelect: (path) => each((h) => h.select?.(path)),
    emitFocus: (path) => each((h) => h.focus?.(path)),
    emitDock: () => each((h) => h.dock?.()),
    subscribe: (handlers) => {
      subs.add(handlers);
      return () => {
        subs.delete(handlers);
      };
    },
  };
}
