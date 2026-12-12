import type { SearchHub } from "../core/hub";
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

/** Resultat d un apercu : a liberer quand il n est plus affiche. */
export interface PreviewHandle {
  dispose: () => void;
}

/** Messages entre la recherche et la fenetre flottante du graphique. */
export interface GraphBus {
  /** Un fichier a ete choisi dans le graphique. */
  emitSelect: (path: string) => void;
  /** Un fichier a ete choisi dans la liste de recherche. */
  emitFocus: (path: string) => void;
  /** La fenetre flottante est refermee : le graphique revient sous le volet. */
  emitDock: () => void;
  subscribe: (handlers: { select?: (path: string) => void; focus?: (path: string) => void; dock?: () => void }) => () => void;
}

/** Ce dont l interface a besoin ; Obsidian le fournit, les tests le simulent. */
export interface UiHost {
  engine: SearchHub;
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
  /** Graphique dans sa propre fenetre ; absent si l hote ne sait pas le faire (mobile). */
  openGraphWindow?: (path: string, depth: number) => void;
  bus?: GraphBus;
  /** Echelle de la taille des points du graphique (1 = normale). */
  graphPointScale?: () => number;
  /**
   * Apercu du fichier dans l element donne (note rendue, PDF, image).
   * Renvoie null si ce type de fichier n a pas d apercu.
   */
  preview?: (el: HTMLElement, path: string) => Promise<PreviewHandle | null>;
  exportBase: (content: string, name: string) => Promise<void>;
  /** Fenetre detachee (ecran secondaire) ; absent si l hote ne sait pas le faire. */
  detach?: (state: UiState) => void;
  close?: () => void;
  openAdvanced?: (state: UiState) => void;
}

export function emptyState(): UiState {
  return { query: ``, conditions: [], sort: `relevance`, level: `contains` };
}
