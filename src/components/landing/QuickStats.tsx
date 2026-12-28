import React, { useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { Building2, School, Users, FileCheck, UserCheck, ArrowUpRight } from 'lucide-react';
import { sortByDisplayOrder } from '../../utils/rbac';

interface QuickStatsProps {
  onSelectUnit?: (unitId: string) => void;
}

export const QuickStats: React.FC<QuickStatsProps> = ({ onSelectUnit }) => {
  const { units, members, officers, activities, spDocuments, settings } = useApp();

  const orderedUnits = useMemo(() => sortByDisplayOrder(units), [units]);
  const rantingUnits = useMemo(() => orderedUnits.filter((u) => u.type === 'RANTING'), [orderedUnits]);
  const pkUnits = useMemo(() => orderedUnits.filter((u) => u.type === 'KOMISARIAT'), [orderedUnits]);
  const activeRanting = rantingUnits.filter((u) => u.activeStatus === 'AKTIF').length;
  const activeSps = spDocuments.filter((s) => s.status === 'AKTIF').length;
  const pendingSps = spDocuments.filter((s) => s.status === 'MENUNGGU_VERIFIKASI').length;
  const pacOfficersCount = officers.filter((o) => !o.unitId).length;
  const totalUnitMembers = useMemo(() => {
    const sum = units.reduce((acc, u) => acc + (Number(u.membersCount) || 0), 0);
    return Math.max(sum, members.length);
  }, [units, members.length]);

  const metrics = [
    {
      label: 'Pengurus Terdata',
      value: officers.length,
      detail: `${pacOfficersCount} PAC · ${Math.max(0, officers.length - pacOfficersCount)} Unit`,
      icon: <UserCheck className="w-4 h-4 text-[#0F6B43]" />,
    },
    {
      label: 'Ranting & PK',
      value: units.length,
      detail: `${rantingUnits.length} PR · ${pkUnits.length} PK`,
      icon: <Building2 className="w-4 h-4 text-[#0F6B43]" />,
    },
    {
      label: 'Dokumen SP Sah',
      value: activeSps,
      detail: pendingSps > 0 ? `${pendingSps} menunggu verifikasi` : `${spDocuments.length} total arsip SP`,
      icon: <FileCheck className="w-4 h-4 text-[#0F6B43]" />,
    },
    {
      label: 'Anggota Terdata',
      value: totalUnitMembers,
      detail: `${activities.length} laporan kegiatan`,
      icon: <Users className="w-4 h-4 text-[#0F6B43]" />,
    },
  ];

  // Mini bar chart comparing real organizational data
  const chartBars = [
    { label: 'Ranting Aktif', value: activeRanting, color: '#0F6B43' },
    { label: 'Komisariat (PK)', value: pkUnits.length, color: '#2F7D59' },
    { label: 'SP Aktif / Sah', value: activeSps, color: '#539677' },
    { label: 'SP Menunggu', value: pendingSps, color: '#94B8A7' },
    { label: 'Kegiatan', value: activities.length, color: '#1F5C41' },
  ];
  const maxBar = Math.max(1, ...chartBars.map((b) => b.value));

  // Top 5 units sorted by completeness score for the preview table
  const previewUnits = useMemo(
    () => [...orderedUnits].slice(0, 4),
    [orderedUnits]
  );

  const handleUnitChipClick = (unitId: string) => {
    if (onSelectUnit) {
      onSelectUnit(unitId);
    }
    const el = document.getElementById('ranting-pk');
    if (el) {
      const offset = el.getBoundingClientRect().top + window.pageYOffset - 72;
      window.scrollTo({ top: offset, behavior: 'smooth' });
    }
  };

  return (
    <section className="relative z-20 -mt-2 sm:-mt-8 pb-5 sm:pb-14">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 space-y-3 sm:space-y-8">
        {/* Frosted Glass Summary Panel overlapping Hero bottom curve */}
        <div className="glass-surface-strong rounded-2xl sm:rounded-3xl overflow-hidden">
          <div className="px-3 sm:px-6 py-1.5 sm:py-3 border-b border-white/70 bg-white/35 flex items-center justify-between gap-2">
            <span className="text-[10.5px] sm:text-[13px] font-semibold text-[#12211A] truncate">
              Ringkasan Database {settings.navbarBrandTitle || 'PAC IPNU IPPNU Dukun'}
            </span>
            <span className="text-[9.5px] sm:text-[11px] font-medium text-[#465950] tabular-nums shrink-0">
              {settings.period || '2024–2026'}
            </span>
          </div>

          {/* Glass KPI Grid with Specular Glass Icons */}
          <div className="grid grid-cols-2 lg:grid-cols-4 divide-x divide-y lg:divide-y-0 divide-white/70 border-b border-white/70">
            {metrics.map((item) => (
              <div
                key={item.label}
                className="px-2.5 py-2 sm:p-5 bg-white/25 hover:bg-white/40 transition-colors flex items-center justify-between gap-1.5 sm:block"
              >
                <div className="flex items-center gap-1.5 sm:justify-between sm:gap-2 sm:mb-2.5 min-w-0">
                  <span className="w-5 h-5 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl glass-icon shrink-0 sm:order-2">
                    {item.icon}
                  </span>
                  <span className="text-[10px] sm:text-xs font-medium text-[#465950] truncate sm:order-1">
                    {item.label}
                  </span>
                </div>
                <div className="text-sm sm:text-3xl font-bold text-[#12211A] tracking-tight tabular-nums leading-none shrink-0">
                  {item.value.toLocaleString('id-ID')}
                </div>
                <p className="hidden sm:block text-[11px] text-[#465950] mt-1.5 truncate">
                  {item.detail}
                </p>
              </div>
            ))}
          </div>

          {/* Lower Split: Mini Bar Chart + Unit Snapshot */}
          <div className="grid grid-cols-1 lg:grid-cols-12 divide-y lg:divide-y-0 lg:divide-x divide-white/70">
            <div className="lg:col-span-7 p-2.5 sm:p-6">
              <div className="mb-1.5 sm:mb-4">
                <h3 className="text-[11px] sm:text-sm font-semibold text-[#12211A]">
                  Distribusi Basis &amp; Status SP
                </h3>
                <p className="hidden sm:block text-xs text-[#465950] mt-0.5">
                  Perbandingan data ranting, komisariat, SP, dan kegiatan tercatat
                </p>
              </div>

              <div className="space-y-1 sm:space-y-3">
                {chartBars.map((bar) => {
                  const pct = Math.max(bar.value > 0 ? 8 : 2, Math.round((bar.value / maxBar) * 100));
                  return (
                    <div key={bar.label} className="grid grid-cols-12 items-center gap-1.5 sm:gap-3">
                      <span className="col-span-4 sm:col-span-3 text-[10px] sm:text-xs text-[#465950] truncate">
                        {bar.label}
                      </span>
                      <div className="col-span-6 sm:col-span-7 h-1.5 sm:h-2.5 rounded-full bg-white/60 border border-white/75 overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-500"
                          style={{ width: `${pct}%`, backgroundColor: bar.color }}
                        />
                      </div>
                      <span className="col-span-2 text-right text-[10px] sm:text-xs font-semibold text-[#12211A] tabular-nums">
                        {bar.value}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="lg:col-span-5 p-2.5 sm:p-6 bg-white/20">
              <div className="flex items-center justify-between gap-2 mb-1.5 sm:mb-3">
                <h3 className="text-[11px] sm:text-sm font-semibold text-[#12211A]">Cuplikan Unit Terdata</h3>
                <a
                  href="#ranting-pk"
                  className="inline-flex items-center gap-0.5 sm:gap-1 text-[10px] sm:text-xs font-semibold text-[#0F6B43] hover:text-[#0B5635]"
                >
                  <span>Lihat semua</span>
                  <ArrowUpRight className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                </a>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-1 gap-1.5 sm:gap-2">
                {previewUnits.length > 0 ? (
                  previewUnits.map((unit) => (
                    <button
                      key={unit.id}
                      type="button"
                      onClick={() => handleUnitChipClick(unit.id)}
                      className="w-full p-2 sm:py-2.5 sm:px-3 flex items-center justify-between gap-1.5 sm:gap-3 text-left glass-card rounded-xl sm:rounded-2xl cursor-pointer min-w-0"
                    >
                      <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
                        <span className="w-5 h-5 sm:w-8 sm:h-8 rounded-lg sm:rounded-xl glass-icon shrink-0">
                          {unit.type === 'RANTING' ? (
                            <Building2 className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5" />
                          ) : (
                            <School className="w-2.5 h-2.5 sm:w-3.5 sm:h-3.5" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <p className="text-[10px] sm:text-xs font-semibold text-[#12211A] truncate">
                            {unit.name}
                          </p>
                          <p className="text-[9px] sm:text-[11px] text-[#465950] truncate">
                            {unit.membersCount} ang · {unit.spIpnuStatus === 'AKTIF' ? 'SP Sah' : 'Proses'}
                          </p>
                        </div>
                      </div>
                      <span className="text-[10px] sm:text-xs font-semibold text-[#0F6B43] tabular-nums shrink-0">
                        {unit.completenessScore}%
                      </span>
                    </button>
                  ))
                ) : (
                  <p className="col-span-2 sm:col-span-1 text-xs text-[#465950] py-2 sm:py-4">Belum ada data unit yang dimuat.</p>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Glass Unit / Ranting Strip */}
        {orderedUnits.length > 0 && (
          <div className="space-y-1.5 sm:space-y-3">
            <p className="text-center text-[9.5px] sm:text-xs font-medium text-[#465950] uppercase tracking-wider">
              Terhubung dengan {rantingUnits.length} Ranting Desa &amp; {pkUnits.length} Komisariat
            </p>
            <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar pb-1 sm:flex-wrap sm:justify-center">
              {orderedUnits.map((unit) => {
                const shortLabel = unit.name.replace(/^PR\s+IPNU\s+IPPNU\s+|^PK\s+IPNU\s+IPPNU\s+|^PR\s+|^PK\s+/i, '');
                const initials = shortLabel
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((w) => w.charAt(0).toUpperCase())
                  .join('');
                return (
                  <button
                    key={unit.id}
                    type="button"
                    onClick={() => handleUnitChipClick(unit.id)}
                    className="inline-flex items-center gap-1 sm:gap-2 px-2 py-1 sm:px-3 sm:py-2 rounded-full sm:rounded-xl glass-card text-[10px] sm:text-xs font-medium text-[#12211A] shrink-0 whitespace-nowrap cursor-pointer"
                  >
                    <span className="w-4 h-4 sm:w-6 sm:h-6 rounded-full sm:rounded-lg glass-icon text-[8px] sm:text-[10px] font-bold shrink-0">
                      <span>{initials || (unit.type === 'RANTING' ? 'PR' : 'PK')}</span>
                    </span>
                    <span>{shortLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
