import { AppData } from '../types/gear';

const DB_NAME = 'agear_workspace_db';
const DB_VERSION = 1;
const STORE_NAME = 'kv';
const WORKSPACE_KEY = 'workspace_v1';
export const STORAGE_KEY = 'agear_app_data_v1';
const LOCAL_META_KEY = 'agear_workspace_meta_v1';

export interface LocalWorkspaceMeta {
  savedAt: number;
  userModified: boolean;
}

interface StoredWorkspaceRecord {
  data: AppData;
  savedAt: number;
  userModified?: boolean;
}

export function getLocalWorkspaceMeta(): LocalWorkspaceMeta {
  try {
    const raw = localStorage.getItem(LOCAL_META_KEY);
    if (!raw) return { savedAt: 0, userModified: false };
    const parsed = JSON.parse(raw) as Partial<LocalWorkspaceMeta>;
    return {
      savedAt: typeof parsed.savedAt === 'number' && Number.isFinite(parsed.savedAt) ? parsed.savedAt : 0,
      userModified: parsed.userModified === true,
    };
  } catch {
    return { savedAt: 0, userModified: false };
  }
}

export function setLocalWorkspaceUserModified(userModified: boolean): void {
  try {
    const current = getLocalWorkspaceMeta();
    const next: LocalWorkspaceMeta = {
      savedAt: current.savedAt || Date.now(),
      userModified,
    };
    localStorage.setItem(LOCAL_META_KEY, JSON.stringify(next));
  } catch {
    // ignore storage errors
  }
}

function openWorkspaceDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Restores note imageUrl from shapes library when imageUrl was deduplicated for localStorage.
 */
export function rehydrateWorkspaceImages(data: AppData): AppData {
  const shapeMap = new Map<string, string>();
  (data.shapes || []).forEach((s) => {
    if (s.id && s.dataUrl) shapeMap.set(s.id, s.dataUrl);
  });
  if (shapeMap.size === 0) return data;

  const hydrateList = (items: AppData['basicItems']) =>
    items.map((it) => {
      if (!it.imageUrl && it.imageId && shapeMap.has(it.imageId)) {
        return { ...it, imageUrl: shapeMap.get(it.imageId) };
      }
      return it;
    });

  const hydrateGears = (gears: AppData['gears']) =>
    gears.map((g) => {
      let changed = false;
      let nextProductImageUrl = g.productImageUrl;
      if (!nextProductImageUrl && g.productImageId && shapeMap.has(g.productImageId)) {
        nextProductImageUrl = shapeMap.get(g.productImageId);
        changed = true;
      }
      let nextHeatImageUrl = g.heatImageUrl;
      if (!nextHeatImageUrl && g.heatImageId && shapeMap.has(g.heatImageId)) {
        nextHeatImageUrl = shapeMap.get(g.heatImageId);
        changed = true;
      }
      let nextHeat = g.heatEntries;
      if (Array.isArray(g.heatEntries) && g.heatEntries.length > 0) {
        let entriesChanged = false;
        const mapped = g.heatEntries.map((h) => {
          if (!h.imageUrl && h.imageId && shapeMap.has(h.imageId)) {
            entriesChanged = true;
            return { ...h, imageUrl: shapeMap.get(h.imageId) };
          }
          return h;
        });
        if (entriesChanged) {
          nextHeat = mapped;
          changed = true;
        }
      }
      return changed
        ? {
            ...g,
            productImageUrl: nextProductImageUrl,
            heatImageUrl: nextHeatImageUrl,
            heatEntries: nextHeat,
          }
        : g;
    });

  return {
    ...data,
    basicItems: hydrateList(data.basicItems || []),
    mfgItems: hydrateList(data.mfgItems || []),
    gears: hydrateGears(data.gears || []),
  };
}

/**
 * Strips duplicate imageUrl copies (already stored in shapes by imageId)
 * before writing to localStorage so the 5MB quota lasts twice as long.
 */
function buildCompactLocalStorageCopy(data: AppData): AppData {
  const shapeIds = new Set((data.shapes || []).map((s) => s.id));
  const stripDup = (items: AppData['basicItems']) =>
    items.map((it) => {
      if (it.imageId && shapeIds.has(it.imageId) && it.imageUrl) {
        return { ...it, imageUrl: '' };
      }
      return it;
    });

  const stripGearHeatDup = (gears: AppData['gears']) =>
    gears.map((g) => {
      let changed = false;
      let nextProductImageUrl = g.productImageUrl;
      if (g.productImageId && shapeIds.has(g.productImageId) && g.productImageUrl) {
        nextProductImageUrl = '';
        changed = true;
      }
      let nextHeatImageUrl = g.heatImageUrl;
      if (g.heatImageId && shapeIds.has(g.heatImageId) && g.heatImageUrl) {
        nextHeatImageUrl = '';
        changed = true;
      }
      let nextHeat = g.heatEntries;
      if (Array.isArray(g.heatEntries) && g.heatEntries.length > 0) {
        let entriesChanged = false;
        const mapped = g.heatEntries.map((h) => {
          if (h.imageId && shapeIds.has(h.imageId) && h.imageUrl) {
            entriesChanged = true;
            return { ...h, imageUrl: '' };
          }
          return h;
        });
        if (entriesChanged) {
          nextHeat = mapped;
          changed = true;
        }
      }
      return changed
        ? {
            ...g,
            productImageUrl: nextProductImageUrl,
            heatImageUrl: nextHeatImageUrl,
            heatEntries: nextHeat,
          }
        : g;
    });

  return {
    ...data,
    basicItems: stripDup(data.basicItems || []),
    mfgItems: stripDup(data.mfgItems || []),
    gears: stripGearHeatDup(data.gears || []),
  };
}

export async function saveWorkspaceLocal(
  data: AppData,
  options?: { userModified?: boolean }
): Promise<{ ok: boolean; savedToIdb: boolean; savedToLocalStorage: boolean; savedAt: number }> {
  const savedAt = Date.now();
  const prevMeta = getLocalWorkspaceMeta();
  const resolvedUserModified =
    options?.userModified !== undefined ? options.userModified : prevMeta.userModified;

  let savedToLocalStorage = false;
  try {
    const compact = buildCompactLocalStorageCopy(data);
    localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
    localStorage.setItem(
      LOCAL_META_KEY,
      JSON.stringify({ savedAt, userModified: resolvedUserModified } satisfies LocalWorkspaceMeta)
    );
    savedToLocalStorage = true;
  } catch {
    // localStorage 5MB quota exceeded — IndexedDB below will still persist full data reliably
    savedToLocalStorage = false;
    try {
      localStorage.setItem(
        LOCAL_META_KEY,
        JSON.stringify({ savedAt, userModified: resolvedUserModified } satisfies LocalWorkspaceMeta)
      );
    } catch {
      // ignore meta write error
    }
  }

  let savedToIdb = false;
  const db = await openWorkspaceDb();
  if (db) {
    savedToIdb = await new Promise<boolean>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        const store = tx.objectStore(STORE_NAME);
        const record: StoredWorkspaceRecord = {
          data,
          savedAt,
          userModified: resolvedUserModified,
        };
        store.put(record, WORKSPACE_KEY);
        tx.oncomplete = () => {
          db.close();
          resolve(true);
        };
        tx.onerror = () => {
          db.close();
          resolve(false);
        };
        tx.onabort = () => {
          db.close();
          resolve(false);
        };
      } catch {
        db.close();
        resolve(false);
      }
    });
  }

  return {
    ok: savedToIdb || savedToLocalStorage,
    savedToIdb,
    savedToLocalStorage,
    savedAt,
  };
}

export async function loadWorkspaceRecordFromIndexedDB(): Promise<{
  data: AppData;
  savedAt: number;
  userModified: boolean;
} | null> {
  const db = await openWorkspaceDb();
  if (!db) return null;

  return new Promise<{ data: AppData; savedAt: number; userModified: boolean } | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(WORKSPACE_KEY);
      req.onsuccess = () => {
        db.close();
        const rec = req.result as StoredWorkspaceRecord | AppData | undefined;
        if (!rec) {
          resolve(null);
          return;
        }
        const isWrapped = typeof rec === 'object' && 'data' in rec && Boolean(rec.data);
        const rawData = isWrapped ? (rec as StoredWorkspaceRecord).data : (rec as AppData);
        const savedAt =
          isWrapped && typeof (rec as StoredWorkspaceRecord).savedAt === 'number'
            ? (rec as StoredWorkspaceRecord).savedAt
            : 0;
        const userModified =
          isWrapped && (rec as StoredWorkspaceRecord).userModified === true;
        resolve({
          data: rehydrateWorkspaceImages(rawData),
          savedAt,
          userModified,
        });
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function loadWorkspaceFromIndexedDB(): Promise<AppData | null> {
  const rec = await loadWorkspaceRecordFromIndexedDB();
  return rec ? rec.data : null;
}

export async function clearWorkspaceLocal(): Promise<void> {
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(LOCAL_META_KEY);
  } catch {
    // ignore
  }
  const db = await openWorkspaceDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(WORKSPACE_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function saveStandaloneDraftToIdb<T>(key: string, value: T): Promise<boolean> {
  const db = await openWorkspaceDb();
  if (!db) return false;
  return new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(value, key);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
      tx.onabort = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

export async function loadStandaloneDraftFromIdb<T>(key: string): Promise<T | null> {
  const db = await openWorkspaceDb();
  if (!db) return null;
  return new Promise<T | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as T | undefined) ?? null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function deleteStandaloneDraftFromIdb(key: string): Promise<void> {
  const db = await openWorkspaceDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        resolve();
      };
    } catch {
      db.close();
      resolve();
    }
  });
}

