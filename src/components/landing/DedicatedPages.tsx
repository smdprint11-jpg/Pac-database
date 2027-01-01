import React, { useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Target,
  CheckCircle2,
  MapPin,
  Calendar,
  Award,
  ShieldCheck,
  Users,
  Search,
  MessageCircle,
  Home,
  Phone,
  Mail,
  IdCard,
  Sparkles,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { LeadershipSection } from './LeadershipSection';
import { Modal } from '../common/Modal';
import {
  getOfficerFallbackAvatar,
  handleImageError,
  LOCAL_FALLBACK_IMAGES,
  resolveImageUrl,
  resolveOfficerPhotoUrl,
} from '../../utils/rbac';
import {
  findActivePacKetua,
  getSyncedEstafetLeaders,
  normalizeActivePeriod,
} from '../../utils/leadershipSync';

interface DedicatedPageProps {
  onBackHome: () => void;
  onSwitchPage?: (page: 'home' | 'profil-pac' | 'pelindung-pembina') => void;
}

export const BreadcrumbBar: React.FC<{
  currentPageLabel: string;
  sectionLabel?: string;
  onBackHome: () => void;
}> = ({ currentPageLabel, sectionLabel, onBackHome }) => {
  const { settings } = useApp();
  const bc = settings.breadcrumbConfig || {};
  const showBreadcrumb = bc.showBreadcrumb !== false;
  const homeLabel = bc.homeLabel || settings.navMenuLabels?.beranda || 'Menu Utama';
  const separator = bc.separator || '/';

  return (
    <div className="glass-surface-strong rounded-none border-x-0 border-t-0 border-b border-white/75 text-[#12211A] pt-20 pb-5 sm:pt-24 sm:pb-7">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-row items-center justify-between gap-3">
          <div className="min-w-0">
            {showBreadcrumb && (
              <nav className="flex items-center gap-1.5 sm:gap-2 text-[11px] sm:text-xs font-medium text-[#465950] mb-1 truncate">
                <button
                  type="button"
                  onClick={onBackHome}
                  className="inline-flex items-center gap-1 hover:text-[#0F6B43] transition-colors cursor-pointer shrink-0"
                >
                  <Home className="w-3.5 h-3.5" />
                  <span>{homeLabel}</span>
                </button>
                <span className="text-[#8A9C93]">{separator}</span>
                {sectionLabel !== '' && (
                  <>
                    <span className="hidden sm:inline text-[#465950]">
                      {sectionLabel || settings.navMenuLabels?.profil || 'Profil PAC'}
                    </span>
                    <span className="hidden sm:inline text-[#8A9C93]">{separator}</span>
                  </>
                )}
                <span className="text-[#0F6B43] font-semibold truncate">{currentPageLabel}</span>
              </nav>
            )}
            <h1 className="text-lg sm:text-2xl font-bold tracking-tight text-[#12211A] truncate">
              {currentPageLabel}
            </h1>
          </div>

          <button
            type="button"
            onClick={onBackHome}
            className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass-btn-secondary text-xs font-semibold cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#0F6B43]" />
            <span>{settings.dashboardMenuLabels?.menuUtamaBtn || 'Beranda'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};

export const ProfilPacDedicatedPage: React.FC<DedicatedPageProps> = ({
  onBackHome,
  onSwitchPage,
}) => {
  const { settings, officers } = useApp();
  const [selectedLeader, setSelectedLeader] = useState<{
    fullName: string;
    organization: 'IPNU' | 'IPPNU';
    roleTitle: string;
    status: string;
    nia?: string;
    period: string;
    originUnit?: string;
    phone?: string;
    email?: string;
    photo: string;
    quote?: string;
    achievements?: string[];
  } | null>(null);
  const historicalLeaders = getSyncedEstafetLeaders(officers, settings);
  const titles = settings.sectionTitles || {};
  const cleanPeriod = settings.period
    ? settings.period.toLowerCase().includes('masa khidmat')
      ? settings.period
      : `Masa Khidmat ${settings.period}`
    : 'Masa Khidmat 2024 - 2026';
  const compactActivePeriod = normalizeActivePeriod(settings.period);

  // Ambil Data Ketua PAC IPNU & Ketua PAC IPPNU dari database Pengurus PAC + Estafet Ketua Tersinkron
  const ketuaIpnuOfficer = findActivePacKetua(officers, 'IPNU');
  const ketuaIppnuOfficer = findActivePacKetua(officers, 'IPPNU');

  const activeLeaderIpnu = historicalLeaders.find(
    (l) => l.organization === 'IPNU' && l.status === 'Aktif'
  );
  const activeLeaderIppnu = historicalLeaders.find(
    (l) => l.organization === 'IPPNU' && l.status === 'Aktif'
  );

  const primaryChairs = [
    {
      id: 'chair-ipnu',
      organization: 'IPNU' as const,
      roleTitle: ketuaIpnuOfficer?.position || 'Ketua PAC IPNU Dukun',
      fullName:
        ketuaIpnuOfficer?.fullName || activeLeaderIpnu?.name || 'M. Ainun Najib, S.Pd',
      photo: resolveOfficerPhotoUrl(
        ketuaIpnuOfficer,
        resolveImageUrl(activeLeaderIpnu?.photo, LOCAL_FALLBACK_IMAGES.avatarIpnu)
      ),
      nia: ketuaIpnuOfficer?.nia || '13.07.05.2021.0001',
      period: compactActivePeriod || ketuaIpnuOfficer?.period || activeLeaderIpnu?.period || cleanPeriod,
      originUnit: activeLeaderIpnu?.originUnit || 'PR IPNU Dukun',
      phone: ketuaIpnuOfficer?.phone || settings.phone || '0812-3456-7890',
      email: ketuaIpnuOfficer?.email || settings.email || 'pacipnudukun@gmail.com',
      quote:
        activeLeaderIpnu?.visionOrQuote ||
        ketuaIpnuOfficer?.description ||
        'Mengokohkan basis kaderisasi pelajar santri yang unggul dalam keilmuan, tertib organisasi, dan berdaya saing digital.',
      achievements: activeLeaderIpnu?.achievements || [
        'Digitalisasi Database Terpadu Ranting & Komisariat se-Kecamatan Dukun',
        'Penguatan Kurikulum Kaderisasi MAKESTA & LAKMUD Terstandar',
      ],
    },
    {
      id: 'chair-ippnu',
      organization: 'IPPNU' as const,
      roleTitle: ketuaIppnuOfficer?.position || 'Ketua PAC IPPNU Dukun',
      fullName:
        ketuaIppnuOfficer?.fullName || activeLeaderIppnu?.name || 'Fatimatus Zahro, S.Ag',
      photo: resolveOfficerPhotoUrl(
        ketuaIppnuOfficer,
        resolveImageUrl(activeLeaderIppnu?.photo, LOCAL_FALLBACK_IMAGES.avatarIppnu)
      ),
      nia: ketuaIppnuOfficer?.nia || '23.07.05.2021.0002',
      period: compactActivePeriod || ketuaIppnuOfficer?.period || activeLeaderIppnu?.period || cleanPeriod,
      originUnit: activeLeaderIppnu?.originUnit || 'PR IPPNU Sumber',
      phone: ketuaIppnuOfficer?.phone || settings.phone || '0812-3456-7891',
      email: ketuaIppnuOfficer?.email || settings.email || 'pacippnudukun@gmail.com',
      quote:
        activeLeaderIppnu?.visionOrQuote ||
        ketuaIppnuOfficer?.description ||
        'Mewujudkan pelajar putri Nahdliyin yang berakhlakul karimah, mandiri, kreatif, dan pelopor literasi di lingkungan madrasah serta desa.',
      achievements: activeLeaderIppnu?.achievements || [
        'Pemberdayaan Kemandirian Pelajar Putri & Forum Kajian Keputrian Ranting',
        'Sinkronisasi Tertib Administrasi E-SP IPPNU se-Kecamatan Dukun',
      ],
    },
  ];

  return (
    <div className="min-h-screen animate-in fade-in slide-in-from-bottom-2 duration-500 ease-out">
      <BreadcrumbBar
        currentPageLabel={
          settings.navMenuLabels?.profilSubSejarah ||
          'Profil, Sejarah & Data Ketua PAC'
        }
        onBackHome={onBackHome}
      />

      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-10 space-y-4 sm:space-y-10">
        {/* Quick Switch Banner */}
        <div className="flex flex-row items-center justify-between gap-2 glass-surface p-3 sm:p-4 rounded-2xl">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="glass-icon-emerald w-9 h-9 sm:w-10 sm:h-10 rounded-xl shrink-0">
              <BookOpen className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-bold text-[#12211A] truncate">
                Profil, Sejarah &amp; Data Ketua PAC IPNU IPPNU Dukun
              </p>
              <p className="hidden sm:block text-[11px] text-[#465950]">
                Memuat Sejarah Organisasi, Visi-Misi, Foto &amp; Biodata Ketua PAC IPNU IPPNU, serta Pengurus Harian PAC
              </p>
            </div>
          </div>
          {onSwitchPage && (
            <button
              type="button"
              onClick={() => onSwitchPage('pelindung-pembina')}
              className="shrink-0 inline-flex items-center gap-1 sm:gap-1.5 px-2.5 py-1.5 sm:px-3.5 sm:py-2 rounded-xl glass-btn-secondary text-[#0F6B43] text-[10px] sm:text-xs font-bold cursor-pointer"
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Pelindung &amp; Pembina →</span>
            </button>
          )}
        </div>

        {/* Section 1: Sejarah & Visi Misi */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-7 items-start">
          <div className="lg:col-span-6 space-y-3 sm:space-y-4">
            <div className="glass-surface rounded-3xl p-4 sm:p-6">
              <div className="flex items-center space-x-2.5 sm:space-x-3 mb-2 sm:mb-3">
                <div className="glass-icon-emerald w-9 h-9 sm:w-10 sm:h-10 rounded-xl shrink-0">
                  <BookOpen className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm sm:text-lg font-extrabold text-[#12211A] leading-tight">
                    {titles.profilTitle || 'Sejarah & Perjalanan Khidmat PAC Dukun'}
                  </h2>
                  <p className="text-[10px] sm:text-[11px] font-semibold text-[#0F6B43]">{cleanPeriod}</p>
                </div>
              </div>
              <p className="text-[#465950] text-[11px] sm:text-sm leading-relaxed whitespace-pre-line max-h-36 overflow-y-auto sm:max-h-none sm:overflow-visible pr-1">
                {settings.historyText || settings.history}
              </p>

              <div className="grid grid-cols-2 gap-2.5 mt-3 sm:mt-5 pt-3 sm:pt-4 border-t border-white/60">
                <div className="flex items-start space-x-2 p-2.5 rounded-2xl glass-tint">
                  <span className="glass-icon w-7 h-7 rounded-lg shrink-0">
                    <MapPin className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0">
                    <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-[#465950] block">
                      Wilayah Kerja
                    </span>
                    <span className="text-[10px] sm:text-xs font-semibold text-[#12211A] truncate block">
                      {settings.workArea || 'Kecamatan Dukun, Kab. Gresik'}
                    </span>
                  </div>
                </div>
                <div className="flex items-start space-x-2 p-2.5 rounded-2xl glass-tint">
                  <span className="glass-icon w-7 h-7 rounded-lg shrink-0">
                    <Calendar className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0">
                    <span className="text-[9px] sm:text-[10px] font-bold uppercase tracking-wider text-[#465950] block">
                      Periode Kepengurusan
                    </span>
                    <span className="text-[10px] sm:text-xs font-semibold text-[#12211A] truncate block">{cleanPeriod}</span>
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-6 space-y-2.5 sm:space-y-4">
            <div className="glass-dark rounded-3xl p-4 sm:p-6 text-white relative overflow-hidden">
              <div className="flex items-center space-x-2.5 mb-2">
                <span className="glass-icon-dark w-8 h-8 rounded-xl shrink-0">
                  <Target className="w-4 h-4" />
                </span>
                <h3 className="text-xs sm:text-base font-bold tracking-wide uppercase text-emerald-100">
                  Visi Organisasi
                </h3>
              </div>
              <p className="text-xs sm:text-base font-medium leading-relaxed text-emerald-50 italic">
                &ldquo;{settings.vision}&rdquo;
              </p>
            </div>

            <div className="glass-surface rounded-3xl p-4 sm:p-6">
              <h3 className="text-xs sm:text-base font-bold text-[#12211A] mb-2 sm:mb-3 flex items-center gap-2">
                <span className="w-1.5 h-4 sm:w-2 sm:h-5 rounded-full bg-[#0F6B43] inline-block" />
                <span>Misi Strategis &amp; Panca Khidmat</span>
              </h3>
              <ul className="space-y-1.5 sm:space-y-2">
                {settings.missions.map((mission, idx) => (
                  <li key={idx} className="flex items-start space-x-2.5 group">
                    <span className="glass-icon w-5 h-5 rounded-md text-[10px] font-bold shrink-0 mt-0.5">
                      <span>{idx + 1}</span>
                    </span>
                    <span className="text-[#465950] text-[11px] sm:text-sm leading-relaxed">
                      {mission}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </div>

        {/* Section 2: SOROTAN UTAMA FOTO & DATA LENGKAP KETUA PAC IPNU & IPPNU */}
        <div className="glass-surface rounded-3xl p-4 sm:p-7 space-y-4 sm:space-y-6">
          <div className="text-center max-w-3xl mx-auto">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[10px] sm:text-[11px] font-bold uppercase tracking-wider glass-tint text-[#0F6B43] mb-1.5 sm:mb-2">
              <Sparkles className="w-3 h-3 sm:w-3.5 sm:h-3.5" /> Foto &amp; Data Lengkap Ketua PAC
            </span>
            <h2 className="text-base sm:text-3xl font-extrabold text-slate-900">
              {titles.ketuaTitle || 'Foto dan Data Ketua PAC IPNU & IPPNU Dukun'}
            </h2>
            <p className="text-[11px] sm:text-sm text-slate-600 mt-0.5 sm:mt-1">
              {titles.ketuaSubtitle ||
                `Profil Mandataris Ketua Pimpinan Anak Cabang IPNU & IPPNU Kecamatan Dukun (${cleanPeriod})`}
            </p>
          </div>

          {/* 2 Featured Cards: Horizontal row even on mobile so it doesn't stretch vertically */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 sm:gap-5">
            {primaryChairs.map((chair) => {
              const isIpnu = chair.organization === 'IPNU';
              const cleanWa = chair.phone.replace(/[^0-9]/g, '');
              const waUrl = cleanWa
                ? `https://wa.me/${cleanWa.startsWith('0') ? '62' + cleanWa.slice(1) : cleanWa}`
                : '';

              return (
                <div
                  key={chair.id}
                  role="button"
                  tabIndex={0}
                  onClick={() =>
                    setSelectedLeader({
                      fullName: chair.fullName,
                      organization: chair.organization,
                      roleTitle: chair.roleTitle,
                      status: 'Aktif',
                      nia: chair.nia,
                      period: chair.period,
                      originUnit: chair.originUnit,
                      phone: chair.phone,
                      email: chair.email,
                      photo: chair.photo,
                      quote: chair.quote,
                      achievements: chair.achievements,
                    })
                  }
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setSelectedLeader({
                        fullName: chair.fullName,
                        organization: chair.organization,
                        roleTitle: chair.roleTitle,
                        status: 'Aktif',
                        nia: chair.nia,
                        period: chair.period,
                        originUnit: chair.originUnit,
                        phone: chair.phone,
                        email: chair.email,
                        photo: chair.photo,
                        quote: chair.quote,
                        achievements: chair.achievements,
                      });
                    }
                  }}
                  className={`rounded-2xl p-3 sm:p-5 border transition-all duration-300 flex flex-row gap-3 sm:gap-5 cursor-pointer hover:shadow-md hover:ring-2 hover:ring-emerald-400/50 ${
                    isIpnu
                      ? 'bg-gradient-to-br from-emerald-50/80 via-white to-slate-50 border-emerald-300 shadow-xs'
                      : 'bg-gradient-to-br from-amber-50/70 via-white to-emerald-50/40 border-amber-300 shadow-xs'
                  }`}
                >
                  {/* Pas Foto Resmi Ketua PAC (Compact on mobile, large on desktop) */}
                  <div className="w-24 sm:w-40 shrink-0">
                    <div className="aspect-[3/4] rounded-xl sm:rounded-2xl overflow-hidden border-2 border-white shadow-md bg-slate-200 relative">
                      <img
                        src={chair.photo}
                        alt={chair.fullName}
                        onError={(e) => handleImageError(e, getOfficerFallbackAvatar(chair.organization))}
                        className="w-full h-full object-cover"
                      />
                      <span
                        className={`absolute bottom-1.5 inset-x-1.5 text-center py-0.5 sm:py-1 rounded-md sm:rounded-lg text-[8px] sm:text-[10px] font-black uppercase tracking-wider shadow ${
                          isIpnu
                            ? 'bg-emerald-700/95 text-white'
                            : 'bg-amber-500/95 text-slate-950'
                        }`}
                      >
                        KETUA {chair.organization}
                      </span>
                    </div>
                  </div>

                  {/* Biodata Lengkap Ketua PAC */}
                  <div className="flex-1 min-w-0 flex flex-col justify-between space-y-2 sm:space-y-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-1 mb-0.5 sm:mb-1">
                        <span className="px-2 py-0.5 rounded-full text-[8px] sm:text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200">
                          Mandataris Aktif
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[8px] sm:text-[10px] font-bold bg-slate-100 text-slate-700 truncate">
                          {chair.period.toLowerCase().includes('masa khidmat')
                            ? chair.period
                            : `Masa Khidmat ${chair.period}`}
                        </span>
                      </div>

                      <h3 className="text-sm sm:text-xl font-black text-slate-900 leading-snug truncate">
                        {chair.fullName}
                      </h3>
                      <p className="text-[11px] sm:text-xs font-bold text-emerald-700 truncate">{chair.roleTitle}</p>

                      {/* Tabel Ringkas Biodata */}
                      <div className="mt-1.5 sm:mt-3 space-y-1 text-[10px] sm:text-xs bg-white/90 p-2 sm:p-3 rounded-xl border border-slate-200/70">
                        <div className="flex items-center gap-1.5 text-slate-700 truncate">
                          <IdCard className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-600 shrink-0" />
                          <span className="text-slate-500">NIA:</span>
                          <span className="nia-font font-bold text-slate-900 truncate">{chair.nia}</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-slate-700 truncate">
                          <MapPin className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-600 shrink-0" />
                          <span className="text-slate-500">Asal:</span>
                          <span className="font-semibold text-slate-900 truncate">{chair.originUnit}</span>
                        </div>
                        {chair.phone && (
                          <div className="flex items-center gap-1.5 text-slate-700 truncate">
                            <Phone className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-emerald-600 shrink-0" />
                            <span className="font-mono text-slate-800">{chair.phone}</span>
                          </div>
                        )}
                        {chair.email && (
                          <div className="hidden sm:flex items-center gap-2 text-slate-700">
                            <Mail className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                            <span className="font-mono text-[11px] text-slate-700 truncate">
                              {chair.email}
                            </span>
                          </div>
                        )}
                      </div>

                      {chair.quote && (
                        <p className="mt-1.5 sm:mt-2.5 text-[10px] sm:text-xs text-slate-600 italic bg-white/80 p-1.5 sm:p-2.5 rounded-xl border border-slate-100 leading-relaxed line-clamp-2 sm:line-clamp-none">
                          &ldquo;{chair.quote}&rdquo;
                        </p>
                      )}
                    </div>

                    {waUrl && (
                      <div className="pt-1 flex items-center justify-between gap-2">
                        <span className="text-[10px] sm:text-xs font-bold text-emerald-700">Detail ›</span>
                        <a
                          href={waUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="inline-flex items-center gap-1 px-2.5 py-1 sm:px-3.5 sm:py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] sm:text-xs font-bold shadow-xs transition"
                        >
                          <MessageCircle className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                          <span>Hubungi Ketua {chair.organization}</span>
                        </a>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Daftar Riwayat & Estafet Ketua PAC IPNU IPPNU */}
          {historicalLeaders.length > 0 && (
            <div className="pt-3.5 sm:pt-5 border-t border-slate-100 space-y-2.5 sm:space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs sm:text-base font-extrabold text-slate-800 flex items-center gap-1.5 sm:gap-2">
                  <Award className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-amber-600" />
                  <span>Data Ketua PAC IPNU & IPPNU Lintas Masa Khidmat</span>
                </h3>
                <span className="text-[10px] sm:text-[11px] font-semibold text-slate-500">
                  {historicalLeaders.length} Data
                </span>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 gap-2 sm:gap-3.5">
                {historicalLeaders.map((leader) => (
                  <div
                    key={leader.id}
                    role="button"
                    tabIndex={0}
                    onClick={() =>
                      setSelectedLeader({
                        fullName: leader.name,
                        organization: leader.organization,
                        roleTitle: `Ketua PAC ${leader.organization} Dukun`,
                        status: leader.status,
                        period: leader.period,
                        originUnit: leader.originUnit,
                        photo: resolveImageUrl(
                          leader.photo,
                          getOfficerFallbackAvatar(leader.organization)
                        ),
                        quote: leader.visionOrQuote,
                        achievements: leader.achievements,
                      })
                    }
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedLeader({
                          fullName: leader.name,
                          organization: leader.organization,
                          roleTitle: `Ketua PAC ${leader.organization} Dukun`,
                          status: leader.status,
                          period: leader.period,
                          originUnit: leader.originUnit,
                          photo: resolveImageUrl(
                            leader.photo,
                            getOfficerFallbackAvatar(leader.organization)
                          ),
                          quote: leader.visionOrQuote,
                          achievements: leader.achievements,
                        });
                      }
                    }}
                    className={`rounded-xl sm:rounded-2xl p-2.5 sm:p-3.5 border transition-all cursor-pointer hover:shadow-md hover:border-emerald-400 ${
                      leader.status === 'Aktif'
                        ? 'bg-emerald-50/60 border-emerald-300 shadow-2xs'
                        : 'bg-slate-50/70 border-slate-200/80 hover:bg-white'
                    }`}
                  >
                    <div className="flex items-center gap-2 sm:gap-3 mb-1.5 sm:mb-2.5">
                      <img
                        src={resolveImageUrl(
                          leader.photo,
                          getOfficerFallbackAvatar(leader.organization)
                        )}
                        alt={leader.name}
                        onError={(e) =>
                          handleImageError(e, getOfficerFallbackAvatar(leader.organization))
                        }
                        className="w-10 h-12 sm:w-14 sm:h-16 rounded-lg sm:rounded-xl object-cover border border-white shadow-xs shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1 flex-wrap mb-0.5">
                          <span
                            className={`px-1.5 py-0.5 rounded text-[8px] sm:text-[9px] font-extrabold uppercase ${
                              leader.organization === 'IPNU'
                                ? 'bg-emerald-700 text-white'
                                : 'bg-amber-500 text-slate-950'
                            }`}
                          >
                            {leader.organization}
                          </span>
                          <span
                            className={`hidden sm:inline-block px-2 py-0.5 rounded text-[9px] font-bold ${
                              leader.status === 'Aktif'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-slate-200 text-slate-600'
                            }`}
                          >
                            {leader.status}
                          </span>
                        </div>
                        <h4 className="font-bold text-slate-900 text-[11px] sm:text-sm leading-snug truncate">
                          {leader.name}
                        </h4>
                        <p className="text-[9px] sm:text-[11px] font-semibold text-emerald-700 truncate">
                          {leader.period.replace(/masa khidmat/i, '').trim()}
                        </p>
                      </div>
                    </div>
                    {leader.originUnit && (
                      <p className="text-[9px] sm:text-[11px] text-slate-500 flex items-center gap-1 truncate">
                        <CheckCircle2 className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-emerald-600 shrink-0" />
                        <span className="truncate">{leader.originUnit}</span>
                      </p>
                    )}
                    {leader.visionOrQuote && (
                      <p className="hidden sm:block mt-1.5 text-[11px] text-slate-600 italic bg-white/90 p-2 rounded-xl border border-slate-100 line-clamp-2">
                        &ldquo;{leader.visionOrQuote}&rdquo;
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Section 3: Data Pengurus Harian PAC (Reuses LeadershipSection with 4-photo smooth slider) */}
      <LeadershipSection />

      {/* Leader Detail Modal */}
      {selectedLeader && (
        <Modal
          isOpen={!!selectedLeader}
          onClose={() => setSelectedLeader(null)}
          title={selectedLeader.fullName}
          subtitle={`${selectedLeader.roleTitle} • ${selectedLeader.organization}`}
          maxWidth="lg"
        >
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row gap-4 items-center sm:items-start">
              <img
                src={selectedLeader.photo}
                alt={selectedLeader.fullName}
                onError={(e) =>
                  handleImageError(e, getOfficerFallbackAvatar(selectedLeader.organization))
                }
                className="w-28 h-36 rounded-2xl object-cover border-2 border-emerald-200 shadow-sm shrink-0"
              />
              <div className="space-y-2 text-xs flex-1 w-full">
                <div className="flex flex-wrap gap-1.5">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      selectedLeader.organization === 'IPNU'
                        ? 'bg-emerald-700 text-white'
                        : 'bg-amber-500 text-slate-950'
                    }`}
                  >
                    {selectedLeader.organization}
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                    {selectedLeader.status}
                  </span>
                </div>
                <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-1.5">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500">Periode:</span>
                    <strong className="text-slate-900 text-right">{selectedLeader.period}</strong>
                  </div>
                  {selectedLeader.nia && (
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">NIA:</span>
                      <span className="nia-font font-bold text-emerald-700">{selectedLeader.nia}</span>
                    </div>
                  )}
                  {selectedLeader.originUnit && (
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Asal Pangkalan:</span>
                      <span className="font-semibold text-slate-800">{selectedLeader.originUnit}</span>
                    </div>
                  )}
                  {selectedLeader.phone && (
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Kontak:</span>
                      <span className="font-mono text-slate-800">{selectedLeader.phone}</span>
                    </div>
                  )}
                  {selectedLeader.email && (
                    <div className="flex justify-between gap-2">
                      <span className="text-slate-500">Email:</span>
                      <span className="font-mono text-slate-800 truncate">{selectedLeader.email}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {selectedLeader.quote && (
              <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs text-slate-700 italic leading-relaxed">
                &ldquo;{selectedLeader.quote}&rdquo;
              </div>
            )}

            {selectedLeader.achievements && selectedLeader.achievements.length > 0 && (
              <div className="space-y-1.5">
                <h4 className="text-xs font-bold text-slate-800">Capaian / Program Utama</h4>
                <ul className="space-y-1 text-xs text-slate-600">
                  {selectedLeader.achievements.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
              {selectedLeader.phone && (
                <a
                  href={`https://wa.me/${selectedLeader.phone.replace(/[^0-9]/g, '').replace(/^0/, '62')}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  <span>Hubungi WA</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => setSelectedLeader(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};

export const PelindungPembinaDedicatedPage: React.FC<DedicatedPageProps> = ({
  onBackHome,
  onSwitchPage,
}) => {
  const { supervisors, alumni, settings } = useApp();
  const [categoryFilter, setCategoryFilter] = useState<
    'ALL' | 'PELINDUNG' | 'PEMBINA' | 'ALUMNI_IPNU' | 'ALUMNI_IPPNU'
  >('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const titles = settings.sectionTitles || {};

  const getAlumniOrg = (alm: (typeof alumni)[number]): 'IPNU' | 'IPPNU' => {
    if (alm.organization === 'IPNU' || alm.organization === 'IPPNU') return alm.organization;
    const posLower = `${alm.pastPosition || ''} ${alm.formerPosition || ''}`.toLowerCase();
    return posLower.includes('ippnu') || alm.gender === 'P' ? 'IPPNU' : 'IPNU';
  };

  const unifiedList = [
    ...supervisors.map((sup) => ({
      id: sup.id,
      fullName: sup.fullName,
      category: 'PELINDUNG' as const,
      alumniOrg: undefined as 'IPNU' | 'IPPNU' | undefined,
      categoryLabel: 'Dewan Pelindung',
      roleLabel: sup.role || sup.roleOrTitle || sup.title || 'Dewan Pelindung PAC',
      subLabel: sup.originOrganization || 'Tokoh Masyarakat / Ulama NU Dukun',
      period: sup.period || settings.period || '2024 - 2026',
      address: sup.address || 'Kecamatan Dukun',
      photo: sup.photo,
      phone: sup.phone,
      notes: sup.notes,
    })),
    ...alumni.map((alm) => {
      const org = getAlumniOrg(alm);
      return {
        id: alm.id,
        fullName: alm.fullName,
        category: 'PEMBINA' as const,
        alumniOrg: org,
        categoryLabel: `Majelis Alumni ${org}`,
        roleLabel: alm.formerPosition || alm.pastPosition || `Majelis Alumni ${org}`,
        subLabel: alm.currentProfession || alm.currentActivity || `Majelis Alumni ${org}`,
        period: alm.period ? `Periode ${alm.period}` : `Majelis Alumni ${org}`,
        address: alm.address || alm.city || 'Kecamatan Dukun',
        photo: alm.photo,
        phone: alm.phone,
        notes: alm.notes,
      };
    }),
  ];

  const alumniIpnuCount = alumni.filter((a) => getAlumniOrg(a) === 'IPNU').length;
  const alumniIppnuCount = alumni.filter((a) => getAlumniOrg(a) === 'IPPNU').length;

  const filteredItems = unifiedList.filter((item) => {
    const matchCat =
      categoryFilter === 'ALL'
        ? true
        : categoryFilter === 'PELINDUNG'
        ? item.category === 'PELINDUNG'
        : categoryFilter === 'PEMBINA'
        ? item.category === 'PEMBINA'
        : categoryFilter === 'ALUMNI_IPNU'
        ? item.category === 'PEMBINA' && item.alumniOrg === 'IPNU'
        : item.category === 'PEMBINA' && item.alumniOrg === 'IPPNU';
    const matchSearch =
      !searchQuery.trim() ||
      item.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.roleLabel.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.subLabel.toLowerCase().includes(searchQuery.toLowerCase()) ||
      item.address.toLowerCase().includes(searchQuery.toLowerCase());
    return matchCat && matchSearch;
  });

  return (
    <div className="min-h-screen pb-8 sm:pb-14 animate-in fade-in slide-in-from-bottom-2 duration-500 ease-out">
      <BreadcrumbBar
        currentPageLabel={
          settings.navMenuLabels?.profilSubPelindungPembina ||
          'Database Dewan Pelindung & Dewan Pembina'
        }
        onBackHome={onBackHome}
      />

      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-4 sm:py-10 space-y-3.5 sm:space-y-6">
        {/* Header Card */}
        <div className="glass-surface rounded-3xl p-4 sm:p-6 flex flex-row items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[9px] sm:text-[11px] font-bold uppercase tracking-wider glass-tint text-[#0F6B43] mb-1.5">
              <ShieldCheck className="w-3 h-3 sm:w-3.5 sm:h-3.5" /> Satu Folder Database Terpadu
            </div>
            <h2 className="text-sm sm:text-2xl font-extrabold text-[#12211A] truncate">
              {titles.pelindungTitle || 'Dewan Pelindung & Dewan Pembina PAC IPNU IPPNU Dukun'}
            </h2>
            <p className="hidden sm:block text-xs sm:text-sm text-[#465950] mt-1">
              {titles.pelindungSubtitle ||
                'Daftar Masyayikh, Pengurus MWC NU (Dewan Pelindung) serta Jajaran Majelis Alumni (Dewan Pembina) dalam satu direktori.'}
            </p>
          </div>

          {onSwitchPage && (
            <button
              type="button"
              onClick={() => onSwitchPage('profil-pac')}
              className="shrink-0 inline-flex items-center gap-1 sm:gap-1.5 px-3 py-2 rounded-xl glass-btn-secondary text-[#0F6B43] text-[10px] sm:text-xs font-bold cursor-pointer"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span>Profil &amp; Ketua →</span>
            </button>
          )}
        </div>

        {/* Category Filter Tabs & Search */}
        <div className="glass-surface rounded-2xl p-3 sm:p-4 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2 sm:gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCategoryFilter('ALL')}
              className={`px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl text-[10px] sm:text-xs font-bold transition cursor-pointer ${
                categoryFilter === 'ALL'
                  ? 'glass-btn-primary'
                  : 'glass-btn-secondary text-[#465950]'
              }`}
            >
              Semua ({unifiedList.length})
            </button>
            <button
              type="button"
              onClick={() => setCategoryFilter('PELINDUNG')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl text-[10px] sm:text-xs font-bold transition cursor-pointer ${
                categoryFilter === 'PELINDUNG'
                  ? 'glass-btn-primary'
                  : 'glass-btn-secondary text-[#465950]'
              }`}
            >
              <ShieldCheck className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              <span>Pelindung ({supervisors.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setCategoryFilter('PEMBINA')}
              className={`inline-flex items-center gap-1 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl text-[10px] sm:text-xs font-bold transition cursor-pointer ${
                categoryFilter === 'PEMBINA'
                  ? 'glass-btn-primary'
                  : 'glass-btn-secondary text-[#465950]'
              }`}
            >
              <Users className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
              <span>Semua Alumni ({alumni.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setCategoryFilter('ALUMNI_IPNU')}
              className={`px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl text-[10px] sm:text-xs font-bold transition cursor-pointer ${
                categoryFilter === 'ALUMNI_IPNU'
                  ? 'glass-btn-primary'
                  : 'glass-btn-secondary text-[#465950]'
              }`}
            >
              Alumni IPNU ({alumniIpnuCount})
            </button>
            <button
              type="button"
              onClick={() => setCategoryFilter('ALUMNI_IPPNU')}
              className={`px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl text-[10px] sm:text-xs font-bold transition cursor-pointer ${
                categoryFilter === 'ALUMNI_IPPNU'
                  ? 'glass-btn-primary'
                  : 'glass-btn-secondary text-[#465950]'
              }`}
            >
              Alumni IPPNU ({alumniIppnuCount})
            </button>
          </div>

          <div className="relative w-full md:w-72">
            <Search className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#465950] absolute left-3 top-1/2 -translate-y-1/2 z-10 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama tokoh / jabatan..."
              className="w-full pl-8 sm:pl-9 pr-3 py-1.5 sm:py-2 text-xs rounded-xl glass-input text-[#12211A]"
            />
          </div>
        </div>

        {/* Cards Grid - 2 Columns on Mobile for Minimal Scroll */}
        <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-4">
          {filteredItems.map((item) => {
            const isPelindung = item.category === 'PELINDUNG';
            const cleanWa = item.phone ? item.phone.replace(/[^0-9]/g, '') : '';
            const waLink = cleanWa
              ? `https://wa.me/${cleanWa.startsWith('0') ? '62' + cleanWa.slice(1) : cleanWa}`
              : '';

            return (
              <div
                key={`${item.category}-${item.id}`}
                className="glass-card rounded-2xl p-3 sm:p-4 hover:-translate-y-0.5 flex flex-col justify-between"
              >
                <div className="flex flex-col items-center text-center">
                  {/* Enlarged Portrait Photo on Top */}
                  {item.photo ? (
                    <img
                      key={resolveImageUrl(item.photo, LOCAL_FALLBACK_IMAGES.avatarDefault)}
                      src={resolveImageUrl(item.photo, LOCAL_FALLBACK_IMAGES.avatarDefault)}
                      alt={item.fullName}
                      referrerPolicy="no-referrer"
                      onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.avatarDefault)}
                      className="w-24 h-28 sm:w-32 sm:h-36 rounded-2xl object-cover object-top border-2 border-white shadow-sm shrink-0 mb-2.5 sm:mb-3"
                    />
                  ) : (
                    <div
                      className={`w-24 h-28 sm:w-32 sm:h-36 rounded-2xl flex items-center justify-center font-extrabold text-xl sm:text-2xl shrink-0 border-2 border-white shadow-sm mb-2.5 sm:mb-3 ${
                        isPelindung
                          ? 'bg-emerald-100 text-emerald-800'
                          : 'bg-blue-100 text-blue-800'
                      }`}
                    >
                      {item.fullName.charAt(0)}
                    </div>
                  )}

                  {/* Data Stacked Neatly Below Photo */}
                  <div className="w-full min-w-0">
                    <span
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[8px] sm:text-[10px] font-bold mb-1 ${
                        isPelindung
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-blue-50 text-blue-700 border border-blue-200'
                      }`}
                    >
                      {isPelindung ? 'Pelindung' : item.categoryLabel}
                    </span>
                    <h3 className="font-bold text-slate-900 text-xs sm:text-sm leading-snug line-clamp-1">
                      {item.fullName}
                    </h3>
                    <p className="text-[10px] sm:text-xs font-semibold text-emerald-700 mt-0.5 line-clamp-1">
                      {item.roleLabel}
                    </p>
                  </div>

                  <div className="w-full text-left mt-2.5 sm:mt-3 space-y-0.5 sm:space-y-1 text-[9px] sm:text-[11px] text-slate-600 bg-slate-50/90 p-2 sm:p-2.5 rounded-xl border border-slate-100">
                    <p className="truncate">
                      <span className="font-semibold text-slate-700">Kiprah:</span>{' '}
                      {item.subLabel}
                    </p>
                    <p className="truncate">
                      <span className="font-semibold text-slate-700">Periode:</span> {item.period}
                    </p>
                    <p className="truncate">
                      <span className="font-semibold text-slate-700">Domisili:</span> {item.address}
                    </p>
                  </div>
                </div>

                {waLink && (
                  <div className="mt-2 pt-1.5 sm:mt-3 sm:pt-2.5 border-t border-slate-100 flex justify-end">
                    <a
                      href={waLink}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-full bg-emerald-50 hover:bg-emerald-100 text-emerald-700 text-[9px] sm:text-[11px] font-bold transition"
                    >
                      <MessageCircle className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                      <span>WA</span>
                    </a>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
