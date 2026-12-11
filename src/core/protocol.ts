import type { DocRecord, SearchRequest } from "./types";

/** Les quatre champs qui peuvent changer sans que le texte du fichier change. */
export type DocMeta = Pick<DocRecord, `tags` | `properties` | `links` | `headings`>;

/** Messages envoyes au processus de recherche. */
export type ToWorker =
  | { kind: `upsert`; doc: DocRecord }
  | { kind: `remove`; path: string }
  | { kind: `meta`; path: string; meta: DocMeta }
  | { kind: `bookmarks`; paths: string[] }
  | { kind: `clear` }
  | { kind: `search`; id: number; req: SearchRequest }
  | { kind: `matching`; id: number; req: SearchRequest }
  | { kind: `content`; id: number; path: string }
  | { kind: `ping`; id: number }
  /** Repond quand toutes les modifications deja recues sont appliquees. */
  | { kind: `flush`; id: number };

/** Reponse a un message qui porte un numero. */
export type FromWorker =
  | { kind: `result`; id: number; ok: true; value: unknown }
  | { kind: `result`; id: number; ok: false; error: string }
  /** Toutes les modifications recues ont ete appliquees : les resultats affiches peuvent etre rafraichis. */
  | { kind: `idle` };
