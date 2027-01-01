import React, { createContext, useContext, useState, useEffect, useRef, useCallback, ReactNode } from 'react';
import {
  WebsiteSettings,
  HeroSlide,
  UnitOrganization,
  Officer,
  Member,
  Supervisor,
  Alumni,
  SpDocument,
  Activity,
  UserAccount,
  ActivityLog,
  SystemNotification,
  CompletenessWeights,
  SpStatus,
  SyncStatus,
} from '../types';
import {
  INITIAL_SETTINGS,
  INITIAL_SLIDES,
  INITIAL_UNITS,
  INITIAL_OFFICERS,
  INITIAL_SUPERVISORS,
  INITIAL_ALUMNI,
  INITIAL_MEMBERS,
  INITIAL_SP_DOCUMENTS,
  INITIAL_ACTIVITIES,
  INITIAL_USERS,
  INITIAL_LOGS,
  INITIAL_NOTIFICATIONS,
} from '../data/initialData';
import {
  DEFAULT_WEIGHTS,
  calculateProportionalCompletenessScore,
  getCompletenessGrade,
  validateNia,
} from '../utils/scoring';
import {
  LOCAL_FALLBACK_IMAGES,
  canAccessTab,
  canUserCreate,
  canUserDelete,
  canUserEdit,
  getOfficerFallbackAvatar,
  getRecordUnitKey,
  getUserScopeId,
  inferOfficerOrganization,
  isAdminRole,
  isBranchRole,
  isPlaceholderAvatarUrl,
  isSuperAdmin,
  isUserReadOnly,
  matchesUnitScope,
  normalizeDriveImageUrl,
  normalizeUnitType,
  resolveImageUrl,
  resolveMemberPhotoUrl,
  resolveOfficerPhotoUrl,
  sortByDisplayOrder,
} from '../utils/rbac';
import {
  clearLocalTombstones,
  clearVersionedSyncCache,
  fetchVersionWithEtag,
  filterLocallyTombstoned,
  mapSpStatusToVerifyAction,
  normalizeSpStatusFromServer,
  readVersionedSyncCache,
  recordLocalTombstones,
  renderBranding,
  resolveBrandingLogo,
  stripBase64Assets,
  writeVersionedSyncCache,
} from '../lib/syncClient';

export interface DisplayOrderSavePayload {
  sectionOrder?: string[];
  navMenuLabels?: WebsiteSettings['navMenuLabels'];
  sectionTitles?: WebsiteSettings['sectionTitles'];
  landingLayout?: WebsiteSettings['landingLayout'];
  officers?: Array<{
    id: string;
    displayOrder: number;
    fullName: string;
    position: string;
    nia?: string;
  }>;
  units?: Array<{
    id: string;
    displayOrder: number;
    name: string;
    villageOrSchool: string;
    activeStatus: UnitOrganization['activeStatus'];
  }>;
}

export interface ToastMessage {
  id: string;
  message: string;
  type: 'success' | 'error' | 'warning' | 'info';
}

interface AppContextType {
  // State
  settings: WebsiteSettings;
  slides: HeroSlide[];
  units: UnitOrganization[];
  officers: Officer[];
  members: Member[];
  supervisors: Supervisor[];
  alumni: Alumni[];
  spDocuments: SpDocument[];
  activities: Activity[];
  users: UserAccount[];
  logs: ActivityLog[];
  notifications: SystemNotification[];
  weights: CompletenessWeights;
  currentUser: UserAccount | null;
  isAuthChecking: boolean;
  authCheckStatus: 'checking' | 'authenticated' | 'unauthenticated' | 'transient_error';
  retryAuthCheck: () => Promise<void>;
  setActiveViewMode: (mode: 'landing' | 'dashboard') => void;
  toasts: ToastMessage[];
  stateVersion: string;
  syncStatus: SyncStatus;
  lastSyncedAt: string | null;
  forceSyncFromServer: () => Promise<void>;
  checkServerVersion: () => Promise<void>;
  saveCollectionPatch: (key: string, data: unknown) => Promise<{ ok: boolean; version?: string; error?: string }>;
  verifyItem: (
    type: string,
    id: string,
    status: string,
    note?: string
  ) => Promise<{ ok: boolean; version?: string; item?: any; notification?: any; error?: string }>;

  // Auth
  login: (username: string, password?: string, onError?: (message: string) => void) => Promise<boolean>;
  loginWithGoogle: () => Promise<boolean>;
  quickLogin: (userId: string) => Promise<void>;
  logout: () => void;
  updateOwnAccount: (payload: {
    currentPassword: string;
    newUsername?: string;
    newFullName?: string;
    newEmail?: string;
    newPassword?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  impersonatedBy: string | null;
  fetchWithAuth: (url: string, init?: RequestInit) => Promise<Response>;

  // Settings & CMS
  updateSettings: (newSettings: Partial<WebsiteSettings>) => void;
  saveDisplayOrderConfig: (
    payload: DisplayOrderSavePayload
  ) => Promise<{ ok: boolean; error?: string; updatedAt?: string; updatedBy?: string }>;
  addSlide: (slide: Omit<HeroSlide, 'id'>) => void;
  updateSlide: (id: string, slide: Partial<HeroSlide>) => void;
  deleteSlide: (id: string) => void;

  // Units (Ranting & PK)
  addUnit: (unit: Omit<UnitOrganization, 'id' | 'completenessScore' | 'completenessGrade' | 'lastUpdated'>) => void;
  updateUnit: (id: string, unit: Partial<UnitOrganization>) => void;
  deleteUnit: (id: string) => void;
  recalculateAllUnitScores: () => void;

  // Officers
  addOfficer: (officer: Omit<Officer, 'id'>) => void;
  updateOfficer: (id: string, officer: Partial<Officer>) => void;
  deleteOfficer: (id: string) => void;

  // Members
  addMember: (member: Omit<Member, 'id' | 'createdAt'>) => { success: boolean; error?: string };
  bulkAddMembers: (members: Omit<Member, 'id' | 'createdAt'>[]) => { addedCount: number; errors: string[] };
  updateMember: (id: string, member: Partial<Member>) => void;
  deleteMember: (id: string) => void;

  // SP Documents
  addSpDocument: (doc: Omit<SpDocument, 'id' | 'submittedAt'>) => void;
  verifySpDocument: (
    id: string,
    status: SpStatus,
    notes?: string
  ) => Promise<{ ok: boolean; error?: string }>;
  deleteSpDocument: (id: string) => void;

  // Activities
  addActivity: (act: Omit<Activity, 'id' | 'createdAt'>) => void;
  updateActivity: (id: string, act: Partial<Activity>) => void;
  deleteActivity: (id: string) => void;
  moderateActivity: (id: string, status: Activity['publicationStatus'], notes?: string) => void;

  // Supervisors & Alumni
  addSupervisor: (sup: Omit<Supervisor, 'id'>) => void;
  updateSupervisor: (id: string, sup: Partial<Supervisor>) => void;
  deleteSupervisor: (id: string) => void;
  addAlumni: (alm: Omit<Alumni, 'id'>) => void;
  updateAlumni: (id: string, alm: Partial<Alumni>) => void;
  deleteAlumni: (id: string) => void;

  // Users
  addUser: (user: Omit<UserAccount, 'id' | 'createdAt'>) => void;
  updateUser: (
    id: string,
    user: Partial<UserAccount>
  ) => Promise<{ ok: boolean; error?: string; message?: string; user?: UserAccount }>;
  updateUserAccess: (
    userId: string,
    accessPatch: {
      allowedTabs?: string[];
      restrictedTabs?: string[];
      permissions?: UserAccount['permissions'];
      accessNotes?: string;
      scopeId?: string;
      targetUnitId?: string;
      targetUnitName?: string;
      targetUnitType?: UserAccount['targetUnitType'];
    }
  ) => boolean;
  deleteUser: (id: string) => void;
  changeUserPassword: (userId: string, newPassword: string) => void;

  // Weights
  updateWeights: (weights: CompletenessWeights) => void;

  // Notifications
  addNotification: (notif: Omit<SystemNotification, 'id' | 'timestamp' | 'isRead'>) => void;
  markNotificationAsRead: (id: string) => void;
  markAllNotificationsAsRead: () => void;
  deleteNotification: (id: string) => void;
  clearAllNotifications: () => void;

  // Utils & Database
  showToast: (message: string, type?: ToastMessage['type']) => void;
  dismissToast: (id: string) => void;
  logActivity: (action: string, target: string, details?: string) => void;
  resetDatabase: () => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

const SYNC_CHANNEL_NAME = 'pelajar_nu_dukun_kv_d1_sync';
const syncChannel =
  typeof window !== 'undefined' && 'BroadcastChannel' in window
    ? new BroadcastChannel(SYNC_CHANNEL_NAME)
    : null;

// In-memory server session token (never stored in localStorage or shared KV)
let activeServerSessionToken: string | null = null;
let activeServerStateVersion = '';
let hasActiveFirebaseSession = false;

const PUBLIC_CACHE_KEY = 'pac_nu_public_cache_v1';
const SESSION_HINT_KEY = 'pac_nu_has_session';
const PUBLIC_CACHE_TTL_MS = 1000 * 60 * 60 * 24; // 24h stale-while-revalidate

interface PublicStateCache {
  savedAt: number;
  settings?: WebsiteSettings;
  slides?: HeroSlide[];
  units?: UnitOrganization[];
  officers?: Officer[];
  supervisors?: Supervisor[];
  alumni?: Alumni[];
  activities?: Activity[];
  weights?: CompletenessWeights;
}

function readPublicCache(): PublicStateCache | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PUBLIC_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as PublicStateCache;
    if (!parsed || typeof parsed !== 'object' || !parsed.savedAt) return null;
    if (Date.now() - parsed.savedAt > PUBLIC_CACHE_TTL_MS) return null;
    return parsed;
  } catch {
    return null;
  }
}

function clearPublicCache(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(PUBLIC_CACHE_KEY);
  } catch {
    // Ignore storage errors
  }
}

function removeIdFromPublicCache(collection: string, id: string): void {
  if (typeof window === 'undefined' || !collection || !id) return;
  try {
    const raw = window.localStorage.getItem(PUBLIC_CACHE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, any>;
    if (!parsed || typeof parsed !== 'object') return;
    if (Array.isArray(parsed[collection])) {
      parsed[collection] = parsed[collection].filter((item: any) => String(item?.id || '') !== String(id));
      parsed.savedAt = Date.now();
      window.localStorage.setItem(PUBLIC_CACHE_KEY, JSON.stringify(parsed));
    }
  } catch {
    // Ignore storage errors
  }
}

function writePublicCache(cols: Record<string, any>): void {
  if (typeof window === 'undefined') return;
  try {
    const existing = readPublicCache() || { savedAt: Date.now() };
    const next: PublicStateCache = {
      savedAt: Date.now(),
      settings: cols.settings !== undefined ? cols.settings : existing.settings,
      slides: Array.isArray(cols.slides) ? cols.slides : existing.slides,
      units: Array.isArray(cols.units) ? cols.units : existing.units,
      officers: Array.isArray(cols.officers) ? cols.officers : existing.officers,
      supervisors: Array.isArray(cols.supervisors) ? cols.supervisors : existing.supervisors,
      alumni: Array.isArray(cols.alumni) ? cols.alumni : existing.alumni,
      activities: Array.isArray(cols.activities)
        ? cols.activities.filter(
            (a: any) => !a?.publicationStatus || a.publicationStatus === 'PUBLISHED'
          )
        : existing.activities,
      weights: cols.weights !== undefined ? cols.weights : existing.weights,
    };
    const serialized = JSON.stringify(next);
    // Keep cache compact (< 1.5 MB) to avoid slowing down localStorage reads
    if (serialized.length < 1_500_000) {
      window.localStorage.setItem(PUBLIC_CACHE_KEY, serialized);
    }
  } catch {
    // Ignore storage quota or serialization errors
  }
}

function setSessionHint(active: boolean): void {
  if (typeof window === 'undefined') return;
  try {
    if (active) {
      window.localStorage.setItem(SESSION_HINT_KEY, '1');
    } else {
      window.localStorage.removeItem(SESSION_HINT_KEY);
    }
  } catch {
    // Ignore storage errors
  }
}

function shouldCheckServerSession(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (window.localStorage.getItem(SESSION_HINT_KEY) === '1') return true;
    const h = window.location.hash || '';
    const p = (window.location.pathname || '/').replace(/\/+$/, '') || '/';
    if (
      h === '#dashboard' ||
      h.startsWith('#dashboard/') ||
      h === '#admin' ||
      h === '#settings' ||
      p === '/dashboard' ||
      p.startsWith('/dashboard/')
    ) {
      return true;
    }
  } catch {
    return true;
  }
  return false;
}

function isCurrentLocationDashboard(): boolean {
  if (typeof window === 'undefined') return false;
  const h = window.location.hash || '';
  const p = (window.location.pathname || '/').replace(/\/+$/, '') || '/';
  return (
    h === '#dashboard' ||
    h.startsWith('#dashboard/') ||
    h === '#admin' ||
    h === '#settings' ||
    p === '/dashboard' ||
    p.startsWith('/dashboard/')
  );
}

let firebaseModulePromise: Promise<typeof import('../lib/firebase')> | null = null;
function loadFirebaseClient() {
  if (!firebaseModulePromise) {
    firebaseModulePromise = import('../lib/firebase');
  }
  return firebaseModulePromise;
}

function getAuthHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
    ...extra,
  };
  if (activeServerSessionToken) {
    headers['Authorization'] = `Bearer ${activeServerSessionToken}`;
  }
  return headers;
}

const PUBLIC_SYNC_KEYS = new Set([
  'settings',
  'slides',
  'units',
  'officers',
  'supervisors',
  'alumni',
  'activities',
  'weights',
]);

const persistTimers = new Map<string, number>();
const pendingPersists = new Map<string, unknown>();
let persistQueue: Promise<void> = Promise.resolve();
let onPersistErrorHandler: ((key: string, message: string, status?: number) => void) | null = null;
let onPersistStartHandler: (() => void) | null = null;
let onPersistSuccessHandler: ((key: string, version?: string) => void) | null = null;

function enqueuePersistTask(task: () => Promise<void>): Promise<void> {
  const next = persistQueue.then(task, task);
  persistQueue = next.catch(() => {});
  return next;
}

async function sendCollectionPatchPayload(
  payloadMap: Record<string, unknown>,
  keepalive = false
): Promise<void> {
  const keys = Object.keys(payloadMap);
  if (keys.length === 0) return;
  const primaryKey = keys[0];

  onPersistStartHandler?.();
  try {
    let token = activeServerSessionToken;
    if (!token && hasActiveFirebaseSession) {
      const fb = await loadFirebaseClient();
      token = await fb.getValidAuthToken();
    }
    const sanitizedPayload: Record<string, unknown> = {};
    const publicUpdates: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(payloadMap)) {
      const scan = stripBase64Assets(val, { strip: false, logWarnings: true });
      sanitizedPayload[key] = scan.cleanedState;
      if (PUBLIC_SYNC_KEYS.has(key)) {
        publicUpdates[key] = scan.cleanedState;
      }
    }
    const runPatch = async (expectedVer: string) => {
      const patchHeaders: Record<string, string> = {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
      };
      if (token) {
        patchHeaders['Authorization'] = `Bearer ${token}`;
      }
      if (expectedVer) {
        patchHeaders['If-Match'] = `W/"ver-${expectedVer}"`;
      }
      const body = JSON.stringify({
        ...sanitizedPayload,
        ...(expectedVer ? { expectedVersion: expectedVer } : {}),
      });
      const useKeepalive = keepalive && body.length < 60_000;
      return fetch('/api/state', {
        method: 'PATCH',
        credentials: 'include',
        headers: patchHeaders,
        body,
        keepalive: useKeepalive,
      });
    };

    let res = await runPatch(activeServerStateVersion);
    // Jika terjadi 409 karena perangkat lain baru saja memperbarui versi server,
    // ambil versi terbaru lalu coba PATCH ulang sekali (server menggabungkan per-ID).
    if (res.status === 409) {
      const conflictBody = await res.clone().json().catch(() => ({}));
      const serverVer = String(
        conflictBody?.serverVersion || ''
      ).trim();
      if (serverVer && serverVer !== activeServerStateVersion) {
        activeServerStateVersion = serverVer;
        res = await runPatch(serverVer);
      } else {
        const verRes = await fetch('/api/version', {
          credentials: 'include',
          cache: 'no-store',
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        }).catch(() => null);
        if (verRes?.ok) {
          const verJson = await verRes.json().catch(() => ({}));
          const latestVer = String(verJson?.version || '').trim();
          if (latestVer) {
            activeServerStateVersion = latestVer;
            res = await runPatch(latestVer);
          }
        }
      }
    }

    if (!res.ok) {
      const errBody = await res.json().catch(() => ({}));
      const msg =
        errBody?.error ||
        (res.status === 401
          ? 'Sesi berakhir. Silakan login kembali agar perubahan tersimpan.'
          : res.status === 409
          ? 'Konflik versi data: data di server lebih baru. Memuat ulang versi terbaru.'
          : res.status === 413
          ? 'Media terlalu besar untuk database. Unggah file ke Google Drive.'
          : `Gagal menyinkronkan data (${keys.join(', ')}, HTTP ${res.status}).`);
      onPersistErrorHandler?.(primaryKey, msg, res.status);
      return;
    }
    const okBody = await res.json().catch(() => ({}));
    const nextVersion = String(
      okBody?.version || res.headers.get('X-State-Version') || ''
    ).trim();
    if (nextVersion) {
      activeServerStateVersion = nextVersion;
    }
    if (Object.keys(publicUpdates).length > 0) {
      writePublicCache(publicUpdates);
    }
    try {
      for (const [k, v] of Object.entries(sanitizedPayload)) {
        syncChannel?.postMessage({ type: 'COLLECTION_UPDATE', key: k, data: v });
      }
    } catch {
      // Ignore BroadcastChannel errors
    }
    onPersistSuccessHandler?.(primaryKey, nextVersion || undefined);
  } catch {
    onPersistErrorHandler?.(
      primaryKey,
      `Koneksi terputus saat menyinkronkan ${keys.join(', ')}. Periksa jaringan lalu coba simpan ulang.`
    );
  }
}

function sendCollectionPersist(
  key: string,
  data: unknown,
  keepalive = false
): Promise<void> {
  return enqueuePersistTask(() => sendCollectionPatchPayload({ [key]: data }, keepalive));
}

function flushPendingPersists(keepalive = true): void {
  for (const [key, timerId] of persistTimers.entries()) {
    window.clearTimeout(timerId);
    persistTimers.delete(key);
  }
  if (pendingPersists.size === 0) return;
  const payloadMap: Record<string, unknown> = {};
  for (const [key, data] of pendingPersists.entries()) {
    payloadMap[key] = data;
  }
  pendingPersists.clear();
  void enqueuePersistTask(() => sendCollectionPatchPayload(payloadMap, keepalive));
}

function persistToApiBackend<T>(key: string, data: T, shouldSyncRemote = true): void {
  if (!shouldSyncRemote) return;
  if (key === 'currentUser') return;

  // Coalesce rapid back-to-back updates across collections into a serialized batch
  pendingPersists.set(key, data);
  const existingTimer = persistTimers.get(key);
  if (existingTimer !== undefined) {
    window.clearTimeout(existingTimer);
  }

  const timerId = window.setTimeout(() => {
    persistTimers.delete(key);
    const latest = pendingPersists.get(key);
    pendingPersists.delete(key);
    if (latest !== undefined) {
      void sendCollectionPersist(key, latest, false);
    }
  }, 150);

  persistTimers.set(key, timerId);
}

function normalizeUnit(u: UnitOrganization): UnitOrganization {
  const initialMatch = INITIAL_UNITS.find((init) => init.id === u.id);
  const type = normalizeUnitType({
    type: u.type || initialMatch?.type,
    id: u.id,
    name: u.name || initialMatch?.name,
    villageOrSchool: u.villageOrSchool || initialMatch?.villageOrSchool,
  });
  const rawLogo =
    u.logo ||
    (u as any).logoUrl ||
    (u as any).foto_url ||
    (u as any).foto ||
    (u as any).photoUrl ||
    (u as any).drivePhotoUrl ||
    (u as any).image ||
    (u as any).avatar ||
    '';
  const normalizedLogo = normalizeDriveImageUrl(rawLogo);
  return {
    ...u,
    type,
    logo: normalizedLogo || undefined,
    name: u.name || initialMatch?.name || '',
    villageOrSchool: u.villageOrSchool || initialMatch?.villageOrSchool || '',
    leaderIpnu: u.leaderIpnu ?? '',
    leaderIppnu: u.leaderIppnu ?? '',
    activeStatus: u.activeStatus || initialMatch?.activeStatus || 'AKTIF',
    completenessScore: typeof u.completenessScore === 'number' ? u.completenessScore : 0,
    completenessGrade: u.completenessGrade || 'Belum Terdata',
    spIpnuStatus: u.spIpnuStatus || 'BELUM_TERSEDIA',
    spIppnuStatus: u.spIppnuStatus || 'BELUM_TERSEDIA',
    membersCount: typeof u.membersCount === 'number' ? u.membersCount : 0,
    officersCount: typeof u.officersCount === 'number' ? u.officersCount : 0,
    activitiesCount: typeof u.activitiesCount === 'number' ? u.activitiesCount : 0,
    lastUpdated: u.lastUpdated || new Date().toISOString().split('T')[0],
  };
}

function normalizeOfficer(o: Officer): Officer {
  const initialMatch = INITIAL_OFFICERS.find((init) => init.id === o.id);
  const normalizedOrg: Officer['organization'] = inferOfficerOrganization({
    organization: o.organization || initialMatch?.organization,
    position: o.position || initialMatch?.position,
    gender: o.gender || initialMatch?.gender,
  });
  const resolvedCandidate = resolveOfficerPhotoUrl(o, '');
  const photo = !isPlaceholderAvatarUrl(resolvedCandidate) ? resolvedCandidate : '';
  const bioText = o.bio || o.description || '';
  const order = o.orderIndex ?? o.displayOrder ?? initialMatch?.orderIndex ?? 1;
  return {
    ...o,
    organization: normalizedOrg,
    photoUrl: photo,
    avatar: photo,
    bio: bioText,
    description: bioText,
    orderIndex: order,
    displayOrder: order,
    status: o.status || 'Aktif',
  };
}

function isMainKetuaPosition(pos?: string | null): boolean {
  const low = String(pos || '').trim().toLowerCase();
  return (
    low.includes('ketua') &&
    !low.includes('wakil') &&
    !low.includes('sekretaris') &&
    !low.includes('bendahara')
  );
}

function normalizeMember(m: Member): Member {
  const occ = m.occupation || m.schoolOrOccupation || '';
  const normalizedAvatar = resolveMemberPhotoUrl(m, '');
  return {
    ...m,
    avatar: normalizedAvatar && !isPlaceholderAvatarUrl(normalizedAvatar) ? normalizedAvatar : '',
    occupation: occ,
    schoolOrOccupation: occ,
    position: m.position || 'Anggota',
    membershipStatus: m.membershipStatus || 'Aktif',
  };
}

function normalizeActivity(a: Activity): Activity {
  const img = resolveImageUrl(a.imageUrl || a.coverImage, LOCAL_FALLBACK_IMAGES.activity);
  const desc = a.content || a.description || a.summary || '';
  const sum = a.summary || a.description || a.content || '';
  return {
    ...a,
    imageUrl: img,
    coverImage: img,
    content: desc,
    description: desc,
    summary: sum,
  };
}

function normalizeSupervisor(s: Supervisor): Supervisor {
  const titleText = s.roleOrTitle || s.role || s.title || 'Dewan Pelindung PAC';
  return {
    ...s,
    roleOrTitle: titleText,
    role: titleText,
    title: titleText,
  };
}

function normalizeAlumni(a: Alumni): Alumni {
  const pos = a.pastPosition || a.formerPosition || 'Dewan Pembina PAC';
  const act = a.currentActivity || a.currentProfession || '';
  const posLower = pos.toLowerCase();
  const inferredOrg: 'IPNU' | 'IPPNU' =
    a.organization === 'IPNU' || a.organization === 'IPPNU'
      ? a.organization
      : posLower.includes('ippnu') || a.gender === 'P'
      ? 'IPPNU'
      : 'IPNU';
  return {
    ...a,
    organization: inferredOrg,
    pastPosition: pos,
    formerPosition: pos,
    currentActivity: act,
    currentProfession: act,
  };
}

function normalizeSettings(raw: Partial<WebsiteSettings> | undefined | null): WebsiteSettings {
  const hasIncoming = Boolean(raw && typeof raw === 'object');
  const merged: WebsiteSettings = {
    ...INITIAL_SETTINGS,
    ...(hasIncoming ? raw : {}),
  };
  const hasExplicitLogoKey = Boolean(
    hasIncoming &&
      raw &&
      ('navLogoUrl' in raw ||
        'logoUrl' in raw ||
        'headerLogo' in raw ||
        'brandLogo' in raw ||
        'siteLogo' in raw ||
        'logo' in raw ||
        'navbarLogoUrl' in raw ||
        'brandLogoUrl' in raw)
  );
  const resolvedLogo =
    resolveBrandingLogo(raw) ||
    (hasExplicitLogoKey ? '' : resolveBrandingLogo(merged));
  merged.navLogoUrl = resolvedLogo;
  merged.logoUrl = resolvedLogo;
  merged.headerLogo = resolvedLogo;
  merged.brandLogo = resolvedLogo;
  merged.siteLogo = resolvedLogo;
  merged.logo = resolvedLogo;
  merged.navbarLogoUrl = resolvedLogo;
  merged.brandLogoUrl = resolvedLogo;

  const resolvedTitle = String(merged.siteTitle || merged.siteName || INITIAL_SETTINGS.siteName).trim();
  merged.siteTitle = resolvedTitle;
  merged.siteName = resolvedTitle;
  return merged;
}

function normalizeSpDocument(doc: SpDocument): SpDocument {
  const anyDoc = doc as any;
  const uid = getRecordUnitKey(anyDoc);
  const rawUrl = doc.fileUrl || anyDoc.url || anyDoc.file_url || '';
  const rawViewUrl = doc.viewUrl || anyDoc.view_url || rawUrl;
  const rawFileId = String(doc.fileId || anyDoc.driveFileId || '').trim();
  const normalizedStatus = normalizeSpStatusFromServer(
    anyDoc.spStatus || (anyDoc.needsRevision ? 'PERLU_REVISI' : anyDoc.verificationStatus || doc.status),
    doc.status || 'MENUNGGU_VERIFIKASI'
  ) as SpStatus;
  const scopeLevel: 'PAC' | 'UNIT' =
    doc.scopeLevel === 'PAC' || uid === 'pac-dukun' ? 'PAC' : 'UNIT';
  const resolvedUid = uid || (scopeLevel === 'PAC' ? 'pac-dukun' : '');
  return {
    ...doc,
    scopeLevel,
    status: normalizedStatus,
    unitId: resolvedUid,
    ranting_id: resolvedUid,
    unit_id: resolvedUid,
    unitName: doc.unitName || anyDoc.unit_name || (scopeLevel === 'PAC' ? 'PAC IPNU IPPNU Kecamatan Dukun' : ''),
    spNumber: doc.spNumber || anyDoc.nomor_sp || anyDoc.docNumber || '',
    validFrom: doc.validFrom || doc.issueDate || anyDoc.tanggal_terbit || doc.legalizationDate || '',
    validUntil: doc.validUntil || doc.expiryDate || anyDoc.berlaku_hingga || '',
    legalizationDate: doc.legalizationDate || doc.issueDate || anyDoc.tanggal_terbit || '',
    fileId: rawFileId || undefined,
    driveFileId: rawFileId || undefined,
    url: rawUrl,
    fileUrl: rawUrl,
    viewUrl: rawViewUrl,
    downloadUrl: doc.downloadUrl || anyDoc.downloadUrl || undefined,
    mimeType: doc.mimeType || anyDoc.mimeType || undefined,
    fileName: doc.fileName || anyDoc.file_name || '',
    uploadedAt: doc.uploadedAt || anyDoc.uploadedAt || doc.submittedAt || undefined,
    verificationNotes:
      doc.verificationNotes || anyDoc.verificationNote || anyDoc.verifierNote || anyDoc.verification_notes || '',
  };
}

export const AppProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const initialCacheRef = useRef<PublicStateCache | null | undefined>(undefined);
  if (initialCacheRef.current === undefined) {
    initialCacheRef.current = readPublicCache();
  }
  const cached = initialCacheRef.current;

  const [settings, setSettings] = useState<WebsiteSettings>(() => normalizeSettings(cached?.settings));
  const [slides, setSlides] = useState<HeroSlide[]>(() =>
    Array.isArray(cached?.slides) && cached.slides.length > 0
      ? filterLocallyTombstoned('slides', cached.slides)
      : filterLocallyTombstoned('slides', INITIAL_SLIDES)
  );
  const [units, setUnits] = useState<UnitOrganization[]>(() =>
    Array.isArray(cached?.units) && cached.units.length > 0
      ? sortByDisplayOrder(filterLocallyTombstoned('units', cached.units).map(normalizeUnit))
      : filterLocallyTombstoned('units', INITIAL_UNITS).map(normalizeUnit)
  );
  const [officers, setOfficers] = useState<Officer[]>(() =>
    Array.isArray(cached?.officers) && cached.officers.length > 0
      ? sortByDisplayOrder(filterLocallyTombstoned('officers', cached.officers).map(normalizeOfficer))
      : filterLocallyTombstoned('officers', INITIAL_OFFICERS).map(normalizeOfficer)
  );
  const [members, setMembers] = useState<Member[]>(() =>
    filterLocallyTombstoned('members', INITIAL_MEMBERS).map(normalizeMember)
  );
  const [supervisors, setSupervisors] = useState<Supervisor[]>(() =>
    Array.isArray(cached?.supervisors) && cached.supervisors.length > 0
      ? filterLocallyTombstoned('supervisors', cached.supervisors).map(normalizeSupervisor)
      : filterLocallyTombstoned('supervisors', INITIAL_SUPERVISORS).map(normalizeSupervisor)
  );
  const [alumni, setAlumni] = useState<Alumni[]>(() =>
    Array.isArray(cached?.alumni) && cached.alumni.length > 0
      ? filterLocallyTombstoned('alumni', cached.alumni).map(normalizeAlumni)
      : filterLocallyTombstoned('alumni', INITIAL_ALUMNI).map(normalizeAlumni)
  );
  const [spDocuments, setSpDocuments] = useState<SpDocument[]>(() =>
    filterLocallyTombstoned('spDocs', INITIAL_SP_DOCUMENTS).map(normalizeSpDocument)
  );
  const [activities, setActivities] = useState<Activity[]>(() =>
    Array.isArray(cached?.activities) && cached.activities.length > 0
      ? filterLocallyTombstoned('activities', cached.activities).map(normalizeActivity)
      : filterLocallyTombstoned('activities', INITIAL_ACTIVITIES).map(normalizeActivity)
  );
  const [users, setUsers] = useState<UserAccount[]>(INITIAL_USERS);
  const [logs, setLogs] = useState<ActivityLog[]>(INITIAL_LOGS);
  const [notifications, setNotifications] = useState<SystemNotification[]>(INITIAL_NOTIFICATIONS);
  const [weights, setWeights] = useState<CompletenessWeights>(() => cached?.weights || DEFAULT_WEIGHTS);
  const [currentUser, setCurrentUser] = useState<UserAccount | null>(null);
  const [isAuthChecking, setIsAuthChecking] = useState<boolean>(() => shouldCheckServerSession());
  const [authCheckStatus, setAuthCheckStatus] = useState<
    'checking' | 'authenticated' | 'unauthenticated' | 'transient_error'
  >(() => (shouldCheckServerSession() ? 'checking' : 'unauthenticated'));
  const [impersonatedBy, setImpersonatedBy] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [activeViewMode, setActiveViewModeState] = useState<'landing' | 'dashboard'>(() =>
    isCurrentLocationDashboard() ? 'dashboard' : 'landing'
  );
  const [publicCatalog, setPublicCatalog] = useState<{
    units?: UnitOrganization[];
    officers?: Officer[];
    activities?: Activity[];
  }>(() => ({
    units:
      Array.isArray(cached?.units) && cached.units.length > 0
        ? sortByDisplayOrder(filterLocallyTombstoned('units', cached.units as UnitOrganization[]))
        : undefined,
    officers:
      Array.isArray(cached?.officers) && cached.officers.length > 0
        ? sortByDisplayOrder(
            filterLocallyTombstoned('officers', cached.officers as Officer[]).map(normalizeOfficer)
          )
        : undefined,
    activities:
      Array.isArray(cached?.activities) && cached.activities.length > 0
        ? filterLocallyTombstoned('activities', cached.activities as Activity[]).map(normalizeActivity)
        : undefined,
  }));
  const publicCatalogInFlightRef = useRef(false);
  const publicCatalogFetchedAtRef = useRef(0);
  const setActiveViewMode = useCallback((mode: 'landing' | 'dashboard') => {
    setActiveViewModeState(mode);
  }, []);
  const [stateVersion, setStateVersion] = useState<string>('0');
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('syncing');
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);

  const lastRemoteRef = useRef<Record<string, unknown>>({});
  const hasInitializedFromApi = useRef(false);
  const hasRemoteLoadedRef = useRef(false);
  const stateVersionRef = useRef<string>('0');
  const versionEtagRef = useRef<string>('');
  const stateEtagRef = useRef<string>('');
  const updatedAtRef = useRef<string>('');
  const isRefreshingRef = useRef(false);
  const inFlightRefreshPromiseRef = useRef<Promise<boolean> | null>(null);
  const inFlightVersionPromiseRef = useRef<Promise<void> | null>(null);
  const lastHiddenAtRef = useRef<number>(0);
  const lastVersionCheckAtRef = useRef<number>(0);
  const currentUserRef = useRef<UserAccount | null>(null);
  const lastRemoteFetchAtRef = useRef<number>(0);

  const commitVersion = (ver?: string | null, opts?: { versionEtag?: string; stateEtag?: string; updatedAt?: string }) => {
    const clean = String(ver || '').trim();
    if (clean) {
      activeServerStateVersion = clean;
      stateVersionRef.current = clean;
      versionEtagRef.current = opts?.versionEtag ?? `"v-${clean}"`;
      setStateVersion(clean);
    }
    if (opts?.stateEtag !== undefined) {
      stateEtagRef.current = opts.stateEtag;
    }
    if (opts?.updatedAt) {
      updatedAtRef.current = opts.updatedAt;
    }
  };

  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  const applyRemoteCollections = (
    cols: Record<string, any>,
    isAuthed = Boolean(currentUserRef.current),
    versionOverride?: string
  ) => {
    const remote = lastRemoteRef.current;
    const sanitizedForCache: Record<string, any> = {};
    const effectiveVersion = String(versionOverride || stateVersionRef.current || '').trim();

    const isScopedBranchSession = isAuthed && isBranchRole(currentUserRef.current);

    if (cols.settings && typeof cols.settings === 'object') {
      const next = normalizeSettings(cols.settings);
      remote.settings = next;
      sanitizedForCache.settings = next;
      setSettings(next);
      renderBranding(next, effectiveVersion);
    }
    if (Array.isArray(cols.slides)) {
      const next = filterLocallyTombstoned('slides', cols.slides).map((s: HeroSlide) => {
        const rawImg = String(s?.imageUrl || '').trim();
        const normalizedImg = rawImg ? normalizeDriveImageUrl(rawImg) || rawImg : '';
        return normalizedImg !== rawImg ? { ...s, imageUrl: normalizedImg } : s;
      });
      if (next.length > 0 || isAuthed || !Array.isArray(remote.slides) || remote.slides.length === 0) {
        remote.slides = next;
        sanitizedForCache.slides = next;
        setSlides(next);
      }
    }
    if (Array.isArray(cols.units)) {
      const next = sortByDisplayOrder(
        filterLocallyTombstoned('units', cols.units as UnitOrganization[]).map(normalizeUnit)
      );
      if (next.length > 0 || isAuthed || !Array.isArray(remote.units) || remote.units.length === 0) {
        remote.units = next;
        if (!isScopedBranchSession) sanitizedForCache.units = next;
        setUnits(next);
      }
    }
    if (Array.isArray(cols.officers)) {
      const next = sortByDisplayOrder(
        filterLocallyTombstoned('officers', cols.officers as Officer[]).map(normalizeOfficer)
      );
      if (next.length > 0 || isAuthed || !Array.isArray(remote.officers) || remote.officers.length === 0) {
        remote.officers = next;
        if (!isScopedBranchSession) sanitizedForCache.officers = next;
        setOfficers(next);
      }
    }
    if (Array.isArray(cols.members) && (isAuthed || cols.members.length > 0)) {
      const next = filterLocallyTombstoned('members', cols.members as Member[]).map(normalizeMember);
      remote.members = next;
      setMembers(next);
    }
    if (Array.isArray(cols.supervisors)) {
      const next = filterLocallyTombstoned('supervisors', cols.supervisors as Supervisor[]).map(normalizeSupervisor);
      if (next.length > 0 || isAuthed || !Array.isArray(remote.supervisors) || remote.supervisors.length === 0) {
        remote.supervisors = next;
        sanitizedForCache.supervisors = next;
        setSupervisors(next);
      }
    }
    if (Array.isArray(cols.alumni)) {
      const next = filterLocallyTombstoned('alumni', cols.alumni as Alumni[]).map(normalizeAlumni);
      if (next.length > 0 || isAuthed || !Array.isArray(remote.alumni) || remote.alumni.length === 0) {
        remote.alumni = next;
        sanitizedForCache.alumni = next;
        setAlumni(next);
      }
    }
    if (Array.isArray(cols.spDocs) && (isAuthed || cols.spDocs.length > 0)) {
      const next = filterLocallyTombstoned('spDocs', cols.spDocs as SpDocument[]).map(normalizeSpDocument);
      remote.spDocs = next;
      setSpDocuments(next);
    }
    if (Array.isArray(cols.activities)) {
      const next = filterLocallyTombstoned('activities', cols.activities as Activity[]).map(normalizeActivity);
      if (next.length > 0 || isAuthed || !Array.isArray(remote.activities) || remote.activities.length === 0) {
        remote.activities = next;
        if (!isScopedBranchSession) sanitizedForCache.activities = next;
        setActivities(next);
      }
    }
    if (Array.isArray(cols.users) && (cols.users.length > 0 || !Array.isArray(remote.users) || remote.users.length === 0)) {
      const next = filterLocallyTombstoned('users', cols.users);
      remote.users = next;
      setUsers(next);
    }
    if (Array.isArray(cols.logs)) {
      remote.logs = cols.logs;
      setLogs(cols.logs);
    }
    if (Array.isArray(cols.notifications) && (isAuthed || cols.notifications.length > 0)) {
      const next = filterLocallyTombstoned('notifications', cols.notifications);
      remote.notifications = next;
      setNotifications(next);
    }
    if (cols.weights && typeof cols.weights === 'object') {
      remote.weights = cols.weights;
      sanitizedForCache.weights = cols.weights;
      setWeights(cols.weights);
    }

    writePublicCache(sanitizedForCache);
    hasInitializedFromApi.current = true;
    hasRemoteLoadedRef.current = true;
    lastRemoteFetchAtRef.current = Date.now();
    setLastSyncedAt(new Date().toISOString());
    setSyncStatus('synced');
  };

  const onStateUpdated = (
    nextState: Record<string, any>,
    nextVersion: string,
    opts?: { isAuthed?: boolean; stateEtag?: string; updatedAt?: string; persistCache?: boolean }
  ) => {
    const cleanVer = String(nextVersion || stateVersionRef.current || '').trim();
    if (cleanVer) {
      commitVersion(cleanVer, {
        stateEtag: opts?.stateEtag,
        updatedAt: opts?.updatedAt,
      });
    }
    applyRemoteCollections(nextState, opts?.isAuthed ?? Boolean(currentUserRef.current), cleanVer);
    const activeSettings = nextState.settings
      ? normalizeSettings(nextState.settings)
      : settings;
    renderBranding(activeSettings, cleanVer);
    if (opts?.persistCache !== false) {
      void writeVersionedSyncCache({
        version: cleanVer || stateVersionRef.current,
        versionEtag: versionEtagRef.current,
        stateEtag: opts?.stateEtag ?? stateEtagRef.current,
        updatedAt: opts?.updatedAt ?? updatedAtRef.current ?? new Date().toISOString(),
        savedAt: Date.now(),
        state: nextState,
      });
    }
  };

  const fetchWithAuth = (url: string, init?: RequestInit) => {
    const authHeaders = getAuthHeaders();
    const mergedHeaders = {
      ...authHeaders,
      ...(init?.headers ? (init.headers as Record<string, string>) : {}),
    };
    return fetch(url, { ...init, credentials: 'include', headers: mergedHeaders });
  };

  const refreshStateFromServer = async (forceNoStore = false): Promise<boolean> => {
    if (inFlightRefreshPromiseRef.current) {
      return inFlightRefreshPromiseRef.current;
    }
    isRefreshingRef.current = true;
    setSyncStatus((prev) => (prev === 'conflict' ? 'conflict' : 'syncing'));

    const run = (async (): Promise<boolean> => {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 15_000);
      try {
        const headers = getAuthHeaders();
        if (!forceNoStore && stateEtagRef.current) {
          headers['If-None-Match'] = stateEtagRef.current;
        }
        const res = await fetch('/api/state', {
          credentials: 'include',
          cache: forceNoStore ? 'no-store' : 'no-cache',
          headers,
          signal: controller.signal,
        });
        if (res.status === 304) {
          const etag304 = res.headers.get('ETag');
          const ver304 = res.headers.get('X-State-Version');
          const upd304 = res.headers.get('X-State-Updated-At');
          if (ver304 || etag304) {
            commitVersion(ver304 || stateVersionRef.current, {
              stateEtag: etag304 || stateEtagRef.current,
              updatedAt: upd304 || undefined,
            });
          }
          lastRemoteFetchAtRef.current = Date.now();
          setLastSyncedAt(new Date().toISOString());
          setSyncStatus('synced');
          return true;
        }
        if (!res.ok) {
          setSyncStatus('error');
          return false;
        }
        const payload = await res.json();
        const remoteCols = payload?.collections || payload?.state;
        const remoteVer = String(
          payload?.version || res.headers.get('X-State-Version') || ''
        ).trim();
        const nextStateEtag = String(res.headers.get('ETag') || '').trim();
        const nextUpdatedAt = String(
          payload?.updatedAt || res.headers.get('X-State-Updated-At') || new Date().toISOString()
        ).trim();
        if (remoteCols && typeof remoteCols === 'object') {
          stripBase64Assets(remoteCols, { strip: false, logWarnings: true });
          onStateUpdated(remoteCols, remoteVer || stateVersionRef.current, {
            isAuthed: Boolean(currentUserRef.current),
            stateEtag: nextStateEtag,
            updatedAt: nextUpdatedAt,
          });
          return true;
        }
        setSyncStatus('error');
        return false;
      } catch {
        setSyncStatus('error');
        return false;
      } finally {
        window.clearTimeout(timeoutId);
        isRefreshingRef.current = false;
        inFlightRefreshPromiseRef.current = null;
      }
    })();

    inFlightRefreshPromiseRef.current = run;
    return run;
  };

  const checkServerVersion = async (): Promise<void> => {
    if (!hasInitializedFromApi.current || isRefreshingRef.current) return;
    if (inFlightVersionPromiseRef.current) return inFlightVersionPromiseRef.current;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const now = Date.now();
    if (now - lastVersionCheckAtRef.current < 4_000) return;
    lastVersionCheckAtRef.current = now;

    const run = (async (): Promise<void> => {
      try {
        const verInfo = await fetchVersionWithEtag({
          currentVersion: stateVersionRef.current,
          currentEtag: versionEtagRef.current,
          headers: getAuthHeaders(),
        });
        if (!verInfo) return;
        if (!verInfo.changed) {
          if (pendingPersists.size === 0 && persistTimers.size === 0) {
            setSyncStatus('synced');
          }
          return;
        }
        // Version changed on another browser/device
        if (pendingPersists.size > 0 || persistTimers.size > 0) {
          setSyncStatus('conflict');
          showToast(
            'Ada pembaruan data baru dari perangkat lain. Klik Sinkronkan Ulang setelah menyimpan.',
            'warning'
          );
          return;
        }
        await refreshStateFromServer(false);
      } catch {
        // Ignore transient polling failures
      } finally {
        inFlightVersionPromiseRef.current = null;
      }
    })();

    inFlightVersionPromiseRef.current = run;
    return run;
  };

  const forceSyncFromServer = async (): Promise<void> => {
    if (pendingPersists.size > 0 || persistTimers.size > 0) {
      flushPendingPersists(false);
    }
    stateEtagRef.current = '';
    const ok = await refreshStateFromServer(true);
    if (ok) {
      showToast('Data berhasil disinkronkan dengan server terbaru', 'success');
    } else {
      showToast('Gagal memuat data terbaru dari server. Periksa koneksi Anda.', 'error');
    }
  };

  const saveCollectionPatch = async (
    key: string,
    data: unknown
  ): Promise<{ ok: boolean; version?: string; error?: string }> => {
    setSyncStatus('syncing');
    try {
      const scan = stripBase64Assets(data, { strip: false, logWarnings: true });
      const patchHeaders: Record<string, string> = { 'Content-Type': 'application/json' };
      if (stateVersionRef.current) {
        patchHeaders['If-Match'] = `W/"ver-${stateVersionRef.current}"`;
      }
      const res = await fetchWithAuth('/api/state', {
        method: 'PATCH',
        headers: patchHeaders,
        body: JSON.stringify({
          [key]: scan.cleanedState,
          ...(stateVersionRef.current ? { expectedVersion: stateVersionRef.current } : {}),
        }),
      });
      const payload = await res.json().catch(() => null);
      if (!res.ok || !payload?.ok) {
        setSyncStatus(res.status === 409 ? 'conflict' : 'error');
        if (res.status === 409) {
          void refreshStateFromServer(true);
        }
        return { ok: false, error: payload?.error || `Gagal menyimpan ${key} (HTTP ${res.status}).` };
      }
      const nextVer = String(payload.version || res.headers.get('X-State-Version') || '').trim();
      const nextUpd = String(payload.updatedAt || res.headers.get('X-State-Updated-At') || new Date().toISOString()).trim();
      commitVersion(nextVer, { stateEtag: '', updatedAt: nextUpd });
      setLastSyncedAt(nextUpd);
      setSyncStatus('synced');
      return { ok: true, version: nextVer };
    } catch (err: any) {
      setSyncStatus('error');
      return { ok: false, error: err?.message || `Koneksi terputus saat menyimpan ${key}.` };
    }
  };

  const verifyItem = async (
    type: string,
    id: string,
    status: string,
    note?: string
  ): Promise<{ ok: boolean; version?: string; item?: any; notification?: any; error?: string }> => {
    const cleanType = String(type || 'sp-docs').trim().toLowerCase();
    const encodedId = encodeURIComponent(String(id || '').trim());
    const isSp = cleanType === 'sp-docs' || cleanType === 'sp' || cleanType === 'spdocs';
    const primaryEndpoint = isSp
      ? `/api/sp-docs/${encodedId}/verify`
      : `/api/verifications/${encodeURIComponent(cleanType)}/${encodedId}`;
    const fallbackEndpoint = isSp
      ? `/api/verifications/${encodeURIComponent(cleanType)}/${encodedId}`
      : null;
    const action = mapSpStatusToVerifyAction(status);
    const bodyJson = JSON.stringify({
      id: String(id || '').trim(),
      action,
      status,
      note: String(note || '').trim(),
      notes: String(note || '').trim(),
    });

    setSyncStatus('syncing');
    const postVerify = async (url: string) => {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 15_000);
      try {
        const res = await fetchWithAuth(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: bodyJson,
          signal: controller.signal,
        });
        const payload = await res.json().catch(() => null);
        return { res, payload, url };
      } finally {
        window.clearTimeout(timeoutId);
      }
    };

    try {
      let attempt = await postVerify(primaryEndpoint);
      if (attempt.res.status === 404 && fallbackEndpoint) {
        const fallbackRes = await postVerify(fallbackEndpoint);
        if (fallbackRes.res.ok || fallbackRes.res.status !== 404) {
          attempt = fallbackRes;
        }
      }
      const { res, payload, url } = attempt;
      if (!res.ok || !payload?.ok) {
        setSyncStatus('error');
        const detail = payload?.error || 'Verifikasi gagal.';
        return { ok: false, error: `${detail} [${url} • HTTP ${res.status}]` };
      }
      const nextVer = String(payload.version || res.headers.get('X-State-Version') || '').trim();
      const nextUpd = String(payload.updatedAt || res.headers.get('X-State-Updated-At') || new Date().toISOString()).trim();
      commitVersion(nextVer, { stateEtag: '', updatedAt: nextUpd });
      setLastSyncedAt(nextUpd);
      setSyncStatus('synced');
      return {
        ok: true,
        version: nextVer,
        item: payload.item,
        notification: payload.notification,
      };
    } catch (err: any) {
      setSyncStatus('error');
      const message =
        err?.name === 'AbortError'
          ? `Waktu tunggu verifikasi habis [${primaryEndpoint}].`
          : err?.message || `Koneksi terputus saat verifikasi [${primaryEndpoint}].`;
      return { ok: false, error: message };
    }
  };

  // Restore HttpOnly cookie session & hydrate from Backend API (KV & D1) in parallel on initial load
  useEffect(() => {
    let mounted = true;
    (async () => {
      let hasRestoredUser = false;
      try {
        const checkAuth = shouldCheckServerSession();
        const idbCached = await readVersionedSyncCache<Record<string, any>>();
        if (idbCached?.state && mounted && !hasRemoteLoadedRef.current) {
          commitVersion(idbCached.version, {
            versionEtag: idbCached.versionEtag,
            stateEtag: idbCached.stateEtag,
            updatedAt: idbCached.updatedAt,
          });
          applyRemoteCollections(idbCached.state, false);
        }

        const stateHeaders = getAuthHeaders();
        if (idbCached?.stateEtag) {
          stateHeaders['If-None-Match'] = idbCached.stateEtag;
        }
        // Always verify HttpOnly cookie session on reload (credentials: include) so active cookies restore even without localStorage hint
        const statePromise = fetch('/api/state', {
          credentials: 'include',
          cache: 'no-cache',
          headers: stateHeaders,
        });
        const mePromise = fetch('/api/auth/me', {
          credentials: 'include',
          cache: 'no-store',
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
        });

        const [meResult, stateResult] = await Promise.allSettled([mePromise, statePromise]);

        if (!mounted) return;

        if (meResult.status === 'fulfilled' && meResult.value) {
          if (meResult.value.ok) {
            const mePayload = await meResult.value.json().catch(() => ({}));
            if (mePayload?.user && mounted) {
              hasRestoredUser = true;
              setSessionHint(true);
              const restoredUser: UserAccount = {
                ...mePayload.user,
                scopeId: mePayload.scopeId || mePayload.user.scopeId || mePayload.user.targetUnitId,
                targetUnitId: mePayload.user.targetUnitId || mePayload.scopeId,
              };
              currentUserRef.current = restoredUser;
              setCurrentUser(restoredUser);
              setImpersonatedBy(mePayload.impersonatedBy || null);
              setAuthCheckStatus('authenticated');
            } else {
              setAuthCheckStatus(checkAuth ? 'transient_error' : 'unauthenticated');
            }
          } else if (meResult.value.status === 401) {
            // ONLY clear session state on explicit HTTP 401 from /api/auth/me
            currentUserRef.current = null;
            setCurrentUser(null);
            setImpersonatedBy(null);
            setSessionHint(false);
            try {
              window.sessionStorage.removeItem('pac_nu_view_mode');
            } catch {
              // ignore storage errors
            }
            setAuthCheckStatus('unauthenticated');
          } else {
            // Transient error (e.g. 502/503/504/500): preserve session hint and do NOT log out
            setAuthCheckStatus(checkAuth ? 'transient_error' : 'unauthenticated');
          }
        } else {
          // Network failure / timeout: preserve session hint and do NOT log out
          setAuthCheckStatus(checkAuth ? 'transient_error' : 'unauthenticated');
        }

        if (stateResult.status !== 'fulfilled') {
          hasInitializedFromApi.current = true;
          hasRemoteLoadedRef.current = false;
          setSyncStatus('error');
          return;
        }

        if (stateResult.value.status === 304 && idbCached?.state) {
          const etagStr = String(idbCached.stateEtag || '');
          const cachedWasPublic = etagStr.includes('-public') || /^"v\d+-/.test(etagStr);
          if (hasRestoredUser && cachedWasPublic) {
            stateEtagRef.current = '';
            await refreshStateFromServer(true);
            return;
          }
          hasInitializedFromApi.current = true;
          hasRemoteLoadedRef.current = true;
          setSyncStatus('synced');
          setLastSyncedAt(new Date().toISOString());
          return;
        }

        if (!stateResult.value.ok) {
          // Do NOT overwrite server with stale/local cache on failed initial fetch
          hasInitializedFromApi.current = true;
          hasRemoteLoadedRef.current = false;
          setSyncStatus('error');
          return;
        }

        const payload = await stateResult.value.json();
        if (!mounted) return;
        const cols = payload?.collections || payload?.state || {};
        const remoteVer = String(
          payload?.version || stateResult.value.headers.get('X-State-Version') || ''
        ).trim();
        const nextStateEtag = String(stateResult.value.headers.get('ETag') || '').trim();
        const nextUpdatedAt = String(
          payload?.updatedAt || stateResult.value.headers.get('X-State-Updated-At') || new Date().toISOString()
        ).trim();
        commitVersion(remoteVer, { stateEtag: nextStateEtag, updatedAt: nextUpdatedAt });

        if (Object.keys(cols).length > 0) {
          stripBase64Assets(cols, { strip: false, logWarnings: true });
          onStateUpdated(cols, remoteVer || stateVersionRef.current, {
            isAuthed: hasRestoredUser,
            stateEtag: nextStateEtag,
            updatedAt: nextUpdatedAt,
          });
        } else {
          // Guard anti-overwrite: hanya izinkan seed jika admin login & server benar-benar kosong (bukan respon parsial/redeploy)
          const serverExplicitlyEmpty =
            payload?.empty === true ||
            (Object.keys(cols).length === 0 && (!remoteVer || remoteVer === '0'));
          if (hasRestoredUser && isAdminRole(currentUserRef.current) && serverExplicitlyEmpty) {
            const seedRes = await fetch('/api/state', {
              method: 'POST',
              credentials: 'include',
              headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
              body: JSON.stringify({
                isSeed: true,
                collections: {
                  settings: INITIAL_SETTINGS,
                  slides: INITIAL_SLIDES,
                  units: INITIAL_UNITS,
                  officers: INITIAL_OFFICERS.map(normalizeOfficer),
                  members: INITIAL_MEMBERS.map(normalizeMember),
                  supervisors: INITIAL_SUPERVISORS.map(normalizeSupervisor),
                  alumni: INITIAL_ALUMNI.map(normalizeAlumni),
                  spDocs: INITIAL_SP_DOCUMENTS,
                  activities: INITIAL_ACTIVITIES.map(normalizeActivity),
                  users: INITIAL_USERS,
                  logs: INITIAL_LOGS,
                  notifications: INITIAL_NOTIFICATIONS,
                  weights: DEFAULT_WEIGHTS,
                },
              }),
            });
            if (seedRes.ok) {
              const seedBody = await seedRes.json().catch(() => ({}));
              const seedVer = String(
                seedBody?.version || seedRes.headers.get('X-State-Version') || ''
              ).trim();
              if (seedVer) commitVersion(seedVer);
              hasRemoteLoadedRef.current = true;
              setSyncStatus('synced');
              setLastSyncedAt(new Date().toISOString());
            } else {
              hasRemoteLoadedRef.current = false;
              setSyncStatus('error');
            }
          } else {
            // Jangan timpa database server dengan data seed/default
            hasRemoteLoadedRef.current = false;
            setSyncStatus('error');
          }
          hasInitializedFromApi.current = true;
        }
      } catch {
        // Race-condition guard: keep remote loaded false so empty/stale state is never pushed
        // Do NOT clear session hint or currentUser on transient network errors
        hasInitializedFromApi.current = true;
        hasRemoteLoadedRef.current = false;
        setSyncStatus('error');
        if (mounted && shouldCheckServerSession()) {
          setAuthCheckStatus((prev) => (prev === 'authenticated' ? prev : 'transient_error'));
        }
      } finally {
        if (mounted) setIsAuthChecking(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const retryAuthCheck = useCallback(async () => {
    setIsAuthChecking(true);
    setAuthCheckStatus('checking');
    try {
      const res = await fetch('/api/auth/me', {
        credentials: 'include',
        cache: 'no-store',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
      if (res.ok) {
        const mePayload = await res.json().catch(() => ({}));
        if (mePayload?.user) {
          setSessionHint(true);
          const restoredUser: UserAccount = {
            ...mePayload.user,
            scopeId: mePayload.scopeId || mePayload.user.scopeId || mePayload.user.targetUnitId,
            targetUnitId: mePayload.user.targetUnitId || mePayload.scopeId,
          };
          currentUserRef.current = restoredUser;
          setCurrentUser(restoredUser);
          setImpersonatedBy(mePayload.impersonatedBy || null);
          setAuthCheckStatus('authenticated');
          refreshStateFromServer(true).catch(() => {});
          return;
        }
        setAuthCheckStatus('transient_error');
      } else if (res.status === 401) {
        currentUserRef.current = null;
        setCurrentUser(null);
        setImpersonatedBy(null);
        setSessionHint(false);
        try {
          window.sessionStorage.removeItem('pac_nu_view_mode');
        } catch {
          // ignore storage errors
        }
        setAuthCheckStatus('unauthenticated');
      } else {
        setAuthCheckStatus('transient_error');
      }
    } catch {
      setAuthCheckStatus('transient_error');
    } finally {
      setIsAuthChecking(false);
    }
  }, [refreshStateFromServer]);

  // Fetch global unauthenticated public PAC catalog when a branch operator views the landing page
  // so landing page sections (Ranting/PK, Pengurus PAC, Berita) are never filtered down to 1 ranting.
  useEffect(() => {
    if (activeViewMode !== 'landing' || !isBranchRole(currentUser)) return;
    if (publicCatalogInFlightRef.current) return;
    const isFresh =
      publicCatalogFetchedAtRef.current > 0 &&
      Date.now() - publicCatalogFetchedAtRef.current < 30_000;
    if (isFresh && publicCatalog.units && publicCatalog.units.length > 0) return;

    let cancelled = false;
    publicCatalogInFlightRef.current = true;
    (async () => {
      try {
        const res = await fetch('/api/state', {
          credentials: 'omit',
          cache: 'no-cache',
        });
        if (!res.ok || cancelled) return;
        const payload = await res.json().catch(() => null);
        const cols = payload?.collections || payload?.state || {};
        if (cancelled) return;
        const nextPublic: {
          units?: UnitOrganization[];
          officers?: Officer[];
          activities?: Activity[];
        } = {};
        const cachePatch: Record<string, any> = {};
        if (Array.isArray(cols.units)) {
          const nextUnits = sortByDisplayOrder(
            filterLocallyTombstoned('units', cols.units as UnitOrganization[]).map(normalizeUnit)
          );
          nextPublic.units = nextUnits;
          cachePatch.units = nextUnits;
        }
        if (Array.isArray(cols.officers)) {
          const nextOfficers = sortByDisplayOrder(
            filterLocallyTombstoned('officers', cols.officers as Officer[]).map(normalizeOfficer)
          );
          nextPublic.officers = nextOfficers;
          cachePatch.officers = nextOfficers;
        }
        if (Array.isArray(cols.activities)) {
          const nextActivities = filterLocallyTombstoned(
            'activities',
            cols.activities as Activity[]
          ).map(normalizeActivity);
          nextPublic.activities = nextActivities;
          cachePatch.activities = nextActivities;
        }
        if (Object.keys(nextPublic).length > 0) {
          setPublicCatalog((prev) => ({ ...prev, ...nextPublic }));
          publicCatalogFetchedAtRef.current = Date.now();
          writePublicCache(cachePatch);
        }
      } catch {
        // Keep existing cached public catalog on transient errors
      } finally {
        publicCatalogInFlightRef.current = false;
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [activeViewMode, currentUser, publicCatalog.units]);

  // Register persist lifecycle handlers & version-checked auto-sync (visibilitychange, focus, online, polling)
  useEffect(() => {
    onPersistStartHandler = () => {
      setSyncStatus('syncing');
    };
    onPersistSuccessHandler = (_key, nextVersion) => {
      if (nextVersion) commitVersion(nextVersion, { stateEtag: '' });
      if (pendingPersists.size === 0 && persistTimers.size === 0) {
        setSyncStatus('synced');
        setLastSyncedAt(new Date().toISOString());
      }
    };
    onPersistErrorHandler = (_key, message, status) => {
      if (status === 401) {
        setSessionHint(false);
        setAuthCheckStatus('unauthenticated');
      }
      if (status === 409) {
        setSyncStatus('conflict');
        stateEtagRef.current = '';
        void refreshStateFromServer(true);
      } else {
        setSyncStatus('error');
      }
      showToast(message, 'error');
    };

    const handlePageHide = () => {
      flushPendingPersists(true);
    };

    let pollInterval: number | null = null;
    const stopPolling = () => {
      if (pollInterval !== null) {
        window.clearInterval(pollInterval);
        pollInterval = null;
      }
    };
    const startPolling = () => {
      stopPolling();
      if (document.hidden) return;
      // Lightweight version polling every 25s while tab is active
      pollInterval = window.setInterval(() => {
        if (!document.hidden && hasInitializedFromApi.current) {
          void checkServerVersion();
        }
      }, 25_000);
    };

    const handleVisibilityChange = () => {
      if (document.hidden || document.visibilityState === 'hidden') {
        lastHiddenAtRef.current = Date.now();
        stopPolling();
        flushPendingPersists(true);
        return;
      }
      const idleMs = lastHiddenAtRef.current > 0 ? Date.now() - lastHiddenAtRef.current : 0;
      if (hasInitializedFromApi.current && Date.now() - lastRemoteFetchAtRef.current > 8_000) {
        if (idleMs > 60_000 && pendingPersists.size === 0) {
          void refreshStateFromServer(false);
        } else {
          void checkServerVersion();
        }
      }
      startPolling();
    };

    const handleFocus = () => {
      if (!document.hidden && hasInitializedFromApi.current && Date.now() - lastRemoteFetchAtRef.current > 8_000) {
        void checkServerVersion();
      }
    };

    const handleOnline = () => {
      if (hasInitializedFromApi.current && pendingPersists.size === 0) {
        void refreshStateFromServer(false);
      }
      startPolling();
    };

    startPolling();

    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);

    return () => {
      stopPolling();
      onPersistStartHandler = null;
      onPersistSuccessHandler = null;
      onPersistErrorHandler = null;
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  useEffect(() => {
    renderBranding(settings, stateVersion);
  }, [settings, stateVersion]);

  // Only persist authenticated local mutations (exact reference match + initial remote load guard)
  const syncCollectionIfLocal = <T,>(key: string, data: T): void => {
    if (!hasInitializedFromApi.current || !hasRemoteLoadedRef.current) return;
    if (lastRemoteRef.current[key] === data) {
      delete lastRemoteRef.current[key];
      return;
    }
    if (!currentUserRef.current && !activeServerSessionToken) return;
    persistToApiBackend(key, data, true);
  };

  useEffect(() => syncCollectionIfLocal('settings', settings), [settings]);
  useEffect(() => syncCollectionIfLocal('slides', slides), [slides]);
  useEffect(() => syncCollectionIfLocal('units', units), [units]);
  useEffect(() => syncCollectionIfLocal('officers', officers), [officers]);
  useEffect(() => syncCollectionIfLocal('members', members), [members]);
  useEffect(() => syncCollectionIfLocal('supervisors', supervisors), [supervisors]);
  useEffect(() => syncCollectionIfLocal('alumni', alumni), [alumni]);
  useEffect(() => syncCollectionIfLocal('spDocs', spDocuments), [spDocuments]);
  useEffect(() => syncCollectionIfLocal('activities', activities), [activities]);
  useEffect(() => syncCollectionIfLocal('users', users), [users]);
  useEffect(() => syncCollectionIfLocal('logs', logs), [logs]);
  useEffect(() => syncCollectionIfLocal('notifications', notifications), [notifications]);
  useEffect(() => syncCollectionIfLocal('weights', weights), [weights]);

  // Real-time Cross-Tab Synchronization via BroadcastChannel
  useEffect(() => {
    if (!syncChannel) return;
    const handleChannelMessage = (event: MessageEvent) => {
      const msg = event.data;
      if (!msg) return;
      const remote = lastRemoteRef.current;

      if (msg.type === 'COLLECTION_DELETE') {
        const colKey = String(msg.key || '');
        const delId = String(msg.id || '');
        if (!colKey || !delId) return;
        recordLocalTombstones(colKey, [delId]);
        removeIdFromPublicCache(colKey, delId);
        const stripId = <T extends { id: string }>(arr: T[]) => arr.filter((x) => x.id !== delId);
        switch (colKey) {
          case 'slides':
            setSlides((prev) => {
              const next = stripId(prev);
              remote.slides = next;
              return next;
            });
            break;
          case 'units':
            setUnits((prev) => {
              const next = stripId(prev);
              remote.units = next;
              return next;
            });
            break;
          case 'officers':
            setOfficers((prev) => {
              const next = stripId(prev);
              remote.officers = next;
              return next;
            });
            break;
          case 'members':
            setMembers((prev) => {
              const next = stripId(prev);
              remote.members = next;
              return next;
            });
            break;
          case 'supervisors':
            setSupervisors((prev) => {
              const next = stripId(prev);
              remote.supervisors = next;
              return next;
            });
            break;
          case 'alumni':
            setAlumni((prev) => {
              const next = stripId(prev);
              remote.alumni = next;
              return next;
            });
            break;
          case 'spDocs':
            setSpDocuments((prev) => {
              const next = stripId(prev);
              remote.spDocs = next;
              return next;
            });
            break;
          case 'activities':
            setActivities((prev) => {
              const next = stripId(prev);
              remote.activities = next;
              return next;
            });
            break;
          case 'users':
            setUsers((prev) => {
              const next = stripId(prev);
              remote.users = next;
              return next;
            });
            break;
          case 'notifications':
            setNotifications((prev) => {
              const next = stripId(prev);
              remote.notifications = next;
              return next;
            });
            break;
        }
        return;
      }

      if (msg.type !== 'COLLECTION_UPDATE') return;
      const { key, data } = msg;
      switch (key) {
        case 'settings': {
          const next = normalizeSettings(data);
          remote.settings = next;
          setSettings(next);
          renderBranding(next, stateVersionRef.current);
          break;
        }
        case 'slides': {
          const next = filterLocallyTombstoned('slides', data);
          remote.slides = next;
          setSlides(next);
          break;
        }
        case 'units': {
          const next = filterLocallyTombstoned('units', (data as UnitOrganization[])).map(normalizeUnit);
          remote.units = next;
          setUnits(next);
          break;
        }
        case 'officers': {
          const next = filterLocallyTombstoned('officers', (data as Officer[])).map(normalizeOfficer);
          remote.officers = next;
          setOfficers(next);
          break;
        }
        case 'members': {
          const next = filterLocallyTombstoned('members', (data as Member[])).map(normalizeMember);
          remote.members = next;
          setMembers(next);
          break;
        }
        case 'supervisors': {
          const next = filterLocallyTombstoned('supervisors', (data as Supervisor[])).map(normalizeSupervisor);
          remote.supervisors = next;
          setSupervisors(next);
          break;
        }
        case 'alumni': {
          const next = filterLocallyTombstoned('alumni', (data as Alumni[])).map(normalizeAlumni);
          remote.alumni = next;
          setAlumni(next);
          break;
        }
        case 'spDocs': {
          const next = filterLocallyTombstoned('spDocs', (data as SpDocument[])).map(normalizeSpDocument);
          remote.spDocs = next;
          setSpDocuments(next);
          break;
        }
        case 'activities': {
          const next = filterLocallyTombstoned('activities', (data as Activity[])).map(normalizeActivity);
          remote.activities = next;
          setActivities(next);
          break;
        }
        case 'users': {
          const next = filterLocallyTombstoned('users', data);
          remote.users = next;
          setUsers(next);
          break;
        }
        case 'logs':
          remote.logs = data;
          setLogs(data);
          break;
        case 'notifications': {
          const next = filterLocallyTombstoned('notifications', data);
          remote.notifications = next;
          setNotifications(next);
          break;
        }
        case 'weights':
          remote.weights = data;
          setWeights(data);
          break;
      }
      if (PUBLIC_SYNC_KEYS.has(key)) {
        writePublicCache({ [key]: data });
      }
    };

    syncChannel.addEventListener('message', handleChannelMessage);
    return () => syncChannel.removeEventListener('message', handleChannelMessage);
  }, []);

  // Toast Helpers
  const showToast = (message: string, type: ToastMessage['type'] = 'success') => {
  const id = 'toast_' + Date.now() + Math.random().toString(36).substring(2, 6);
  setToasts((prev) => [...prev, { id, message, type }]);
  setTimeout(() => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, 4500);
};

  const dismissToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  const ensureMutationAllowed = (
    action: 'create' | 'edit' | 'delete',
    tabId: string
  ): boolean => {
    if (!currentUser) return true;
    if (isSuperAdmin(currentUser)) return true;
    if (!canAccessTab(currentUser, tabId)) {
      showToast('Akses menu ini dibatasi oleh Super Admin', 'error');
      return false;
    }
    if (isUserReadOnly(currentUser)) {
      showToast('Akun Anda berada dalam mode Baca Saja (hanya lihat) dari Super Admin', 'warning');
      return false;
    }
    if (action === 'create' && !canUserCreate(currentUser)) {
      showToast('Izin menambah data dinonaktifkan untuk akun Anda', 'warning');
      return false;
    }
    if (action === 'edit' && !canUserEdit(currentUser)) {
      showToast('Izin mengubah data dinonaktifkan untuk akun Anda', 'warning');
      return false;
    }
    if (action === 'delete' && !canUserDelete(currentUser)) {
      showToast('Izin menghapus data dinonaktifkan untuk akun Anda', 'warning');
      return false;
    }
    return true;
  };

  const logActivity = (action: string, target: string, details?: string) => {
    const newLog: ActivityLog = {
      id: 'log-' + Date.now(),
      timestamp: new Date().toISOString().replace('T', ' ').substring(0, 16),
      userName: currentUser ? currentUser.fullName : 'Pengguna Tamu',
      userRole: currentUser ? currentUser.role : 'user_ranting',
      action,
      target,
      details,
    };
    setLogs((prev) => [newLog, ...prev.slice(0, 99)]);
  };

  // Real-time reactive unit statistics, leaders, SP status & completeness score synchronization
  useEffect(() => {
    setUnits((prevUnits) => {
      let hasChanges = false;
      const nextUnits = prevUnits.map((u) => {
        const unitMembers = members.filter((m) => matchesUnitScope(m, u));
        const unitOfficers = officers.filter((o) => matchesUnitScope(o, u));
        const unitActs = activities.filter((a) => matchesUnitScope(a, u));
        const unitSps = spDocuments.filter((s) => matchesUnitScope(s, u));
        const activeSpIpnu = unitSps.find((s) => s.organization === 'IPNU' && s.status === 'AKTIF');
        const activeSpIppnu = unitSps.find((s) => s.organization === 'IPPNU' && s.status === 'AKTIF');
        const latestSpIpnu = unitSps.find((s) => s.organization === 'IPNU');
        const latestSpIppnu = unitSps.find((s) => s.organization === 'IPPNU');

        // Sync leaderIpnu / leaderIppnu from member Ketua or unit officer (single source, excluding Wakil Ketua)
        const memberKetuaIpnu = unitMembers.find(
          (m) => m.gender === 'L' && isMainKetuaPosition(m.position)
        );
        const memberKetuaIppnu = unitMembers.find(
          (m) => m.gender === 'P' && isMainKetuaPosition(m.position)
        );
        const officerKetuaIpnu = unitOfficers.find(
          (o) => o.organization === 'IPNU' && isMainKetuaPosition(o.position)
        );
        const officerKetuaIppnu = unitOfficers.find(
          (o) => o.organization === 'IPPNU' && isMainKetuaPosition(o.position)
        );

        const nextLeaderIpnu = memberKetuaIpnu?.fullName || officerKetuaIpnu?.fullName || u.leaderIpnu;
        const nextLeaderIppnu = memberKetuaIppnu?.fullName || officerKetuaIppnu?.fullName || u.leaderIppnu;

        const nextSpIpnuStatus = activeSpIpnu
          ? 'AKTIF'
          : latestSpIpnu
          ? latestSpIpnu.status
          : u.spIpnuStatus;
        const nextSpIppnuStatus = activeSpIppnu
          ? 'AKTIF'
          : latestSpIppnu
          ? latestSpIppnu.status
          : u.spIppnuStatus;

        const effectiveMembersCount = unitMembers.length;
        const activeMembersCount = unitMembers.filter(
          (m) => (m.membershipStatus || 'Aktif') === 'Aktif'
        ).length;
        const effectiveOfficersCount = Math.max(u.officersCount, unitOfficers.length);
        const effectiveActivitiesCount = Math.max(u.activitiesCount, unitActs.length);

        const score = calculateProportionalCompletenessScore(
          {
            leaderIpnu: nextLeaderIpnu,
            leaderIppnu: nextLeaderIppnu,
            address: u.address,
            officersCount: effectiveOfficersCount,
            membersCount: activeMembersCount,
            spIpnuStatus: nextSpIpnuStatus,
            spIppnuStatus: nextSpIppnuStatus,
            activitiesCount: effectiveActivitiesCount,
            hasDocumentation:
              unitActs.some(
                (a) => (a.photos && a.photos.length > 0) || !!a.imageUrl || !!a.coverImage
              ) || effectiveActivitiesCount > 0,
            documentedActivitiesCount: unitActs.filter(
              (a) => (a.photos && a.photos.length > 0) || !!a.imageUrl || !!a.coverImage
            ).length,
            socialLinks: u.socialLinks,
          },
          weights
        );
        const grade = getCompletenessGrade(score);

        if (
          u.leaderIpnu !== nextLeaderIpnu ||
          u.leaderIppnu !== nextLeaderIppnu ||
          u.spIpnuStatus !== nextSpIpnuStatus ||
          u.spIppnuStatus !== nextSpIppnuStatus ||
          u.membersCount !== effectiveMembersCount ||
          u.officersCount !== effectiveOfficersCount ||
          u.activitiesCount !== effectiveActivitiesCount ||
          u.completenessScore !== score ||
          u.completenessGrade !== grade
        ) {
          hasChanges = true;
          return {
            ...u,
            leaderIpnu: nextLeaderIpnu,
            leaderIppnu: nextLeaderIppnu,
            spIpnuStatus: nextSpIpnuStatus,
            spIppnuStatus: nextSpIppnuStatus,
            spIpnuNumber: activeSpIpnu?.spNumber || latestSpIpnu?.spNumber || u.spIpnuNumber,
            spIppnuNumber: activeSpIppnu?.spNumber || latestSpIppnu?.spNumber || u.spIppnuNumber,
            membersCount: effectiveMembersCount,
            officersCount: effectiveOfficersCount,
            activitiesCount: effectiveActivitiesCount,
            completenessScore: score,
            completenessGrade: grade,
          };
        }
        return u;
      });

      return hasChanges ? nextUnits : prevUnits;
    });
  }, [members, officers, activities, spDocuments, weights]);

  const recalculateAllUnitScores = () => {
    setUnits((prevUnits) =>
      prevUnits.map((u) => {
        const unitMembers = members.filter(
          (m) => m.unitId === u.id || (m.unitName && m.unitName.toLowerCase() === u.name.toLowerCase())
        );
        const unitOfficers = officers.filter((o) => o.unitId === u.id);
        const unitActs = activities.filter((a) => a.unitId === u.id);
        const unitSps = spDocuments.filter((s) => s.unitId === u.id && s.status === 'AKTIF');

        const effectiveMembersCount = unitMembers.length;
        const activeMembersCount = unitMembers.filter(
          (m) => (m.membershipStatus || 'Aktif') === 'Aktif'
        ).length;
        const effectiveOfficersCount = Math.max(u.officersCount, unitOfficers.length);
        const effectiveActivitiesCount = Math.max(u.activitiesCount, unitActs.length);

        const score = calculateProportionalCompletenessScore(
          {
            leaderIpnu: u.leaderIpnu,
            leaderIppnu: u.leaderIppnu,
            address: u.address,
            officersCount: effectiveOfficersCount,
            membersCount: activeMembersCount,
            spIpnuStatus: unitSps.some((s) => s.organization === 'IPNU') ? 'AKTIF' : u.spIpnuStatus,
            spIppnuStatus: unitSps.some((s) => s.organization === 'IPPNU') ? 'AKTIF' : u.spIppnuStatus,
            activitiesCount: effectiveActivitiesCount,
            hasDocumentation:
              unitActs.some(
                (a) => (a.photos && a.photos.length > 0) || !!a.imageUrl || !!a.coverImage
              ) || effectiveActivitiesCount > 0,
            documentedActivitiesCount: unitActs.filter(
              (a) => (a.photos && a.photos.length > 0) || !!a.imageUrl || !!a.coverImage
            ).length,
            socialLinks: u.socialLinks,
          },
          weights
        );
        const grade = getCompletenessGrade(score);

        return {
          ...u,
          membersCount: effectiveMembersCount,
          officersCount: effectiveOfficersCount,
          activitiesCount: effectiveActivitiesCount,
          completenessScore: score,
          completenessGrade: grade,
          lastUpdated: new Date().toISOString().split('T')[0],
        };
      })
    );
  };

  // Server-backed Authentication (strict verification, zero client password bypass)
  const login = async (
    username: string,
    password?: string,
    onError?: (message: string) => void
  ): Promise<boolean> => {
    const cleanUser = username.trim().toLowerCase();
    if (!cleanUser || !password) {
      const msg = 'Username dan kata sandi wajib diisi';
      onError?.(msg);
      showToast(msg, 'error');
      return false;
    }

    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ username: cleanUser, password }),
      });

      const contentType = String(res.headers.get('content-type') || '').toLowerCase();
      const payload = contentType.includes('application/json')
        ? await res.json().catch(() => null)
        : null;
      if (!res.ok || !payload?.user || !payload?.token) {
        const msg =
          payload?.error ||
          (!payload
            ? `Server login mengembalikan HTTP ${res.status} (respons bukan JSON).`
            : 'Username atau kata sandi tidak sesuai');
        onError?.(msg);
        showToast(msg, 'error');
        return false;
      }

      activeServerSessionToken = payload.token;
      setSessionHint(true);
      const loggedUser: UserAccount = {
        ...payload.user,
        scopeId: payload.scopeId || payload.user.scopeId || payload.user.targetUnitId,
        targetUnitId: payload.user.targetUnitId || payload.scopeId,
      };
      currentUserRef.current = loggedUser;
      setCurrentUser(loggedUser);
      setImpersonatedBy(null);
      setAuthCheckStatus('authenticated');
      stateEtagRef.current = '';
      await refreshStateFromServer(true);
      logActivity('Login Pengguna', loggedUser.fullName, `Berhasil masuk dengan peran ${loggedUser.role}`);
      showToast(`Selamat datang, ${loggedUser.fullName}!`, 'success');
      return true;
    } catch {
      const msg = 'Tidak dapat terhubung ke server autentikasi';
      onError?.(msg);
      showToast(msg, 'error');
      return false;
    }
  };

  const loginWithGoogle = async (): Promise<boolean> => {
    try {
      const [{ signInWithPopup }, fb] = await Promise.all([
        import('firebase/auth'),
        loadFirebaseClient(),
      ]);
      const result = await signInWithPopup(fb.auth, fb.googleAuthProvider);
      const fbUser = result.user;
      const token = await fbUser.getIdToken();
      fb.setAuthToken(token);
      hasActiveFirebaseSession = true;
      setSessionHint(true);
      setAuthCheckStatus('authenticated');

      await fetch('/api/auth/sync', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          fullName: fbUser.displayName || fbUser.email || 'Pengurus Google',
        }),
      });

      const emailLower = (fbUser.email || '').toLowerCase();
      const matchedAccount = users.find((u) => u.email?.toLowerCase() === emailLower);

      const activeAccount: UserAccount = matchedAccount
        ? {
            ...matchedAccount,
            lastLogin: new Date().toISOString().replace('T', ' ').substring(0, 16),
          }
        : {
            id: `fb-${fbUser.uid.slice(0, 8)}`,
            username: emailLower.split('@')[0] || 'operator',
            fullName: fbUser.displayName || 'Operator Google',
            email: fbUser.email || '',
            role: 'operator_ranting',
            isActive: true,
            createdAt: new Date().toISOString().split('T')[0],
            lastLogin: new Date().toISOString().replace('T', ' ').substring(0, 16),
          };

      setCurrentUser(activeAccount);
      logActivity('Login Google OAuth', activeAccount.fullName, `Masuk via Google (${fbUser.email})`);
      showToast(`Selamat datang, ${activeAccount.fullName}!`, 'success');
      return true;
    } catch (error) {
      console.error('Google Sign-In error:', error);
      showToast('Login Google dibatalkan atau gagal', 'warning');
      return false;
    }
  };

  // Switch user perspective strictly restricted to super_admin via server endpoint
  const quickLogin = async (userId: string): Promise<void> => {
    if (!isSuperAdmin(currentUser) && !impersonatedBy) {
      showToast('Akses ditolak: Fitur ini khusus super_admin', 'error');
      return;
    }
    try {
      const res = await fetch('/api/auth/switch-role', {
        method: 'POST',
        credentials: 'include',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ targetUserId: userId }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload?.user || !payload?.token) {
        showToast(payload?.error || 'Gagal beralih perspektif akun', 'error');
        return;
      }
      activeServerSessionToken = payload.token;
      const switchedUser: UserAccount = {
        ...payload.user,
        scopeId: payload.scopeId || payload.user.scopeId || payload.user.targetUnitId,
        targetUnitId: payload.user.targetUnitId || payload.scopeId,
      };
      currentUserRef.current = switchedUser;
      setCurrentUser(switchedUser);
      setImpersonatedBy(payload.impersonatedBy || null);
      stateEtagRef.current = '';
      await refreshStateFromServer(true);
      logActivity('Switch Role', payload.user.fullName, `Beralih perspektif ke ${payload.user.role}`);
      showToast(`Beralih ke akun ${payload.user.fullName}`, 'success');
    } catch {
      showToast('Gagal menghubungi server untuk ganti perspektif', 'error');
    }
  };

  const logout = () => {
    if (currentUser) {
      logActivity('Logout Pengguna', currentUser.fullName, 'Keluar dari sesi');
    }
    fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
      headers: getAuthHeaders(),
    }).catch(() => {});
    try {
      window.sessionStorage.removeItem('pac_nu_view_mode');
    } catch {
      // ignore storage errors
    }
    activeServerSessionToken = null;
    setSessionHint(false);
    if (hasActiveFirebaseSession) {
      hasActiveFirebaseSession = false;
      Promise.all([import('firebase/auth'), loadFirebaseClient()])
        .then(([{ signOut }, fb]) => {
          fb.setAuthToken(null);
          return signOut(fb.auth);
        })
        .catch(() => {});
    }
    currentUserRef.current = null;
    setCurrentUser(null);
    setImpersonatedBy(null);
    setAuthCheckStatus('unauthenticated');
    publicCatalogFetchedAtRef.current = 0;
    stateEtagRef.current = '';
    refreshStateFromServer(true).catch(() => {});
    showToast('Anda telah berhasil keluar sistem', 'info');
  };

  const updateOwnAccount = async (payload: {
    currentPassword: string;
    newUsername?: string;
    newFullName?: string;
    newEmail?: string;
    newPassword?: string;
  }): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = await fetchWithAuth('/api/auth/account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok || !data?.user) {
        const errMsg = data?.error || `Gagal memperbarui akun (HTTP ${res.status})`;
        showToast(errMsg, 'error');
        return { ok: false, error: errMsg };
      }

      if (data.token) {
        activeServerSessionToken = data.token;
      }

      const updatedSafeUser: UserAccount = {
        ...data.user,
        scopeId: data.user.scopeId || data.user.targetUnitId,
        targetUnitId: data.user.targetUnitId || data.user.scopeId,
      };

      const nextUsers = users.map((u) =>
        u.id === updatedSafeUser.id ? { ...u, ...updatedSafeUser } : u
      );
      lastRemoteRef.current.users = nextUsers;
      setCurrentUser(updatedSafeUser);
      setUsers(nextUsers);

      try {
        syncChannel?.postMessage({
          type: 'COLLECTION_UPDATE',
          key: 'users',
          data: nextUsers,
        });
      } catch {
        // ignore BroadcastChannel errors
      }

      logActivity('Pengaturan Akun', updatedSafeUser.username, 'Memperbarui kredensial/profil akun');
      showToast('Pengaturan akun berhasil diperbarui di server!', 'success');
      return { ok: true };
    } catch {
      const errMsg = 'Tidak dapat terhubung ke server untuk memperbarui akun';
      showToast(errMsg, 'error');
      return { ok: false, error: errMsg };
    }
  };

  const deleteRecordFromServer = (
    collection: string,
    id: string,
    nextFilteredList: unknown,
    rollbackFn?: () => void
  ): void => {
    const cleanId = String(id || '').trim();
    if (!cleanId) return;

    // Batalkan PATCH tertunda untuk koleksi ini agar tidak menimpa/menghidupkan ulang item yang dihapus
    const queuedTimer = persistTimers.get(collection);
    if (queuedTimer !== undefined) {
      window.clearTimeout(queuedTimer);
      persistTimers.delete(collection);
    }
    pendingPersists.delete(collection);

    // Tandai referensi lokal & hapus dari cache publik segera
    lastRemoteRef.current[collection] = nextFilteredList;
    recordLocalTombstones(collection, [cleanId]);
    removeIdFromPublicCache(collection, cleanId);

    try {
      syncChannel?.postMessage({ type: 'COLLECTION_DELETE', key: collection, id: cleanId });
    } catch {
      // ignore BroadcastChannel errors
    }

    if (!currentUserRef.current && !activeServerSessionToken) return;

    setSyncStatus('syncing');
    void (async () => {
      try {
        let res = await fetchWithAuth(
          `/api/collections/${encodeURIComponent(collection)}/${encodeURIComponent(cleanId)}`,
          { method: 'DELETE' }
        );
        if (res.status === 404 || res.status === 405) {
          res = await fetchWithAuth('/api/state/delete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ collection, id: cleanId }),
          });
        }
        const payload = await res.json().catch(() => ({}));
        if (!res.ok || payload?.ok === false) {
          setSyncStatus('error');
          if (rollbackFn) rollbackFn();
          showToast(
            payload?.error || `Gagal menghapus data ${collection} di server (HTTP ${res.status}).`,
            'error'
          );
          return;
        }
        const nextVer = String(payload?.version || res.headers.get('X-State-Version') || '').trim();
        const nextUpd = String(
          payload?.updatedAt || res.headers.get('X-State-Updated-At') || new Date().toISOString()
        ).trim();
        if (nextVer) {
          commitVersion(nextVer, { stateEtag: '', updatedAt: nextUpd });
        }
        setLastSyncedAt(nextUpd);
        setSyncStatus('synced');
      } catch {
        setSyncStatus('error');
        if (rollbackFn) rollbackFn();
        showToast(`Koneksi terputus saat menghapus ${collection} di server.`, 'error');
      }
    })();
  };

  // Settings & CMS (with bidirectional sync to PAC Officers when slider or historicalLeaders are edited)
  const updateSettings = (newSettings: Partial<WebsiteSettings>) => {
    const isEstafetOnlyUpdate =
      Object.keys(newSettings).length === 1 && newSettings.historicalLeaders !== undefined;
    if (!ensureMutationAllowed('edit', isEstafetOnlyUpdate ? 'supervisors' : 'settings')) return;
    setSettings((prev) => {
      const merged = { ...prev, ...newSettings };
      if (newSettings.history !== undefined && newSettings.historyText === undefined) {
        merged.historyText = newSettings.history;
      } else if (newSettings.historyText !== undefined && newSettings.history === undefined) {
        merged.history = newSettings.historyText;
      }
      const incomingNavLogo =
        newSettings.navLogoUrl ??
        newSettings.logoUrl ??
        newSettings.headerLogo ??
        newSettings.brandLogo ??
        newSettings.siteLogo ??
        newSettings.logo ??
        newSettings.navbarLogoUrl ??
        newSettings.brandLogoUrl;
      if (incomingNavLogo !== undefined) {
        merged.navLogoUrl = incomingNavLogo;
        merged.logoUrl = incomingNavLogo;
        merged.headerLogo = incomingNavLogo;
        merged.brandLogo = incomingNavLogo;
        merged.siteLogo = incomingNavLogo;
        merged.logo = incomingNavLogo;
        merged.navbarLogoUrl = incomingNavLogo;
        merged.brandLogoUrl = incomingNavLogo;
      }
      const incomingTitle = newSettings.siteTitle ?? newSettings.siteName;
      if (incomingTitle !== undefined) {
        merged.siteTitle = incomingTitle;
        merged.siteName = incomingTitle;
      }

      if (newSettings.period !== undefined && !newSettings.historicalLeaders) {
        const cleanNextPeriod = newSettings.period.replace(/^masa\s+khidmat\s*/i, '').trim();
        if (cleanNextPeriod && Array.isArray(merged.historicalLeaders)) {
          merged.historicalLeaders = merged.historicalLeaders.map((item) =>
            item.status === 'Aktif' ? { ...item, period: cleanNextPeriod } : item
          );
        }
      }
      return merged;
    });

    // If settings.period changed, keep active PAC Ketua officers' period synced automatically
    if (newSettings.period !== undefined && !newSettings.historicalLeaders) {
      const cleanNextPeriod = newSettings.period.replace(/^masa\s+khidmat\s*/i, '').trim();
      if (cleanNextPeriod) {
        setOfficers((prevOfficers) =>
          prevOfficers.map((o) => {
            if (
              !o.unitId &&
              o.status !== 'Demisioner' &&
              o.position.toLowerCase().includes('ketua') &&
              !o.position.toLowerCase().includes('wakil')
            ) {
              return normalizeOfficer({ ...o, period: cleanNextPeriod });
            }
            return o;
          })
        );
      }
    }

    // If historicalLeaders (Ketua PAC IPNU / IPPNU) was updated in CMS, sync with PAC officers
    if (newSettings.historicalLeaders) {
      const activeIpnu = newSettings.historicalLeaders.find(
        (l) => l.organization === 'IPNU' && l.status === 'Aktif'
      );
      const activeIppnu = newSettings.historicalLeaders.find(
        (l) => l.organization === 'IPPNU' && l.status === 'Aktif'
      );

      setOfficers((prevOfficers) =>
        prevOfficers.map((o) => {
          if (!o.unitId && o.position.toLowerCase().includes('ketua') && !o.position.toLowerCase().includes('wakil')) {
            if (o.organization === 'IPNU' && activeIpnu) {
              const leaderPhoto = !isPlaceholderAvatarUrl(activeIpnu.photo) ? activeIpnu.photo : '';
              const nextPhoto = leaderPhoto || resolveOfficerPhotoUrl(o, '');
              return normalizeOfficer({
                ...o,
                fullName: activeIpnu.name,
                photoUrl: nextPhoto,
                avatar: nextPhoto,
                period: activeIpnu.period || o.period,
                bio: activeIpnu.visionOrQuote || o.bio,
                description: activeIpnu.visionOrQuote || o.description,
              });
            }
            if (o.organization === 'IPPNU' && activeIppnu) {
              const leaderPhoto = !isPlaceholderAvatarUrl(activeIppnu.photo) ? activeIppnu.photo : '';
              const nextPhoto = leaderPhoto || resolveOfficerPhotoUrl(o, '');
              return normalizeOfficer({
                ...o,
                fullName: activeIppnu.name,
                photoUrl: nextPhoto,
                avatar: nextPhoto,
                period: activeIppnu.period || o.period,
                bio: activeIppnu.visionOrQuote || o.bio,
                description: activeIppnu.visionOrQuote || o.description,
              });
            }
          }
          return o;
        })
      );
    }

    // If pacOfficersSlider was updated in CMS, sync changes directly to main PAC officers database
    if (newSettings.pacOfficersSlider) {
      const incomingSlides = newSettings.pacOfficersSlider;
      setOfficers((prevOfficers) => {
        const unitOfficers = prevOfficers.filter((o) => !!o.unitId);
        const existingPacOfficers = prevOfficers.filter((o) => !o.unitId);

        const syncedPacOfficers: Officer[] = incomingSlides.map((slide, idx) => {
          const rawOfficerId = slide.id.startsWith('slide-') ? slide.id.replace('slide-', '') : slide.id;
          const match = existingPacOfficers.find(
            (o) =>
              o.id === rawOfficerId ||
              o.fullName.toLowerCase() === slide.name.toLowerCase() ||
              (o.organization === slide.organization &&
                o.position.toLowerCase() === slide.position.toLowerCase())
          );

          if (match) {
            const slidePhoto = !isPlaceholderAvatarUrl(slide.photo) ? slide.photo : '';
            const nextPhoto = slidePhoto || resolveOfficerPhotoUrl(match, '');
            return normalizeOfficer({
              ...match,
              fullName: slide.name,
              position: slide.position,
              organization: slide.organization,
              photoUrl: nextPhoto,
              avatar: nextPhoto,
              bio: slide.quote || match.bio,
              description: slide.quote || match.description,
              orderIndex: idx + 1,
              displayOrder: idx + 1,
            });
          }

          return normalizeOfficer({
            id: rawOfficerId.startsWith('pac-off-') || rawOfficerId.startsWith('off-') ? rawOfficerId : `pac-off-${Date.now()}-${idx}`,
            fullName: slide.name,
            nia: `35.25.04.2026.${String(idx + 1).padStart(2, '0')}`,
            gender: slide.organization === 'IPPNU' ? 'P' : 'L',
            position: slide.position,
            department: 'Badan Pengurus Harian',
            organization: slide.organization,
            phone: '0812-3456-7890',
            photoUrl: slide.photo,
            avatar: slide.photo,
            period: '2026 - 2028',
            status: 'Aktif',
            orderIndex: idx + 1,
            displayOrder: idx + 1,
            bio: slide.quote || `Pengurus Harian PAC ${slide.organization} Kecamatan Dukun`,
            description: slide.quote || `Pengurus Harian PAC ${slide.organization} Kecamatan Dukun`,
          });
        });

        return [...syncedPacOfficers, ...unitOfficers];
      });
    }

    logActivity('Perbarui Pengaturan Web', 'Website CMS', 'Memperbarui konfigurasi utama');
    showToast('Pengaturan website berhasil diperbarui & disinkronkan', 'success');
  };

  const saveDisplayOrderConfig = async (
    payload: DisplayOrderSavePayload
  ): Promise<{ ok: boolean; error?: string; updatedAt?: string; updatedBy?: string }> => {
    try {
      const res = await fetchWithAuth('/api/display-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.ok) {
        const errMsg = data?.error || `Gagal menyimpan perubahan (HTTP ${res.status})`;
        showToast(errMsg, 'error');
        return { ok: false, error: errMsg };
      }

      if (data.version) {
        commitVersion(String(data.version), {
          stateEtag: '',
          updatedAt: data.updatedAt,
        });
      }
      if (data.settings) {
        const nextSettings = normalizeSettings(data.settings);
        lastRemoteRef.current.settings = nextSettings;
        setSettings(nextSettings);
      }
      if (Array.isArray(data.officers)) {
        const nextOfficers = sortByDisplayOrder((data.officers as Officer[]).map(normalizeOfficer));
        lastRemoteRef.current.officers = nextOfficers;
        setOfficers(nextOfficers);
      }
      if (Array.isArray(data.units)) {
        const nextUnits = sortByDisplayOrder((data.units as UnitOrganization[]).map(normalizeUnit));
        lastRemoteRef.current.units = nextUnits;
        setUnits(nextUnits);
      }
      writePublicCache({
        settings: data.settings,
        officers: Array.isArray(data.officers)
          ? sortByDisplayOrder((data.officers as Officer[]).map(normalizeOfficer))
          : undefined,
        units: Array.isArray(data.units)
          ? sortByDisplayOrder((data.units as UnitOrganization[]).map(normalizeUnit))
          : undefined,
      });

      // Broadcast updated collections to other tabs immediately
      try {
        if (data.settings) syncChannel?.postMessage({ type: 'COLLECTION_UPDATE', key: 'settings', data: data.settings });
        if (Array.isArray(data.officers)) syncChannel?.postMessage({ type: 'COLLECTION_UPDATE', key: 'officers', data: data.officers });
        if (Array.isArray(data.units)) syncChannel?.postMessage({ type: 'COLLECTION_UPDATE', key: 'units', data: data.units });
      } catch {
        // ignore BroadcastChannel errors
      }

      logActivity(
        'Urutan & Nama Tampil',
        'Konfigurasi Publik & Direktori',
        'Menyimpan urutan menu/bagian, pengurus PAC, dan ranting/PK ke KV/D1'
      );
      showToast('Urutan & nama tampil berhasil disimpan ke server!', 'success');
      return {
        ok: true,
        updatedAt: data.updatedAt,
        updatedBy: data.updatedBy,
      };
    } catch (err: any) {
      const errMsg = err?.message || 'Tidak dapat terhubung ke server untuk menyimpan urutan tampil';
      showToast(errMsg, 'error');
      return { ok: false, error: errMsg };
    }
  };

  const addSlide = (slide: Omit<HeroSlide, 'id'>) => {
    if (!ensureMutationAllowed('create', 'settings')) return;
    const newSlide: HeroSlide = {
      ...slide,
      id: 'slide-' + Date.now(),
    };
    setSlides((prev) => [...prev, newSlide]);
    logActivity('Tambah Slide Banner', newSlide.title);
    showToast('Slide banner berhasil ditambahkan', 'success');
  };

  const updateSlide = (id: string, updated: Partial<HeroSlide>) => {
    if (!ensureMutationAllowed('edit', 'settings')) return;
    setSlides((prev) => prev.map((s) => (s.id === id ? { ...s, ...updated } : s)));
    logActivity('Perbarui Slide Banner', `ID: ${id}`);
    showToast('Slide banner berhasil diperbarui', 'success');
  };

  const deleteSlide = (id: string) => {
    if (!ensureMutationAllowed('delete', 'settings')) return;
    const prevSnapshot = slides;
    const nextSlides = prevSnapshot.filter((s) => s.id !== id);
    setSlides(nextSlides);
    deleteRecordFromServer('slides', id, nextSlides, () => setSlides(prevSnapshot));
    logActivity('Hapus Slide Banner', `ID: ${id}`);
    showToast('Slide banner berhasil dihapus', 'info');
  };

  // Units
  const addUnit = (unitData: Omit<UnitOrganization, 'id' | 'completenessScore' | 'completenessGrade' | 'lastUpdated'>) => {
    if (!ensureMutationAllowed('create', 'branches')) return;
    const id = (unitData.type === 'RANTING' ? 'pr-' : 'pk-') + unitData.name.toLowerCase().replace(/[^a-z0-9]/g, '-').slice(0, 20) + '-' + Date.now().toString().slice(-3);
    const score = calculateProportionalCompletenessScore(
      {
        leaderIpnu: unitData.leaderIpnu,
        leaderIppnu: unitData.leaderIppnu,
        address: unitData.address,
        officersCount: unitData.officersCount || 0,
        membersCount: 0,
        spIpnuStatus: unitData.spIpnuStatus,
        spIppnuStatus: unitData.spIppnuStatus,
        activitiesCount: unitData.activitiesCount || 0,
        hasDocumentation: (unitData.activitiesCount || 0) > 0,
        socialLinks: unitData.socialLinks,
      },
      weights
    );
    const grade = getCompletenessGrade(score);

    const newUnit: UnitOrganization = {
      ...unitData,
      id,
      membersCount: 0,
      completenessScore: score,
      completenessGrade: grade,
      lastUpdated: new Date().toISOString().split('T')[0],
    };
    setUnits((prev) => [newUnit, ...prev]);
    logActivity('Tambah Organisasi Ranting/PK', newUnit.name, `Tipe: ${newUnit.type}`);
    showToast(`Berhasil menambahkan ${newUnit.name}`, 'success');
  };

  const updateUnit = (id: string, updated: Partial<UnitOrganization>) => {
    const isSelfBranchEdit =
      isBranchRole(currentUser) &&
      !!getUserScopeId(currentUser) &&
      id === getUserScopeId(currentUser) &&
      (canAccessTab(currentUser, 'branches') ||
        canAccessTab(currentUser, 'sp') ||
        canAccessTab(currentUser, 'members') ||
        canAccessTab(currentUser, 'pac-officers') ||
        canAccessTab(currentUser, 'activities'));
    if (isSelfBranchEdit) {
      if (isUserReadOnly(currentUser)) {
        showToast('Akun Anda berada dalam mode Baca Saja (hanya lihat) dari Super Admin', 'warning');
        return;
      }
      if (!canUserEdit(currentUser)) {
        showToast('Izin mengubah data dinonaktifkan untuk akun Anda', 'warning');
        return;
      }
    } else if (!ensureMutationAllowed('edit', 'branches')) {
      return;
    }
    setUnits((prev) =>
      prev.map((u) => {
        if (u.id === id) {
          const targetName = (updated.name || u.name).toLowerCase();
          const actualMembersCount = members.filter(
            (m) => m.unitId === id || (m.unitName && m.unitName.toLowerCase() === targetName)
          ).length;
          const safeUpdated = isSelfBranchEdit
            ? {
                ...updated,
                activeStatus: u.activeStatus,
                statusNotes: u.statusNotes,
              }
            : updated;
          const merged = {
            ...u,
            ...safeUpdated,
            membersCount: actualMembersCount,
            lastUpdated: new Date().toISOString().split('T')[0],
          };
          const unitMembersForUnit = members.filter(
            (m) => m.unitId === id || (m.unitName && m.unitName.toLowerCase() === targetName)
          );
          const activeMembersCount = unitMembersForUnit.filter(
            (m) => (m.membershipStatus || 'Aktif') === 'Aktif'
          ).length;
          const unitActs = activities.filter((a) => a.unitId === id);
          const documentedActivitiesCount = unitActs.filter(
            (a) => (a.photos && a.photos.length > 0) || !!a.imageUrl || !!a.coverImage
          ).length;
          const score = calculateProportionalCompletenessScore(
            {
              leaderIpnu: merged.leaderIpnu,
              leaderIppnu: merged.leaderIppnu,
              address: merged.address,
              officersCount: merged.officersCount,
              membersCount: activeMembersCount,
              spIpnuStatus: merged.spIpnuStatus,
              spIppnuStatus: merged.spIppnuStatus,
              activitiesCount: merged.activitiesCount,
              hasDocumentation: documentedActivitiesCount > 0 || merged.activitiesCount > 0,
              documentedActivitiesCount,
              socialLinks: merged.socialLinks,
            },
            weights
          );
          const grade = getCompletenessGrade(score);
          return {
            ...merged,
            completenessScore: score,
            completenessGrade: grade,
          };
        }
        return u;
      })
    );

    // Propagate unitName / leader changes to related records in real time (anti-dobel Ketua)
    if (updated.name) {
      setMembers((prev) => prev.map((m) => (m.unitId === id ? { ...m, unitName: updated.name! } : m)));
      if (!isBranchRole(currentUser) || canAccessTab(currentUser, 'pac-officers')) {
        setOfficers((prev) => {
          const hasMatch = prev.some((o) => o.unitId === id && o.unitName !== updated.name);
          return hasMatch ? prev.map((o) => (o.unitId === id ? { ...o, unitName: updated.name! } : o)) : prev;
        });
      }
      setSpDocuments((prev) => prev.map((s) => (s.unitId === id ? { ...s, unitName: updated.name! } : s)));
      setActivities((prev) =>
        prev.map((a) => (a.unitId === id ? { ...a, unitName: updated.name!, organizer: updated.name! } : a))
      );
      if (isAdminRole(currentUser)) {
        setUsers((prev) => prev.map((usr) => (usr.targetUnitId === id ? { ...usr, targetUnitName: updated.name! } : usr)));
      }
    }

    if (updated.leaderIpnu !== undefined || updated.leaderIppnu !== undefined) {
      const nextIpnu = updated.leaderIpnu !== undefined ? updated.leaderIpnu.trim() : undefined;
      const nextIppnu = updated.leaderIppnu !== undefined ? updated.leaderIppnu.trim() : undefined;

      if (!isBranchRole(currentUser) || canAccessTab(currentUser, 'pac-officers')) {
        setOfficers((prev) => {
          let changed = false;
          const next = prev.map((o) => {
            if (o.unitId !== id || !isMainKetuaPosition(o.position)) return o;
            if (o.organization === 'IPNU' && nextIpnu !== undefined && o.fullName !== nextIpnu) {
              changed = true;
              return { ...o, fullName: nextIpnu };
            }
            if (o.organization === 'IPPNU' && nextIppnu !== undefined && o.fullName !== nextIppnu) {
              changed = true;
              return { ...o, fullName: nextIppnu };
            }
            return o;
          });
          return changed ? next : prev;
        });
      }

      setMembers((prev) => {
        let changed = false;
        const targetUnitRef = units.find((u) => u.id === id);
        const next = prev.map((m) => {
          const inUnit = m.unitId === id || (targetUnitRef && matchesUnitScope(m, targetUnitRef));
          if (!inUnit) return m;
          const targetLeader =
            m.gender === 'L' ? nextIpnu : m.gender === 'P' ? nextIppnu : undefined;
          if (targetLeader === undefined) return m;
          const matchesName =
            targetLeader.length > 0 &&
            m.fullName.trim().toLowerCase() === targetLeader.toLowerCase();
          if (matchesName && !isMainKetuaPosition(m.position)) {
            changed = true;
            return { ...m, position: 'Ketua' };
          }
          if (!matchesName && isMainKetuaPosition(m.position)) {
            changed = true;
            return { ...m, position: 'Anggota' };
          }
          return m;
        });
        return changed ? next : prev;
      });
    }

    logActivity('Perbarui Data Ranting/PK', `ID: ${id}`);
    showToast('Data ranting/komisariat berhasil disimpan & disinkronkan', 'success');
  };

  const deleteUnit = (id: string) => {
    if (!ensureMutationAllowed('delete', 'branches')) return;
    const prevSnapshot = units;
    const target = prevSnapshot.find((u) => u.id === id);
    const nextUnits = prevSnapshot.filter((u) => u.id !== id);
    setUnits(nextUnits);
    deleteRecordFromServer('units', id, nextUnits, () => setUnits(prevSnapshot));
    logActivity('Hapus Ranting/PK', target ? target.name : id);
    showToast('Ranting/Komisariat berhasil dihapus', 'info');
  };

  // Keep settings.pacOfficersSlider 100% synchronized with local PAC officer edits (never overwrite remote on read)
  useEffect(() => {
    if (!hasInitializedFromApi.current || !hasRemoteLoadedRef.current) return;
    if (!isAdminRole(currentUserRef.current)) return;
    if (lastRemoteRef.current.officers === officers) return;

    const pacOnly = officers
      .filter((o) => !o.unitId)
      .sort((a, b) => (a.displayOrder ?? a.orderIndex ?? 99) - (b.displayOrder ?? b.orderIndex ?? 99));

    if (pacOnly.length === 0) return;

    const syncedSlides = pacOnly.map((o) => {
      const org = inferOfficerOrganization(o);
      return {
        id: `slide-${o.id}`,
        name: o.fullName,
        position: o.position,
        organization: org,
        photo: resolveOfficerPhotoUrl(o, getOfficerFallbackAvatar(org)),
        quote:
          o.bio ||
          o.description ||
          `Pengurus Harian PAC ${org} Kecamatan Dukun`,
      };
    });

    setSettings((prev) => {
      const current = prev.pacOfficersSlider || [];
      const isSame =
        current.length === syncedSlides.length &&
        current.every(
          (c, i) =>
            c.id === syncedSlides[i].id &&
            c.name === syncedSlides[i].name &&
            c.position === syncedSlides[i].position &&
            c.organization === syncedSlides[i].organization &&
            c.photo === syncedSlides[i].photo &&
            c.quote === syncedSlides[i].quote
        );

      if (isSame) return prev;
      return {
        ...prev,
        pacOfficersSlider: syncedSlides,
      };
    });
  }, [officers]);

  // Helper to sync PAC Officer changes into settings.pacOfficersSlider and settings.historicalLeaders
  const syncPacOfficerToSettings = (officer: Officer, isDeleted = false) => {
    if (officer.unitId) return; // Only PAC officers
    const fallback = getOfficerFallbackAvatar(officer.organization);
    const photo = resolveOfficerPhotoUrl(officer, fallback);
    const quote = officer.bio || officer.description || `Pengurus Harian PAC ${officer.organization} Kecamatan Dukun`;
    const org: 'IPNU' | 'IPPNU' = officer.organization === 'IPPNU' ? 'IPPNU' : 'IPNU';

    setSettings((prev) => {
      // Sync settings.historicalLeaders if this PAC officer is Ketua IPNU or Ketua IPPNU
      const rawLeaders = [...(prev.historicalLeaders || [])];
      const isMainKetua =
        officer.position.toLowerCase().includes('ketua') &&
        !officer.position.toLowerCase().includes('wakil');

      const cleanSettingsPeriod = (prev.period || '').replace(/^masa\s+khidmat\s*/i, '').trim();

      if (!isDeleted && isMainKetua) {
        const existingActive = rawLeaders.find(
          (l) => l.organization === org && l.status === 'Aktif'
        );
        const withoutDuplicateActive = rawLeaders.filter(
          (l) => !(l.organization === org && l.status === 'Aktif')
        );
        const updatedActive = existingActive
          ? {
              ...existingActive,
              name: officer.fullName,
              period: cleanSettingsPeriod || officer.period || existingActive.period,
              photo: photo || existingActive.photo,
              visionOrQuote: quote || existingActive.visionOrQuote,
            }
          : {
              id: `hl-${officer.id}`,
              name: officer.fullName,
              period: cleanSettingsPeriod || officer.period || '2024 - 2026',
              organization: org,
              photo,
              visionOrQuote: quote,
              status: 'Aktif' as const,
              originUnit: `PAC ${org} Dukun`,
            };

        return {
          ...prev,
          historicalLeaders: [updatedActive, ...withoutDuplicateActive],
        };
      }

      return prev;
    });
  };

  // Officers
  const addOfficer = (officerData: Omit<Officer, 'id'>) => {
    if (!ensureMutationAllowed('create', 'pac-officers')) return;
    const newOfficer = normalizeOfficer({
      ...officerData,
      id: 'off-' + Date.now(),
    });
    setOfficers((prev) => [...prev, newOfficer]);

    if (!newOfficer.unitId) {
      syncPacOfficerToSettings(newOfficer, false);
    } else {
      setUnits((prev) =>
        prev.map((u) => {
          if (u.id === newOfficer.unitId) {
            const isKetua = newOfficer.position.toLowerCase().includes('ketua') && !newOfficer.position.toLowerCase().includes('wakil');
            return {
              ...u,
              officersCount: u.officersCount + 1,
              leaderIpnu: isKetua && newOfficer.organization === 'IPNU' ? newOfficer.fullName : u.leaderIpnu,
              leaderIppnu: isKetua && newOfficer.organization === 'IPPNU' ? newOfficer.fullName : u.leaderIppnu,
              lastUpdated: new Date().toISOString().split('T')[0],
            };
          }
          return u;
        })
      );
    }

    logActivity('Tambah Pengurus', newOfficer.fullName, `${newOfficer.position} - ${newOfficer.organization}`);
    showToast(`Pengurus ${newOfficer.fullName} berhasil ditambahkan & disinkronkan`, 'success');
  };

  const updateOfficer = (id: string, updated: Partial<Officer>) => {
    if (!ensureMutationAllowed('edit', 'pac-officers')) return;
    const existingOfficer = officers.find((o) => o.id === id);
    const clearPhotoFlag = Boolean((updated as any).clearPhoto);
    const buildMergedOfficer = (o: Officer): Officer => {
      const hasPhotoUpdate = updated.photoUrl !== undefined || updated.avatar !== undefined;
      const nextPhotoRaw =
        updated.photoUrl !== undefined
          ? updated.photoUrl
          : updated.avatar !== undefined
          ? updated.avatar
          : o.photoUrl || o.avatar;
      const clearedPhoto = hasPhotoUpdate && !String(nextPhotoRaw || '').trim();
      const merged = normalizeOfficer({
        ...o,
        ...updated,
        photoUrl: nextPhotoRaw,
        avatar: nextPhotoRaw,
        photoFileId:
          updated.photoFileId !== undefined
            ? updated.photoFileId
            : clearedPhoto
            ? ''
            : o.photoFileId,
        photoViewUrl:
          updated.photoViewUrl !== undefined
            ? updated.photoViewUrl
            : clearedPhoto
            ? ''
            : o.photoViewUrl,
        socialLinks: updated.socialLinks !== undefined ? updated.socialLinks : o.socialLinks,
        bio:
          updated.bio !== undefined
            ? updated.bio
            : updated.description !== undefined
            ? updated.description
            : o.bio || o.description,
        description:
          updated.description !== undefined
            ? updated.description
            : updated.bio !== undefined
            ? updated.bio
            : o.description || o.bio,
        orderIndex: updated.orderIndex ?? updated.displayOrder ?? o.orderIndex ?? o.displayOrder,
        displayOrder: updated.displayOrder ?? updated.orderIndex ?? o.displayOrder ?? o.orderIndex,
      });
      if (clearPhotoFlag) {
        return { ...merged, clearPhoto: true } as Officer;
      }
      return merged;
    };

    const updatedFullOfficer = existingOfficer ? buildMergedOfficer(existingOfficer) : null;
    setOfficers((prev) => prev.map((o) => (o.id === id ? buildMergedOfficer(o) : o)));

    if (updatedFullOfficer) {
      const off = updatedFullOfficer;
      if (!off.unitId) {
        syncPacOfficerToSettings(off, false);
      } else {
        setUnits((prev) =>
          prev.map((u) => {
            if (u.id === off.unitId) {
              const isKetua = off.position.toLowerCase().includes('ketua') && !off.position.toLowerCase().includes('wakil');
              return {
                ...u,
                leaderIpnu: isKetua && off.organization === 'IPNU' ? off.fullName : u.leaderIpnu,
                leaderIppnu: isKetua && off.organization === 'IPPNU' ? off.fullName : u.leaderIppnu,
                lastUpdated: new Date().toISOString().split('T')[0],
              };
            }
            return u;
          })
        );
      }
    }

    logActivity('Perbarui Pengurus', `ID: ${id}`);
    showToast('Data pengurus berhasil diperbarui & disinkronkan di seluruh halaman', 'success');
  };

  const deleteOfficer = (id: string) => {
    if (!ensureMutationAllowed('delete', 'pac-officers')) return;
    const prevSnapshot = officers;
    const target = prevSnapshot.find((o) => o.id === id);
    const nextOfficers = prevSnapshot.filter((o) => o.id !== id);
    setOfficers(nextOfficers);
    deleteRecordFromServer('officers', id, nextOfficers, () => setOfficers(prevSnapshot));
    if (target) {
      if (!target.unitId) {
        syncPacOfficerToSettings(target, true);
      } else {
        setUnits((prev) =>
          prev.map((u) =>
            u.id === target.unitId
              ? { ...u, officersCount: Math.max(0, u.officersCount - 1), lastUpdated: new Date().toISOString().split('T')[0] }
              : u
          )
        );
      }
    }
    logActivity('Hapus Pengurus', target ? target.fullName : id);
    showToast('Data pengurus berhasil dihapus', 'info');
  };

  // Members
  const addMember = (memberData: Omit<Member, 'id' | 'createdAt'>): { success: boolean; error?: string } => {
    if (!ensureMutationAllowed('create', 'members')) {
      return { success: false, error: 'Izin menambah anggota dibatasi oleh Super Admin' };
    }
    const existingNias = members.map((m) => m.nia);
    const val = validateNia(memberData.nia, existingNias);
    if (!val.isValid) {
      showToast(val.message || 'NIA tidak valid', 'error');
      return { success: false, error: val.message };
    }

    const newMember = normalizeMember({
      ...memberData,
      id: 'mem-' + Date.now() + Math.random().toString(36).substring(2, 5),
      createdAt: new Date().toISOString().split('T')[0],
    });
    const isNewKetua = isMainKetuaPosition(newMember.position);
    const memberOrg: 'IPNU' | 'IPPNU' = newMember.gender === 'P' ? 'IPPNU' : 'IPNU';

    setMembers((prev) => {
      const sanitizedPrev = isNewKetua
        ? prev.map((m) =>
            m.unitId === newMember.unitId &&
            m.gender === newMember.gender &&
            isMainKetuaPosition(m.position)
              ? { ...m, position: 'Anggota' }
              : m
          )
        : prev;
      return [newMember, ...sanitizedPrev];
    });
    setUnits((prev) =>
      prev.map((u) =>
        u.id === newMember.unitId
          ? {
              ...u,
              membersCount: u.membersCount + 1,
              leaderIpnu: isNewKetua && memberOrg === 'IPNU' ? newMember.fullName : u.leaderIpnu,
              leaderIppnu: isNewKetua && memberOrg === 'IPPNU' ? newMember.fullName : u.leaderIppnu,
              lastUpdated: new Date().toISOString().split('T')[0],
            }
          : u
      )
    );
    if (isNewKetua && (!isBranchRole(currentUser) || canAccessTab(currentUser, 'pac-officers'))) {
      setOfficers((prev) => {
        let changed = false;
        const next = prev.map((o) => {
          if (
            o.unitId === newMember.unitId &&
            o.organization === memberOrg &&
            isMainKetuaPosition(o.position) &&
            o.fullName !== newMember.fullName
          ) {
            changed = true;
            return { ...o, fullName: newMember.fullName };
          }
          return o;
        });
        return changed ? next : prev;
      });
    }
    logActivity('Input Anggota Baru', newMember.fullName, `NIA: ${newMember.nia} (${newMember.unitName})`);
    showToast(`Anggota ${newMember.fullName} berhasil didaftarkan`, 'success');
    return { success: true };
  };

  const bulkAddMembers = (newMemberList: Omit<Member, 'id' | 'createdAt'>[]) => {
    if (!ensureMutationAllowed('create', 'members')) {
      return { addedCount: 0, errors: ['Akses menambah anggota dibatasi oleh Super Admin'] };
    }
    const currentNias = new Set(members.map((m) => m.nia.toLowerCase()));
    const validToAdd: Member[] = [];
    const errors: string[] = [];

    newMemberList.forEach((item, idx) => {
      const niaLower = item.nia.trim().toLowerCase();
      if (!niaLower) {
        errors.push(`Baris ${idx + 1}: NIA kosong (${item.fullName})`);
        return;
      }
      if (currentNias.has(niaLower)) {
        errors.push(`Baris ${idx + 1}: NIA ${item.nia} sudah terdaftar ganda`);
        return;
      }
      currentNias.add(niaLower);
      validToAdd.push(
        normalizeMember({
          ...item,
          id: 'mem-bulk-' + Date.now() + '-' + idx,
          createdAt: new Date().toISOString().split('T')[0],
        })
      );
    });

    if (validToAdd.length > 0) {
      setMembers((prev) => [...validToAdd, ...prev]);
      const addedByUnit: Record<string, number> = {};
      validToAdd.forEach((m) => {
        addedByUnit[m.unitId] = (addedByUnit[m.unitId] || 0) + 1;
      });
      setUnits((prev) =>
        prev.map((u) =>
          addedByUnit[u.id]
            ? { ...u, membersCount: u.membersCount + addedByUnit[u.id], lastUpdated: new Date().toISOString().split('T')[0] }
            : u
        )
      );
      logActivity('Import Massal Anggota', `${validToAdd.length} Data`, `Berhasil mengimpor ${validToAdd.length} anggota`);
      showToast(`Berhasil mengimpor ${validToAdd.length} anggota baru`, 'success');
    }

    if (errors.length > 0) {
      showToast(`${errors.length} baris data dilewati karena kesalahan/duplikat`, 'warning');
    }

    return { addedCount: validToAdd.length, errors };
  };

  const updateMember = (id: string, updated: Partial<Member>) => {
    if (!ensureMutationAllowed('edit', 'members')) return;
    const prevTarget = members.find((m) => m.id === id);
    if (!prevTarget) return;

    const mergedOcc =
      updated.occupation !== undefined
        ? updated.occupation
        : updated.schoolOrOccupation !== undefined
        ? updated.schoolOrOccupation
        : prevTarget.occupation || prevTarget.schoolOrOccupation;

    const mergedTarget = normalizeMember({
      ...prevTarget,
      ...updated,
      occupation: mergedOcc,
      schoolOrOccupation: mergedOcc,
    });

    const wasKetua = isMainKetuaPosition(prevTarget.position);
    const isNowKetua = isMainKetuaPosition(mergedTarget.position);
    const memberOrg: 'IPNU' | 'IPPNU' = mergedTarget.gender === 'P' ? 'IPPNU' : 'IPNU';

    setMembers((prev) =>
      prev.map((m) => {
        if (m.id === id) return mergedTarget;
        if (
          isNowKetua &&
          m.unitId === mergedTarget.unitId &&
          m.gender === mergedTarget.gender &&
          isMainKetuaPosition(m.position)
        ) {
          return { ...m, position: 'Anggota' };
        }
        return m;
      })
    );

    if (isNowKetua || wasKetua) {
      setUnits((prev) =>
        prev.map((u) => {
          if (u.id !== mergedTarget.unitId) return u;
          if (isNowKetua) {
            return {
              ...u,
              leaderIpnu: memberOrg === 'IPNU' ? mergedTarget.fullName : u.leaderIpnu,
              leaderIppnu: memberOrg === 'IPPNU' ? mergedTarget.fullName : u.leaderIppnu,
              lastUpdated: new Date().toISOString().split('T')[0],
            };
          }
          // Member demoted away from Ketua: clear matching stale leader name if no officer overrides it
          return {
            ...u,
            leaderIpnu:
              prevTarget.gender === 'L' &&
              u.leaderIpnu.trim().toLowerCase() === prevTarget.fullName.trim().toLowerCase()
                ? ''
                : u.leaderIpnu,
            leaderIppnu:
              prevTarget.gender === 'P' &&
              u.leaderIppnu.trim().toLowerCase() === prevTarget.fullName.trim().toLowerCase()
                ? ''
                : u.leaderIppnu,
            lastUpdated: new Date().toISOString().split('T')[0],
          };
        })
      );

      if (isNowKetua && (!isBranchRole(currentUser) || canAccessTab(currentUser, 'pac-officers'))) {
        setOfficers((prev) => {
          let changed = false;
          const next = prev.map((o) => {
            if (
              o.unitId === mergedTarget.unitId &&
              o.organization === memberOrg &&
              isMainKetuaPosition(o.position) &&
              o.fullName !== mergedTarget.fullName
            ) {
              changed = true;
              return { ...o, fullName: mergedTarget.fullName };
            }
            return o;
          });
          return changed ? next : prev;
        });
      }
    }

    logActivity('Perbarui Data Anggota', `ID: ${id}`);
    showToast('Data anggota berhasil disimpan & disinkronkan', 'success');
  };

  const deleteMember = (id: string) => {
    if (!ensureMutationAllowed('delete', 'members')) return;
    const prevSnapshot = members;
    const target = prevSnapshot.find((m) => m.id === id);
    const nextMembers = prevSnapshot.filter((m) => m.id !== id);
    setMembers(nextMembers);
    deleteRecordFromServer('members', id, nextMembers, () => setMembers(prevSnapshot));
    if (target) {
      const wasKetua = isMainKetuaPosition(target.position);
      setUnits((prev) =>
        prev.map((u) => {
          if (u.id !== target.unitId) return u;
          const matchesIpnu =
            wasKetua &&
            target.gender === 'L' &&
            u.leaderIpnu.trim().toLowerCase() === target.fullName.trim().toLowerCase();
          const matchesIppnu =
            wasKetua &&
            target.gender === 'P' &&
            u.leaderIppnu.trim().toLowerCase() === target.fullName.trim().toLowerCase();
          return {
            ...u,
            membersCount: Math.max(0, u.membersCount - 1),
            leaderIpnu: matchesIpnu ? '' : u.leaderIpnu,
            leaderIppnu: matchesIppnu ? '' : u.leaderIppnu,
            lastUpdated: new Date().toISOString().split('T')[0],
          };
        })
      );
    }
    logActivity('Hapus Anggota', target ? target.fullName : id);
    showToast('Data anggota berhasil dihapus', 'info');
  };

  // SP Documents
  const addSpDocument = (docData: Omit<SpDocument, 'id' | 'submittedAt'>) => {
    if (!ensureMutationAllowed('create', 'sp')) return;
    const newDoc: SpDocument = normalizeSpDocument({
      ...docData,
      id: 'sp-' + Date.now(),
      submittedAt: new Date().toISOString().split('T')[0],
    });
    const isPacOnly = newDoc.scopeLevel === 'PAC' || newDoc.unitId === 'pac-dukun';
    setSpDocuments((prev) => [newDoc, ...prev]);

    // Immediately sync SP status and leader name to Ranting/PK unit (skip PAC-only SP)
    if (!isPacOnly) {
      setUnits((prev) =>
        prev.map((u) => {
          if (u.id === newDoc.unitId) {
            return {
              ...u,
              spIpnuStatus: newDoc.organization === 'IPNU' ? newDoc.status : u.spIpnuStatus,
              spIppnuStatus: newDoc.organization === 'IPPNU' ? newDoc.status : u.spIppnuStatus,
              spIpnuNumber: newDoc.organization === 'IPNU' ? newDoc.spNumber : u.spIpnuNumber,
              spIppnuNumber: newDoc.organization === 'IPPNU' ? newDoc.spNumber : u.spIppnuNumber,
              leaderIpnu: newDoc.organization === 'IPNU' && newDoc.leaderName ? newDoc.leaderName : u.leaderIpnu,
              leaderIppnu: newDoc.organization === 'IPPNU' && newDoc.leaderName ? newDoc.leaderName : u.leaderIppnu,
              spValidUntil: newDoc.validUntil,
              lastUpdated: new Date().toISOString().split('T')[0],
            };
          }
          return u;
        })
      );
    }

    // Send notification to Admin PAC
    const notif: SystemNotification = {
      id: 'notif-' + Date.now(),
      title: isPacOnly ? `SP Khusus PAC (${newDoc.organization})` : 'Pengajuan SP Baru',
      message: `${newDoc.unitName} mengajukan pengesahan SP ${newDoc.organization} No. ${newDoc.spNumber}`,
      type: 'warning',
      timestamp: new Date().toISOString().replace('T', ' ').substring(0, 16),
      isRead: false,
      targetRole: 'admin_pac',
      actionLink: 'sp',
    };
    setNotifications((prev) => [notif, ...prev]);

    logActivity(
      isPacOnly ? 'Upload SP Khusus PAC' : 'Pengajuan Dokumen SP',
      newDoc.unitName,
      `Nomor: ${newDoc.spNumber}`
    );
    showToast(
      isPacOnly
        ? `SP khusus PAC (${newDoc.organization}) berhasil diunggah`
        : 'Dokumen SP berhasil diunggah dan disinkronkan',
      'success'
    );
  };

  const verifySpDocument = async (
    id: string,
    status: SpStatus,
    notes?: string
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!ensureMutationAllowed('edit', 'sp')) {
      return { ok: false, error: 'Anda tidak memiliki akses untuk memverifikasi dokumen SP.' };
    }
    const doc = spDocuments.find((s) => s.id === id);
    if (!doc) {
      return { ok: false, error: 'Dokumen SP tidak ditemukan pada data aktif.' };
    }
    const isPacOnly = doc.scopeLevel === 'PAC' || doc.unitId === 'pac-dukun';

    const applyVerifiedLocally = (serverItem?: any, serverNotif?: any) => {
      const updatedDoc: SpDocument = serverItem
        ? normalizeSpDocument(serverItem)
        : {
            ...doc,
            status,
            verificationNotes: notes ?? doc.verificationNotes,
            verifiedBy: currentUserRef.current ? currentUserRef.current.fullName : 'Admin PAC',
            verifiedAt: new Date().toISOString().split('T')[0],
          };

      setSpDocuments((prev) => {
        const nextDocs = prev.map((s) => (s.id === id ? updatedDoc : s));
        if (serverItem) {
          lastRemoteRef.current.spDocs = nextDocs;
        }
        return nextDocs;
      });

      // Update corresponding Ranting/PK unit SP status (skip PAC-only SP)
      if (!isPacOnly) {
        setUnits((prev) =>
          prev.map((u) => {
            if (u.id === doc.unitId) {
              return {
                ...u,
                spIpnuStatus: doc.organization === 'IPNU' ? updatedDoc.status : u.spIpnuStatus,
                spIppnuStatus: doc.organization === 'IPPNU' ? updatedDoc.status : u.spIppnuStatus,
                spIpnuNumber: doc.organization === 'IPNU' ? doc.spNumber : u.spIpnuNumber,
                spIppnuNumber: doc.organization === 'IPPNU' ? doc.spNumber : u.spIppnuNumber,
                spValidUntil: doc.validUntil,
                lastUpdated: new Date().toISOString().split('T')[0],
              };
            }
            return u;
          })
        );
      }

      const notif: SystemNotification = serverNotif
        ? {
            id: String(serverNotif.id || 'notif-' + Date.now()),
            title: String(serverNotif.title || `Status Dokumen SP: ${updatedDoc.status}`),
            message: String(serverNotif.message || ''),
            type: updatedDoc.status === 'AKTIF' ? 'success' : 'error',
            timestamp: String(
              serverNotif.timestamp ||
                serverNotif.createdAt?.replace('T', ' ').substring(0, 16) ||
                new Date().toISOString().replace('T', ' ').substring(0, 16)
            ),
            isRead: false,
            targetUnitId: isPacOnly ? undefined : serverNotif.targetUnitId || doc.unitId,
            actionLink: 'sp',
          }
        : {
            id: 'notif-' + Date.now(),
            title: `Status Dokumen SP${isPacOnly ? ' PAC' : ''}: ${status === 'AKTIF' ? 'Disetujui' : 'Perlu Perbaikan'}`,
            message: `Pengajuan SP ${doc.organization} (${doc.unitName}) telah ${
              status === 'AKTIF' ? 'diverifikasi dan berstatus AKTIF' : 'ditolak/memerlukan revisi: ' + (notes || '')
            }`,
            type: status === 'AKTIF' ? 'success' : 'error',
            timestamp: new Date().toISOString().replace('T', ' ').substring(0, 16),
            isRead: false,
            targetUnitId: isPacOnly ? undefined : doc.unitId,
            actionLink: 'sp',
          };

      setNotifications((prev) => {
        const nextNotifs = [notif, ...prev.filter((n) => n.id !== notif.id)];
        if (serverNotif) {
          lastRemoteRef.current.notifications = nextNotifs;
        }
        return nextNotifs;
      });

      logActivity('Verifikasi Dokumen SP', `${doc.unitName} - ${updatedDoc.status}`, notes);
      showToast(`Dokumen SP berhasil diverifikasi (${updatedDoc.status})`, 'success');
    };

    if (currentUserRef.current || activeServerSessionToken) {
      const res = await verifyItem('sp-docs', id, status, notes);
      if (res.ok) {
        applyVerifiedLocally(res.item, res.notification);
        return { ok: true };
      }
      const errMsg = res.error || 'Gagal memverifikasi dokumen SP di server.';
      showToast(errMsg, 'error');
      return { ok: false, error: errMsg };
    }

    applyVerifiedLocally();
    return { ok: true };
  };

  const deleteSpDocument = (id: string) => {
    if (!ensureMutationAllowed('delete', 'sp')) return;
    const prevSnapshot = spDocuments;
    const target = prevSnapshot.find((s) => s.id === id);
    const nextDocs = prevSnapshot.filter((s) => s.id !== id);
    setSpDocuments(nextDocs);
    deleteRecordFromServer('spDocs', id, nextDocs, () => setSpDocuments(prevSnapshot));
    logActivity('Hapus Dokumen SP', target ? `${target.unitName} (${target.spNumber})` : `ID: ${id}`);
    showToast('Dokumen SP berhasil dihapus', 'info');
  };

  // Activities
  const addActivity = (actData: Omit<Activity, 'id' | 'createdAt'>) => {
    if (!ensureMutationAllowed('create', 'activities')) return;
    const newAct = normalizeActivity({
      ...actData,
      id: 'act-' + Date.now(),
      publicationStatus: actData.publicationStatus || 'PUBLISHED',
      createdAt: new Date().toISOString().split('T')[0],
    });
    setActivities((prev) => [newAct, ...prev]);

    if (newAct.unitId) {
      setUnits((prev) =>
        prev.map((u) =>
          u.id === newAct.unitId
            ? { ...u, activitiesCount: u.activitiesCount + 1, lastUpdated: new Date().toISOString().split('T')[0] }
            : u
        )
      );
    }

    logActivity('Tambah Kegiatan/Berita', newAct.title, `Kategori: ${newAct.category}`);
    showToast('Kegiatan berhasil ditambahkan & tampil di halaman utama', 'success');
  };

  const updateActivity = (id: string, updated: Partial<Activity>) => {
    if (!ensureMutationAllowed('edit', 'activities')) return;
    setActivities((prev) =>
      prev.map((a) => {
        if (a.id === id) {
          const img =
            updated.imageUrl !== undefined
              ? updated.imageUrl
              : updated.coverImage !== undefined
              ? updated.coverImage
              : a.imageUrl || a.coverImage;
          const desc =
            updated.content !== undefined
              ? updated.content
              : updated.description !== undefined
              ? updated.description
              : a.content || a.description || a.summary;
          const sum =
            updated.summary !== undefined
              ? updated.summary
              : updated.description !== undefined
              ? updated.description
              : a.summary || a.description;
          return normalizeActivity({
            ...a,
            ...updated,
            imageUrl: img,
            coverImage: img,
            content: desc,
            description: desc,
            summary: sum,
          });
        }
        return a;
      })
    );
    logActivity('Perbarui Kegiatan', `ID: ${id}`);
    showToast('Kegiatan berhasil diperbarui & disinkronkan', 'success');
  };

  const deleteActivity = (id: string) => {
    if (!ensureMutationAllowed('delete', 'activities')) return;
    const prevSnapshot = activities;
    const target = prevSnapshot.find((a) => a.id === id);
    const nextActs = prevSnapshot.filter((a) => a.id !== id);
    setActivities(nextActs);
    deleteRecordFromServer('activities', id, nextActs, () => setActivities(prevSnapshot));
    if (target?.unitId) {
      setUnits((prev) =>
        prev.map((u) =>
          u.id === target.unitId
            ? { ...u, activitiesCount: Math.max(0, u.activitiesCount - 1), lastUpdated: new Date().toISOString().split('T')[0] }
            : u
        )
      );
    }
    logActivity('Hapus Kegiatan', target ? target.title : id);
    showToast('Kegiatan berhasil dihapus', 'info');
  };

  const moderateActivity = (id: string, status: Activity['publicationStatus'], notes?: string) => {
    if (!ensureMutationAllowed('edit', 'activities')) return;
    setActivities((prev) =>
      prev.map((a) => (a.id === id ? { ...a, publicationStatus: status, moderationNotes: notes } : a))
    );
    logActivity('Moderasi Berita/Kegiatan', `ID: ${id} -> ${status}`, notes);
    showToast(`Status publikasi kegiatan diubah menjadi: ${status}`, 'success');
  };

  // Supervisors & Alumni
  const addSupervisor = (sup: Omit<Supervisor, 'id'>) => {
    if (!ensureMutationAllowed('create', 'supervisors')) return;
    const newSup = normalizeSupervisor({ ...sup, id: 'sup-' + Date.now() });
    setSupervisors((prev) => [...prev, newSup]);
    logActivity('Tambah Dewan Pelindung', newSup.fullName);
    showToast('Data Dewan Pelindung berhasil ditambahkan & disinkronkan', 'success');
  };
  const updateSupervisor = (id: string, sup: Partial<Supervisor>) => {
    if (!ensureMutationAllowed('edit', 'supervisors')) return;
    let updatedName = id;
    setSupervisors((prev) =>
      prev.map((s) => {
        if (s.id === id) {
          updatedName = sup.fullName !== undefined ? sup.fullName : s.fullName;
          const titleText =
            sup.roleOrTitle !== undefined
              ? sup.roleOrTitle
              : sup.role !== undefined
              ? sup.role
              : sup.title !== undefined
              ? sup.title
              : s.roleOrTitle || s.role || s.title;
          return normalizeSupervisor({
            ...s,
            ...sup,
            roleOrTitle: titleText,
            role: titleText,
            title: titleText,
          });
        }
        return s;
      })
    );
    logActivity('Perbarui Dewan Pelindung', updatedName);
    showToast('Data Dewan Pelindung berhasil diperbarui & disinkronkan', 'success');
  };
  const deleteSupervisor = (id: string) => {
    if (!ensureMutationAllowed('delete', 'supervisors')) return;
    const prevSnapshot = supervisors;
    const nextList = prevSnapshot.filter((s) => s.id !== id);
    setSupervisors(nextList);
    deleteRecordFromServer('supervisors', id, nextList, () => setSupervisors(prevSnapshot));
    showToast('Data Dewan Pelindung berhasil dihapus', 'info');
  };

  const addAlumni = (alm: Omit<Alumni, 'id'>) => {
    if (!ensureMutationAllowed('create', 'supervisors')) return;
    const newAlm = normalizeAlumni({ ...alm, id: 'alm-' + Date.now() });
    setAlumni((prev) => [...prev, newAlm]);
    logActivity('Tambah Dewan Pembina (Alumni)', newAlm.fullName);
    showToast('Data Dewan Pembina berhasil ditambahkan & disinkronkan', 'success');
  };
  const updateAlumni = (id: string, alm: Partial<Alumni>) => {
    if (!ensureMutationAllowed('edit', 'supervisors')) return;
    let updatedName = id;
    setAlumni((prev) =>
      prev.map((a) => {
        if (a.id === id) {
          updatedName = alm.fullName !== undefined ? alm.fullName : a.fullName;
          const pos =
            alm.pastPosition !== undefined
              ? alm.pastPosition
              : alm.formerPosition !== undefined
              ? alm.formerPosition
              : a.pastPosition || a.formerPosition;
          const act =
            alm.currentActivity !== undefined
              ? alm.currentActivity
              : alm.currentProfession !== undefined
              ? alm.currentProfession
              : a.currentActivity || a.currentProfession;
          return normalizeAlumni({
            ...a,
            ...alm,
            pastPosition: pos,
            formerPosition: pos,
            currentActivity: act,
            currentProfession: act,
          });
        }
        return a;
      })
    );
    logActivity('Perbarui Dewan Pembina (Alumni)', updatedName);
    showToast('Data Dewan Pembina berhasil diperbarui & disinkronkan', 'success');
  };
  const deleteAlumni = (id: string) => {
    if (!ensureMutationAllowed('delete', 'supervisors')) return;
    const prevSnapshot = alumni;
    const nextList = prevSnapshot.filter((a) => a.id !== id);
    setAlumni(nextList);
    deleteRecordFromServer('alumni', id, nextList, () => setAlumni(prevSnapshot));
    showToast('Data Dewan Pembina berhasil dihapus', 'info');
  };

  // Users
  const addUser = (userData: Omit<UserAccount, 'id' | 'createdAt'>) => {
    if (!ensureMutationAllowed('create', 'user-management')) return;
    if (userData.role === 'super_admin' && !isSuperAdmin(currentUser)) {
      showToast('Hanya Super Admin yang dapat membuat akun Super Admin', 'error');
      return;
    }
    const cleanData: Omit<UserAccount, 'id' | 'createdAt'> = isSuperAdmin(currentUser)
      ? userData
      : {
          ...userData,
          allowedTabs: undefined,
          restrictedTabs: undefined,
          permissions: undefined,
          accessNotes: undefined,
        };
    const nowIso = new Date().toISOString();
    const newUser: UserAccount = {
      ...cleanData,
      id: 'usr-' + Date.now(),
      createdAt: nowIso.split('T')[0],
      updatedAt: nowIso,
    };
    const nextUsers = [...users, newUser];
    lastRemoteRef.current.users = nextUsers;
    setUsers(nextUsers);
    void sendCollectionPersist('users', nextUsers, false);
    logActivity('Buat Akun Pengguna', newUser.username, `Role: ${newUser.role}`);
    showToast(`Akun pengguna ${newUser.username} berhasil dibuat`, 'success');
  };

  const updateUser = async (
    id: string,
    user: Partial<UserAccount>
  ): Promise<{ ok: boolean; error?: string; message?: string; user?: UserAccount }> => {
    if (!ensureMutationAllowed('edit', 'user-management')) {
      return { ok: false, error: 'Anda tidak memiliki izin untuk mengubah akun pengguna.' };
    }
    const target = users.find((u) => u.id === id);
    if (!isSuperAdmin(currentUser) && (target?.role === 'super_admin' || user.role === 'super_admin')) {
      const msg = 'Hanya Super Admin yang dapat mengubah akun Super Admin.';
      showToast(msg, 'error');
      return { ok: false, error: msg };
    }
    const sanitizedPatch = { ...user };
    if (!isSuperAdmin(currentUser)) {
      delete sanitizedPatch.allowedTabs;
      delete sanitizedPatch.restrictedTabs;
      delete sanitizedPatch.permissions;
      delete sanitizedPatch.accessNotes;
    }

    try {
      const res = await fetchWithAuth(`/api/users/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sanitizedPatch),
      });
      const contentType = res.headers.get('content-type') || '';
      const payload = contentType.includes('application/json')
        ? await res.json().catch(() => null)
        : null;
      if (!res.ok || !payload?.ok) {
        const errMsg =
          payload?.error ||
          `Gagal memperbarui akun pengguna (HTTP ${res.status}).`;
        showToast(errMsg, 'error');
        return { ok: false, error: errMsg };
      }

      const savedUser: UserAccount = payload.user
        ? {
            id: String(payload.user.id || id),
            username: String(payload.user.username || ''),
            fullName: String(payload.user.fullName || ''),
            role: payload.user.role,
            isActive: payload.user.isActive !== false,
            createdAt: payload.user.createdAt || target?.createdAt || '',
            ...payload.user,
          }
        : { ...(target as UserAccount), ...sanitizedPatch, id };
      const nextUsers = users.map((u) => (u.id === id ? savedUser : u));
      lastRemoteRef.current['users'] = nextUsers;
      setUsers(nextUsers);

      if (currentUser?.id === id) {
        currentUserRef.current = savedUser;
        setCurrentUser(savedUser);
      }
      if (payload.version) {
        commitVersion(String(payload.version), {
          stateEtag: '',
          updatedAt: String(payload.updatedAt || new Date().toISOString()),
        });
      }
      const okMsg = payload.message || 'Data akun pengguna berhasil diperbarui.';
      showToast(okMsg, 'success');
      return { ok: true, message: okMsg, user: savedUser };
    } catch (err: any) {
      const errMsg = err?.message || 'Koneksi terputus saat menyimpan akun pengguna.';
      showToast(errMsg, 'error');
      return { ok: false, error: errMsg };
    }
  };

  const updateUserAccess = (
    userId: string,
    accessPatch: {
      allowedTabs?: string[];
      restrictedTabs?: string[];
      permissions?: UserAccount['permissions'];
      accessNotes?: string;
      scopeId?: string;
      targetUnitId?: string;
      targetUnitName?: string;
      targetUnitType?: UserAccount['targetUnitType'];
    }
  ): boolean => {
    if (!isSuperAdmin(currentUser)) {
      showToast('Akses ditolak: Pembatasan akses akun hanya dapat dilakukan oleh Super Admin', 'error');
      return false;
    }
    const target = users.find((u) => u.id === userId);
    if (!target) return false;
    if (target.role === 'super_admin') {
      showToast('Akun Super Admin tidak dapat dibatasi', 'warning');
      return false;
    }
    const accessUpdatedAt = new Date().toISOString();
    setUsers((prev) =>
      prev.map((u) => (u.id === userId ? { ...u, ...accessPatch, updatedAt: accessUpdatedAt } : u))
    );
    if (currentUser?.id === userId) {
      setCurrentUser((prev) => (prev ? { ...prev, ...accessPatch } : null));
    }
    logActivity(
      'Pembatasan Akses Akun',
      target.fullName || target.username,
      accessPatch.permissions?.readOnly
        ? 'Mode Baca Saja diaktifkan'
        : `Menu dibatasi: ${(accessPatch.restrictedTabs || []).length} tab`
    );
    showToast(`Pembatasan akses akun ${target.fullName} berhasil disimpan`, 'success');
    return true;
  };

  const deleteUser = (id: string) => {
    if (!ensureMutationAllowed('delete', 'user-management')) return;
    const prevSnapshot = users;
    const target = prevSnapshot.find((u) => u.id === id);
    if (target?.role === 'super_admin' && !isSuperAdmin(currentUser)) {
      showToast('Hanya Super Admin yang dapat menghapus akun Super Admin', 'error');
      return;
    }
    const nextUsers = prevSnapshot.filter((u) => u.id !== id);
    setUsers(nextUsers);
    deleteRecordFromServer('users', id, nextUsers, () => setUsers(prevSnapshot));
    showToast('Akun pengguna berhasil dihapus', 'info');
  };

  const changeUserPassword = (userId: string, newPassword: string) => {
    if (!ensureMutationAllowed('edit', 'user-management')) return;
    const target = users.find((u) => u.id === userId);
    if (target?.role === 'super_admin' && !isSuperAdmin(currentUser)) {
      showToast('Hanya Super Admin yang dapat mengubah sandi Super Admin', 'error');
      return;
    }
    void updateUser(userId, { password: newPassword }).then((res) => {
      if (res.ok) {
        logActivity('Ubah Kata Sandi', `User ID: ${userId}`, 'Kata sandi pengguna berhasil diperbarui');
      }
    });
  };

  // Weights
  const updateWeights = (newWeights: CompletenessWeights) => {
    if (!ensureMutationAllowed('edit', 'scoring-config')) return;
    setWeights(newWeights);
    logActivity('Perbarui Bobot Penilaian', 'Indikator Kelengkapan');
    showToast('Bobot penilaian persentase berhasil diperbarui', 'success');
  };

  // Notifications
  const addNotification = (notifData: Omit<SystemNotification, 'id' | 'timestamp' | 'isRead'>) => {
    const newNotif: SystemNotification = {
      ...notifData,
      id: 'notif-' + Date.now(),
      timestamp: new Date().toISOString().replace('T', ' ').substring(0, 16),
      isRead: false,
    };
    setNotifications((prev) => [newNotif, ...prev]);
    logActivity('Kirim Notifikasi Sistem', newNotif.title, newNotif.message);
    showToast('Notifikasi berhasil dikirim', 'success');
  };
  const markNotificationAsRead = (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
  };
  const markAllNotificationsAsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    showToast('Semua notifikasi ditandai telah dibaca', 'info');
  };
  const deleteNotification = (id: string) => {
    const prevSnapshot = notifications;
    const nextList = prevSnapshot.filter((n) => n.id !== id);
    setNotifications(nextList);
    deleteRecordFromServer('notifications', id, nextList, () => setNotifications(prevSnapshot));
    showToast('Notifikasi dihapus', 'info');
  };
  const clearAllNotifications = () => {
    setNotifications([]);
    showToast('Seluruh riwayat notifikasi dibersihkan', 'info');
  };

  // Reset via Backend API / Pages Functions (KV & D1)
  const resetDatabase = () => {
    clearPublicCache();
    clearLocalTombstones();
    void clearVersionedSyncCache();
    setSessionHint(false);
    for (const [key, timerId] of persistTimers.entries()) {
      window.clearTimeout(timerId);
      persistTimers.delete(key);
    }
    pendingPersists.clear();

    const nextSettings = { ...INITIAL_SETTINGS };
    const nextSlides = [...INITIAL_SLIDES];
    const nextUnits = [...INITIAL_UNITS];
    const nextOfficers = INITIAL_OFFICERS.map(normalizeOfficer);
    const nextMembers = INITIAL_MEMBERS.map(normalizeMember);
    const nextSupervisors = INITIAL_SUPERVISORS.map(normalizeSupervisor);
    const nextAlumni = INITIAL_ALUMNI.map(normalizeAlumni);
    const nextSpDocs = [...INITIAL_SP_DOCUMENTS];
    const nextActivities = INITIAL_ACTIVITIES.map(normalizeActivity);
    const nextUsers = [...INITIAL_USERS];
    const nextLogs = [...INITIAL_LOGS];
    const nextNotifications = [...INITIAL_NOTIFICATIONS];
    const nextWeights = { ...DEFAULT_WEIGHTS };

    const remote = lastRemoteRef.current;
    remote.settings = nextSettings;
    remote.slides = nextSlides;
    remote.units = nextUnits;
    remote.officers = nextOfficers;
    remote.members = nextMembers;
    remote.supervisors = nextSupervisors;
    remote.alumni = nextAlumni;
    remote.spDocs = nextSpDocs;
    remote.activities = nextActivities;
    remote.users = nextUsers;
    remote.logs = nextLogs;
    remote.notifications = nextNotifications;
    remote.weights = nextWeights;

    setSettings(nextSettings);
    setSlides(nextSlides);
    setUnits(nextUnits);
    setOfficers(nextOfficers);
    setMembers(nextMembers);
    setSupervisors(nextSupervisors);
    setAlumni(nextAlumni);
    setSpDocuments(nextSpDocs);
    setActivities(nextActivities);
    setUsers(nextUsers);
    setLogs(nextLogs);
    setNotifications(nextNotifications);
    setWeights(nextWeights);
    currentUserRef.current = null;
    setCurrentUser(null);

    (async () => {
      try {
        await fetch('/api/state/reset', {
          method: 'POST',
          credentials: 'include',
          headers: getAuthHeaders(),
        });
        await fetch('/api/state', {
          method: 'POST',
          credentials: 'include',
          headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
          body: JSON.stringify({
            collections: {
              settings: INITIAL_SETTINGS,
              slides: INITIAL_SLIDES,
              units: INITIAL_UNITS,
              officers: INITIAL_OFFICERS.map(normalizeOfficer),
              members: INITIAL_MEMBERS.map(normalizeMember),
              supervisors: INITIAL_SUPERVISORS.map(normalizeSupervisor),
              alumni: INITIAL_ALUMNI.map(normalizeAlumni),
              spDocs: INITIAL_SP_DOCUMENTS,
              activities: INITIAL_ACTIVITIES.map(normalizeActivity),
              users: INITIAL_USERS,
              logs: INITIAL_LOGS,
              notifications: INITIAL_NOTIFICATIONS,
              weights: DEFAULT_WEIGHTS,
            },
          }),
        });
      } catch {
        // Ignore network errors during reset
      }
    })();

    showToast('Database berhasil direset ke data awal!', 'success');
  };

  const usePublicCatalogOnLanding =
    activeViewMode === 'landing' && isBranchRole(currentUser);
  const exposedUnits =
    usePublicCatalogOnLanding && publicCatalog.units && publicCatalog.units.length > 0
      ? publicCatalog.units
      : units;
  const exposedOfficers =
    usePublicCatalogOnLanding && publicCatalog.officers && publicCatalog.officers.length > 0
      ? publicCatalog.officers
      : officers;
  const exposedActivities =
    usePublicCatalogOnLanding && publicCatalog.activities && publicCatalog.activities.length > 0
      ? publicCatalog.activities
      : activities;

  return (
    <AppContext.Provider
      value={{
        settings,
        slides,
        units: exposedUnits,
        officers: exposedOfficers,
        members,
        supervisors,
        alumni,
        spDocuments,
        activities: exposedActivities,
        users,
        logs,
        notifications,
        weights,
        currentUser,
        isAuthChecking,
        authCheckStatus,
        retryAuthCheck,
        setActiveViewMode,
        toasts,
        stateVersion,
        syncStatus,
        lastSyncedAt,
        forceSyncFromServer,
        checkServerVersion,
        saveCollectionPatch,
        verifyItem,
        login,
        loginWithGoogle,
        quickLogin,
        logout,
        updateOwnAccount,
        impersonatedBy,
        fetchWithAuth,
        updateSettings,
        saveDisplayOrderConfig,
        addSlide,
        updateSlide,
        deleteSlide,
        addUnit,
        updateUnit,
        deleteUnit,
        recalculateAllUnitScores,
        addOfficer,
        updateOfficer,
        deleteOfficer,
        addMember,
        bulkAddMembers,
        updateMember,
        deleteMember,
        addSpDocument,
        verifySpDocument,
        deleteSpDocument,
        addActivity,
        updateActivity,
        deleteActivity,
        moderateActivity,
        addSupervisor,
        updateSupervisor,
        deleteSupervisor,
        addAlumni,
        updateAlumni,
        deleteAlumni,
        addUser,
        updateUser,
        updateUserAccess,
        deleteUser,
        changeUserPassword,
        updateWeights,
        addNotification,
        markNotificationAsRead,
        markAllNotificationsAsRead,
        deleteNotification,
        clearAllNotifications,
        showToast,
        dismissToast,
        logActivity,
        resetDatabase,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
