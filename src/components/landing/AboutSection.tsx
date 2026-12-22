import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import {
  CheckCircle2,
  MapPin,
  Calendar,
  ArrowRight,
  Shield,
  GraduationCap,
} from 'lucide-react';
import {
  getOfficerFallbackAvatar,
  handleImageError,
  LOCAL_FALLBACK_IMAGES,
  resolveImageUrl,
} from '../../utils/rbac';

interface AboutSectionProps {
  onOpenDedicatedPage?: (page: 'profil-pac' | 'pelindung-pembina') => void;
}

export const AboutSection: React.FC<AboutSectionProps> = ({ onOpenDedicatedPage }) => {
  const { settings, supervisors, alumni, officers } = useApp();
  const [patronCategory, setPatronCategory] = useState<'ALL' | 'PELINDUNG' | 'PEMBINA'>('ALL');

  useEffect(() => {
    const handleHashChange = () => {
      if (window.location.hash === '#pelindung') {
        setPatronCategory('PELINDUNG');
      } else if (window.location.hash === '#pembina') {
        setPatronCategory('PEMBINA');
      }
    };
    handleHashChange();
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const unifiedPatrons = [
    ...supervisors.map((s) => ({
      id: `pel-${s.id}`,
      category: 'PELINDUNG' as const,
      categoryLabel: 'Pelindung',
      fullName: s.fullName,
      subtitle: s.roleOrTitle || s.title || 'Pelindung PAC IPNU IPPNU Dukun',
      phone: s.phone || '',
      photo: s.photo || '',
    })),
    ...alumni.map((a) => ({
      id: `pem-${a.id}`,
      category: 'PEMBINA' as const,
      categoryLabel: 'Pembina',
      fullName: a.fullName,
      subtitle: a.pastPosition || a.formerPosition || 'Dewan Pembina PAC',
      phone: a.phone || '',
      photo: a.photo || '',
    })),
  ];

  const filteredPatrons = unifiedPatrons.filter((item) => {
    if (patronCategory === 'ALL') return true;
    return item.category === patronCategory;
  });

  const cleanPeriod = settings.period
    ? settings.period.toLowerCase().includes('masa khidmat')
      ? settings.period
      : `Masa Khidmat ${settings.period}`
    : 'Masa Khidmat 2024 - 2026';

  const pacOfficers = officers.filter((o) => !o.unitId);
  const ketuaIpnuOfficer = pacOfficers.find(
    (o) =>
      o.organization === 'IPNU' &&
      o.position.toLowerCase().includes('ketua') &&
      !o.position.toLowerCase().includes('wakil')
  );
  const ketuaIppnuOfficer = pacOfficers.find(
    (o) =>
      o.organization === 'IPPNU' &&
      o.position.toLowerCase().includes('ketua') &&
      !o.position.toLowerCase().includes('wakil')
  );

  const syncedLeaders = (settings.historicalLeaders || []).map((leader) => {
    if (leader.status === 'Aktif' && leader.organization === 'IPNU' && ketuaIpnuOfficer) {
      return {
        ...leader,
        name: ketuaIpnuOfficer.fullName,
        photo: ketuaIpnuOfficer.photoUrl || ketuaIpnuOfficer.avatar || leader.photo,
        period: ketuaIpnuOfficer.period || leader.period,
      };
    }
    if (leader.status === 'Aktif' && leader.organization === 'IPPNU' && ketuaIppnuOfficer) {
      return {
        ...leader,
        name: ketuaIppnuOfficer.fullName,
        photo: ketuaIppnuOfficer.photoUrl || ketuaIppnuOfficer.avatar || leader.photo,
        period: ketuaIppnuOfficer.period || leader.period,
      };
    }
    return leader;
  });

  return (
    <section id="profil" className="py-12 sm:py-16 border-b border-white/60">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6 sm:space-y-10">
        {/* Clean Centered Section Header */}
        <div className="text-center max-w-2xl mx-auto space-y-2">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#0F6B43]">
            Profil Organisasi
          </p>
          <h2 className="text-xl sm:text-3xl font-bold text-[#12211A] tracking-tight leading-snug">
            {settings.sectionTitles?.profilTitle ||
              'Bergerak, Berilmu, dan Berkhidmat untuk Pelajar Nahdliyin'}
          </h2>
          <p className="hidden sm:block text-sm text-[#465950] leading-relaxed">
            {settings.sectionTitles?.profilSubtitle ||
              'Sejarah perjuangan, visi misi strategis, serta struktur ketua dan dewan pembina PAC IPNU IPPNU Kecamatan Dukun.'}
          </p>
        </div>

        {/* 2-Column Balanced Glass Feature Blocks */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6 items-stretch">
          <div className="glass-surface rounded-3xl p-5 sm:p-7 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#0F6B43]">
                Sejarah &amp; Identitas
              </p>
              <h3 className="text-base sm:text-xl font-bold text-[#12211A] leading-snug">
                Pilar Pengkaderan Generasi Muda NU di Kecamatan Dukun
              </h3>
              <p className="text-xs sm:text-sm text-[#465950] leading-relaxed whitespace-pre-line line-clamp-3 sm:line-clamp-5">
                {settings.historyText || settings.history}
              </p>
            </div>

            <div className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3 pt-3.5 border-t border-white/70">
                <div className="flex items-start gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-xl glass-icon shrink-0">
                    <Calendar className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[11px] text-[#465950]">Periode</div>
                    <div className="text-xs font-semibold text-[#12211A] truncate">{cleanPeriod}</div>
                  </div>
                </div>
                <div className="flex items-start gap-2.5 min-w-0">
                  <span className="w-8 h-8 rounded-xl glass-icon shrink-0">
                    <MapPin className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[11px] text-[#465950]">Wilayah</div>
                    <div className="text-xs font-semibold text-[#12211A] truncate">
                      {settings.workArea || 'Kec. Dukun, Gresik'}
                    </div>
                  </div>
                </div>
              </div>

              {onOpenDedicatedPage && (
                <button
                  type="button"
                  onClick={() => onOpenDedicatedPage('profil-pac')}
                  className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#0F6B43] hover:text-[#0B5635] transition-colors cursor-pointer"
                >
                  <span>Baca profil lengkap</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          <div className="glass-tint rounded-3xl p-5 sm:p-7 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#0F6B43]">
                Visi &amp; Misi
              </p>
              <blockquote className="text-sm sm:text-lg font-semibold text-[#12211A] leading-snug line-clamp-3 sm:line-clamp-none">
                &ldquo;{settings.vision}&rdquo;
              </blockquote>

              <div className="pt-3.5 border-t border-white/65 space-y-2.5">
                {settings.missions.slice(0, 3).map((misi, idx) => (
                  <div key={idx} className="flex items-start gap-2.5 text-xs sm:text-sm text-[#12211A]">
                    <span className="w-6 h-6 rounded-lg glass-icon-emerald shrink-0 mt-0.5">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    </span>
                    <span className="leading-snug text-[#465950] line-clamp-1 sm:line-clamp-2">{misi}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="pt-4 border-t border-white/65 flex items-center justify-between gap-2 text-xs">
              <span className="text-[#465950]">Motto Perjuangan</span>
              <span className="font-semibold text-[#0F6B43]">Belajar, Berjuang, Bertaqwa</span>
            </div>
          </div>
        </div>

        {/* 2-Column Supporting Glass Cards */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 sm:gap-6 items-stretch">
          <div
            id="ketua-ipnu-ippnu"
            className="glass-surface rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-4 scroll-mt-20"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-[#12211A]">
                    {settings.sectionTitles?.ketuaTitle || 'Ketua IPNU & IPPNU'}
                  </h3>
                  <p className="text-xs text-[#465950] mt-0.5">
                    Kepemimpinan aktif dan estafet masa khidmat
                  </p>
                </div>
                {onOpenDedicatedPage && (
                  <button
                    type="button"
                    onClick={() => onOpenDedicatedPage('profil-pac')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl glass-btn-secondary text-xs font-semibold shrink-0 cursor-pointer"
                  >
                    <span>Detail</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#0F6B43]" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {syncedLeaders.slice(0, 4).map((leader) => (
                  <div
                    key={leader.id}
                    className="p-3 rounded-2xl glass-card flex items-center gap-3"
                  >
                    <img
                      src={resolveImageUrl(leader.photo, getOfficerFallbackAvatar(leader.organization))}
                      alt={leader.name}
                      onError={(e) =>
                        handleImageError(e, getOfficerFallbackAvatar(leader.organization))
                      }
                      className="w-11 h-11 rounded-xl object-cover border border-white/85 bg-white/70 shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-semibold text-[#0F6B43] truncate">
                        {leader.organization} · {leader.period.replace(/masa khidmat/i, '').trim()}
                      </p>
                      <h4 className="text-xs font-bold text-[#12211A] truncate mt-0.5">
                        {leader.name}
                      </h4>
                      {leader.originUnit && (
                        <p className="text-[11px] text-[#465950] truncate">{leader.originUnit}</p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div
            id="pelindung"
            className="glass-surface rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-4 scroll-mt-20"
          >
            <div id="pembina" className="hidden" />
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-bold text-[#12211A]">
                    Dewan Pelindung &amp; Pembina
                  </h3>
                  <p className="text-xs text-[#465950] mt-0.5">
                    Masyayikh, MWC NU &amp; Majelis Alumni
                  </p>
                </div>

                {onOpenDedicatedPage && (
                  <button
                    type="button"
                    onClick={() => onOpenDedicatedPage('pelindung-pembina')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl glass-btn-secondary text-xs font-semibold shrink-0 cursor-pointer"
                  >
                    <span>Detail</span>
                    <ArrowRight className="w-3.5 h-3.5 text-[#0F6B43]" />
                  </button>
                )}
              </div>

              <div className="inline-flex items-center gap-1 p-1 rounded-xl glass-tint">
                <button
                  type="button"
                  onClick={() => setPatronCategory('ALL')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    patronCategory === 'ALL'
                      ? 'glass-btn-secondary text-[#12211A]'
                      : 'text-[#465950] hover:text-[#12211A]'
                  }`}
                >
                  Semua ({unifiedPatrons.length})
                </button>
                <button
                  type="button"
                  onClick={() => setPatronCategory('PELINDUNG')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    patronCategory === 'PELINDUNG'
                      ? 'glass-btn-primary'
                      : 'text-[#465950] hover:text-[#12211A]'
                  }`}
                >
                  <Shield className="w-3 h-3" />
                  <span>Pelindung</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPatronCategory('PEMBINA')}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                    patronCategory === 'PEMBINA'
                      ? 'glass-btn-primary'
                      : 'text-[#465950] hover:text-[#12211A]'
                  }`}
                >
                  <GraduationCap className="w-3 h-3" />
                  <span>Pembina</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {filteredPatrons.slice(0, 4).map((item) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-2xl glass-card flex items-center justify-between gap-2.5"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {item.photo ? (
                        <img
                          src={resolveImageUrl(item.photo, LOCAL_FALLBACK_IMAGES.avatarDefault)}
                          alt={item.fullName}
                          onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.avatarDefault)}
                          className="w-10 h-10 rounded-xl object-cover border border-white/85 bg-white/70 shrink-0"
                        />
                      ) : (
                        <div className="w-10 h-10 rounded-xl glass-icon font-bold text-xs shrink-0">
                          <span>{item.fullName.charAt(0)}</span>
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold text-[#0F6B43] truncate">
                          {item.categoryLabel}
                        </p>
                        <h4 className="text-xs font-bold text-[#12211A] truncate">
                          {item.fullName}
                        </h4>
                        <p className="text-[11px] text-[#465950] truncate">{item.subtitle}</p>
                      </div>
                    </div>

                    {item.phone && (
                      <a
                        href={`https://wa.me/${item.phone.replace(/[^0-9]/g, '')}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded-lg glass-btn-secondary text-[#0F6B43] text-[11px] font-semibold shrink-0"
                      >
                        WA
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
