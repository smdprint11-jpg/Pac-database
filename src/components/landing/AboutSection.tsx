import React, { useState, useEffect, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import {
  CheckCircle2,
  MapPin,
  Calendar,
  ArrowRight,
  Shield,
  GraduationCap,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  Users,
} from 'lucide-react';
import {
  getOfficerFallbackAvatar,
  handleImageError,
  LOCAL_FALLBACK_IMAGES,
  resolveImageUrl,
  sortByDisplayOrder,
} from '../../utils/rbac';
import { ProfileDetailData, ProfileDetailModal } from './ProfileDetailModal';

interface AboutSectionProps {
  onOpenDedicatedPage?: (page: 'profil-pac' | 'pelindung-pembina') => void;
}

export const AboutSection: React.FC<AboutSectionProps> = ({ onOpenDedicatedPage }) => {
  const { settings, supervisors, alumni, officers } = useApp();
  const [patronCategory, setPatronCategory] = useState<'ALL' | 'PELINDUNG' | 'PEMBINA'>('ALL');
  const [leaderSlideIdx, setLeaderSlideIdx] = useState(0);
  const [patronSlideIdx, setPatronSlideIdx] = useState(0);
  const [officerSlideIdx, setOfficerSlideIdx] = useState(0);
  const [isLeaderHovered, setIsLeaderHovered] = useState(false);
  const [isPatronHovered, setIsPatronHovered] = useState(false);
  const [isOfficerHovered, setIsOfficerHovered] = useState(false);
  const layout = settings.landingLayout || {};
  const vis = layout.sectionVisibility || {};
  const showProfil = vis.profil !== false;
  const showKetua = vis.ketuaEstafet !== false;
  const showPatron = vis.pelindungPembina !== false;

  const configuredKetuaPerSlide = layout.ketuaPerSlide === 2 ? 2 : layout.ketuaPerSlide === 1 ? 1 : 2;
  const configuredPatronPerSlide = layout.patronPerSlide === 2 ? 2 : layout.patronPerSlide === 1 ? 1 : 2;

  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.innerWidth < 640;
  });
  const [selectedProfile, setSelectedProfile] = useState<ProfileDetailData | null>(null);

  useEffect(() => {
    const updateViewport = () => {
      setIsMobileViewport(window.innerWidth < 640);
    };
    updateViewport();
    window.addEventListener('resize', updateViewport);
    return () => window.removeEventListener('resize', updateViewport);
  }, []);

  const configuredOfficerPerSlide =
    layout.heroOfficerPerSlide === 1 || layout.heroOfficerPerSlide === 2 || layout.heroOfficerPerSlide === 3
      ? layout.heroOfficerPerSlide
      : 3;
  const ketuaPerSlide = isMobileViewport ? 1 : configuredKetuaPerSlide;
  const patronPerSlide = isMobileViewport ? 1 : configuredPatronPerSlide;
  const officersPerSlide = isMobileViewport ? 1 : configuredOfficerPerSlide;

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

  useEffect(() => {
    setPatronSlideIdx(0);
  }, [patronCategory]);

  const cleanPeriod = settings.period
    ? settings.period.toLowerCase().includes('masa khidmat')
      ? settings.period
      : `Masa Khidmat ${settings.period}`
    : 'Masa Khidmat 2024 - 2026';

  const pacOfficers = useMemo(() => officers.filter((o) => !o.unitId), [officers]);

  const ketuaIpnuOfficer = useMemo(
    () =>
      pacOfficers.find(
        (o) =>
          o.organization === 'IPNU' &&
          o.position.toLowerCase().includes('ketua') &&
          !o.position.toLowerCase().includes('wakil')
      ),
    [pacOfficers]
  );

  const ketuaIppnuOfficer = useMemo(
    () =>
      pacOfficers.find(
        (o) =>
          o.organization === 'IPPNU' &&
          o.position.toLowerCase().includes('ketua') &&
          !o.position.toLowerCase().includes('wakil')
      ),
    [pacOfficers]
  );

  const syncedLeaders = useMemo(() => {
    const base = settings.historicalLeaders || [];
    return base.map((leader) => {
      if (leader.status === 'Aktif' && leader.organization === 'IPNU' && ketuaIpnuOfficer) {
        return {
          ...leader,
          name: ketuaIpnuOfficer.fullName,
          photo: ketuaIpnuOfficer.photoUrl || ketuaIpnuOfficer.avatar || leader.photo,
          period: ketuaIpnuOfficer.period || leader.period,
          phone: ketuaIpnuOfficer.phone,
          email: ketuaIpnuOfficer.email,
          nia: ketuaIpnuOfficer.nia,
          bio: ketuaIpnuOfficer.bio || leader.visionOrQuote,
        };
      }
      if (leader.status === 'Aktif' && leader.organization === 'IPPNU' && ketuaIppnuOfficer) {
        return {
          ...leader,
          name: ketuaIppnuOfficer.fullName,
          photo: ketuaIppnuOfficer.photoUrl || ketuaIppnuOfficer.avatar || leader.photo,
          period: ketuaIppnuOfficer.period || leader.period,
          phone: ketuaIppnuOfficer.phone,
          email: ketuaIppnuOfficer.email,
          nia: ketuaIppnuOfficer.nia,
          bio: ketuaIppnuOfficer.bio || leader.visionOrQuote,
        };
      }
      return {
        ...leader,
        phone: undefined,
        email: undefined,
        nia: undefined,
        bio: leader.visionOrQuote,
      };
    });
  }, [ketuaIpnuOfficer, ketuaIppnuOfficer, settings.historicalLeaders]);

  const unifiedPatrons = useMemo(
    () => [
      ...supervisors.map((s) => ({
        id: `pel-${s.id}`,
        category: 'PELINDUNG' as const,
        categoryLabel: 'Pelindung',
        fullName: s.fullName,
        subtitle: s.roleOrTitle || s.role || s.title || 'Dewan Pelindung PAC',
        period: s.period || '',
        institution: s.originOrganization || 'MWC NU / Lembaga Terkait',
        currentActivity: s.originOrganization || '',
        bio: s.notes || '',
        address: s.address || '',
        phone: s.phone || '',
        photo: s.photo || '',
      })),
      ...alumni.map((a) => ({
        id: `pem-${a.id}`,
        category: 'PEMBINA' as const,
        categoryLabel: 'Pembina',
        fullName: a.fullName,
        subtitle: a.pastPosition || a.formerPosition || 'Dewan Pembina PAC',
        period: a.period || '',
        institution: a.currentProfession || a.currentActivity || 'Majelis Alumni PAC',
        currentActivity: a.currentActivity || a.currentProfession || '',
        bio: a.notes || '',
        address: a.address || '',
        phone: a.phone || '',
        photo: a.photo || '',
      })),
    ],
    [alumni, supervisors]
  );

  const filteredPatrons = useMemo(
    () =>
      unifiedPatrons.filter((item) => {
        if (patronCategory === 'ALL') return true;
        return item.category === patronCategory;
      }),
    [patronCategory, unifiedPatrons]
  );

  const leadershipDeck = useMemo(() => {
    const pacSorted = sortByDisplayOrder(pacOfficers);
    const items: Array<{
      id: string;
      name: string;
      position: string;
      organization: string;
      period: string;
      photo: string;
      profile: ProfileDetailData;
    }> = [];
    const seenNames = new Set<string>();

    pacSorted.forEach((o) => {
      const cleanName = o.fullName.trim().toLowerCase();
      if (!cleanName || seenNames.has(cleanName)) return;
      seenNames.add(cleanName);
      const fallback = getOfficerFallbackAvatar(o.organization);
      const photo = resolveImageUrl(o.photoUrl || o.avatar, fallback);
      const periodText = o.period || settings.period || '2024 - 2026';
      items.push({
        id: o.id,
        name: o.fullName,
        position: o.position,
        organization: o.organization || 'IPNU',
        period: periodText,
        photo,
        profile: {
          id: o.id,
          category: 'PENGURUS',
          categoryLabel: 'Pengurus Harian PAC',
          fullName: o.fullName,
          roleTitle: o.position,
          organization: o.organization,
          status: o.status || 'Aktif',
          period: periodText,
          nia: o.nia,
          department: o.department || 'Badan Pengurus Harian',
          originUnit: o.unitName || 'PAC IPNU IPPNU Dukun',
          bio: o.bio || o.description,
          photo,
          phone: o.phone,
          email: o.email,
        },
      });
    });

    if (Array.isArray(settings.pacOfficersSlider)) {
      settings.pacOfficersSlider.forEach((s) => {
        const cleanName = (s.name || '').trim().toLowerCase();
        if (!cleanName || seenNames.has(cleanName)) return;
        seenNames.add(cleanName);
        const fallback = getOfficerFallbackAvatar(s.organization);
        const photo = resolveImageUrl(s.photo, fallback);
        const periodText = settings.period || '2024 - 2026';
        items.push({
          id: s.id,
          name: s.name,
          position: s.position,
          organization: s.organization,
          period: periodText,
          photo,
          profile: {
            id: s.id,
            category: 'PENGURUS',
            categoryLabel: 'Pengurus Harian PAC',
            fullName: s.name,
            roleTitle: s.position,
            organization: s.organization,
            status: 'Aktif',
            period: periodText,
            originUnit: 'PAC IPNU IPPNU Dukun',
            bio: s.quote,
            photo,
          },
        });
      });
    }

    return items;
  }, [pacOfficers, settings.pacOfficersSlider, settings.period]);

  const totalOfficerSlides = Math.max(1, Math.ceil(leadershipDeck.length / Math.max(1, officersPerSlide)));
  const totalLeaderSlides = Math.max(1, Math.ceil(syncedLeaders.length / ketuaPerSlide));
  const totalPatronSlides = Math.max(1, Math.ceil(filteredPatrons.length / patronPerSlide));
  const leadershipAutoPlayMs =
    typeof layout.leadershipAutoPlayMs === 'number' && Number.isFinite(layout.leadershipAutoPlayMs)
      ? layout.leadershipAutoPlayMs
      : 5500;
  const officerAutoPlayMs =
    typeof layout.heroOfficerAutoPlayMs === 'number' && Number.isFinite(layout.heroOfficerAutoPlayMs)
      ? layout.heroOfficerAutoPlayMs
      : 4600;

  useEffect(() => {
    if (officerSlideIdx >= totalOfficerSlides) setOfficerSlideIdx(0);
  }, [officerSlideIdx, totalOfficerSlides]);

  useEffect(() => {
    if (leaderSlideIdx >= totalLeaderSlides) setLeaderSlideIdx(0);
  }, [leaderSlideIdx, totalLeaderSlides]);

  useEffect(() => {
    if (patronSlideIdx >= totalPatronSlides) setPatronSlideIdx(0);
  }, [patronSlideIdx, totalPatronSlides]);

  useEffect(() => {
    if (officerAutoPlayMs <= 0 || totalOfficerSlides <= 1 || isOfficerHovered || selectedProfile) {
      return;
    }
    const timer = window.setInterval(() => {
      setOfficerSlideIdx((prev) => (prev + 1) % totalOfficerSlides);
    }, officerAutoPlayMs);
    return () => window.clearInterval(timer);
  }, [officerAutoPlayMs, totalOfficerSlides, isOfficerHovered, selectedProfile]);

  useEffect(() => {
    if (leadershipAutoPlayMs <= 0 || totalLeaderSlides <= 1 || isLeaderHovered || selectedProfile) {
      return;
    }
    const timer = window.setInterval(() => {
      setLeaderSlideIdx((prev) => (prev + 1) % totalLeaderSlides);
    }, leadershipAutoPlayMs);
    return () => window.clearInterval(timer);
  }, [leadershipAutoPlayMs, totalLeaderSlides, isLeaderHovered, selectedProfile]);

  useEffect(() => {
    if (leadershipAutoPlayMs <= 0 || totalPatronSlides <= 1 || isPatronHovered || selectedProfile) {
      return;
    }
    const timer = window.setInterval(() => {
      setPatronSlideIdx((prev) => (prev + 1) % totalPatronSlides);
    }, leadershipAutoPlayMs + 350);
    return () => window.clearInterval(timer);
  }, [leadershipAutoPlayMs, totalPatronSlides, isPatronHovered, selectedProfile]);

  const visibleOfficers = leadershipDeck.slice(
    officerSlideIdx * officersPerSlide,
    (officerSlideIdx + 1) * officersPerSlide
  );

  const visibleLeaders = syncedLeaders.slice(
    leaderSlideIdx * ketuaPerSlide,
    (leaderSlideIdx + 1) * ketuaPerSlide
  );

  const visiblePatrons = filteredPatrons.slice(
    patronSlideIdx * patronPerSlide,
    (patronSlideIdx + 1) * patronPerSlide
  );

  const officerSectionTitle =
    layout.heroOfficerSectionTitle?.trim() || 'Ketua & Pengurus Harian PAC';
  const showOfficerSlider =
    layout.heroOfficerSliderPosition !== 'hidden' && leadershipDeck.length > 0;
  const officerGridColsClass =
    configuredOfficerPerSlide === 1
      ? 'grid-cols-1 max-w-md mx-auto'
      : configuredOfficerPerSlide === 2
      ? 'grid-cols-1 sm:grid-cols-2'
      : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';

  const aspectClassMap: Record<string, string> = {
    '3/4': 'aspect-[3/4]',
    '1/1': 'aspect-square',
    '4/3': 'aspect-[4/3]',
  };
  const ketuaAspectClass = aspectClassMap[layout.ketuaCardAspect || '3/4'] || 'aspect-[3/4]';
  const patronAspectClass = aspectClassMap[layout.patronCardAspect || '3/4'] || 'aspect-[3/4]';

  const cardSizeClassMap: Record<string, { pad: string; maxHeight: string }> = {
    sm: { pad: 'p-2.5 gap-2.5', maxHeight: 'max-h-[210px]' },
    md: { pad: 'p-3 gap-3', maxHeight: 'max-h-[260px]' },
    lg: { pad: 'p-3.5 sm:p-4 gap-3', maxHeight: '' },
  };
  const ketuaSizeStyle = cardSizeClassMap[layout.ketuaCardSize || 'lg'] || cardSizeClassMap.lg;
  const patronSizeStyle = cardSizeClassMap[layout.patronCardSize || 'lg'] || cardSizeClassMap.lg;

  const openLeaderModal = (leader: (typeof syncedLeaders)[number]) => {
    const fallback = getOfficerFallbackAvatar(leader.organization);
    setSelectedProfile({
      id: leader.id,
      category: 'KETUA_ESTAFET',
      categoryLabel: `Estafet Ketua ${leader.organization}`,
      fullName: leader.name,
      roleTitle: `Ketua PAC ${leader.organization} Dukun`,
      organization: leader.organization,
      status: leader.status,
      period: leader.period,
      nia: leader.nia,
      originUnit: leader.originUnit,
      bio: leader.visionOrQuote || leader.bio,
      achievements: leader.achievements,
      photo: resolveImageUrl(leader.photo, fallback),
      phone: leader.phone,
      email: leader.email,
    });
  };

  const openPatronModal = (item: (typeof unifiedPatrons)[number]) => {
    setSelectedProfile({
      id: item.id,
      category: item.category,
      categoryLabel: item.category === 'PELINDUNG' ? 'Dewan Pelindung PAC' : 'Dewan Pembina PAC',
      fullName: item.fullName,
      roleTitle: item.subtitle,
      status: item.categoryLabel,
      period: item.period || undefined,
      institution: item.institution,
      currentActivity: item.currentActivity || undefined,
      bio: item.bio,
      address: item.address || undefined,
      phone: item.phone || undefined,
      photo: resolveImageUrl(item.photo, LOCAL_FALLBACK_IMAGES.avatarDefault),
    });
  };

  return (
    <section id="profil" className="py-12 sm:py-16 border-b border-white/60">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6 sm:space-y-10">
        {showProfil && (
          <>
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

            {/* Moved Here: Ketua & Pengurus Harian PAC Larger Smooth Portrait Slideshow */}
            {showOfficerSlider && (
              <div
                onMouseEnter={() => setIsOfficerHovered(true)}
                onMouseLeave={() => setIsOfficerHovered(false)}
                onPointerLeave={() => setIsOfficerHovered(false)}
                onTouchEnd={() => setIsOfficerHovered(false)}
                className="glass-surface rounded-3xl p-4 sm:p-6 space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="glass-icon-emerald w-10 h-10 rounded-xl shrink-0">
                      <Users className="w-5 h-5" />
                    </span>
                    <div className="min-w-0">
                      <h3 className="text-sm sm:text-lg font-bold text-[#12211A] truncate">
                        {officerSectionTitle}
                      </h3>
                      <p className="text-xs text-[#465950] truncate">
                        {cleanPeriod} · Klik kartu untuk membuka detail profil
                      </p>
                    </div>
                  </div>

                  {totalOfficerSlides > 1 && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setOfficerSlideIdx(
                            (prev) => (prev - 1 + totalOfficerSlides) % totalOfficerSlides
                          )
                        }
                        className="w-9 h-9 rounded-xl glass-icon glass-hover-emerald cursor-pointer"
                        aria-label="Pengurus sebelumnya"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-2 rounded-xl glass-tint">
                        {Array.from({ length: totalOfficerSlides }).map((_, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setOfficerSlideIdx(idx)}
                            className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                              idx === officerSlideIdx
                                ? 'w-5 bg-[#0F6B43]'
                                : 'w-1.5 bg-[#0F6B43]/25 hover:bg-[#0F6B43]/55'
                            }`}
                            aria-label={`Slide pengurus ${idx + 1}`}
                          />
                        ))}
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setOfficerSlideIdx((prev) => (prev + 1) % totalOfficerSlides)
                        }
                        className="w-9 h-9 rounded-xl glass-icon glass-hover-emerald cursor-pointer"
                        aria-label="Pengurus berikutnya"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>

                <div
                  key={`officer-slide-${officerSlideIdx}`}
                  className={`grid ${officerGridColsClass} gap-4 slide-smooth`}
                >
                  {visibleOfficers.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedProfile(item.profile)}
                      className="text-left p-3.5 sm:p-4 rounded-2xl glass-card glass-hover-emerald flex items-center gap-4 cursor-pointer group hover:-translate-y-0.5 transition-all duration-300"
                    >
                      <div className="w-24 h-28 sm:w-28 sm:h-36 rounded-2xl overflow-hidden border border-white/85 bg-white/60 shrink-0 shadow-xs">
                        <img
                          src={item.photo}
                          alt={item.name}
                          referrerPolicy="no-referrer"
                          onError={(e) =>
                            handleImageError(e, getOfficerFallbackAvatar(item.organization))
                          }
                          className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-500"
                        />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <p className="text-[11px] font-semibold text-[#0F6B43] truncate">
                          {item.organization} · {item.period.replace(/masa khidmat/i, '').trim()}
                        </p>
                        <h4 className="text-sm sm:text-base font-bold text-[#12211A] leading-snug line-clamp-2 group-hover:text-[#0F6B43] transition-colors">
                          {item.name}
                        </h4>
                        <p className="text-xs sm:text-sm text-[#465950] line-clamp-1 font-medium">
                          {item.position}
                        </p>
                        <span className="inline-flex items-center gap-1 pt-1 text-xs font-semibold text-[#0F6B43]">
                          <span>Lihat profil</span>
                          <ChevronRight className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* 2-Column Balanced Glass Feature Blocks */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-6 items-stretch">
              <div
                className={`glass-surface rounded-3xl p-5 sm:p-7 flex flex-col justify-between gap-5 ${
                  layout.aboutColumnsOrder === 'vision_first' ? 'lg:order-2' : 'lg:order-1'
                }`}
              >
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

              <div
                className={`glass-tint rounded-3xl p-5 sm:p-7 flex flex-col justify-between gap-5 ${
                  layout.aboutColumnsOrder === 'vision_first' ? 'lg:order-1' : 'lg:order-2'
                }`}
              >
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
          </>
        )}

        {/* 2-Column Larger Portrait Slideshows: Ketua Estafet & Dewan Pelindung/Pembina */}
        {(showKetua || showPatron) && (
          <div
            className={`grid grid-cols-1 ${
              showKetua && showPatron ? 'lg:grid-cols-2' : 'lg:grid-cols-1 max-w-4xl mx-auto w-full'
            } gap-5 sm:gap-6 items-stretch`}
          >
            {/* Card 1: Foto dan Data Ketua IPNU IPPNU (Estafet) */}
            {showKetua && (
              <div
                id="ketua-ipnu-ippnu"
                onMouseEnter={() => setIsLeaderHovered(true)}
                onMouseLeave={() => setIsLeaderHovered(false)}
                onPointerLeave={() => setIsLeaderHovered(false)}
                onTouchEnd={() => setIsLeaderHovered(false)}
                className={`glass-surface rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-4 scroll-mt-20 ${
                  layout.leadershipColumnsOrder === 'patron_first' ? 'lg:order-2' : 'lg:order-1'
                }`}
              >
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-base sm:text-lg font-bold text-[#12211A] leading-snug">
                        {settings.sectionTitles?.ketuaTitle || 'Foto dan Data Ketua IPNU IPPNU'}
                      </h3>
                      <p className="text-xs text-[#465950] mt-0.5">
                        {settings.sectionTitles?.ketuaSubtitle ||
                          'Kepemimpinan aktif dan estafet masa khidmat'}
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

                  {visibleLeaders.length > 0 ? (
                    <div
                      className={`grid grid-cols-1 ${
                        configuredKetuaPerSlide === 2 ? 'sm:grid-cols-2' : ''
                      } gap-3.5`}
                    >
                      {visibleLeaders.map((leader) => {
                        const fallback = getOfficerFallbackAvatar(leader.organization);
                        const cleanLeaderPeriod = leader.period.replace(/masa khidmat/i, '').trim();
                        return (
                          <button
                            key={leader.id}
                            type="button"
                            onClick={() => openLeaderModal(leader)}
                            className={`text-left ${ketuaSizeStyle.pad} rounded-2xl glass-card flex flex-col justify-between cursor-pointer group hover:-translate-y-0.5`}
                          >
                            <div className="space-y-3">
                              <div
                                className={`${ketuaAspectClass} ${ketuaSizeStyle.maxHeight} w-full rounded-xl overflow-hidden border border-white/85 bg-white/60`}
                              >
                                <img
                                  src={resolveImageUrl(leader.photo, fallback)}
                                  alt={leader.name}
                                  referrerPolicy="no-referrer"
                                  onError={(e) => handleImageError(e, fallback)}
                                  className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-300"
                                />
                              </div>

                              <div className="space-y-1">
                                <p className="text-[11px] font-semibold text-[#0F6B43] truncate">
                                  {leader.organization} · {leader.status}
                                </p>
                                <h4 className="text-sm font-bold text-[#12211A] group-hover:text-[#0F6B43] transition-colors line-clamp-1">
                                  {leader.name}
                                </h4>
                                <p className="text-xs font-medium text-[#465950] truncate">
                                  Masa Khidmat {cleanLeaderPeriod}
                                </p>
                                {leader.originUnit && (
                                  <p className="text-[11px] text-[#5B7066] truncate">
                                    {leader.originUnit}
                                  </p>
                                )}
                              </div>
                            </div>

                            <div className="pt-2.5 border-t border-white/65 flex items-center justify-between text-xs">
                              <span className="text-[11px] text-[#465950] truncate">
                                Profil &amp; Estafet
                              </span>
                              <span className="inline-flex items-center gap-1 font-semibold text-[#0F6B43] shrink-0">
                                <span>Buka</span>
                                <ChevronRight className="w-3.5 h-3.5" />
                              </span>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="p-8 rounded-2xl glass-tint text-center text-xs text-[#465950]">
                      Data estafet ketua belum tersedia.
                    </div>
                  )}
                </div>

                {/* Slideshow Controls for Ketua Estafet */}
                {totalLeaderSlides > 1 && (
                  <div className="pt-3 border-t border-white/65 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-1.5">
                      {Array.from({ length: totalLeaderSlides }).map((_, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setLeaderSlideIdx(idx)}
                          className={`h-2 rounded-full transition-all cursor-pointer ${
                            idx === leaderSlideIdx
                              ? 'w-6 bg-[#0F6B43]'
                              : 'w-2 bg-[#0F6B43]/25 hover:bg-[#0F6B43]/50'
                          }`}
                          aria-label={`Slide ketua ${idx + 1}`}
                        />
                      ))}
                      <span className="text-[11px] text-[#465950] tabular-nums ml-1.5">
                        {leaderSlideIdx + 1}/{totalLeaderSlides}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setLeaderSlideIdx(
                            (prev) => (prev - 1 + totalLeaderSlides) % totalLeaderSlides
                          )
                        }
                        className="w-8 h-8 rounded-xl glass-icon hover:scale-105 transition cursor-pointer"
                        aria-label="Slide ketua sebelumnya"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setLeaderSlideIdx((prev) => (prev + 1) % totalLeaderSlides)
                        }
                        className="w-8 h-8 rounded-xl glass-icon hover:scale-105 transition cursor-pointer"
                        aria-label="Slide ketua berikutnya"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Card 2: Dewan Pelindung & Pembina */}
            {showPatron && (
              <div
                id="pelindung"
                onMouseEnter={() => setIsPatronHovered(true)}
                onMouseLeave={() => setIsPatronHovered(false)}
                onPointerLeave={() => setIsPatronHovered(false)}
                onTouchEnd={() => setIsPatronHovered(false)}
                className={`glass-surface rounded-3xl p-5 sm:p-6 flex flex-col justify-between gap-4 scroll-mt-20 ${
                  layout.leadershipColumnsOrder === 'patron_first' ? 'lg:order-1' : 'lg:order-2'
                }`}
              >
                <div id="pembina" className="hidden" />
                <div className="space-y-4">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-base sm:text-lg font-bold text-[#12211A] leading-snug">
                        {patronCategory === 'PEMBINA'
                          ? settings.sectionTitles?.pembinaTitle ||
                            settings.sectionTitles?.pelindungTitle ||
                            'Dewan Pelindung & Pembina'
                          : settings.sectionTitles?.pelindungTitle || 'Dewan Pelindung & Pembina'}
                      </h3>
                      <p className="text-xs text-[#465950] mt-0.5">
                        {patronCategory === 'PEMBINA'
                          ? settings.sectionTitles?.pembinaSubtitle ||
                            settings.sectionTitles?.pelindungSubtitle ||
                            'Masyayikh, MWC NU & Majelis Alumni'
                          : settings.sectionTitles?.pelindungSubtitle ||
                            'Masyayikh, MWC NU & Majelis Alumni'}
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

                  {/* Preserved Filter Controls (Semua / Pelindung / Pembina) */}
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

                  {visiblePatrons.length > 0 ? (
                    <div
                      className={`grid grid-cols-1 ${
                        configuredPatronPerSlide === 2 ? 'sm:grid-cols-2' : ''
                      } gap-3.5`}
                    >
                      {visiblePatrons.map((item) => {
                        const waDigits = item.phone
                          ? item.phone.replace(/[^0-9]/g, '').replace(/^0/, '62')
                          : '';
                        return (
                          <div
                            key={item.id}
                            role="button"
                            tabIndex={0}
                            onClick={() => openPatronModal(item)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                openPatronModal(item);
                              }
                            }}
                            className={`text-left ${patronSizeStyle.pad} rounded-2xl glass-card flex flex-col justify-between cursor-pointer group hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F6B43]`}
                          >
                            <div className="space-y-3">
                              <div
                                className={`${patronAspectClass} ${patronSizeStyle.maxHeight} w-full rounded-xl overflow-hidden border border-white/85 bg-white/60`}
                              >
                                <img
                                  src={resolveImageUrl(item.photo, LOCAL_FALLBACK_IMAGES.avatarDefault)}
                                  alt={item.fullName}
                                  referrerPolicy="no-referrer"
                                  onError={(e) =>
                                    handleImageError(e, LOCAL_FALLBACK_IMAGES.avatarDefault)
                                  }
                                  className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-300"
                                />
                              </div>

                              <div className="space-y-1">
                                <p className="text-[11px] font-semibold text-[#0F6B43] truncate">
                                  {item.categoryLabel}
                                  {item.period ? ` · ${item.period}` : ''}
                                </p>
                                <h4 className="text-sm font-bold text-[#12211A] group-hover:text-[#0F6B43] transition-colors line-clamp-1">
                                  {item.fullName}
                                </h4>
                                <p className="text-xs font-medium text-[#465950] line-clamp-2 leading-snug">
                                  {item.subtitle}
                                </p>
                              </div>
                            </div>

                            <div className="pt-2.5 border-t border-white/65 flex items-center justify-between gap-2 text-xs">
                              {waDigits ? (
                                <a
                                  href={`https://wa.me/${waDigits}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg glass-btn-secondary text-[#0F6B43] text-[11px] font-semibold shrink-0"
                                >
                                  <MessageCircle className="w-3 h-3" />
                                  <span>WA</span>
                                </a>
                              ) : (
                                <span className="text-[11px] text-[#465950]">Profil khidmat</span>
                              )}
                              <span className="inline-flex items-center gap-1 font-semibold text-[#0F6B43] shrink-0">
                                <span>Buka</span>
                                <ChevronRight className="w-3.5 h-3.5" />
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="p-8 rounded-2xl glass-tint text-center text-xs text-[#465950]">
                      Belum ada data pada kategori ini.
                    </div>
                  )}
                </div>

                {/* Slideshow Controls for Dewan Pelindung & Pembina */}
                {totalPatronSlides > 1 && (
                  <div className="pt-3 border-t border-white/65 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-1.5">
                      {Array.from({ length: totalPatronSlides }).map((_, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setPatronSlideIdx(idx)}
                          className={`h-2 rounded-full transition-all cursor-pointer ${
                            idx === patronSlideIdx
                              ? 'w-6 bg-[#0F6B43]'
                              : 'w-2 bg-[#0F6B43]/25 hover:bg-[#0F6B43]/50'
                          }`}
                          aria-label={`Slide pelindung pembina ${idx + 1}`}
                        />
                      ))}
                      <span className="text-[11px] text-[#465950] tabular-nums ml-1.5">
                        {patronSlideIdx + 1}/{totalPatronSlides}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() =>
                          setPatronSlideIdx(
                            (prev) => (prev - 1 + totalPatronSlides) % totalPatronSlides
                          )
                        }
                        className="w-8 h-8 rounded-xl glass-icon hover:scale-105 transition cursor-pointer"
                        aria-label="Slide pelindung dan pembina sebelumnya"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setPatronSlideIdx((prev) => (prev + 1) % totalPatronSlides)
                        }
                        className="w-8 h-8 rounded-xl glass-icon hover:scale-105 transition cursor-pointer"
                        aria-label="Slide pelindung dan pembina berikutnya"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Centered Portal Profile Detail Modal */}
      <ProfileDetailModal
        profile={selectedProfile}
        onClose={() => setSelectedProfile(null)}
      />
    </section>
  );
};
