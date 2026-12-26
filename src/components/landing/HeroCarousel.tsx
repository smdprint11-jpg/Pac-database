import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, useReducedMotion, useScroll, useTransform } from 'motion/react';
import { useApp } from '../../context/AppContext';
import {
  ArrowRight,
  LogIn,
  ChevronLeft,
  ChevronRight,
  Building2,
  Users,
  FileCheck2,
  Calendar,
} from 'lucide-react';
import {
  handleImageError,
  LOCAL_FALLBACK_IMAGES,
  resolveImageUrl,
} from '../../utils/rbac';

interface HeroCarouselProps {
  onOpenLogin: () => void;
}

interface SyncedHeroSlide {
  id: string;
  imageUrl: string;
  title: string;
  description: string;
  ctaText: string;
  ctaLink: string;
}

const HERO_PANORAMA_IMAGE =
  '/assets/aistudio/Gemini_Generated_Image_1k84w31k84w31k84x_a52990a2.jpg';

const HERO_LANDMARK_SCENES = [
  {
    id: 'tugu-dukun',
    label: 'Sambutan Wil-Kec Dukun',
    objectPosition: '14% 56%',
    scale: 1.12,
    activeScale: 1.18,
  },
  {
    id: 'mwc-nu-dukun',
    label: 'Profil MWC NU Dukun',
    objectPosition: '46% 58%',
    scale: 1.12,
    activeScale: 1.18,
  },
  {
    id: 'pusat-layanan',
    label: 'Pusat Layanan & Kegiatan',
    objectPosition: '82% 52%',
    scale: 1.12,
    activeScale: 1.18,
  },
] as const;

export const HeroCarousel: React.FC<HeroCarouselProps> = ({ onOpenLogin }) => {
  const { slides, activities, settings, units, officers } = useApp();
  const [currentIdx, setCurrentIdx] = useState(0);
  const [sceneIdx, setSceneIdx] = useState(0);
  const [isHeroHovered, setIsHeroHovered] = useState(false);
  const [isPageHidden, setIsPageHidden] = useState(
    () => typeof document !== 'undefined' && document.hidden
  );
  const prefersReduced = useReducedMotion();
  const heroSectionRef = useRef<HTMLElement | null>(null);
  const { scrollYProgress: heroScrollProgress } = useScroll({
    target: heroSectionRef,
    offset: ['start start', 'end start'],
  });
  const heroBgSinkY = useTransform(heroScrollProgress, [0, 1], ['0%', '30%']);
  const heroBgSinkScale = useTransform(heroScrollProgress, [0, 1], [1, 1.09]);
  const heroBgSinkOpacity = useTransform(heroScrollProgress, [0, 0.8, 1], [1, 0.56, 0.25]);
  const heroCloudSinkY = useTransform(heroScrollProgress, [0, 1], ['0%', '22%']);

  const layout = settings.landingLayout || {};

  // Live summary numbers in the right-side hero cluster
  const heroStats = useMemo(() => {
    const rantingCount = units.filter((u) => u.type === 'RANTING').length;
    const komisariatCount = units.filter((u) => u.type === 'KOMISARIAT').length;
    const pacOfficerCount = officers.filter((o) => !o.unitId).length;
    const activeSpCount = units.filter(
      (u) => u.spIpnuStatus === 'AKTIF' || u.spIppnuStatus === 'AKTIF'
    ).length;
    const publishedActs = activities.filter((a) => a.publicationStatus !== 'DRAFT').length;
    return [
      { label: 'Ranting & PK', value: `${rantingCount + komisariatCount} Unit`, icon: Building2 },
      { label: 'Pengurus PAC', value: `${pacOfficerCount} Kader`, icon: Users },
      { label: 'SP Aktif', value: `${activeSpCount} Pangkalan`, icon: FileCheck2 },
      { label: 'Berita & Agenda', value: `${publishedActs} Liputan`, icon: Calendar },
    ];
  }, [activities, officers, units]);

  // Synced Hero Slideshow: background photo + headline, description, CTA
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
          : galleryPool[idx] || s.imageUrl || LOCAL_FALLBACK_IMAGES.activity;

      const rawCtaText = (s.buttonText || '').trim();
      const isLoginCta =
        s.buttonLink === '#login' || /login|masuk pengurus/i.test(rawCtaText);

      list.push({
        id,
        imageUrl: resolveImageUrl(rawImg, LOCAL_FALLBACK_IMAGES.activity),
        title: s.title || 'Pangkalan Data Pelajar NU Dukun',
        description:
          s.description ||
          'Data anggota, pengurus, arsip SP, dan dokumentasi kegiatan dalam satu portal terpadu.',
        ctaText: isLoginCta ? 'Jelajahi Direktori' : rawCtaText || 'Jelajahi Direktori',
        ctaLink: isLoginCta ? '#ranting-pk' : s.buttonLink || '#ranting-pk',
      });
    });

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
          title: item.title,
          description: `Dokumentasi resmi kegiatan ${item.unitName || 'PAC IPNU IPPNU Dukun'}${
            item.date ? ` pada ${item.date}` : ''
          }.`,
          ctaText: 'Lihat Galeri',
          ctaLink: '#galeri',
        });
      });
    }

    if (list.length === 0) {
      list.push({
        id: 'fallback-hero',
        imageUrl: LOCAL_FALLBACK_IMAGES.activity,
        title: 'Pangkalan Data Pelajar NU Dukun',
        description:
          'Data anggota, pengurus, arsip SP, dan dokumentasi kegiatan dalam satu portal terpadu.',
        ctaText: 'Jelajahi Direktori',
        ctaLink: '#ranting-pk',
      });
    }

    return list.slice(0, 7);
  }, [activities, settings.activityGallery, slides]);

  useEffect(() => {
    const handleVisibility = () => {
      setIsPageHidden(document.hidden);
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  // Reliable auto-play slideshow (default 6000ms, paused on hover or background tab)
  const heroAutoPlayMs =
    typeof layout.heroAutoPlayMs === 'number' && Number.isFinite(layout.heroAutoPlayMs)
      ? layout.heroAutoPlayMs
      : 6000;

  useEffect(() => {
    if (heroAutoPlayMs <= 0 || isHeroHovered || isPageHidden) return;
    const timer = window.setInterval(() => {
      setSceneIdx((prev) => (prev + 1) % HERO_LANDMARK_SCENES.length);
      if (heroSlides.length > 1) {
        setCurrentIdx((prev) => (prev + 1) % heroSlides.length);
      }
    }, heroAutoPlayMs);
    return () => window.clearInterval(timer);
  }, [heroAutoPlayMs, heroSlides.length, isHeroHovered, isPageHidden]);

  useEffect(() => {
    if (currentIdx >= heroSlides.length) setCurrentIdx(0);
  }, [currentIdx, heroSlides.length]);

  const currentSlide = heroSlides[currentIdx] || heroSlides[0];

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
      ? 'min-h-[430px] sm:min-h-[480px] lg:min-h-[540px]'
      : layout.heroHeight === 'tall'
      ? 'min-h-[560px] sm:min-h-[640px] lg:min-h-[700px]'
      : 'min-h-[490px] sm:min-h-[550px] lg:min-h-[620px]';

  const isCenteredHero = layout.heroTextAlign === 'center';
  const effectiveTitle = layout.heroTitleOverride?.trim() || currentSlide.title;
  const effectiveDescription = layout.heroDescriptionOverride?.trim() || currentSlide.description;

  const secondaryLinkValid =
    currentSlide.ctaLink &&
    currentSlide.ctaLink !== '#login' &&
    !/login|masuk pengurus/i.test(currentSlide.ctaText || '');

  const handleSelectScene = (index: number) => {
    setSceneIdx(index);
    if (heroSlides.length > 1) {
      setCurrentIdx(index % heroSlides.length);
    }
  };

  return (
    <section
      id="beranda"
      ref={heroSectionRef}
      className="relative pt-[68px] sm:pt-[80px] overflow-hidden"
      onMouseEnter={() => setIsHeroHovered(true)}
      onMouseLeave={() => setIsHeroHovered(false)}
      onPointerLeave={() => setIsHeroHovered(false)}
      onTouchEnd={() => setIsHeroHovered(false)}
    >
      {/* Mobile-only layout: Full unobstructed panorama + minimalist compact info */}
      <div className="sm:hidden relative w-full bg-[#0B2B1E]">
        {/* Full panoramic illustration stage */}
        <div className="relative w-full aspect-[2912/1440] bg-[#0B2B1E] overflow-hidden">
          <motion.div
            style={
              prefersReduced
                ? undefined
                : { y: heroBgSinkY, scale: heroBgSinkScale, opacity: heroBgSinkOpacity }
            }
            className="absolute inset-0 will-change-transform"
          >
            {HERO_LANDMARK_SCENES.map((scene, idx) => {
              const isActive = idx === sceneIdx;
              const mobileBaseScale = scene.scale;
              const mobileActiveScale = scene.activeScale;
              const scaleVal = prefersReduced
                ? mobileBaseScale
                : isActive
                ? mobileActiveScale
                : mobileBaseScale;
              return (
                <div
                  key={`mobile-${scene.id}`}
                  aria-hidden={!isActive}
                  className={`absolute inset-0 transition-opacity duration-[1100ms] ease-out ${
                    isActive ? 'opacity-100' : 'opacity-0 pointer-events-none'
                  }`}
                >
                  <img
                    src={HERO_PANORAMA_IMAGE}
                    alt={scene.label}
                    loading={idx === 0 ? 'eager' : 'lazy'}
                    decoding="async"
                    fetchPriority={idx === 0 ? 'high' : 'low'}
                    onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.activity)}
                    className="w-full h-full object-cover transition-transform duration-[4800ms] ease-out will-change-transform"
                    style={{
                      objectPosition: scene.objectPosition,
                      transformOrigin: scene.objectPosition,
                      transform: `scale(${scaleVal})`,
                    }}
                  />
                </div>
              );
            })}
          </motion.div>

          {/* Subtle drifting clouds for mobile sky band */}
          <motion.div
            aria-hidden="true"
            style={prefersReduced ? undefined : { y: heroCloudSinkY }}
            className="absolute inset-x-0 top-0 h-[38%] overflow-hidden pointer-events-none z-[2] will-change-transform"
          >
            <svg
              viewBox="0 0 220 72"
              className="hero-cloud absolute top-[8%] left-0 w-20 opacity-75"
              style={{ animationDuration: '42s', animationDelay: '-6s' }}
            >
              <path
                d="M24 58h164c12 0 22-8 22-18s-9-18-21-18c-3-10-13-16-24-16-6 0-12 2-17 5C142 6 130 2 116 2 96 2 80 15 76 32c-2-1-5-1-8-1-13 0-24 9-26 20-10 1-18 4-18 7z"
                fill="#FFFFFF"
              />
              <path
                d="M24 58h164c11 0 20-6 22-14H4c3 8 11 14 20 14z"
                fill="#E6F3F8"
                opacity="0.7"
              />
            </svg>
            <svg
              viewBox="0 0 180 58"
              className="hero-cloud absolute top-[30%] left-0 w-16 opacity-60"
              style={{ animationDuration: '58s', animationDelay: '-26s' }}
            >
              <path
                d="M18 48h138c10 0 18-6 18-14s-8-14-18-14c-3-8-11-13-20-13-5 0-10 2-14 4-6-6-15-9-25-9-16 0-29 10-32 23-2 0-4-1-6-1-10 0-19 7-21 15-10 0-20 4-20 9z"
                fill="#FFFFFF"
              />
            </svg>
            <svg
              viewBox="0 0 150 48"
              className="hero-cloud absolute top-[14%] left-0 w-14 opacity-50"
              style={{ animationDuration: '70s', animationDelay: '-48s' }}
            >
              <path
                d="M14 40h118c8 0 14-5 14-12s-6-12-14-12c-3-7-10-11-18-11-4 0-8 1-12 4-5-5-13-8-21-8-13 0-24 8-27 19-2 0-3-1-5-1-9 0-16 6-18 13-9 0-17 4-17 8z"
                fill="#FFFFFF"
              />
            </svg>
          </motion.div>

          {/* Gentle bottom edge blend into emerald panel */}
          <div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-[#0E3F2C]/85 via-[#0E3F2C]/25 to-transparent pointer-events-none z-[3]"
          />

          {/* Minimal centered prev/dots/next controls */}
          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 z-10 flex items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                handleSelectScene(
                  (sceneIdx - 1 + HERO_LANDMARK_SCENES.length) % HERO_LANDMARK_SCENES.length
                )
              }
              className="w-7 h-7 rounded-full bg-[#0A3122]/55 border border-white/25 text-white flex items-center justify-center cursor-pointer"
              aria-label="Slide hero sebelumnya"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-[#0A3122]/45 border border-white/25">
              {HERO_LANDMARK_SCENES.map((scene, i) => (
                <button
                  key={`mobile-dot-${scene.id}`}
                  type="button"
                  onClick={() => handleSelectScene(i)}
                  className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                    i === sceneIdx ? 'w-5 bg-white' : 'w-1.5 bg-white/50 hover:bg-white/80'
                  }`}
                  aria-label={scene.label}
                  title={scene.label}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={() =>
                handleSelectScene((sceneIdx + 1) % HERO_LANDMARK_SCENES.length)
              }
              className="w-7 h-7 rounded-full bg-[#0A3122]/55 border border-white/25 text-white flex items-center justify-center cursor-pointer"
              aria-label="Slide hero berikutnya"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Minimalist compact content band directly below panorama */}
        <div className="relative bg-gradient-to-b from-[#0E3F2C] via-[#0C3324] to-[#0B2B1E] px-4 pt-3.5 pb-14">
          <div
            className={`glass-dark rounded-2xl p-4 space-y-2.5 ${
              isCenteredHero ? 'text-center' : ''
            }`}
          >
            <motion.div
              key={`mobile-slide-${currentSlide.id}`}
              initial={prefersReduced ? false : { opacity: 0.01, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
              className="space-y-2"
            >
              <h1 className="text-[1.125rem] font-bold tracking-[-0.02em] leading-snug text-white">
                {effectiveTitle}
              </h1>

              <p className="text-xs text-[#E4F2EA] leading-relaxed line-clamp-2">
                {effectiveDescription}
              </p>

              <div
                className={`flex items-center gap-2 pt-0.5 ${
                  isCenteredHero ? 'justify-center' : ''
                }`}
              >
                <button
                  type="button"
                  onClick={onOpenLogin}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl glass-btn-primary text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  <LogIn className="w-3.5 h-3.5" />
                  <span>Login</span>
                </button>

                {secondaryLinkValid && (
                  <a
                    href={currentSlide.ctaLink}
                    onClick={(e) => handleSlideCtaClick(e, currentSlide.ctaLink)}
                    className="flex-1 inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl bg-white/15 hover:bg-emerald-400/25 border border-white/30 text-white text-xs font-semibold transition-colors duration-200 whitespace-nowrap"
                  >
                    <span className="truncate">{currentSlide.ctaText}</span>
                    <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                  </a>
                )}
              </div>
            </motion.div>
          </div>

          <div className="grid grid-cols-2 gap-2 mt-2.5">
            {heroStats.map((stat) => {
              const Icon = stat.icon;
              return (
                <div
                  key={`mobile-stat-${stat.label}`}
                  className="glass-dark rounded-xl px-2.5 py-2 flex items-center gap-2"
                >
                  <span className="glass-icon-dark w-7 h-7 rounded-lg shrink-0">
                    <Icon className="w-3.5 h-3.5 text-emerald-200" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-[10px] text-[#CFE7DA] truncate leading-tight">
                      {stat.label}
                    </div>
                    <div className="text-xs font-bold text-white tabular-nums truncate leading-tight mt-0.5">
                      {stat.value}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Subtle Curved Bottom Wave matching desktop transition */}
          <svg
            aria-hidden="true"
            viewBox="0 0 1440 56"
            preserveAspectRatio="none"
            className="absolute bottom-0 left-0 w-full h-8 pointer-events-none z-10"
          >
            <path
              d="M0,24 C320,64 1120,0 1440,32 L1440,56 L0,56 Z"
              fill="rgba(229, 241, 235, 0.96)"
            />
          </svg>
        </div>
      </div>

      {/* Tablet & Desktop layout (unchanged) */}
      <div className={`hidden sm:flex relative w-full ${heroHeightClass} items-center bg-[#0B2B1E] overflow-hidden`}>
        {/* Main Hero Panorama: Smooth Crossfade, Gentle Zoom, & Scroll Sink Parallax */}
        <motion.div
          style={
            prefersReduced
              ? undefined
              : { y: heroBgSinkY, scale: heroBgSinkScale, opacity: heroBgSinkOpacity }
          }
          className="absolute inset-0 overflow-hidden will-change-transform"
        >
          {HERO_LANDMARK_SCENES.map((scene, idx) => {
            const isActive = idx === sceneIdx;
            const scaleVal = prefersReduced
              ? scene.scale
              : isActive
              ? scene.activeScale
              : scene.scale;
            return (
              <div
                key={scene.id}
                aria-hidden={!isActive}
                className={`absolute inset-0 transition-opacity duration-[1100ms] ease-out ${
                  isActive ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`}
              >
                <img
                  src={HERO_PANORAMA_IMAGE}
                  alt={scene.label}
                  loading={idx === 0 ? 'eager' : 'lazy'}
                  decoding="async"
                  fetchPriority={idx === 0 ? 'high' : 'low'}
                  onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.activity)}
                  className="w-full h-full object-cover transition-transform duration-[4800ms] ease-out will-change-transform"
                  style={{
                    objectPosition: scene.objectPosition,
                    transformOrigin: scene.objectPosition,
                    transform: `scale(${scaleVal})`,
                  }}
                />
              </div>
            );
          })}
        </motion.div>

        {/* Soft Drifting Illustrated Clouds in the Upper Sky Band */}
        <motion.div
          aria-hidden="true"
          style={prefersReduced ? undefined : { y: heroCloudSinkY }}
          className="absolute inset-x-0 top-0 h-[42%] overflow-hidden pointer-events-none z-[2] will-change-transform"
        >
          <svg
            viewBox="0 0 220 72"
            className="hero-cloud absolute top-[6%] left-0 w-36 sm:w-48 opacity-75"
            style={{ animationDuration: '42s', animationDelay: '-6s' }}
          >
            <path
              d="M24 58h164c12 0 22-8 22-18s-9-18-21-18c-3-10-13-16-24-16-6 0-12 2-17 5C142 6 130 2 116 2 96 2 80 15 76 32c-2-1-5-1-8-1-13 0-24 9-26 20-10 1-18 4-18 7z"
              fill="#FFFFFF"
            />
            <path
              d="M24 58h164c11 0 20-6 22-14H4c3 8 11 14 20 14z"
              fill="#E6F3F8"
              opacity="0.7"
            />
          </svg>

          <svg
            viewBox="0 0 180 58"
            className="hero-cloud absolute top-[24%] left-0 w-28 sm:w-40 opacity-60"
            style={{ animationDuration: '58s', animationDelay: '-26s' }}
          >
            <path
              d="M18 48h138c10 0 18-6 18-14s-8-14-18-14c-3-8-11-13-20-13-5 0-10 2-14 4-6-6-15-9-25-9-16 0-29 10-32 23-2 0-4-1-6-1-10 0-19 7-21 15-10 0-20 4-20 9z"
              fill="#FFFFFF"
            />
          </svg>

          <svg
            viewBox="0 0 150 48"
            className="hero-cloud absolute top-[12%] left-0 w-24 sm:w-32 opacity-50"
            style={{ animationDuration: '70s', animationDelay: '-48s' }}
          >
            <path
              d="M14 40h118c8 0 14-5 14-12s-6-12-14-12c-3-7-10-11-18-11-4 0-8 1-12 4-5-5-13-8-21-8-13 0-24 8-27 19-2 0-3-1-5-1-9 0-16 6-18 13-9 0-17 4-17 8z"
              fill="#FFFFFF"
            />
          </svg>
        </motion.div>

        {/* Light NU-Emerald Atmospheric Scrim (keeps illustration bright & crisp while harmonizing with green theme) */}
        <div
          className="absolute inset-0 pointer-events-none z-[3]"
          style={{
            background:
              'radial-gradient(circle at 18% 30%, rgba(15, 107, 67, 0.24), transparent 48%), radial-gradient(circle at 86% 24%, rgba(16, 185, 129, 0.16), transparent 44%), linear-gradient(180deg, rgba(10, 44, 30, 0.22) 0%, rgba(10, 44, 30, 0.16) 54%, rgba(7, 30, 20, 0.56) 100%)',
          }}
        />

        {/* Foreground Content (extra bottom padding leaves breathing room for overlapping QuickStats bar) */}
        <div className="relative z-10 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-20 sm:pt-14 sm:pb-24 flex flex-col justify-between gap-7">
          <div
            className={`grid grid-cols-1 ${
              isCenteredHero
                ? 'max-w-3xl mx-auto text-center'
                : 'lg:grid-cols-12 items-center gap-6 lg:gap-8'
            }`}
          >
            {/* Primary Hero Glass Card — cleaned (no small dot pill inside) */}
            <div
              className={`${
                isCenteredHero ? 'w-full' : 'lg:col-span-7'
              } glass-dark rounded-3xl p-6 sm:p-8 lg:p-9`}
            >
              <motion.div
                key={currentSlide.id}
                initial={prefersReduced ? false : { opacity: 0.01, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                className="space-y-4"
              >
                <h1 className="text-[clamp(1.75rem,3.8vw,3rem)] font-bold tracking-[-0.025em] leading-[1.12] text-white">
                  {effectiveTitle}
                </h1>

                <p
                  className={`text-sm sm:text-[15.5px] text-[#E4F2EA] leading-relaxed line-clamp-3 ${
                    isCenteredHero ? 'max-w-2xl mx-auto' : 'max-w-xl'
                  }`}
                >
                  {effectiveDescription}
                </p>

                <div
                  className={`flex flex-wrap items-center gap-2.5 pt-1.5 ${
                    isCenteredHero ? 'justify-center' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={onOpenLogin}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl glass-btn-primary text-xs sm:text-sm font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>Login</span>
                  </button>

                  {secondaryLinkValid && (
                    <a
                      href={currentSlide.ctaLink}
                      onClick={(e) => handleSlideCtaClick(e, currentSlide.ctaLink)}
                      className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:px-5 rounded-xl bg-white/15 hover:bg-emerald-400/25 border border-white/30 hover:border-emerald-200/60 text-white text-xs sm:text-sm font-semibold transition-colors duration-200 whitespace-nowrap"
                    >
                      <span>{currentSlide.ctaText}</span>
                      <ArrowRight className="w-4 h-4" />
                    </a>
                  )}
                </div>
              </motion.div>
            </div>

            {/* Right-side Balanced Live Stat Glass Grid */}
            {!isCenteredHero && (
              <div className="lg:col-span-5 grid grid-cols-2 gap-3">
                {heroStats.map((stat) => {
                  const Icon = stat.icon;
                  return (
                    <div
                      key={stat.label}
                      className="glass-dark rounded-2xl p-4 flex items-center gap-3 hover:bg-white/15 transition-all duration-300"
                    >
                      <span className="glass-icon-dark w-10 h-10 rounded-xl shrink-0">
                        <Icon className="w-4 h-4 text-emerald-200" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[11px] text-[#CFE7DA] truncate">{stat.label}</div>
                        <div className="text-sm sm:text-base font-bold text-white tabular-nums truncate">
                          {stat.value}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {isCenteredHero && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 max-w-4xl mx-auto w-full">
              {heroStats.map((stat) => {
                const Icon = stat.icon;
                return (
                  <div
                    key={stat.label}
                    className="glass-dark rounded-2xl p-3 flex items-center justify-center gap-2.5"
                  >
                    <span className="glass-icon-dark w-8 h-8 rounded-lg shrink-0">
                      <Icon className="w-3.5 h-3.5 text-emerald-200" />
                    </span>
                    <div className="text-left min-w-0">
                      <div className="text-[10px] text-[#CFE7DA] truncate">{stat.label}</div>
                      <div className="text-xs sm:text-sm font-bold text-white tabular-nums truncate">
                        {stat.value}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Clean Right-Aligned Slideshow Controls (synced with landmark scenes) */}
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                handleSelectScene(
                  (sceneIdx - 1 + HERO_LANDMARK_SCENES.length) % HERO_LANDMARK_SCENES.length
                );
              }}
              className="w-9 h-9 rounded-xl glass-icon-dark hover:scale-105 transition cursor-pointer"
              aria-label="Slide hero sebelumnya"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#0A3122]/45 border border-white/30">
              {HERO_LANDMARK_SCENES.map((scene, i) => (
                <button
                  key={scene.id}
                  type="button"
                  onClick={() => handleSelectScene(i)}
                  className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                    i === sceneIdx ? 'w-6 bg-white' : 'w-1.5 bg-white/50 hover:bg-white/80'
                  }`}
                  aria-label={scene.label}
                  title={scene.label}
                />
              ))}
            </div>
            <button
              type="button"
              onClick={() => {
                handleSelectScene((sceneIdx + 1) % HERO_LANDMARK_SCENES.length);
              }}
              className="w-9 h-9 rounded-xl glass-icon-dark hover:scale-105 transition cursor-pointer"
              aria-label="Slide hero berikutnya"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Subtle Curved Bottom Wave matching reference 5 layout transition */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1440 56"
          preserveAspectRatio="none"
          className="absolute bottom-0 left-0 w-full h-9 sm:h-12 pointer-events-none z-10"
        >
          <path
            d="M0,24 C320,64 1120,0 1440,32 L1440,56 L0,56 Z"
            fill="rgba(229, 241, 235, 0.96)"
          />
        </svg>
      </div>
    </section>
  );
};
