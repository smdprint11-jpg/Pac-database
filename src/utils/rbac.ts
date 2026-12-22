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

export function canAccessTab(user: UserAccount | null | undefined, tabId: string): boolean {
  if (!user) return false;
  if (!ALLOWED_TABS.has(tabId)) return false;
  if (isAdminRole(user)) return true;
  if (isBranchRole(user)) {
    return !ADMIN_ONLY_TABS.has(tabId);
  }
  return false;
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

export function getOfficerFallbackAvatar(organization?: string | null): string {
  if (organization === 'IPPNU') return LOCAL_FALLBACK_IMAGES.avatarIppnu;
  if (organization === 'IPNU') return LOCAL_FALLBACK_IMAGES.avatarIpnu;
  return LOCAL_FALLBACK_IMAGES.avatarDefault;
}

export function resolveImageUrl(
  url?: string | null,
  fallback: string = LOCAL_FALLBACK_IMAGES.activity
): string {
  const trimmed = String(url || '').trim();
  if (!trimmed) return fallback;
  if (trimmed.includes('images.unsplash.com')) return fallback;
  if (trimmed.startsWith('data:image/') || (trimmed.startsWith('/') && !trimmed.startsWith('//'))) {
    return trimmed;
  }
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return fallback;
}

export function handleImageError(
  event: { currentTarget: HTMLImageElement },
  fallback: string = LOCAL_FALLBACK_IMAGES.activity
): void {
  const img = event.currentTarget;
  if (img.dataset.fallbackApplied === '1') return;
  img.dataset.fallbackApplied = '1';
  img.src = fallback;
}

