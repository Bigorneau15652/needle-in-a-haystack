export interface CacheEntry {
  path: string;
  mtime: number;
  size: number;
  text: string;
  headings: string[];
}

/**
 * Memorise le texte extrait des fichiers (surtout les PDF, Word et Excel, longs a lire)
 * dans la base IndexedDB locale d Obsidian. Rien ne quitte l ordinateur.
 */
export class TextCache {
  private db: IDBDatabase | null = null;

  constructor(private readonly name: string) {}

  async open(): Promise<void> {
    if (typeof indexedDB === `undefined`) return;
    this.db = await new Promise<IDBDatabase | null>((resolve) => {
      const req = indexedDB.open(this.name, 1);
      req.onupgradeneeded = () => {
        req.result.createObjectStore(`texts`, { keyPath: `path` });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });
  }

  close(): void {
    this.db?.close();
    this.db = null;
  }

  async loadAll(): Promise<Map<string, CacheEntry>> {
    const out = new Map<string, CacheEntry>();
    const db = this.db;
    if (!db) return out;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(`texts`, `readonly`);
      const req = tx.objectStore(`texts`).openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          const v = cursor.value as CacheEntry;
          out.set(v.path, v);
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
    return out;
  }

  put(entry: CacheEntry): void {
    const db = this.db;
    if (!db) return;
    try {
      db.transaction(`texts`, `readwrite`).objectStore(`texts`).put(entry);
    } catch {
      // le cache est une simple optimisation : une erreur n est pas bloquante
    }
  }

  delete(path: string): void {
    const db = this.db;
    if (!db) return;
    try {
      db.transaction(`texts`, `readwrite`).objectStore(`texts`).delete(path);
    } catch {
      // idem
    }
  }

  async clear(): Promise<void> {
    const db = this.db;
    if (!db) return;
    await new Promise<void>((resolve) => {
      const tx = db.transaction(`texts`, `readwrite`);
      tx.objectStore(`texts`).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    });
  }
}
