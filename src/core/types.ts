export type PropValue = string | number | boolean | null | Array<string | number | boolean>;

export interface DocRecord {
  id: string;
  path: string;
  name: string;
  ext: string;
  folder: string;
  ctime: number;
  mtime: number;
  size: number;
  tags: string[];
  properties: Record<string, PropValue>;
  links: string[];
  headings: string[];
  bookmarked: boolean;
  content: string;
}

export type HitDoc = Omit<DocRecord, `content`>;

export type Field =
  | `name`
  | `tag`
  | `bookmark`
  | `folder`
  | `ext`
  | `created`
  | `modified`
  | `property`
  | `links`;

export type Op =
  | `contains`
  | `is`
  | `isExact`
  | `startsWith`
  | `isEmpty`
  | `isTrue`
  | `isFalse`
  | `gt`
  | `lt`
  | `before`
  | `after`
  | `between`
  | `lastDays`
  | `linksTo`
  | `linkedFrom`
  | `orphan`;

export type Mode = `AND` | `OR` | `NOT`;

export interface Condition {
  id: string;
  field: Field;
  op: Op;
  mode: Mode;
  /** Pastille desactivee : la ligne est ignoree mais reste affichee. */
  off?: boolean;
  /** Nom de la propriete, uniquement pour le champ property */
  key?: string;
  value?: string;
  value2?: string;
}

export interface MatchContext {
  backlinks: Map<string, Set<string>>;
  now: number;
}

export interface Snippet {
  text: string;
  ranges: Array<[number, number]>;
}

export interface Hit {
  doc: HitDoc;
  score: number;
  terms: string[];
  snippet: Snippet;
}

export type SortKey = `relevance` | `modified` | `created` | `name` | `size` | `ext`;
export type SortDir = `asc` | `desc`;
/** Niveau de comparaison du texte saisi : contient, mot entier sans casse, mot entier avec casse. */
export type TextLevel = `contains` | `is` | `isExact`;

export interface SearchRequest {
  query: string;
  conditions: Condition[];
  limit?: number;
  sort?: SortKey;
  sortDir?: SortDir;
  textLevel?: TextLevel;
}

export interface SearchResponse {
  hits: Hit[];
  total: number;
  elapsedMs: number;
}

export interface GraphNode {
  path: string;
  level: number;
  direction: `center` | `out` | `in` | `both`;
}

export interface GraphEdge {
  from: string;
  to: string;
}

export interface Neighborhood {
  nodes: GraphNode[];
  edges: GraphEdge[];
  /** Vrai si le voisinage a ete tronque pour garder un graphique lisible et rapide. */
  truncated?: boolean;
}
