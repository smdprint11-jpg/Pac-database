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
export const LOCAL_TOMBSTONES_STORAGE_KEY = 'pac_nu_local_tombstones_v1';
const SYNC_DB_NAME = 'pac_nu_sync_db';
const SYNC_DB_STORE = 'cache';
const DEFAULT_BASE64_WARN_THRESHOLD = 16 * 1024;
const LOCAL_TOMBSTONE_TTL_MS = 1000 * 60 * 60 * 24 * 30;
const MAX_LOCAL_TOMBSTONES_PER_COL = 300;

function isDataImageUri(value: string): boolean {
  return /^data:image\/[a-z0-9+.-]+;base64,/i.test(value.trim());
}

export function appendVersionQuery(rawUrl: string | undefined | null, version?: string | number | null): string {
  const url = String(rawUrl || '').trim();
  if (!url) return '';
  if (url.startsWith('data:') || url.startsWith('blob:') || url.startsWith('javascript:')) {
    return url;
  }
  const cleanVer = String(version || '').trim();
  if (!cleanVer || cleanVer === '0') return url;
  try {
    const isAbsolute = /^https?:\/\//i.test(url);
    const parsed = new URL(url, isAbsolute ? undefined : 'https://local.invalid');
    parsed.searchParams.set('v', cleanVer);
    return isAbsolute ? parsed.toString() : `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    const sep = url.includes('?') ? '&' : '?';
    return `${url}${sep}v=${encodeURIComponent(cleanVer)}`;
  }
}

export function resolveBrandingLogo(settings?: Record<string, any> | null): string {
  if (!settings || typeof settings !== 'object') return '';
  return String(
    settings.navLogoUrl ||
      settings.logoUrl ||
      settings.headerLogo ||
      settings.brandLogo ||
      settings.siteLogo ||
      settings.logo ||
      settings.navbarLogoUrl ||
      settings.brandLogoUrl ||
      ''
  ).trim();
}

export function renderBranding(
  settings?: Record<string, any> | null,
  version?: string | number | null
): { rawLogoUrl: string; logoUrl: string; faviconUrl: string } {
  const safeSettings = settings && typeof settings === 'object' ? settings : {};
  const cleanVer = String(version || '').trim();
  const rawLogo = resolveBrandingLogo(safeSettings);
  const logoUrl = rawLogo ? appendVersionQuery(rawLogo, cleanVer) : '';
  const rawFavicon = String(safeSettings.faviconUrl || '').trim() || rawLogo || '/icon web.png';
  const faviconUrl = rawFavicon ? appendVersionQuery(rawFavicon, cleanVer) : '';

  if (typeof document !== 'undefined') {
    const brandImgs = document.querySelectorAll<HTMLImageElement>('img[data-brand-logo="true"]');
    brandImgs.forEach((img) => {
      if (logoUrl) {
        if (img.getAttribute('src') !== logoUrl) {
          img.removeAttribute('data-fallback-applied');
          img.setAttribute('src', logoUrl);
        }
        if (cleanVer) {
          img.setAttribute('data-brand-version', cleanVer);
        }
      }
    });

    if (faviconUrl) {
      const iconRels = ['icon', 'shortcut icon', 'apple-touch-icon'];
      iconRels.forEach((rel) => {
        let link = document.head.querySelector<HTMLLinkElement>(`link[rel="${rel}"]`);
        if (!link) {
          link = document.createElement('link');
          link.rel = rel;
          document.head.appendChild(link);
        }
        if (link.getAttribute('href') !== faviconUrl) {
          link.setAttribute('href', faviconUrl);
        }
      });
    }

    const nextTitle = String(
      safeSettings.navbarBrandTitle || safeSettings.siteTitle || safeSettings.siteName || ''
    ).trim();
    if (nextTitle && document.title.indexOf(nextTitle) !== 0) {
      document.title = `${nextTitle} - Sistem Informasi dan Database Organisasi`;
    }
  }

  return { rawLogoUrl: rawLogo, logoUrl, faviconUrl };
}

export function readLocalTombstones(): Record<string, Record<string, number>> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(LOCAL_TOMBSTONES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Record<string, number>>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const now = Date.now();
    const cleaned: Record<string, Record<string, number>> = {};
    for (const [col, bucket] of Object.entries(parsed)) {
      if (!bucket || typeof bucket !== 'object' || Array.isArray(bucket)) continue;
      const entries = Object.entries(bucket)
        .filter(([id, ts]) => Boolean(id) && typeof ts === 'number' && now - ts <= LOCAL_TOMBSTONE_TTL_MS)
        .sort((a, b) => b[1] - a[1])
        .slice(0, MAX_LOCAL_TOMBSTONES_PER_COL);
      if (entries.length > 0) {
        cleaned[col] = Object.fromEntries(entries);
      }
    }
    return cleaned;
  } catch {
    return {};
  }
}

export function recordLocalTombstones(collection: string, ids: string[]): void {
  if (typeof window === 'undefined' || !collection || !Array.isArray(ids) || ids.length === 0) return;
  try {
    const current = readLocalTombstones();
    const now = Date.now();
    const bucket = { ...(current[collection] || {}) };
    for (const rawId of ids) {
      const cleanId = String(rawId || '').trim();
      if (cleanId) bucket[cleanId] = now;
    }
    current[collection] = bucket;
    window.localStorage.setItem(LOCAL_TOMBSTONES_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Ignore storage quota errors
  }
}

export function isLocallyTombstoned(collection: string, id?: string | null): boolean {
  const cleanId = String(id || '').trim();
  if (!collection || !cleanId) return false;
  const current = readLocalTombstones();
  return Boolean(current[collection]?.[cleanId]);
}

export function filterLocallyTombstoned<T>(collection: string, list: T): T {
  if (!Array.isArray(list) || !collection) return list;
  const current = readLocalTombstones();
  const bucket = current[collection];
  if (!bucket) return list;
  return list.filter((item: any) => {
    if (!item || typeof item !== 'object') return true;
    const id = String(item.id || '').trim();
    return !id || !Object.prototype.hasOwnProperty.call(bucket, id);
  }) as unknown as T;
}

export function clearLocalTombstones(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(LOCAL_TOMBSTONES_STORAGE_KEY);
  } catch {
    // Ignore errors
  }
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

export async function fetchStateIfChanged<TState = Record<string, unknown>>(params: {
  currentEtag?: string;
  headers?: Record<string, string>;
  forceNoStore?: boolean;
}): Promise<{
  notModified: boolean;
  version: string;
  etag: string;
  updatedAt: string;
  state: TState | null;
} | null> {
  const requestHeaders: Record<string, string> = {
    Accept: 'application/json',
    ...(params.headers || {}),
  };
  if (!params.forceNoStore && params.currentEtag) {
    requestHeaders['If-None-Match'] = params.currentEtag;
  }

  const res = await fetch('/api/state', {
    method: 'GET',
    credentials: 'include',
    cache: params.forceNoStore ? 'no-store' : 'no-cache',
    headers: requestHeaders,
  });

  if (res.status === 304) {
    return {
      notModified: true,
      version: String(res.headers.get('X-State-Version') || ''),
      etag: String(res.headers.get('ETag') || params.currentEtag || ''),
      updatedAt: String(res.headers.get('X-State-Updated-At') || ''),
      state: null,
    };
  }

  if (!res.ok) return null;
  const payload = await res.json().catch(() => null);
  const state = (payload?.collections || payload?.state || null) as TState | null;
  if (!state) return null;

  return {
    notModified: false,
    version: String(payload?.version || res.headers.get('X-State-Version') || ''),
    etag: String(res.headers.get('ETag') || ''),
    updatedAt: String(payload?.updatedAt || res.headers.get('X-State-Updated-At') || ''),
    state,
  };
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
