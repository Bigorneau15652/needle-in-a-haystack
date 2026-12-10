import type { SearchEngine } from "../core/engine";
import type { Condition, SortKey } from "../core/types";

export interface SavedSearch {
  name: string;
  query: string;
  conditions: Condition[];
}

export interface UiState {
  query: string;
  conditions: Condition[];
  sort: SortKey;
}

/** Ce dont l interface a besoin ; Obsidian le fournit, les tests le simulent. */
export interface UiHost {
  engine: SearchEngine;
  defaultJoin: () => `OR` | `AND`;
  maxResults: () => number;
  saved: () => SavedSearch[];
  setSaved: (list: SavedSearch[]) => Promise<void>;
  open: (path: string, newTab: boolean) => void;
  openGraph: (path: string, depth: number, state: UiState) => void;
  exportBase: (content: string, name: string) => Promise<void>;
  /** Fenetre detachee (ecran secondaire) ; absent si l hote ne sait pas le faire. */
  detach?: (state: UiState) => void;
  close?: () => void;
  openAdvanced?: (state: UiState) => void;
}

export function emptyState(): UiState {
  return { query: ``, conditions: [], sort: `relevance` };
}
