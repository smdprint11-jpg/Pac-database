import { Officer, UnitOrganization, UserAccount, UserRole } from '../types';

export type CanonicalRole = 'super_admin' | 'admin_pac' | 'operator_ranting';

export const LOCAL_FALLBACK_IMAGES = {
  avatarIpnu: '/images/avatar-ipnu.svg',
  avatarIppnu: '/images/avatar-ippnu.svg',
  avatarDefault: '/images/avatar-default.svg',
  activity: '/images/activity-default.svg',
  hero: '/images/hero-default.svg',
  logo: '/images/logo-nu.svg',
} as const;

export function normalizeRole(role?: string | null): CanonicalRole {
  const clean = String(role || '').trim().toLowerCase();
  if (clean === 'super_admin') return 'super_admin';
  if (clean === 'admin_pac') return 'admin_pac';
  return 'operator_ranting';
}

export function isSuperAdmin(user?: UserAccount | null): boolean {
  return !!user && String(user.role || '').trim().toLowerCase() === 'super_admin';
}

export function isAdminRole(user?: UserAccount | null): boolean {
  if (!user) return false;
  const clean = String(user.role || '').trim().toLowerCase();
  return clean === 'super_admin' || clean === 'admin_pac';
}

export function isBranchRole(user?: UserAccount | null): boolean {
  if (!user) return false;
  return (
    user.role === 'operator_ranting' ||
    user.role === 'user_ranting' ||
    user.role === 'user_pk'
  );
}

export function getUserScopeId(user?: UserAccount | null): string {
  if (!user) return '';
  return String(user.scopeId || user.targetUnitId || '').trim();
}

export function getUserRoleLabel(role?: UserRole | string | null): string {
  switch (role) {
    case 'super_admin':
      return 'Super Admin';
    case 'admin_pac':
      return 'Admin PAC';
    case 'operator_ranting':
      return 'Operator Ranting';
    case 'user_ranting':
      return 'Operator Ranting';
    case 'user_pk':
      return 'Operator PK';
    default:
      return 'Tamu';
  }
}

export interface DashboardTabMeta {
  id: string;
  label: string;
  category: 'operasional' | 'administrasi';
  description: string;
  adminOnly?: boolean;
}

export const DASHBOARD_TABS: DashboardTabMeta[] = [
  {
    id: 'dashboard',
    label: 'Dashboard Utama',
    category: 'operasional',
    description: 'Ringkasan statistik dan aktivitas utama',
  },
  {
    id: 'pac-officers',
    label: 'Pengurus PAC / Unit',
    category: 'operasional',
    description: 'Data pengurus harian dan departemen',
  },
  {
    id: 'branches',
    label: 'Ranting & PK / Profil Organisasi',
    category: 'operasional',
    description: 'Direktori dan kelengkapan basis pangkalan',
  },
  {
    id: 'members',
    label: 'Database Anggota',
    category: 'operasional',
    description: 'Data kader, NIA, dan jenjang kaderisasi',
  },
  {
    id: 'sp',
    label: 'Dokumen & Upload SP',
    category: 'operasional',
    description: 'Pengajuan, berkas, dan verifikasi SP',
  },
  {
    id: 'activities',
    label: 'Berita & Kegiatan',
    category: 'operasional',
    description: 'Laporan kegiatan, foto dokumentasi, dan berita',
  },
  {
    id: 'scoring-config',
    label: 'Statistik & Penilaian',
    category: 'operasional',
    description: 'Indikator kelengkapan dan bobot penilaian',
  },
  {
    id: 'supervisors',
    label: 'Pelindung, Pembina & Estafet',
    category: 'administrasi',
    description: 'Dewan Pelindung, Majelis Alumni & Estafet Ketua PAC',
    adminOnly: true,
  },
  {
    id: 'user-management',
    label: 'Manajemen User & Pembatasan Akses',
    category: 'administrasi',
    description: 'Kelola akun admin/ranting dan kata sandi',
    adminOnly: true,
  },
  {
    id: 'settings',
    label: 'Pengaturan Website',
    category: 'administrasi',
    description: 'Identitas website, profil, media sosial, dan slide',
    adminOnly: true,
  },
  {
    id: 'display-order',
    label: 'Urutan & Tata Letak Landing',
    category: 'administrasi',
    description: 'Urutan menu, judul teks, posisi & ukuran kartu slideshow',
    adminOnly: true,
  },
  {
    id: 'logs',
    label: 'Log Aktivitas',
    category: 'administrasi',
    description: 'Riwayat aktivitas pengguna sistem',
    adminOnly: true,
  },
];

export const ADMIN_ONLY_TABS = new Set([
  'supervisors',
  'user-management',
  'settings',
  'display-order',
  'logs',
]);

export const ALLOWED_TABS = new Set([
  'dashboard',
  'pac-officers',
  'branches',
  'pk-units',
  'members',
  'supervisors',
  'sp',
  'activities',
  'scoring-config',
  'user-management',
  'settings',
  'display-order',
  'logs',
]);

export const DEFAULT_SECTION_ORDER = ['pengurus', 'rantingPk', 'kegiatan', 'galeri'] as const;
export type OrderableSectionKey = (typeof DEFAULT_SECTION_ORDER)[number];

export function normalizeSectionOrder(order?: string[] | null): OrderableSectionKey[] {
  const allowed = new Set<string>(DEFAULT_SECTION_ORDER);
  const result: OrderableSectionKey[] = [];
  if (Array.isArray(order)) {
    for (const raw of order) {
      const key = String(raw || '').trim();
      if (allowed.has(key) && !result.includes(key as OrderableSectionKey)) {
        result.push(key as OrderableSectionKey);
      }
    }
  }
  for (const key of DEFAULT_SECTION_ORDER) {
    if (!result.includes(key)) {
      result.push(key);
    }
  }
  return result;
}

export function sortByDisplayOrder<T extends { displayOrder?: number; orderIndex?: number }>(
  items: T[]
): T[] {
  return [...items]
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => {
      const orderA =
        typeof a.item.displayOrder === 'number' && Number.isFinite(a.item.displayOrder)
          ? a.item.displayOrder
          : typeof a.item.orderIndex === 'number' && Number.isFinite(a.item.orderIndex)
          ? a.item.orderIndex
          : 9999;
      const orderB =
        typeof b.item.displayOrder === 'number' && Number.isFinite(b.item.displayOrder)
          ? b.item.displayOrder
          : typeof b.item.orderIndex === 'number' && Number.isFinite(b.item.orderIndex)
          ? b.item.orderIndex
          : 9999;
      if (orderA !== orderB) return orderA - orderB;
      return a.idx - b.idx;
    })
    .map((entry) => entry.item);
}

export function getDefaultTabsForUser(user: UserAccount | null | undefined): string[] {
  if (!user) return [];
  if (isSuperAdmin(user) || isAdminRole(user)) {
    return DASHBOARD_TABS.map((t) => t.id);
  }
  if (isBranchRole(user)) {
    return DASHBOARD_TABS.filter((t) => !t.adminOnly).map((t) => t.id);
  }
  return [];
}

export function canAccessTab(user: UserAccount | null | undefined, tabId: string): boolean {
  if (!user) return false;
  const normalizedTab = tabId === 'pk-units' ? 'branches' : tabId;
  if (!ALLOWED_TABS.has(tabId)) return false;

  // super_admin is never restricted from any dashboard menu
  if (isSuperAdmin(user)) return true;

  // Hard role ceiling: branch accounts cannot access ADMIN_ONLY_TABS
  if (!isAdminRole(user)) {
    if (!isBranchRole(user) || ADMIN_ONLY_TABS.has(normalizedTab)) {
      return false;
    }
  }

  // Always keep dashboard overview accessible as safe landing tab
  if (normalizedTab === 'dashboard') return true;

  const restricted = Array.isArray(user.restrictedTabs)
    ? user.restrictedTabs.map((t) => String(t).trim())
    : [];
  if (restricted.includes(normalizedTab) || restricted.includes(tabId)) {
    return false;
  }

  const allowed = Array.isArray(user.allowedTabs)
    ? user.allowedTabs.map((t) => String(t).trim()).filter(Boolean)
    : [];
  if (allowed.length > 0) {
    return allowed.includes(normalizedTab) || allowed.includes(tabId);
  }

  return true;
}

export function isUserReadOnly(user: UserAccount | null | undefined): boolean {
  if (!user || isSuperAdmin(user)) return false;
  return !!user.permissions?.readOnly;
}

export function canUserCreate(user: UserAccount | null | undefined): boolean {
  if (!user) return false;
  if (isSuperAdmin(user)) return true;
  if (user.permissions?.readOnly) return false;
  return user.permissions?.canCreate !== false;
}

export function canUserEdit(user: UserAccount | null | undefined): boolean {
  if (!user) return false;
  if (isSuperAdmin(user)) return true;
  if (user.permissions?.readOnly) return false;
  return user.permissions?.canEdit !== false;
}

export function canUserDelete(user: UserAccount | null | undefined): boolean {
  if (!user) return false;
  if (isSuperAdmin(user)) return true;
  if (user.permissions?.readOnly) return false;
  return user.permissions?.canDelete !== false;
}

export function hasCustomAccessRestrictions(user: UserAccount | null | undefined): boolean {
  if (!user || isSuperAdmin(user)) return false;
  const hasRestrictedTabs = Array.isArray(user.restrictedTabs) && user.restrictedTabs.length > 0;
  const hasAllowedTabs = Array.isArray(user.allowedTabs) && user.allowedTabs.length > 0;
  const p = user.permissions;
  const hasActionLimit =
    !!p?.readOnly || p?.canCreate === false || p?.canEdit === false || p?.canDelete === false;
  return hasRestrictedTabs || hasAllowedTabs || hasActionLimit;
}

export function normalizeNiaKey(nia?: string | null): string {
  return String(nia || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export function slugifyIdentifier(value?: string | null): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function getRecordUnitKey(record: any): string {
  if (!record || typeof record !== 'object') return '';
  return String(
    record.unitId || record.ranting_id || record.unit_id || record.targetUnitId || ''
  ).trim();
}

export function matchesUnitScope(
  record: any,
  unit: { id?: string; name?: string; villageOrSchool?: string } | null | undefined
): boolean {
  if (!record || !unit) return false;
  const recordUnitId = getRecordUnitKey(record);
  const unitId = String(unit.id || '').trim();
  const recordSlug = slugifyIdentifier(recordUnitId);
  const unitSlug = slugifyIdentifier(unitId);

  if (recordUnitId && unitId) {
    if (recordUnitId.toLowerCase() === unitId.toLowerCase()) return true;
    if (recordSlug && unitSlug && recordSlug === unitSlug) return true;
  }

  const recordUnitName = String(record.unitName || record.unit_name || record.organizer || '')
    .trim()
    .toLowerCase();
  const unitName = String(unit.name || '').trim().toLowerCase();
  const unitVillage = String(unit.villageOrSchool || '').trim().toLowerCase();

  if (recordUnitName && unitName && recordUnitName === unitName) return true;
  if (recordUnitName && unitName && slugifyIdentifier(recordUnitName) === slugifyIdentifier(unitName)) {
    return true;
  }
  if (!recordUnitId && recordUnitName && unitVillage && recordUnitName.includes(unitVillage)) {
    return true;
  }
  return false;
}

export function findOfficerByIdentifier(
  officers: Officer[],
  identifier?: string | null
): Officer | undefined {
  const raw = decodeURIComponent(String(identifier || '')).trim();
  if (!raw) return undefined;
  const lower = raw.toLowerCase();
  const normalizedNia = normalizeNiaKey(raw);
  const slug = slugifyIdentifier(raw);
  return officers.find((o) => {
    const oId = String(o.id || '').trim();
    if (oId === raw || oId.toLowerCase() === lower) return true;
    if (slug && slugifyIdentifier(oId) === slug) return true;
    if (normalizedNia && normalizeNiaKey(o.nia) === normalizedNia) return true;
    if (o.fullName && o.fullName.trim().toLowerCase() === lower) return true;
    if (slug && o.fullName && slugifyIdentifier(o.fullName) === slug) return true;
    return false;
  });
}

export function findUnitByIdentifier(
  units: UnitOrganization[],
  identifier?: string | null
): UnitOrganization | undefined {
  const raw = decodeURIComponent(String(identifier || '')).trim();
  if (!raw) return undefined;
  const lower = raw.toLowerCase();
  const slug = slugifyIdentifier(raw);
  return units.find((u) => {
    const uId = String(u.id || '').trim();
    if (uId === raw || uId.toLowerCase() === lower) return true;
    if (slug && slugifyIdentifier(uId) === slug) return true;
    if (u.name.trim().toLowerCase() === lower) return true;
    if (slug && slugifyIdentifier(u.name) === slug) return true;
    if (u.villageOrSchool.trim().toLowerCase() === lower) return true;
    if (slug && slugifyIdentifier(u.villageOrSchool) === slug) return true;
    return false;
  });
}

export function findActivityByIdentifier<T extends { id?: string; title?: string }>(
  activities: T[],
  identifier?: string | null
): T | undefined {
  const raw = decodeURIComponent(String(identifier || '')).trim();
  if (!raw) return undefined;
  const lower = raw.toLowerCase();
  const slug = slugifyIdentifier(raw);
  return activities.find((a) => {
    const aId = String(a.id || '').trim();
    if (aId === raw || aId.toLowerCase() === lower) return true;
    if (slug && slugifyIdentifier(aId) === slug) return true;
    if (a.title && a.title.trim().toLowerCase() === lower) return true;
    if (slug && a.title && slugifyIdentifier(a.title) === slug) return true;
    return false;
  });
}

export function isSafeFileUrl(url?: string | null): boolean {
  const trimmed = String(url || '').trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('data:application/pdf') || trimmed.startsWith('data:image/')) return true;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  return /^https?:\/\//i.test(trimmed);
}

export function normalizeUnitType(unit?: {
  type?: string | null;
  id?: string | null;
  name?: string | null;
  villageOrSchool?: string | null;
} | null): 'RANTING' | 'KOMISARIAT' {
  const rawType = String(unit?.type || '').trim().toUpperCase();
  if (rawType === 'KOMISARIAT' || rawType === 'PK' || rawType.includes('KOMISARIAT')) {
    return 'KOMISARIAT';
  }
  if (rawType === 'RANTING' || rawType === 'PR' || rawType.includes('RANTING')) {
    return 'RANTING';
  }
  const idLow = String(unit?.id || '').trim().toLowerCase();
  if (idLow.startsWith('pk-') || idLow.startsWith('komisariat-')) return 'KOMISARIAT';
  if (idLow.startsWith('pr-') || idLow.startsWith('ranting-')) return 'RANTING';
  const nameLow = `${unit?.name || ''} ${unit?.villageOrSchool || ''}`.trim().toLowerCase();
  if (
    /^pk[\s.-]/i.test(String(unit?.name || '').trim()) ||
    /\b(komisariat|smk|sma|ma\s|mts|smp|sekolah|madrasah|pesantren|ponpes)\b/i.test(nameLow)
  ) {
    return 'KOMISARIAT';
  }
  return 'RANTING';
}

export function inferOfficerOrganization(
  officer?: { organization?: string | null; position?: string | null; gender?: string | null } | null
): 'IPNU' | 'IPPNU' {
  const rawOrg = String(officer?.organization || '').trim().toUpperCase();
  if (rawOrg === 'IPPNU') return 'IPPNU';
  if (rawOrg === 'IPNU') return 'IPNU';
  const pos = String(officer?.position || '');
  if (/\bippnu\b/i.test(pos)) return 'IPPNU';
  if (/\bipnu\b/i.test(pos)) return 'IPNU';
  if (String(officer?.gender || '').trim().toUpperCase() === 'P') return 'IPPNU';
  return 'IPNU';
}

export function getOfficerFallbackAvatar(organization?: string | null): string {
  const org = String(organization || '').trim().toUpperCase();
  if (org === 'IPPNU') return LOCAL_FALLBACK_IMAGES.avatarIppnu;
  if (org === 'IPNU') return LOCAL_FALLBACK_IMAGES.avatarIpnu;
  return LOCAL_FALLBACK_IMAGES.avatarDefault;
}

export function isPlaceholderAvatarUrl(url?: string | null): boolean {
  const trimmed = String(url || '').trim().toLowerCase();
  if (!trimmed) return true;
  return (
    trimmed.includes('/images/avatar-ipnu.svg') ||
    trimmed.includes('/images/avatar-ippnu.svg') ||
    trimmed.includes('/images/avatar-default.svg') ||
    trimmed.includes('images.unsplash.com')
  );
}

const RAW_DRIVE_ID_REGEX = /^[a-zA-Z0-9_-]{18,}$/;

export function extractGoogleDriveFileId(urlOrId?: string | null): string | null {
  const trimmed = String(urlOrId || '').trim();
  if (!trimmed) return null;

  if (
    !/[/:.?\s]/.test(trimmed) &&
    RAW_DRIVE_ID_REGEX.test(trimmed)
  ) {
    return trimmed;
  }

  const isGoogleDriveHost =
    /(?:^|\/\/)(?:drive|docs)\.google\.com\//i.test(trimmed) ||
    /(?:^|\/\/)drive\.usercontent\.google\.com\//i.test(trimmed) ||
    /(?:^|\/\/)lh\d+\.googleusercontent\.com\//i.test(trimmed);
  if (!isGoogleDriveHost) return null;

  const patterns = [
    /\/file\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]{10,})/,
    /\/d\/([a-zA-Z0-9_-]{10,})(?:[/?#=]|$)/,
    /[?&]id=([a-zA-Z0-9_-]{10,})/,
  ];
  for (const pattern of patterns) {
    const match = trimmed.match(pattern);
    if (match?.[1]) return match[1];
  }
  return null;
}

export function normalizeDriveImageUrl(urlOrId?: string | null): string {
  const trimmed = String(urlOrId || '').trim();
  if (!trimmed) return '';
  if (/^(?:javascript|vbscript):/i.test(trimmed)) return '';
  if (trimmed.startsWith('data:image/') || (trimmed.startsWith('/') && !trimmed.startsWith('//'))) {
    return trimmed;
  }
  const fileId = extractGoogleDriveFileId(trimmed);
  if (fileId) {
    return `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}`;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return '';
}

export function normalizeGoogleDriveImageUrl(url?: string | null): string {
  return normalizeDriveImageUrl(url);
}

export function resolveImageUrl(
  url?: string | null,
  fallback: string = LOCAL_FALLBACK_IMAGES.activity
): string {
  const trimmed = String(url || '').trim();
  if (!trimmed) return fallback;
  if (trimmed.includes('images.unsplash.com')) return fallback;
  const normalized = normalizeDriveImageUrl(trimmed);
  return normalized || fallback;
}

const PHOTO_URL_ALIAS_KEYS = [
  'photoUrl',
  'foto_url',
  'foto',
  'avatar',
  'drivePhotoUrl',
  'image',
  'photoViewUrl',
  'photo_url',
  'photo_view_url',
  'avatarViewUrl',
] as const;

const MEMBER_PHOTO_URL_ALIAS_KEYS = [
  'avatar',
  'avatarViewUrl',
  'photoUrl',
  'foto_url',
  'foto',
  'drivePhotoUrl',
  'image',
  'photo_url',
  'photoViewUrl',
  'photo_view_url',
] as const;

const PHOTO_FILE_ID_ALIAS_KEYS = [
  'photoFileId',
  'photo_file_id',
  'avatarFileId',
  'avatar_file_id',
  'driveFileId',
  'drive_file_id',
] as const;

function resolvePhotoFromRecord(
  record: Record<string, any> | null | undefined,
  urlKeys: readonly string[],
  idKeys: readonly string[],
  fallback: string
): string {
  if (!record) return fallback;

  for (const key of urlKeys) {
    const raw = String(record[key] || '').trim();
    if (!raw || isPlaceholderAvatarUrl(raw)) continue;
    const resolved = normalizeDriveImageUrl(raw);
    if (resolved && !isPlaceholderAvatarUrl(resolved)) {
      return resolved;
    }
  }

  for (const key of idKeys) {
    const rawId = String(record[key] || '').trim();
    if (!rawId) continue;
    const resolved = normalizeDriveImageUrl(rawId);
    if (resolved) return resolved;
  }

  return fallback;
}

export function resolveOfficerPhotoUrl(
  officer?: Partial<Officer> & Record<string, any> | null,
  fallback?: string
): string {
  const safeFallback =
    fallback !== undefined ? fallback : getOfficerFallbackAvatar(officer?.organization);
  return resolvePhotoFromRecord(
    officer,
    PHOTO_URL_ALIAS_KEYS,
    PHOTO_FILE_ID_ALIAS_KEYS,
    safeFallback
  );
}

export function resolveOfficerPhotoWithLeaderFallback(
  officer?: (Partial<Officer> & Record<string, any>) | null,
  historicalLeaders?: Array<{
    name?: string;
    organization?: string;
    status?: string;
    photo?: string;
  }> | null,
  fallback?: string
): string {
  const safeFallback =
    fallback !== undefined ? fallback : getOfficerFallbackAvatar(officer?.organization);
  const directPhoto = resolveOfficerPhotoUrl(officer, '');
  if (directPhoto && !isPlaceholderAvatarUrl(directPhoto)) {
    return directPhoto;
  }

  if (officer && !officer.unitId && Array.isArray(historicalLeaders) && historicalLeaders.length > 0) {
    const officerOrg = inferOfficerOrganization(officer);
    const officerNameNorm = String(officer.fullName || '').trim().toLowerCase();
    const posLow = String(officer.position || '').trim().toLowerCase();
    const isMainKetua = posLow.includes('ketua') && !posLow.includes('wakil');

    if (isMainKetua) {
      const matchedLeader =
        historicalLeaders.find(
          (l) =>
            l.status === 'Aktif' &&
            String(l.name || '').trim().toLowerCase() === officerNameNorm &&
            !isPlaceholderAvatarUrl(l.photo)
        ) ||
        historicalLeaders.find(
          (l) =>
            l.status === 'Aktif' &&
            String(l.organization || '').toUpperCase() === officerOrg &&
            !isPlaceholderAvatarUrl(l.photo)
        );
      if (matchedLeader?.photo) {
        const normalizedLeaderPhoto = normalizeDriveImageUrl(matchedLeader.photo);
        if (normalizedLeaderPhoto && !isPlaceholderAvatarUrl(normalizedLeaderPhoto)) {
          return normalizedLeaderPhoto;
        }
      }
    }
  }

  return safeFallback;
}

export function resolveMemberPhotoUrl(
  member?: Partial<{ avatar: string; avatarViewUrl?: string; avatarFileId?: string; gender?: string }> & Record<string, any> | null,
  fallback?: string
): string {
  const defaultFallback = getOfficerFallbackAvatar(member?.gender === 'P' ? 'IPPNU' : 'IPNU');
  const safeFallback = fallback !== undefined ? fallback : defaultFallback;
  return resolvePhotoFromRecord(
    member,
    MEMBER_PHOTO_URL_ALIAS_KEYS,
    [
      'avatarFileId',
      'avatar_file_id',
      'photoFileId',
      'photo_file_id',
      'driveFileId',
      'drive_file_id',
    ],
    safeFallback
  );
}

export function mergeOfficerPreferRealPhoto(
  localOfficer: Officer,
  remoteOfficer: Partial<Officer>
): Officer {
  const merged = { ...localOfficer, ...remoteOfficer } as Officer;
  const localOrg = String(localOfficer.organization || '').trim();
  const remoteOrg = String(remoteOfficer.organization || '').trim();
  if (!remoteOrg && localOrg) {
    merged.organization = localOfficer.organization;
  }

  const localPhoto = resolveOfficerPhotoUrl(localOfficer, '');
  const remotePhoto = resolveOfficerPhotoUrl(remoteOfficer, '');
  const chosenPhoto = !isPlaceholderAvatarUrl(remotePhoto)
    ? remotePhoto
    : !isPlaceholderAvatarUrl(localPhoto)
    ? localPhoto
    : getOfficerFallbackAvatar(merged.organization);

  merged.photoUrl = chosenPhoto;
  merged.avatar = chosenPhoto;
  if (!merged.photoFileId && localOfficer.photoFileId) {
    merged.photoFileId = localOfficer.photoFileId;
  }
  if (!merged.photoViewUrl && localOfficer.photoViewUrl) {
    merged.photoViewUrl = localOfficer.photoViewUrl;
  }
  if (localOfficer.socialLinks || remoteOfficer.socialLinks) {
    merged.socialLinks = {
      ...(localOfficer.socialLinks || {}),
      ...(remoteOfficer.socialLinks || {}),
    };
  }
  return merged;
}

export interface ImageErrorDebugContext {
  id?: string;
  label?: string;
  rawUrl?: string | null;
}

function shouldLogImageDebug(): boolean {
  try {
    if (typeof import.meta !== 'undefined' && (import.meta as any).env?.DEV) return true;
    if (typeof window !== 'undefined' && window.localStorage?.getItem('pac_debug_photos') === '1') {
      return true;
    }
  } catch {
    // ignore storage/env access errors
  }
  return false;
}

export function handleImageError(
  event: { currentTarget: HTMLImageElement },
  fallback: string = LOCAL_FALLBACK_IMAGES.activity,
  debugContext?: ImageErrorDebugContext
): void {
  const img = event.currentTarget;
  const currentSrc = img.getAttribute('src') || img.currentSrc || img.src || '';
  if (!currentSrc || currentSrc === fallback) return;

  const debugOn = shouldLogImageDebug();
  const driveFileId = extractGoogleDriveFileId(currentSrc);
  if (driveFileId) {
    const triedStep = img.dataset.driveFallbackStep || '';
    if (triedStep === '') {
      const nextUrl = `https://drive.google.com/thumbnail?id=${encodeURIComponent(driveFileId)}&sz=w1000`;
      if (nextUrl !== currentSrc) {
        if (debugOn) {
          console.warn('[Foto Pengurus] Gagal muat URL utama, fallback ke thumbnail Drive:', {
            ...debugContext,
            failedSrc: currentSrc,
            nextUrl,
            driveFileId,
          });
        }
        img.dataset.driveFallbackStep = 'thumb';
        img.src = nextUrl;
        return;
      }
    }
    if (triedStep === '' || triedStep === 'thumb') {
      const nextUrl = `https://drive.google.com/uc?export=view&id=${encodeURIComponent(driveFileId)}`;
      if (nextUrl !== currentSrc) {
        if (debugOn) {
          console.warn('[Foto Pengurus] Thumbnail Drive gagal, fallback ke uc?export=view:', {
            ...debugContext,
            failedSrc: currentSrc,
            nextUrl,
            driveFileId,
          });
        }
        img.dataset.driveFallbackStep = 'uc';
        img.src = nextUrl;
        return;
      }
    }
    if (triedStep !== 'usercontent') {
      const nextUrl = `https://drive.usercontent.google.com/download?id=${encodeURIComponent(driveFileId)}&export=view`;
      if (nextUrl !== currentSrc) {
        if (debugOn) {
          console.warn('[Foto Pengurus] uc?export=view gagal, fallback ke usercontent:', {
            ...debugContext,
            failedSrc: currentSrc,
            nextUrl,
            driveFileId,
          });
        }
        img.dataset.driveFallbackStep = 'usercontent';
        img.src = nextUrl;
        return;
      }
    }
  }

  if (debugOn) {
    console.warn('[Foto Pengurus] Semua percobaan muat foto gagal, gunakan avatar default:', {
      ...debugContext,
      failedSrc: currentSrc,
      fallback,
    });
  }
  if (img.dataset.fallbackApplied === currentSrc) return;
  img.dataset.fallbackApplied = currentSrc;
  img.src = fallback;
}


