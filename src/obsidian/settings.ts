import type { SavedSearch } from "../core/favorites";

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
};
