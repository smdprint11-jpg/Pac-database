import React from 'react';
import { useApp } from '../../context/AppContext';
import { getActiveStatusBadge, evaluateUnitIndicators } from '../../utils/scoring';
import {
  Building2,
  School,
  Users,
  UserCheck,
  Calendar,
  CheckCircle2,
  AlertCircle,
  Upload,
  UserPlus,
  MessageCircle,
} from 'lucide-react';
import { getUserScopeId, matchesUnitScope } from '../../utils/rbac';

interface BranchOverviewProps {
  onNavigateTab: (tab: string) => void;
}

export const BranchOverview: React.FC<BranchOverviewProps> = ({ onNavigateTab }) => {
  const { currentUser, units, members, officers, activities, weights, settings } = useApp();

  // Strictly match the unit assigned to this operator's scopeId (never fall back to units[0])
  const scopeId = getUserScopeId(currentUser);
  const unit = scopeId ? units.find((u) => u.id === scopeId) : undefined;

  if (!unit) {
    return (
      <div className="glass-surface rounded-3xl p-8 text-center border border-amber-200/80">
        <div className="w-12 h-12 rounded-2xl bg-amber-50/80 text-amber-700 flex items-center justify-center mx-auto mb-3 border border-amber-200/80">
          <AlertCircle className="w-6 h-6" />
        </div>
        <h3 className="text-base font-bold text-[#12211A]">
          Pangkalan Belum Terhubung
        </h3>
        <p className="text-xs text-[#465950] mt-1 max-w-md mx-auto">
          Akun operator belum memiliki penugasan pangkalan (scopeId) yang valid. Hubungi Admin PAC untuk verifikasi hak akses.
        </p>
      </div>
    );
  }

  const unitMembers = members.filter((m) => matchesUnitScope(m, unit));
  const unitOfficers = officers.filter((o) => matchesUnitScope(o, unit));
  const unitActs = activities.filter((a) => matchesUnitScope(a, unit));

  const indicators = evaluateUnitIndicators({
    leaderIpnu: unit.leaderIpnu,
    leaderIppnu: unit.leaderIppnu,
    address: unit.address,
    officersCount: unitOfficers.length,
    membersCount: unitMembers.length,
    spIpnuStatus: unit.spIpnuStatus,
    spIppnuStatus: unit.spIppnuStatus,
    activitiesCount: unitActs.length,
    hasDocumentation: unitActs.some((a) => a.photos && a.photos.length > 0),
  });

  const statusStyle = getActiveStatusBadge(unit.activeStatus);

  const checklistItems = [
    {
      title: 'Profil Organisasi',
      weight: weights.profile,
      isComplete: indicators.profile,
      desc: 'Ketua IPNU/IPPNU & alamat',
    },
    {
      title: 'Pengurus Unit',
      weight: weights.officers,
      isComplete: indicators.officers,
      desc: `${unitOfficers.length} terdaftar (min. 3)`,
    },
    {
      title: 'Anggota Kader',
      weight: weights.members,
      isComplete: indicators.members,
      desc: `${unitMembers.length} terdaftar (min. 5)`,
    },
    {
      title: 'Surat Pengesahan (SP)',
      weight: weights.sp,
      isComplete: indicators.sp,
      desc: `Status: ${unit.spIpnuStatus}`,
    },
    {
      title: 'Laporan Kegiatan',
      weight: weights.activities,
      isComplete: indicators.activities,
      desc: `${unitActs.length} agenda tercatat`,
    },
    {
      title: 'Dokumentasi Foto',
      weight: weights.documentation,
      isComplete: indicators.documentation,
      desc: 'Foto kegiatan terunggah',
    },
  ];

  return (
    <div className="space-y-4 sm:space-y-6">
      {/* Smoked Emerald Glass Welcome Banner */}
      <div className="glass-dark rounded-3xl p-5 sm:p-6 text-white">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5 min-w-0">
            <div className="glass-icon-dark w-12 h-12 rounded-2xl shrink-0">
              {unit.type === 'RANTING' ? (
                <Building2 className="w-5 h-5" />
              ) : (
                <School className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-emerald-100/80 mb-0.5 truncate">
                {unit.type} · {unit.villageOrSchool}
              </p>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight truncate">
                {unit.name}
              </h2>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onNavigateTab('members')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 glass-btn-secondary text-[#0F6B43] font-semibold rounded-xl text-xs cursor-pointer"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>Input Anggota</span>
            </button>

            <button
              type="button"
              onClick={() => onNavigateTab('sp')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white/15 hover:bg-white/25 backdrop-blur-md text-white font-semibold rounded-xl text-xs border border-white/25 transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>Upload SP</span>
            </button>

            <a
              href={`https://wa.me/${(settings.footerPhone || settings.phone || '6281234567890')
                .replace(/[^0-9]/g, '')
                .replace(/^0/, '62')}?text=${encodeURIComponent(
                `Assalamu'alaikum Admin PAC IPNU IPPNU Dukun, kami dari *${unit.name}* mengonfirmasi telah memperbarui data pangkalan (Kelengkapan: ${unit.completenessScore}%, Anggota: ${unitMembers.length}, Pengurus: ${unitOfficers.length}). Mohon verifikasi.`
              )}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 glass-btn-primary font-semibold rounded-xl text-xs"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              <span>Konfirmasi WA</span>
            </a>
          </div>
        </div>
      </div>

      {/* 3 Glass KPI Tiles */}
      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => onNavigateTab('members')}
          className="text-left p-4 rounded-2xl glass-card hover:-translate-y-0.5 cursor-pointer"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-medium text-[#465950]">Anggota</span>
            <span className="glass-icon w-8 h-8 rounded-xl shrink-0">
              <Users className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-bold text-[#12211A] tabular-nums">{unitMembers.length}</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('pac-officers')}
          className="text-left p-4 rounded-2xl glass-card hover:-translate-y-0.5 cursor-pointer"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-medium text-[#465950]">Pengurus</span>
            <span className="glass-icon w-8 h-8 rounded-xl shrink-0">
              <UserCheck className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-bold text-[#12211A] tabular-nums">{unitOfficers.length}</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('activities')}
          className="text-left p-4 rounded-2xl glass-card hover:-translate-y-0.5 cursor-pointer"
        >
          <div className="flex items-center justify-between mb-2">
            <span className="text-[11px] font-medium text-[#465950]">Kegiatan</span>
            <span className="glass-icon w-8 h-8 rounded-xl shrink-0">
              <Calendar className="w-4 h-4" />
            </span>
          </div>
          <div className="text-2xl font-bold text-[#12211A] tabular-nums">{unitActs.length}</div>
        </button>
      </div>

      {/* Progress Meter & 6-Indicator Glass Checklist */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 items-start">
        <div className="lg:col-span-5 glass-surface p-5 rounded-3xl space-y-4">
          <div className="flex items-baseline justify-between">
            <div>
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#465950] block">
                Kelengkapan Data
              </span>
              <span className="text-4xl font-bold text-[#12211A] tracking-tight tabular-nums">
                {unit.completenessScore}%
              </span>
            </div>
            <span className="px-2.5 py-1 rounded-xl glass-tint text-xs font-bold text-[#0F6B43]">
              Grade {unit.completenessGrade}
            </span>
          </div>

          <div className="w-full h-2.5 bg-white/60 border border-white/80 rounded-full overflow-hidden">
            <div
              className="h-full rounded-full bg-[#0F6B43] transition-all duration-500"
              style={{ width: `${unit.completenessScore}%` }}
            />
          </div>

          <div className="pt-3 border-t border-white/60 flex items-center justify-between text-xs">
            <span className="text-[#465950]">Status Unit</span>
            <span className="font-semibold text-[#0F6B43]">{statusStyle.label}</span>
          </div>

          {unit.statusNotes && (
            <p className="text-xs text-[#465950] glass-tint p-3 rounded-xl leading-relaxed">
              <strong className="text-[#12211A]">Catatan PAC:</strong> {unit.statusNotes}
            </p>
          )}
        </div>

        <div className="lg:col-span-7 glass-surface p-5 rounded-3xl">
          <div className="flex items-center justify-between mb-3.5">
            <h3 className="text-sm sm:text-base font-bold text-[#12211A]">
              Indikator Administrasi
            </h3>
            <span className="text-[11px] font-semibold text-[#465950]">Bobot 100%</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {checklistItems.map((item, idx) => (
              <div
                key={idx}
                className={`p-3 rounded-2xl flex items-start gap-2.5 ${
                  item.isComplete ? 'glass-tint' : 'glass-card'
                }`}
              >
                <div
                  className={`${
                    item.isComplete ? 'glass-icon-emerald' : 'glass-icon'
                  } w-8 h-8 rounded-xl shrink-0 mt-0.5`}
                >
                  <CheckCircle2 className="w-4 h-4" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[#12211A] truncate">{item.title}</span>
                    <span className="text-[10px] font-mono text-[#465950] shrink-0">
                      {item.weight}%
                    </span>
                  </div>
                  <p className="text-[11px] text-[#465950] truncate mt-0.5">{item.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
