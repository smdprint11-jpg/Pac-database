export interface VersionedCacheRecord<TState = Record<string, unknown>> {
  version: string;
  versionEtag: string;
  stateEtag: string;
  updatedAt: string;
  savedAt: number;
  state: TState;
}

export interface Base64AssetWarning {
  path: string;
  bytes: number;
  kb: number;
}

export interface VersionCheckResult {
  changed: boolean;
  notModified: boolean;
  version: string;
  etag: string;
  updatedAt: string;
}

export const SYNC_CACHE_STORAGE_KEY = 'pac_nu_sync_cache_v2';
const SYNC_DB_NAME = 'pac_nu_sync_db';
const SYNC_DB_STORE = 'cache';
const DEFAULT_BASE64_WARN_THRESHOLD = 16 * 1024;

function isDataImageUri(value: string): boolean {
  return /^data:image\/[a-z0-9+.-]+;base64,/i.test(value.trim());
}

export function stripBase64Assets<T>(
  input: T,
  options?: {
    threshold?: number;
    strip?: boolean;
    logWarnings?: boolean;
    warnAll?: boolean;
  }
): { cleanedState: T; warnings: Base64AssetWarning[] } {
  const threshold = options?.threshold ?? DEFAULT_BASE64_WARN_THRESHOLD;
  const shouldStrip = Boolean(options?.strip);
  const logWarnings = options?.logWarnings !== false;
  const warnings: Base64AssetWarning[] = [];

  const walk = (node: unknown, currentPath: string): unknown => {
    if (node === null || node === undefined) return node;

    if (typeof node === 'string') {
      if (isDataImageUri(node)) {
        const approxBytes = Math.floor((node.length * 3) / 4);
        if (approxBytes >= threshold || options?.warnAll) {
          warnings.push({
            path: currentPath || 'root',
            bytes: approxBytes,
            kb: Math.round(approxBytes / 1024),
          });
          return shouldStrip ? '' : node;
        }
      }
      return node;
    }

    if (Array.isArray(node)) {
      return node.map((item, idx) => walk(item, `${currentPath}[${idx}]`));
    }

    if (typeof node === 'object') {
      const out: Record<string, unknown> = {};
      for (const [key, val] of Object.entries(node as Record<string, unknown>)) {
        out[key] = walk(val, currentPath ? `${currentPath}.${key}` : key);
      }
      return out;
    }

    return node;
  };

  const cleanedState = walk(input, '') as T;

  if (logWarnings && warnings.length > 0 && typeof console !== 'undefined') {
    console.warn(
      `[syncClient] Ditemukan ${warnings.length} field logo/gambar masih memakai base64. Segera ganti dengan URL hasil /api/media/upload (Google Drive):`,
      warnings
    );
  }

  return { cleanedState, warnings };
}

let idbPromise: Promise<IDBDatabase | null> | null = null;

function openSyncDb(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (idbPromise) return idbPromise;

  idbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(SYNC_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(SYNC_DB_STORE)) {
          db.createObjectStore(SYNC_DB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return idbPromise;
}

export async function readVersionedSyncCache<TState = Record<string, unknown>>(
  key = SYNC_CACHE_STORAGE_KEY
): Promise<VersionedCacheRecord<TState> | null> {
  if (typeof window === 'undefined') return null;

  const db = await openSyncDb();
  if (db) {
    const idbRecord = await new Promise<VersionedCacheRecord<TState> | null>((resolve) => {
      try {
        const tx = db.transaction(SYNC_DB_STORE, 'readonly');
        const req = tx.objectStore(SYNC_DB_STORE).get(key);
        req.onsuccess = () => resolve((req.result as VersionedCacheRecord<TState>) || null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
    if (idbRecord && idbRecord.state) {
      return idbRecord;
    }
  }

  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as VersionedCacheRecord<TState>;
    return parsed && typeof parsed === 'object' && parsed.state ? parsed : null;
  } catch {
    return null;
  }
}

export async function writeVersionedSyncCache<TState = Record<string, unknown>>(
  record: VersionedCacheRecord<TState>,
  key = SYNC_CACHE_STORAGE_KEY
): Promise<void> {
  if (typeof window === 'undefined') return;

  const db = await openSyncDb();
  let storedInIdb = false;
  if (db) {
    storedInIdb = await new Promise<boolean>((resolve) => {
      try {
        const tx = db.transaction(SYNC_DB_STORE, 'readwrite');
        tx.objectStore(SYNC_DB_STORE).put(record, key);
        tx.oncomplete = () => resolve(true);
        tx.onerror = () => resolve(false);
      } catch {
        resolve(false);
      }
    });
  }

  if (storedInIdb) {
    try {
      window.localStorage.setItem(
        `${key}_meta`,
        JSON.stringify({
          version: record.version,
          versionEtag: record.versionEtag,
          stateEtag: record.stateEtag,
          updatedAt: record.updatedAt,
          savedAt: record.savedAt,
        })
      );
    } catch {
      // Ignore storage quota errors
    }
    return;
  }

  try {
    const serialized = JSON.stringify(record);
    if (serialized.length < 1_500_000) {
      window.localStorage.setItem(key, serialized);
    }
  } catch {
    // Ignore storage quota errors
  }
}

export async function clearVersionedSyncCache(key = SYNC_CACHE_STORAGE_KEY): Promise<void> {
  if (typeof window === 'undefined') return;
  const db = await openSyncDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(SYNC_DB_STORE, 'readwrite');
        tx.objectStore(SYNC_DB_STORE).delete(key);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  try {
    window.localStorage.removeItem(key);
    window.localStorage.removeItem(`${key}_meta`);
  } catch {
    // Ignore errors
  }
}

export async function fetchVersionWithEtag(params: {
  currentVersion: string;
  currentEtag: string;
  headers: Record<string, string>;
}): Promise<VersionCheckResult | null> {
  const endpoints = ['/api/version', '/api/state/version'];
  const requestHeaders: Record<string, string> = {
    Accept: 'application/json',
    ...params.headers,
  };
  if (params.currentEtag) {
    requestHeaders['If-None-Match'] = params.currentEtag;
  }

  for (const endpoint of endpoints) {
    try {
      const res = await fetch(endpoint, {
        method: 'GET',
        credentials: 'include',
        cache: 'no-store',
        headers: requestHeaders,
      });

      if (res.status === 304) {
        return {
          changed: false,
          notModified: true,
          version: params.currentVersion,
          etag: params.currentEtag,
          updatedAt: '',
        };
      }

      const contentType = String(res.headers.get('Content-Type') || '').toLowerCase();
      if (!res.ok || !contentType.includes('application/json')) {
        continue;
      }

      const data = await res.json().catch(() => null);
      if (!data) continue;

      const serverVersion = String(
        data.version || res.headers.get('X-State-Version') || ''
      ).trim();
      if (!serverVersion) continue;

      const serverEtag = String(res.headers.get('ETag') || `"v-${serverVersion}"`).trim();
      const serverUpdatedAt = String(
        data.updatedAt || res.headers.get('X-State-Updated-At') || ''
      ).trim();
      const changed =
        serverVersion !== params.currentVersion ||
        (Boolean(params.currentEtag) && Boolean(serverEtag) && serverEtag !== params.currentEtag);

      return {
        changed,
        notModified: false,
        version: serverVersion,
        etag: serverEtag,
        updatedAt: serverUpdatedAt,
      };
    } catch {
      continue;
    }
  }

  return null;
}

export function normalizeSpStatusFromServer(rawStatus: unknown, fallback = 'MENUNGGU_VERIFIKASI'): string {
  const clean = String(rawStatus || '').trim().toUpperCase();
  if (clean === 'VERIFIED' || clean === 'APPROVED' || clean === 'AKTIF') return 'AKTIF';
  if (clean === 'REJECTED' || clean === 'DITOLAK') return 'DITOLAK';
  if (clean === 'REVISION' || clean === 'PERLU_REVISI') return 'PERLU_REVISI';
  if (clean === 'PENDING' || clean === 'MENUNGGU_VERIFIKASI') return 'MENUNGGU_VERIFIKASI';
  return fallback;
}

export function mapSpStatusToVerifyAction(status: string): 'approve' | 'reject' | 'revision' | 'pending' {
  const clean = String(status || '').trim().toUpperCase();
  if (clean === 'AKTIF' || clean === 'VERIFIED' || clean === 'APPROVED') return 'approve';
  if (clean === 'DITOLAK' || clean === 'REJECTED') return 'reject';
  if (clean === 'PERLU_REVISI' || clean === 'REVISION') return 'revision';
  return 'pending';
}
