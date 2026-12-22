import React, { useState, useEffect, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import {
  ArrowRight,
  LogIn,
  ChevronLeft,
  ChevronRight,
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

interface HeroCarouselProps {
  onOpenLogin: () => void;
}

interface SyncedHeroSlide {
  id: string;
  imageUrl: string;
  kicker: string;
  title: string;
  description: string;
  ctaText: string;
  ctaLink: string;
  caption?: string;
}

interface HeroLeadershipItem {
  id: string;
  name: string;
  position: string;
  organization: string;
  period: string;
  photo: string;
  profile: ProfileDetailData;
}

export const HeroCarousel: React.FC<HeroCarouselProps> = ({ onOpenLogin }) => {
  const { slides, activities, settings, officers } = useApp();
  const [currentIdx, setCurrentIdx] = useState(0);
  const [isHeroHovered, setIsHeroHovered] = useState(false);

  const layout = settings.landingLayout || {};
  const configuredOfficerPerSlide =
    layout.heroOfficerPerSlide === 1 || layout.heroOfficerPerSlide === 2 || layout.heroOfficerPerSlide === 3
      ? layout.heroOfficerPerSlide
      : 3;

  const [officerSlideIdx, setOfficerSlideIdx] = useState(0);
  const [isOfficerHovered, setIsOfficerHovered] = useState(false);
  const [officersPerSlide, setOfficersPerSlide] = useState<number>(() => {
    if (typeof window === 'undefined') return configuredOfficerPerSlide;
    if (window.innerWidth < 640) return 1;
    if (window.innerWidth < 1024) return Math.min(2, configuredOfficerPerSlide);
    return configuredOfficerPerSlide;
  });

  const [selectedProfile, setSelectedProfile] = useState<ProfileDetailData | null>(null);

  useEffect(() => {
    const updateCount = () => {
      if (window.innerWidth < 640) setOfficersPerSlide(1);
      else if (window.innerWidth < 1024) setOfficersPerSlide(Math.min(2, configuredOfficerPerSlide));
      else setOfficersPerSlide(configuredOfficerPerSlide);
    };
    updateCount();
    window.addEventListener('resize', updateCount);
    return () => window.removeEventListener('resize', updateCount);
  }, [configuredOfficerPerSlide]);

  const formattedPeriod = settings.period
    ? settings.period.toLowerCase().includes('masa khidmat')
      ? settings.period
      : `Masa Khidmat ${settings.period}`
    : 'Masa Khidmat 2024 – 2026';

  const defaultKicker =
    settings.heroCtaConfig?.badgeText ||
    `${settings.navbarBrandSubtitle || settings.organization || 'PAC IPNU IPPNU Dukun'} · ${formattedPeriod}`;

  // Synced Hero Slideshow: Hero text block (kicker, headline, description, CTA) + background photo
  const heroSlides = useMemo<SyncedHeroSlide[]>(() => {
    const list: SyncedHeroSlide[] = [];
    const seenIds = new Set<string>();

    const galleryPool: string[] = [];
    if (Array.isArray(settings.activityGallery)) {
      settings.activityGallery.forEach((g) => {
        if (g.imageUrl && g.imageUrl.trim()) galleryPool.push(g.imageUrl.trim());
      });
    }
    activities
      .filter((a) => a.publicationStatus !== 'DRAFT')
      .forEach((act) => {
        const cover = (act.coverImage || act.imageUrl || '').trim();
        if (cover) galleryPool.push(cover);
      });

    // 1. Configured active Hero slides (provide rich text, description & CTA per slide)
    const activeConfigured = slides
      .filter((s) => s.isActive !== false)
      .sort((a, b) => (a.orderIndex || 0) - (b.orderIndex || 0));

    activeConfigured.forEach((s, idx) => {
      const id = `hero-${s.id || idx}`;
      if (seenIds.has(id)) return;
      seenIds.add(id);
      const rawImg =
        s.imageUrl && s.imageUrl !== LOCAL_FALLBACK_IMAGES.hero
          ? s.imageUrl
          : galleryPool[idx] || s.imageUrl || LOCAL_FALLBACK_IMAGES.hero;

      list.push({
        id,
        imageUrl: resolveImageUrl(rawImg, LOCAL_FALLBACK_IMAGES.hero),
        kicker: s.tagline || s.subtitle || defaultKicker,
        title: s.title || 'Pangkalan Data Pelajar NU Dukun',
        description:
          s.description ||
          'Data anggota, pengurus, arsip SP, dan dokumentasi kegiatan dalam satu portal terpadu.',
        ctaText: s.buttonText || 'Jelajahi Direktori',
        ctaLink: s.buttonLink || '#ranting-pk',
        caption: s.tagline || s.subtitle || s.title,
      });
    });

    // 2. Append curated gallery / activity documentation slides with synced text & CTA
    if (Array.isArray(settings.activityGallery)) {
      settings.activityGallery.forEach((item, idx) => {
        if (!item.imageUrl || !item.imageUrl.trim()) return;
        const alreadyUsed = list.some(
          (existing) =>
            existing.title.toLowerCase() === item.title.toLowerCase() ||
            (existing.imageUrl === resolveImageUrl(item.imageUrl, LOCAL_FALLBACK_IMAGES.activity) &&
              item.imageUrl !== LOCAL_FALLBACK_IMAGES.activity)
        );
        if (alreadyUsed) return;
        list.push({
          id: `gal-${item.id || idx}`,
          imageUrl: resolveImageUrl(item.imageUrl, LOCAL_FALLBACK_IMAGES.activity),
          kicker: `${item.category || 'Dokumentasi Kegiatan'} · ${item.unitName || 'PAC Dukun'}`,
          title: item.title,
          description: `Dokumentasi resmi kegiatan ${item.unitName || 'PAC IPNU IPPNU Dukun'}${
            item.date ? ` pada ${item.date}` : ''
          }.`,
          ctaText: 'Lihat Galeri',
          ctaLink: '#galeri',
          caption: item.unitName || item.category || 'Galeri Kegiatan',
        });
      });
    }

    if (list.length === 0) {
      list.push({
        id: 'fallback-hero',
        imageUrl: LOCAL_FALLBACK_IMAGES.activity,
        kicker: defaultKicker,
        title: 'Pangkalan Data Pelajar NU Dukun',
        description:
          'Data anggota, pengurus, arsip SP, dan dokumentasi kegiatan dalam satu portal terpadu.',
        ctaText: 'Jelajahi Direktori',
        ctaLink: '#ranting-pk',
        caption: settings.navbarBrandTitle || 'PAC IPNU IPPNU Dukun',
      });
    }

    return list.slice(0, 7);
  }, [activities, defaultKicker, settings.activityGallery, settings.navbarBrandTitle, slides]);

  // Leadership deck: Ketua & Pengurus Harian PAC
  const leadershipDeck = useMemo<HeroLeadershipItem[]>(() => {
    const pacOfficers = sortByDisplayOrder(officers.filter((o) => !o.unitId));
    const items: HeroLeadershipItem[] = [];
    const seenNames = new Set<string>();

    pacOfficers.forEach((o) => {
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
  }, [officers, settings.pacOfficersSlider, settings.period]);

  const totalOfficerSlides = Math.max(
    1,
    Math.ceil(leadershipDeck.length / Math.max(1, officersPerSlide))
  );

  const heroAutoPlayMs =
    typeof layout.heroAutoPlayMs === 'number' ? layout.heroAutoPlayMs : 5200;
  const heroOfficerAutoPlayMs =
    typeof layout.heroOfficerAutoPlayMs === 'number' ? layout.heroOfficerAutoPlayMs : 4200;

  // Auto-advance Hero Slideshow (paused on hover or when set to 0)
  useEffect(() => {
    if (heroAutoPlayMs <= 0 || heroSlides.length <= 1 || isHeroHovered || selectedProfile) return;
    const timer = setInterval(() => {
      setCurrentIdx((prev) => (prev + 1) % heroSlides.length);
    }, heroAutoPlayMs);
    return () => clearInterval(timer);
  }, [heroAutoPlayMs, heroSlides.length, isHeroHovered, selectedProfile]);

  useEffect(() => {
    if (currentIdx >= heroSlides.length) setCurrentIdx(0);
  }, [currentIdx, heroSlides.length]);

  // Auto-advance Ketua & Pengurus Harian Slideshow (paused on hover or when set to 0)
  useEffect(() => {
    if (
      heroOfficerAutoPlayMs <= 0 ||
      totalOfficerSlides <= 1 ||
      isOfficerHovered ||
      selectedProfile
    ) {
      return;
    }
    const timer = setInterval(() => {
      setOfficerSlideIdx((prev) => (prev + 1) % totalOfficerSlides);
    }, heroOfficerAutoPlayMs);
    return () => clearInterval(timer);
  }, [heroOfficerAutoPlayMs, totalOfficerSlides, isOfficerHovered, selectedProfile]);

  useEffect(() => {
    if (officerSlideIdx >= totalOfficerSlides) setOfficerSlideIdx(0);
  }, [officerSlideIdx, totalOfficerSlides]);

  const currentSlide = heroSlides[currentIdx] || heroSlides[0];
  const visibleOfficers = leadershipDeck.slice(
    officerSlideIdx * officersPerSlide,
    (officerSlideIdx + 1) * officersPerSlide
  );

  const ctaConfig = settings.heroCtaConfig || {};

  const handleSlideCtaClick = (e: React.MouseEvent<HTMLAnchorElement>, link: string) => {
    if (link === '#login') {
      e.preventDefault();
      onOpenLogin();
      return;
    }
    if (link.startsWith('#')) {
      e.preventDefault();
      const targetId = link.replace(/^#/, '');
      const normalizedId = targetId === 'database' ? 'ranting-pk' : targetId;
      const el = document.getElementById(normalizedId);
      if (el) {
        const offset = el.getBoundingClientRect().top + window.pageYOffset - 72;
        window.scrollTo({ top: offset, behavior: 'smooth' });
      }
    }
  };

  const heroHeightClass =
    layout.heroHeight === 'compact'
      ? 'min-h-[430px] sm:min-h-[490px] lg:min-h-[530px]'
      : layout.heroHeight === 'tall'
      ? 'min-h-[600px] sm:min-h-[680px] lg:min-h-[760px]'
      : 'min-h-[520px] sm:min-h-[600px] lg:min-h-[640px]';

  const officerSliderPos = layout.heroOfficerSliderPosition || 'bottom';
  const showOfficerSlider = officerSliderPos !== 'hidden' && leadershipDeck.length > 0;
  const isCenteredHero = layout.heroTextAlign === 'center';

  const officerGridColsClass =
    configuredOfficerPerSlide === 1
      ? 'grid-cols-1'
      : configuredOfficerPerSlide === 2
      ? 'grid-cols-1 sm:grid-cols-2'
      : officerSliderPos === 'right'
      ? 'grid-cols-1 sm:grid-cols-2'
      : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3';

  const officerCardThumbClass =
    layout.heroOfficerCardSize === 'sm'
      ? 'w-16 h-20 sm:w-20 sm:h-24'
      : layout.heroOfficerCardSize === 'lg'
      ? 'w-24 h-28 sm:w-28 sm:h-36'
      : 'w-20 h-24 sm:w-24 sm:h-28';

  const officerCardPadClass =
    layout.heroOfficerCardSize === 'sm'
      ? 'p-2.5 gap-2.5'
      : layout.heroOfficerCardSize === 'lg'
      ? 'p-3.5 sm:p-4 gap-4'
      : 'p-3 gap-3.5';

  const effectiveKicker = layout.heroBadgeOverride?.trim() || currentSlide.kicker;
  const effectiveTitle = layout.heroTitleOverride?.trim() || currentSlide.title;
  const effectiveDescription = layout.heroDescriptionOverride?.trim() || currentSlide.description;
  const officerSectionTitle =
    layout.heroOfficerSectionTitle?.trim() || 'Ketua & Pengurus Harian PAC';

  const heroTextBlock = (
    <div
      className={`${
        officerSliderPos === 'right' && showOfficerSlider
          ? 'w-full'
          : isCenteredHero
          ? 'max-w-3xl mx-auto text-center'
          : 'max-w-2xl'
      } glass-dark rounded-3xl p-5 sm:p-8 space-y-3.5 sm:space-y-4`}
    >
      <div key={currentSlide.id} className="space-y-3 animate-in fade-in duration-300">
        <p className="text-[11px] sm:text-xs font-semibold tracking-wide text-[#B7ECD0] truncate">
          {effectiveKicker}
        </p>

        <h1 className="text-[clamp(1.5rem,3.4vw,2.65rem)] font-bold tracking-[-0.025em] leading-[1.15] text-white">
          {effectiveTitle}
        </h1>

        <p
          className={`text-xs sm:text-[15px] text-[#E4F2EA] leading-relaxed line-clamp-2 sm:line-clamp-3 ${
            isCenteredHero && officerSliderPos !== 'right' ? 'max-w-2xl mx-auto' : 'max-w-xl'
          }`}
        >
          {effectiveDescription}
        </p>

        <div
          className={`flex flex-wrap items-center gap-2.5 pt-1 ${
            isCenteredHero ? 'justify-center' : ''
          }`}
        >
          <button
            type="button"
            onClick={onOpenLogin}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:px-5 rounded-xl glass-btn-primary text-xs sm:text-sm font-semibold cursor-pointer whitespace-nowrap"
          >
            <LogIn className="w-4 h-4" />
            <span>
              {ctaConfig.secondaryBtnText ||
                settings.navMenuLabels?.loginBtn ||
                'Login Pengurus'}
            </span>
          </button>

          <a
            href={currentSlide.ctaLink}
            onClick={(e) => handleSlideCtaClick(e, currentSlide.ctaLink)}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:px-5 rounded-xl bg-white/20 hover:bg-white/30 backdrop-blur-md border border-white/35 text-white text-xs sm:text-sm font-semibold transition-all whitespace-nowrap"
          >
            <span>{currentSlide.ctaText}</span>
            <ArrowRight className="w-4 h-4" />
          </a>
        </div>
      </div>
    </div>
  );

  const officerSliderBlock = showOfficerSlider ? (
    <div
      className="glass-dark rounded-3xl p-4 sm:p-5 space-y-3.5"
      onMouseEnter={() => setIsOfficerHovered(true)}
      onMouseLeave={() => setIsOfficerHovered(false)}
      onFocus={() => setIsOfficerHovered(true)}
      onBlur={() => setIsOfficerHovered(false)}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="glass-icon-dark w-8 h-8 rounded-xl shrink-0">
            <Users className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <h2 className="text-xs sm:text-sm font-bold text-white truncate">
              {officerSectionTitle}
            </h2>
            <p className="text-[11px] text-[#CFE7DA] truncate">
              {formattedPeriod} · Klik kartu untuk lihat profil
            </p>
          </div>
        </div>

        {totalOfficerSlides > 1 && (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                setOfficerSlideIdx(
                  (prev) => (prev - 1 + totalOfficerSlides) % totalOfficerSlides
                )
              }
              className="w-8 h-8 rounded-xl glass-icon-dark hover:scale-105 transition cursor-pointer"
              aria-label="Pengurus sebelumnya"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="hidden sm:flex items-center gap-1.5 px-2 py-1.5 rounded-xl bg-white/10 border border-white/20">
              {Array.from({ length: totalOfficerSlides }).map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setOfficerSlideIdx(idx)}
                  className={`h-1.5 rounded-full transition-all cursor-pointer ${
                    idx === officerSlideIdx
                      ? 'w-4 bg-white'
                      : 'w-1.5 bg-white/40 hover:bg-white/70'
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
              className="w-8 h-8 rounded-xl glass-icon-dark hover:scale-105 transition cursor-pointer"
              aria-label="Pengurus berikutnya"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      <div className={`grid ${officerGridColsClass} gap-3`}>
        {visibleOfficers.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSelectedProfile(item.profile)}
            className={`text-left ${officerCardPadClass} rounded-2xl bg-white/12 hover:bg-white/22 border border-white/25 hover:border-white/45 transition-all flex items-center cursor-pointer group`}
          >
            <div
              className={`${officerCardThumbClass} rounded-xl overflow-hidden border border-white/35 bg-white/15 shrink-0`}
            >
              <img
                src={item.photo}
                alt={item.name}
                referrerPolicy="no-referrer"
                onError={(e) =>
                  handleImageError(e, getOfficerFallbackAvatar(item.organization))
                }
                className="w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-300"
              />
            </div>
            <div className="min-w-0 flex-1 space-y-1">
              <p className="text-[11px] font-semibold text-[#B7ECD0] truncate">
                {item.organization} ·{' '}
                {item.period.replace(/masa khidmat/i, '').trim()}
              </p>
              <h3 className="text-sm font-bold text-white leading-snug line-clamp-2 group-hover:text-[#DCFCE7] transition-colors">
                {item.name}
              </h3>
              <p className="text-xs text-[#E4F2EA] line-clamp-1 font-medium">
                {item.position}
              </p>
              <p className="text-[11px] text-[#B7ECD0] pt-0.5 inline-flex items-center gap-1">
                <span>Lihat profil</span>
                <ChevronRight className="w-3 h-3" />
              </p>
            </div>
          </button>
        ))}
      </div>
    </div>
  ) : null;

  return (
    <section
      id="beranda"
      className="relative pt-16 overflow-hidden"
      onMouseEnter={() => setIsHeroHovered(true)}
      onMouseLeave={() => setIsHeroHovered(false)}
    >
      <div className={`relative w-full ${heroHeightClass} flex items-center bg-[#0D2B1E]`}>
        {/* Full-bleed Auto-sliding Background */}
        {heroSlides.map((slide, idx) => (
          <div
            key={slide.id}
            className={`absolute inset-0 transition-opacity duration-1000 ease-in-out ${
              idx === currentIdx ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            <img
              src={slide.imageUrl}
              alt={slide.title}
              referrerPolicy="no-referrer"
              onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.activity)}
              className={`w-full h-full object-cover object-center transition-transform duration-[5200ms] ease-out ${
                idx === currentIdx ? 'scale-105' : 'scale-100'
              }`}
            />
          </div>
        ))}

        {/* Calm Emerald Atmospheric Scrim */}
        <div className="absolute inset-0 bg-[#0B261B]/58" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#081C14]/88 via-[#0B261B]/35 to-[#0B261B]/45" />

        {/* Foreground Content */}
        <div className="relative z-10 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 flex flex-col justify-between gap-6">
          {officerSliderPos === 'right' && showOfficerSlider ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-center">
              <div className="lg:col-span-6">{heroTextBlock}</div>
              <div className="lg:col-span-6">{officerSliderBlock}</div>
            </div>
          ) : (
            <>
              {heroTextBlock}
              {officerSliderBlock}
            </>
          )}

          {/* Bottom Caption & Hero Prev/Next/Dots Controls (Synced with Hero Text & Background) */}
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 glass-dark rounded-2xl px-3.5 py-2 max-w-sm">
              <p className="text-[11px] sm:text-xs font-semibold text-white truncate">
                {currentSlide.title}
              </p>
              {currentSlide.caption && (
                <p className="text-[10px] sm:text-[11px] text-[#CFE7DA] truncate hidden sm:block">
                  {currentSlide.caption}
                </p>
              )}
            </div>

            {heroSlides.length > 1 && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    setCurrentIdx((prev) => (prev - 1 + heroSlides.length) % heroSlides.length)
                  }
                  className="w-9 h-9 rounded-xl glass-icon-dark hover:scale-105 transition cursor-pointer"
                  aria-label="Slide hero sebelumnya"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-white/15 backdrop-blur-md border border-white/25">
                  {heroSlides.map((s, i) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setCurrentIdx(i)}
                      className={`h-1.5 rounded-full transition-all cursor-pointer ${
                        i === currentIdx ? 'w-5 bg-white' : 'w-1.5 bg-white/45 hover:bg-white/75'
                      }`}
                      aria-label={`Slide hero ${i + 1}`}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setCurrentIdx((prev) => (prev + 1) % heroSlides.length)}
                  className="w-9 h-9 rounded-xl glass-icon-dark hover:scale-105 transition cursor-pointer"
                  aria-label="Slide hero berikutnya"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Centered Portal Profile Detail Modal */}
      <ProfileDetailModal
        profile={selectedProfile}
        onClose={() => setSelectedProfile(null)}
      />
    </section>
  );
};
