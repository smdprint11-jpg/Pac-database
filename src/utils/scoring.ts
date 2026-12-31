import { CompletenessIndicators, CompletenessWeights, ActiveStatus, UnitSocialLinks } from '../types';

export const DEFAULT_WEIGHTS: CompletenessWeights = {
  profile: 10,
  officers: 25,
  members: 0,
  sp: 25,
  activities: 20,
  documentation: 10,
  socialMedia: 10,
};

/**
 * Rounds any weight to the nearest 0.5 step safely using integer half-units.
 */
export function roundHalfWeight(value: unknown): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  const clamped = Math.min(100, Math.max(0, n));
  return Math.round(clamped * 2) / 2;
}

/**
 * Sums the 6 active scoring indicators using integer half-units to eliminate floating-point drift.
 */
export function sumActiveWeights(weights: CompletenessWeights): number {
  const halves =
    Math.round(roundHalfWeight(weights.profile) * 2) +
    Math.round(roundHalfWeight(weights.officers) * 2) +
    Math.round(roundHalfWeight(weights.sp) * 2) +
    Math.round(roundHalfWeight(weights.activities) * 2) +
    Math.round(roundHalfWeight(weights.documentation) * 2) +
    Math.round(roundHalfWeight(weights.socialMedia ?? DEFAULT_WEIGHTS.socialMedia ?? 10) * 2);
  return halves / 2;
}

/**
 * Formats a weight value cleanly (e.g., 10 -> "10", 12.5 -> "12.5").
 */
export function formatWeight(value: unknown): string {
  const rounded = roundHalfWeight(value);
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export interface UnitProgressMetrics {
  leaderIpnu?: string;
  leaderIppnu?: string;
  address?: string;
  officersCount: number;
  membersCount: number;
  spIpnuStatus: string;
  spIppnuStatus: string;
  activitiesCount: number;
  hasDocumentation?: boolean;
  documentedActivitiesCount?: number;
  socialLinks?: UnitSocialLinks;
  socialMediaCount?: number;
}

export function normalizeSocialUrl(
  platform: 'instagram' | 'facebook' | 'youtube' | 'tiktok',
  raw?: string
): string {
  const value = String(raw || '').trim();
  if (!value) return '';
  const lower = value.toLowerCase();
  if (lower.startsWith('javascript:') || lower.startsWith('data:') || lower.startsWith('vbscript:')) {
    return '';
  }
  if (/^https?:\/\//i.test(value)) {
    return value;
  }
  if (/^[a-z0-9-]+(\.[a-z0-9-]+)+\//i.test(value)) {
    return `https://${value}`;
  }
  const handle = value.replace(/^@+/, '').trim();
  if (!handle) return '';
  switch (platform) {
    case 'instagram':
      return `https://instagram.com/${handle}`;
    case 'facebook':
      return `https://facebook.com/${handle}`;
    case 'youtube':
      return `https://youtube.com/@${handle}`;
    case 'tiktok':
      return `https://tiktok.com/@${handle}`;
  }
}

export function countUnitSocialLinks(socialLinks?: UnitSocialLinks): number {
  if (!socialLinks) return 0;
  return (
    (normalizeSocialUrl('instagram', socialLinks.instagram) ? 1 : 0) +
    (normalizeSocialUrl('facebook', socialLinks.facebook) ? 1 : 0) +
    (normalizeSocialUrl('youtube', socialLinks.youtube) ? 1 : 0) +
    (normalizeSocialUrl('tiktok', socialLinks.tiktok) ? 1 : 0)
  );
}

/**
 * Computes proportional ratio (0..1) per indicator so Ranting/PK score reflects
 * actual progress across active members, SP validity, activity participation, and social media.
 */
export function computeProportionalRatios(unit: UnitProgressMetrics): {
  profile: number;
  officers: number;
  members: number;
  sp: number;
  activities: number;
  documentation: number;
  socialMedia: number;
} {
  // Profile: 3 core fields (Ketua IPNU, Ketua IPPNU, Alamat)
  const profileParts =
    (unit.leaderIpnu?.trim() ? 1 : 0) +
    (unit.leaderIppnu?.trim() ? 1 : 0) +
    (unit.address?.trim() ? 1 : 0);
  const profile = profileParts / 3;

  // Officers: proportional toward 5 active officers (full at >= 5)
  const officers = Math.min(1, Math.max(0, Number(unit.officersCount) || 0) / 5);

  // Members: proportional toward 10 active members (full at >= 10)
  const members = Math.min(1, Math.max(0, Number(unit.membersCount) || 0) / 10);

  // SP Status: IPNU + IPPNU each contribute 50% (AKTIF = 0.5, MENUNGGU_VERIFIKASI/PROSES = 0.25)
  const scoreSp = (status?: string) => {
    const s = String(status || '').trim().toUpperCase();
    if (s === 'AKTIF' || s === 'SAH' || s === 'TERVERIFIKASI') return 0.5;
    if (s === 'MENUNGGU_VERIFIKASI' || s === 'PROSES' || s === 'DIAJUKAN') return 0.25;
    return 0;
  };
  const sp = Math.min(1, scoreSp(unit.spIpnuStatus) + scoreSp(unit.spIppnuStatus));

  // Activities: proportional toward 3 active activities (full at >= 3)
  const activities = Math.min(1, Math.max(0, Number(unit.activitiesCount) || 0) / 3);

  // Documentation: scales with documented activities (full at >= 2), falls back to hasDocumentation/activitiesCount
  const docCount = Math.max(0, Number(unit.documentedActivitiesCount) || 0);
  const documentation =
    docCount >= 2
      ? 1
      : docCount === 1
      ? 0.75
      : unit.hasDocumentation
      ? 0.85
      : (Number(unit.activitiesCount) || 0) >= 2
      ? 0.7
      : (Number(unit.activitiesCount) || 0) >= 1
      ? 0.5
      : 0;

  // Social media: 4 official platforms (Instagram, Facebook, YouTube, TikTok)
  const socialCount =
    unit.socialMediaCount !== undefined
      ? Math.max(0, Number(unit.socialMediaCount) || 0)
      : countUnitSocialLinks(unit.socialLinks);
  const socialMedia = Math.min(1, socialCount / 4);

  return { profile, officers, members, sp, activities, documentation, socialMedia };
}

export function calculateProportionalCompletenessScore(
  unit: UnitProgressMetrics,
  weights: CompletenessWeights = DEFAULT_WEIGHTS
): number {
  const ratios = computeProportionalRatios(unit);
  const wProfile = roundHalfWeight(weights.profile);
  const wOfficers = roundHalfWeight(weights.officers);
  const wSp = roundHalfWeight(weights.sp);
  const wActivities = roundHalfWeight(weights.activities);
  const wDocumentation = roundHalfWeight(weights.documentation);
  const wSocial = roundHalfWeight(weights.socialMedia ?? DEFAULT_WEIGHTS.socialMedia ?? 10);

  const totalWeight = sumActiveWeights({
    profile: wProfile,
    officers: wOfficers,
    members: 0,
    sp: wSp,
    activities: wActivities,
    documentation: wDocumentation,
    socialMedia: wSocial,
  });
  const divisor = totalWeight > 0 ? totalWeight / 100 : 1;

  const raw =
    ratios.profile * wProfile +
    ratios.officers * wOfficers +
    ratios.sp * wSp +
    ratios.activities * wActivities +
    ratios.documentation * wDocumentation +
    ratios.socialMedia * wSocial;

  return Math.min(100, Math.max(0, Math.round(raw / divisor)));
}

export function calculateCompletenessScore(
  indicators: CompletenessIndicators,
  weights: CompletenessWeights = DEFAULT_WEIGHTS
): number {
  let halves = 0;
  if (indicators.profile) halves += Math.round(roundHalfWeight(weights.profile) * 2);
  if (indicators.officers) halves += Math.round(roundHalfWeight(weights.officers) * 2);
  if (indicators.sp) halves += Math.round(roundHalfWeight(weights.sp) * 2);
  if (indicators.activities) halves += Math.round(roundHalfWeight(weights.activities) * 2);
  if (indicators.documentation) halves += Math.round(roundHalfWeight(weights.documentation) * 2);
  if (indicators.socialMedia) {
    halves += Math.round(roundHalfWeight(weights.socialMedia ?? DEFAULT_WEIGHTS.socialMedia ?? 10) * 2);
  }
  return Math.min(100, Math.max(0, Math.round(halves / 2)));
}

export type CompletenessGrade = 'Sangat Baik' | 'Baik' | 'Cukup' | 'Perlu Pembinaan' | 'Belum Terdata';

export function getCompletenessGrade(score: number): CompletenessGrade {
  if (score >= 90) return 'Sangat Baik';
  if (score >= 75) return 'Baik';
  if (score >= 50) return 'Cukup';
  if (score >= 1) return 'Perlu Pembinaan';
  return 'Belum Terdata';
}

export function getGradeBadgeColor(grade: CompletenessGrade): {
  bg: string;
  text: string;
  border: string;
  barColor: string;
} {
  switch (grade) {
    case 'Sangat Baik':
      return {
        bg: 'bg-emerald-50',
        text: 'text-emerald-700',
        border: 'border-emerald-200',
        barColor: 'bg-emerald-600',
      };
    case 'Baik':
      return {
        bg: 'bg-teal-50',
        text: 'text-teal-700',
        border: 'border-teal-200',
        barColor: 'bg-teal-600',
      };
    case 'Cukup':
      return {
        bg: 'bg-amber-50',
        text: 'text-amber-700',
        border: 'border-amber-200',
        barColor: 'bg-amber-500',
      };
    case 'Perlu Pembinaan':
      return {
        bg: 'bg-orange-50',
        text: 'text-orange-700',
        border: 'border-orange-200',
        barColor: 'bg-orange-500',
      };
    case 'Belum Terdata':
    default:
      return {
        bg: 'bg-gray-100',
        text: 'text-gray-600',
        border: 'border-gray-200',
        barColor: 'bg-gray-400',
      };
  }
}

export function getActiveStatusBadge(status: ActiveStatus): {
  label: string;
  bg: string;
  text: string;
  dotColor: string;
} {
  switch (status) {
    case 'AKTIF':
      return {
        label: 'Aktif Beroperasi',
        bg: 'bg-green-100',
        text: 'text-green-800',
        dotColor: 'bg-green-500',
      };
    case 'PERLU_PERHATIAN':
      return {
        label: 'Perlu Perhatian',
        bg: 'bg-yellow-100',
        text: 'text-yellow-800',
        dotColor: 'bg-yellow-500',
      };
    case 'TIDAK_AKTIF':
    default:
      return {
        label: 'Tidak Aktif',
        bg: 'bg-red-100',
        text: 'text-red-800',
        dotColor: 'bg-red-500',
      };
  }
}

/**
 * Validates NIA formatting and duplicate checking
 */
export function validateNia(nia: string, existingNias: string[], _currentId?: string): {
  isValid: boolean;
  message?: string;
} {
  const cleanNia = nia.trim();
  if (!cleanNia) {
    return { isValid: false, message: 'NIA tidak boleh kosong' };
  }
  if (cleanNia.length < 5) {
    return { isValid: false, message: 'NIA minimal 5 karakter' };
  }
  const isDuplicate = existingNias.some((n) => n.toLowerCase() === cleanNia.toLowerCase());
  if (isDuplicate) {
    return { isValid: false, message: `NIA ${cleanNia} sudah terdaftar dalam sistem (tidak boleh ganda)` };
  }
  return { isValid: true };
}

/**
 * Computes unit indicators based on actual counts and records
 */
export function evaluateUnitIndicators(unit: UnitProgressMetrics): CompletenessIndicators {
  const socialCount =
    unit.socialMediaCount !== undefined
      ? Math.max(0, Number(unit.socialMediaCount) || 0)
      : countUnitSocialLinks(unit.socialLinks);
  return {
    profile: Boolean(unit.leaderIpnu && unit.leaderIppnu && unit.address),
    officers: unit.officersCount >= 3,
    members: unit.membersCount >= 5,
    sp: unit.spIpnuStatus === 'AKTIF' || unit.spIppnuStatus === 'AKTIF',
    activities: unit.activitiesCount >= 1,
    documentation: Boolean(unit.hasDocumentation || unit.activitiesCount >= 1),
    socialMedia: socialCount > 0,
  };
}

/**
 * Filter and search helper for members
 */
export function filterMembers<T extends { fullName: string; nia: string; address: string; position: string; schoolOrOccupation: string }>(
  items: T[],
  query: string
): T[] {
  if (!query.trim()) return items;
  const q = query.toLowerCase().trim();
  return items.filter(
    (item) =>
      item.fullName.toLowerCase().includes(q) ||
      item.nia.toLowerCase().includes(q) ||
      item.address.toLowerCase().includes(q) ||
      item.position.toLowerCase().includes(q) ||
      item.schoolOrOccupation.toLowerCase().includes(q)
  );
}
