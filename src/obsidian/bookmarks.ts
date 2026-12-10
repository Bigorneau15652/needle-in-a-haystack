import type { App } from "obsidian";

interface BookmarkItem {
  type?: string;
  path?: string;
  items?: BookmarkItem[];
}

interface InternalApp {
  internalPlugins?: {
    getPluginById?: (id: string) => { instance?: { items?: BookmarkItem[] } } | undefined;
  };
}

/** Chemins des notes ajoutees aux Signets (plugin de base d Obsidian), groupes compris. */
export function bookmarkedPaths(app: App): Set<string> {
  const out = new Set<string>();
  try {
    const plugin = (app as unknown as InternalApp).internalPlugins?.getPluginById?.(`bookmarks`);
    const walk = (list: BookmarkItem[]) => {
      for (const it of list) {
        if (it.type === `file` && typeof it.path === `string`) out.add(it.path);
        if (Array.isArray(it.items)) walk(it.items);
      }
    };
    walk(plugin?.instance?.items ?? []);
  } catch {
    // interface interne d Obsidian : on reste silencieux si elle change
  }
  return out;
}
