// src/lib/cache.ts
// IndexedDB-based local cache for analysis results

import type { AnalysisResult, CachedEntry } from "./types";
import { CACHE_TTL_MS } from "./lexicon";

const DB_NAME = "trollguard_cache";
const DB_VERSION = 1;
const STORE_NAME = "analysis_cache";

let db: IDBDatabase | null = null;

async function openDB(): Promise<IDBDatabase> {
  if (db) return db;

  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const database = (event.target as IDBOpenDBRequest).result;
      if (!database.objectStoreNames.contains(STORE_NAME)) {
        const store = database.createObjectStore(STORE_NAME, { keyPath: "userId" });
        store.createIndex("username", "username", { unique: false });
        store.createIndex("expiresAt", "expiresAt", { unique: false });
      }
    };

    request.onsuccess = (event) => {
      db = (event.target as IDBOpenDBRequest).result;
      resolve(db);
    };

    request.onerror = () => {
      reject(request.error);
    };
  });
}

interface StoredEntry extends CachedEntry {
  userId: string;
  username: string;
}

export async function getCachedResult(
  userId: string
): Promise<AnalysisResult | null> {
  try {
    const database = await openDB();

    return new Promise((resolve) => {
      const tx = database.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const request = store.get(userId);

      request.onsuccess = () => {
        const entry = request.result as StoredEntry | undefined;
        if (!entry) {
          resolve(null);
          return;
        }

        // Check expiry
        if (Date.now() > entry.expiresAt) {
          // Expired — delete and return null
          deleteCache(userId).catch(console.warn);
          resolve(null);
          return;
        }

        resolve({ ...entry.result, cacheHit: true });
      };

      request.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function getCachedByUsername(
  username: string
): Promise<AnalysisResult | null> {
  try {
    const database = await openDB();

    return new Promise((resolve) => {
      const tx = database.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const index = store.index("username");
      const request = index.get(username.toLowerCase());

      request.onsuccess = () => {
        const entry = request.result as StoredEntry | undefined;
        if (!entry) {
          resolve(null);
          return;
        }

        if (Date.now() > entry.expiresAt) {
          deleteCache(entry.userId).catch(console.warn);
          resolve(null);
          return;
        }

        resolve({ ...entry.result, cacheHit: true });
      };

      request.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function setCachedResult(result: AnalysisResult): Promise<void> {
  try {
    const database = await openDB();

    const entry: StoredEntry = {
      userId: result.userId || result.username,
      username: result.username.toLowerCase(),
      result,
      expiresAt: Date.now() + CACHE_TTL_MS,
    };

    return new Promise((resolve, reject) => {
      const tx = database.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const request = store.put(entry);

      request.onsuccess = () => resolve();
      request.onerror = () => reject(request.error);
    });
  } catch (err) {
    console.warn("[TrollGuard] Cache write error:", err);
  }
}

export async function deleteCache(userId: string): Promise<void> {
  try {
    const database = await openDB();

    return new Promise((resolve) => {
      const tx = database.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      store.delete(userId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Silently ignore
  }
}

export async function clearExpiredCache(): Promise<number> {
  try {
    const database = await openDB();
    const now = Date.now();
    let deleted = 0;

    return new Promise((resolve) => {
      const tx = database.transaction(STORE_NAME, "readwrite");
      const store = tx.objectStore(STORE_NAME);
      const index = store.index("expiresAt");
      const range = IDBKeyRange.upperBound(now);
      const request = index.openCursor(range);

      request.onsuccess = (event) => {
        const cursor = (event.target as IDBRequest).result;
        if (cursor) {
          store.delete(cursor.primaryKey);
          deleted++;
          cursor.continue();
        }
      };

      tx.oncomplete = () => resolve(deleted);
      tx.onerror = () => resolve(0);
    });
  } catch {
    return 0;
  }
}

export async function getCacheStats(): Promise<{
  totalEntries: number;
  oldestEntry: number | null;
  newestEntry: number | null;
}> {
  try {
    const database = await openDB();

    return new Promise((resolve) => {
      const tx = database.transaction(STORE_NAME, "readonly");
      const store = tx.objectStore(STORE_NAME);
      const countRequest = store.count();

      countRequest.onsuccess = () => {
        const total = countRequest.result;
        if (total === 0) {
          resolve({ totalEntries: 0, oldestEntry: null, newestEntry: null });
          return;
        }

        // Get range of timestamps
        const allRequest = store.getAll();
        allRequest.onsuccess = () => {
          const entries = allRequest.result as StoredEntry[];
          const timestamps = entries.map((e) => e.result.analyzedAt);
          resolve({
            totalEntries: total,
            oldestEntry: Math.min(...timestamps),
            newestEntry: Math.max(...timestamps),
          });
        };
        allRequest.onerror = () =>
          resolve({ totalEntries: total, oldestEntry: null, newestEntry: null });
      };

      countRequest.onerror = () =>
        resolve({ totalEntries: 0, oldestEntry: null, newestEntry: null });
    });
  } catch {
    return { totalEntries: 0, oldestEntry: null, newestEntry: null };
  }
}
