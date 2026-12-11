import type { SearchEngine } from "../core/engine";
import type { SavedSearch } from "../core/favorites";
import type { Condition, SortDir, SortKey, TextLevel } from "../core/types";

export type { SavedSearch };

export interface UiState {
  query: string;
  conditions: Condition[];
  sort: SortKey;
  sortDir?: SortDir;
  level: TextLevel;
}

/** Ce dont l interface a besoin ; Obsidian le fournit, les tests le simulent. */
export interface UiHost {
  engine: SearchEngine;
  defaultJoin: () => `OR` | `AND`;
  maxResults: () => number;
  /** Les 10 dernieres recherches (sans nom). */
  history: () => SavedSearch[];
  pushHistory: (entry: SavedSearch) => void;
  /** Favoris, lus dans le fichier .md choisi dans les reglages. */
  favorites: () => Promise<SavedSearch[]>;
  saveFavorite: (entry: SavedSearch) => Promise<void>;
  removeFavorite: (name: string) => Promise<void>;
  renameFavorite: (oldName: string, newName: string) => Promise<void>;
  open: (path: string, newTab: boolean) => void;
  openGraph: (path: string, depth: number, state: UiState) => void;
  exportBase: (content: string, name: string) => Promise<void>;
  /** Fenetre detachee (ecran secondaire) ; absent si l hote ne sait pas le faire. */
  detach?: (state: UiState) => void;
  close?: () => void;
  openAdvanced?: (state: UiState) => void;
}

export function emptyState(): UiState {
  return { query: ``, conditions: [], sort: `relevance`, level: `contains` };
}
