import type { SavedSearch } from "../core/favorites";
import type { IndexReport } from "../core/report";

export interface NeedleSettings {
  excludedFolders: string[];
  indexDocuments: boolean;
  indexDocumentsOnMobile: boolean;
  indexOtherFilesByName: boolean;
  maxFileSizeMB: number;
  maxResults: number;
  defaultJoin: `OR` | `AND`;
  language: `auto` | `fr` | `en`;
  history: SavedSearch[];
  favoritesFolder: string;
  openInWindow: boolean;
  /** Dernier rapport d indexation ayant reellement extrait du texte (le plus utile pour comprendre une premiere indexation lente). */
  lastIndexReport: IndexReport | null;
}

export const DEFAULT_SETTINGS: NeedleSettings = {
  excludedFolders: [`.trash`],
  indexDocuments: true,
  indexDocumentsOnMobile: false,
  indexOtherFilesByName: true,
  maxFileSizeMB: 50,
  maxResults: 100,
  defaultJoin: `OR`,
  language: `auto`,
  history: [],
  favoritesFolder: `Needle in a haystack`,
  openInWindow: true,
  lastIndexReport: null,
};
