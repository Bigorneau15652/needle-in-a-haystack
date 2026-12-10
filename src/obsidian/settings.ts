import type { SavedSearch } from "../ui/host";

export interface NeedleSettings {
  excludedFolders: string[];
  indexDocuments: boolean;
  indexDocumentsOnMobile: boolean;
  indexOtherFilesByName: boolean;
  maxFileSizeMB: number;
  maxResults: number;
  defaultJoin: `OR` | `AND`;
  language: `auto` | `fr` | `en`;
  savedSearches: SavedSearch[];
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
  savedSearches: [],
};
