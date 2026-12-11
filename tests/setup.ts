// Les tests tournent dans Node : on fournit window et self comme le font Obsidian et le processus de recherche.
const g = globalThis as unknown as Record<string, unknown>;
if (g.window === undefined) g.window = globalThis;
if (g.self === undefined) g.self = globalThis;
