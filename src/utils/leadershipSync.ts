import { HistoricalLeader, Officer, WebsiteSettings } from '../types';

export interface SyncedEstafetLeader extends HistoricalLeader {
  phone?: string;
  email?: string;
  nia?: string;
  bio?: string;
  isAutoSynced?: boolean;
  linkedOfficerId?: string;
}

export function normalizeActivePeriod(period?: string | null): string {
  if (!period) return '';
  return period.replace(/^masa\s+khidmat\s*/i, '').trim();
}

export function findActivePacKetua(
  officers: Officer[],
  organization: 'IPNU' | 'IPPNU'
): Officer | undefined {
  const pacOfficers = officers.filter((o) => !o.unitId && o.organization === organization);
  const exactActive = pacOfficers.find(
    (o) =>
      o.status !== 'Demisioner' &&
      o.position.toLowerCase().includes('ketua') &&
      !o.position.toLowerCase().includes('wakil')
  );
  if (exactActive) return exactActive;

  return pacOfficers.find(
    (o) =>
      o.position.toLowerCase().includes('ketua') &&
      !o.position.toLowerCase().includes('wakil')
  );
}

/**
 * Builds the unified Estafet Ketua PAC list:
 * - Active period slots (IPNU & IPPNU) are ALWAYS auto-synced from active PAC Officers + WebsiteSettings.period
 *   so admins never have to double-enter active Ketua data.
 * - Demisioner / past-period entries come from settings.historicalLeaders (status !== 'Aktif').
 */
export function getSyncedEstafetLeaders(
  officers: Officer[],
  settings: WebsiteSettings
): SyncedEstafetLeader[] {
  const baseHistory = Array.isArray(settings.historicalLeaders) ? settings.historicalLeaders : [];
  const activeSettingsPeriod = normalizeActivePeriod(settings.period);

  const buildActiveSlot = (org: 'IPNU' | 'IPPNU'): SyncedEstafetLeader | null => {
    const officer = findActivePacKetua(officers, org);
    const legacyActive = baseHistory.find(
      (l) => l.organization === org && l.status === 'Aktif'
    );

    if (officer) {
      const resolvedPeriod =
        activeSettingsPeriod ||
        normalizeActivePeriod(officer.period) ||
        normalizeActivePeriod(legacyActive?.period) ||
        '2024 - 2026';

      const quote =
        officer.bio ||
        officer.description ||
        legacyActive?.visionOrQuote ||
        `Ketua PAC ${org} Kecamatan Dukun`;

      return {
        id: legacyActive?.id || `active-${org.toLowerCase()}`,
        name: officer.fullName,
        period: resolvedPeriod,
        organization: org,
        photo: officer.photoUrl || officer.avatar || legacyActive?.photo,
        visionOrQuote: quote,
        achievements: legacyActive?.achievements,
        status: 'Aktif',
        originUnit: legacyActive?.originUnit || `PAC ${org} Dukun`,
        phone: officer.phone,
        email: officer.email,
        nia: officer.nia,
        bio: quote,
        isAutoSynced: true,
        linkedOfficerId: officer.id,
      };
    }

    if (legacyActive) {
      return {
        ...legacyActive,
        period: activeSettingsPeriod || normalizeActivePeriod(legacyActive.period) || '2024 - 2026',
        bio: legacyActive.visionOrQuote,
        isAutoSynced: false,
      };
    }

    return null;
  };

  const activeSlots = [buildActiveSlot('IPNU'), buildActiveSlot('IPPNU')].filter(
    (item): item is SyncedEstafetLeader => item !== null
  );

  const pastLeaders: SyncedEstafetLeader[] = baseHistory
    .filter((l) => l.status !== 'Aktif')
    .map((leader) => ({
      ...leader,
      period: normalizeActivePeriod(leader.period) || leader.period,
      bio: leader.visionOrQuote,
      isAutoSynced: false,
    }));

  return [...activeSlots, ...pastLeaders];
}
