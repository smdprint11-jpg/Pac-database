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
  if (role === 'super_admin') return 'super_admin';
  if (role === 'admin_pac') return 'admin_pac';
  return 'operator_ranting';
}

export function isSuperAdmin(user?: UserAccount | null): boolean {
  return !!user && user.role === 'super_admin';
}

export function isAdminRole(user?: UserAccount | null): boolean {
  return !!user && (user.role === 'super_admin' || user.role === 'admin_pac');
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

export const ADMIN_ONLY_TABS = new Set(['supervisors', 'user-management', 'settings', 'logs']);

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
  'logs',
]);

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

export function findOfficerByIdentifier(
  officers: Officer[],
  identifier?: string | null
): Officer | undefined {
  const raw = String(identifier || '').trim();
  if (!raw) return undefined;
  const lower = raw.toLowerCase();
  const normalizedNia = normalizeNiaKey(raw);
  return officers.find((o) => {
    if (o.id === raw || o.id.toLowerCase() === lower) return true;
    if (normalizedNia && normalizeNiaKey(o.nia) === normalizedNia) return true;
    if (o.fullName && o.fullName.trim().toLowerCase() === lower) return true;
    return false;
  });
}

export function findUnitByIdentifier(
  units: UnitOrganization[],
  identifier?: string | null
): UnitOrganization | undefined {
  const raw = String(identifier || '').trim();
  if (!raw) return undefined;
  const lower = raw.toLowerCase();
  return units.find(
    (u) =>
      u.id === raw ||
      u.id.toLowerCase() === lower ||
      u.name.trim().toLowerCase() === lower ||
      u.villageOrSchool.trim().toLowerCase() === lower
  );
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
  if (trimmed.startsWith('data:image/') || trimmed.startsWith('/')) return trimmed;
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
