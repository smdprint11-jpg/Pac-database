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
  slugifyIdentifier,
} from '../../utils/rbac';
import { isArticleActivity } from '../../utils/activityMedia';
import { useSwipeGesture } from '../../hooks/useSwipeGesture';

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

    const selectedActivityIds = Array.isArray(layout.heroSelectedActivityIds)
      ? layout.heroSelectedActivityIds
      : [];

    if (selectedActivityIds.length > 0) {
      selectedActivityIds.forEach((actId) => {
        const act = activities.find(
          (a) => a.id === actId && a.publicationStatus !== 'DRAFT'
        );
        if (!act) return;
        const slideId = `act-${act.id}`;
        if (seenIds.has(slideId)) return;
        seenIds.add(slideId);
        const slug = slugifyIdentifier(act.title || act.id) || encodeURIComponent(act.id);
        const isArt = isArticleActivity(act);
        list.push({
          id: slideId,
          imageUrl: resolveImageUrl(
            act.coverImage || act.imageUrl,
            LOCAL_FALLBACK_IMAGES.activity
          ),
          title: act.title || 'Berita & Kegiatan Pelajar NU',
          description:
            act.summary ||
            act.description ||
            (act.content ? act.content.slice(0, 150) : '') ||
            `Dokumentasi resmi ${act.organizer || 'PAC IPNU IPPNU Dukun'}.`,
          ctaText: isArt ? 'Lihat Unduhan' : 'Baca Berita',
          ctaLink: `#kegiatan/${slug}`,
        });
      });
    }

    if (list.length === 0) {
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

    return list.slice(0, 10);
  }, [activities, layout.heroSelectedActivityIds, settings.activityGallery, slides]);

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

  const goToNextSlide = () => {
    setSceneIdx((prev) => (prev + 1) % HERO_LANDMARK_SCENES.length);
    if (heroSlides.length > 1) {
      setCurrentIdx((prev) => (prev + 1) % heroSlides.length);
    }
  };

  const goToPrevSlide = () => {
    setSceneIdx((prev) => (prev - 1 + HERO_LANDMARK_SCENES.length) % HERO_LANDMARK_SCENES.length);
    if (heroSlides.length > 1) {
      setCurrentIdx((prev) => (prev - 1 + heroSlides.length) % heroSlides.length);
    }
  };

  const heroSwipe = useSwipeGesture({
    onSwipeLeft: goToNextSlide,
    onSwipeRight: goToPrevSlide,
    enabled: HERO_LANDMARK_SCENES.length > 1 || heroSlides.length > 1,
    threshold: 38,
  });

  useEffect(() => {
    if (heroAutoPlayMs <= 0 || isHeroHovered || heroSwipe.isDragging || isPageHidden) return;
    const timer = window.setInterval(() => {
      setSceneIdx((prev) => (prev + 1) % HERO_LANDMARK_SCENES.length);
      if (heroSlides.length > 1) {
        setCurrentIdx((prev) => (prev + 1) % heroSlides.length);
      }
    }, heroAutoPlayMs);
    return () => window.clearInterval(timer);
  }, [heroAutoPlayMs, heroSlides.length, isHeroHovered, heroSwipe.isDragging, isPageHidden]);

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
    if (link.startsWith('#kegiatan/') || link.startsWith('#berita/')) {
      e.preventDefault();
      window.location.hash = link;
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

  const isCenteredHero = true;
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
      {/* Mobile layout: Full-bleed panorama with translucent mountain wave + partial text overlay & 1-row minimalist stats */}
      <div
        className="sm:hidden touch-pan-y select-none"
        {...heroSwipe.swipeHandlers}
      >
        {/* Full-width Panoramic Illustration Stage (no enclosing box) */}
        <div
          className="relative w-full aspect-[16/10] min-h-[235px] bg-[#0B2B1E] overflow-hidden"
          style={{
            transform: heroSwipe.dragOffset
              ? `translate3d(${heroSwipe.dragOffset * 0.25}px, 0, 0)`
              : undefined,
            transition: heroSwipe.isDragging
              ? 'none'
              : 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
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
          </motion.div>

          {/* Discreet compact prev/dots/next controls tucked at top-right so lower overlap stays unobstructed */}
          <div className="absolute top-2.5 right-2.5 z-20 flex items-center gap-1 opacity-60 hover:opacity-100 transition-opacity duration-200">
            <button
              type="button"
              onClick={() =>
                handleSelectScene(
                  (sceneIdx - 1 + HERO_LANDMARK_SCENES.length) % HERO_LANDMARK_SCENES.length
                )
              }
              className="w-5 h-5 rounded-full bg-black/15 hover:bg-black/30 border border-white/25 text-white/90 flex items-center justify-center cursor-pointer transition-colors"
              aria-label="Slide hero sebelumnya"
            >
              <ChevronLeft className="w-3 h-3" />
            </button>
            <div className="flex items-center gap-1 px-1.5 py-1 rounded-full bg-black/15 border border-white/25">
              {HERO_LANDMARK_SCENES.map((scene, i) => (
                <button
                  key={`mobile-dot-${scene.id}`}
                  type="button"
                  onClick={() => handleSelectScene(i)}
                  className={`h-1 rounded-full transition-all duration-300 cursor-pointer ${
                    i === sceneIdx ? 'w-3 bg-white/95' : 'w-1 bg-white/45 hover:bg-white/75'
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
              className="w-5 h-5 rounded-full bg-black/15 hover:bg-black/30 border border-white/25 text-white/90 flex items-center justify-center cursor-pointer transition-colors"
              aria-label="Slide hero berikutnya"
            >
              <ChevronRight className="w-3 h-3" />
            </button>
          </div>

          {/* Soft lower mist so partial overlapping headline reads cleanly against the image edge */}
          <div
            aria-hidden="true"
            className="absolute inset-x-0 bottom-0 h-[44%] bg-gradient-to-t from-[#E5F1EB] via-[#E5F1EB]/75 to-transparent pointer-events-none z-[5]"
          />

          {/* Layered Translucent Overlapping Mountain Wave Connector (edge-to-edge) */}
          <svg
            aria-hidden="true"
            viewBox="0 0 1440 220"
            preserveAspectRatio="none"
            className="absolute -bottom-px left-0 w-full h-20 pointer-events-none z-10"
          >
            <path
              d="M0,128 C160,62 320,76 490,126 C670,178 820,54 1030,68 C1210,80 1320,48 1440,118 L1440,220 L0,220 Z"
              fill="rgba(229, 241, 235, 0.38)"
            />
            <path
              d="M0,154 C140,104 285,152 440,118 C610,80 760,172 955,104 C1120,48 1295,124 1440,94 L1440,220 L0,220 Z"
              fill="rgba(229, 241, 235, 0.62)"
            />
            <path
              d="M0,156 C210,122 390,192 620,148 C830,108 1060,184 1265,134 C1355,112 1405,122 1440,136 L1440,220 L0,220 Z"
              fill="#E5F1EB"
            />
          </svg>
        </div>

        {/* Centered bold headline & description balanced over lower wave + compact pills & 1-row stats */}
        <div className="relative z-20 -mt-12 px-4 pt-1 pb-3 space-y-2.5 text-center">
          <motion.div
            key={`mobile-slide-${currentSlide.id}`}
            initial={prefersReduced ? false : { opacity: 0.01, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
            className="flex flex-col items-center justify-center text-center space-y-2 min-h-[108px]"
          >
            <h1 className="text-[1.35rem] font-black tracking-[-0.025em] leading-[1.15] text-[#0B5D3A] drop-shadow-[0_1px_2px_rgba(255,255,255,0.95)] text-center max-w-[330px] mx-auto">
              {effectiveTitle}
            </h1>

            <p className="text-[11.5px] font-medium text-[#176843] leading-snug line-clamp-2 max-w-[310px] mx-auto text-center">
              {effectiveDescription}
            </p>

            <div className="flex items-center justify-center gap-2 pt-1 w-full">
              <button
                type="button"
                onClick={onOpenLogin}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-1.5 rounded-full glass-btn-primary text-[11px] font-semibold cursor-pointer whitespace-nowrap shadow-sm"
              >
                <LogIn className="w-3 h-3" />
                <span>Login</span>
              </button>

              {secondaryLinkValid && (
                <a
                  href={currentSlide.ctaLink}
                  onClick={(e) => handleSlideCtaClick(e, currentSlide.ctaLink)}
                  className="inline-flex items-center justify-center gap-1 px-4 py-1.5 rounded-full glass-btn-secondary text-[11px] font-semibold whitespace-nowrap max-w-[165px]"
                >
                  <span className="truncate">{currentSlide.ctaText}</span>
                  <ArrowRight className="w-3 h-3 shrink-0" />
                </a>
              )}
            </div>
          </motion.div>

          <div className="grid grid-cols-4 gap-1.5 pt-0.5 pb-1">
            {heroStats.map((stat) => {
              const Icon = stat.icon;
              return (
                <div
                  key={`mobile-stat-${stat.label}`}
                  className="rounded-2xl px-1.5 py-1.5 flex flex-col items-center text-center bg-white/65 backdrop-blur-md border border-white/85 shadow-[0_4px_14px_-8px_rgba(12,54,36,0.16),inset_0_1px_0_rgba(255,255,255,0.9)] min-w-0"
                >
                  <span className="glass-icon w-5 h-5 rounded-full shrink-0">
                    <Icon className="w-2.5 h-2.5 text-[#0F6B43]" />
                  </span>
                  <div className="text-[10.5px] font-extrabold text-[#0B5D3A] tabular-nums truncate w-full leading-tight mt-1">
                    {stat.value}
                  </div>
                  <div className="text-[8.5px] text-[#1D6B47] truncate w-full leading-tight mt-0.5">
                    {stat.label}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Tablet & Desktop layout: Full-width edge-to-edge hero panorama + layered translucent bottom wave connector */}
      <div
        className={`hidden sm:flex relative w-full ${heroHeightClass} items-center bg-[#0B2B1E] overflow-hidden touch-pan-y`}
        {...heroSwipe.swipeHandlers}
      >
        {/* Main Hero Panorama: Full-width, Smooth Crossfade, Gentle Zoom, & Scroll Sink Parallax */}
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

        {/* Open Atmospheric Scrim (keeps borderless typography high-contrast without any enclosing box) */}
        <div
          className="absolute inset-0 pointer-events-none z-[3]"
          style={{
            background: isCenteredHero
              ? 'radial-gradient(circle at 50% 42%, rgba(6, 32, 21, 0.62) 0%, rgba(8, 38, 25, 0.36) 56%, rgba(6, 28, 19, 0.48) 100%)'
              : 'linear-gradient(100deg, rgba(6, 30, 19, 0.72) 0%, rgba(8, 38, 25, 0.48) 46%, rgba(7, 30, 20, 0.22) 100%), linear-gradient(180deg, rgba(8, 38, 25, 0.22) 0%, transparent 45%, rgba(6, 28, 19, 0.42) 100%)',
          }}
        />

        {/* Foreground Content — Open Borderless Typography + Action Buttons */}
        <div className="relative z-10 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-10 pb-28 sm:pt-14 sm:pb-32 flex flex-col justify-between gap-7">
          <div
            className={`grid grid-cols-1 ${
              isCenteredHero
                ? 'max-w-3xl mx-auto text-center'
                : 'lg:grid-cols-12 items-center gap-6 lg:gap-10'
            }`}
          >
            {/* Borderless Hero Text Block (no box/card wrapper) */}
            <div className={isCenteredHero ? 'w-full' : 'lg:col-span-7'}>
              <motion.div
                key={currentSlide.id}
                initial={prefersReduced ? false : { opacity: 0.01, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                className="space-y-4 text-center"
              >
                <h1 className="text-[clamp(1.9rem,4vw,3.15rem)] font-extrabold tracking-[-0.025em] leading-[1.1] text-white hero-text-shadow text-center">
                  {effectiveTitle}
                </h1>

                <p
                  className="text-sm sm:text-[16px] text-[#ECF8F1] leading-relaxed line-clamp-3 hero-text-shadow max-w-2xl mx-auto text-center"
                >
                  {effectiveDescription}
                </p>

                <div
                  className="flex flex-wrap items-center gap-3 pt-2 justify-center"
                >
                  <button
                    type="button"
                    onClick={onOpenLogin}
                    className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full glass-btn-primary text-xs sm:text-sm font-semibold cursor-pointer whitespace-nowrap shadow-[0_10px_26px_-8px_rgba(6,28,19,0.7)]"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>Login</span>
                  </button>

                  {secondaryLinkValid && (
                    <a
                      href={currentSlide.ctaLink}
                      onClick={(e) => handleSlideCtaClick(e, currentSlide.ctaLink)}
                      className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-full bg-white/18 hover:bg-white/28 backdrop-blur-sm border border-white/40 hover:border-white/75 text-white text-xs sm:text-sm font-semibold transition-colors duration-200 whitespace-nowrap shadow-[0_8px_22px_-8px_rgba(6,28,19,0.55)]"
                    >
                      <span>{currentSlide.ctaText}</span>
                      <ArrowRight className="w-4 h-4" />
                    </a>
                  )}
                </div>
              </motion.div>
            </div>

            {/* Right-side Balanced Translucent Glass Pill Stats */}
            {!isCenteredHero && (
              <div className="lg:col-span-5 grid grid-cols-2 gap-3">
                {heroStats.map((stat) => {
                  const Icon = stat.icon;
                  return (
                    <div
                      key={stat.label}
                      className="rounded-full px-4 py-2.5 flex items-center gap-3 bg-[#0B4A2E]/32 hover:bg-[#0E5D3A]/44 backdrop-blur-md border border-white/28 shadow-[0_8px_24px_-12px_rgba(4,24,15,0.45),inset_0_1px_0_rgba(255,255,255,0.28)] transition-all duration-300"
                    >
                      <span className="w-9 h-9 rounded-full bg-white/15 border border-white/30 flex items-center justify-center shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]">
                        <Icon className="w-4 h-4 text-emerald-100" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[11px] text-[#DCF2E6]/90 truncate leading-tight">
                          {stat.label}
                        </div>
                        <div className="text-sm sm:text-base font-bold text-white tabular-nums truncate leading-tight mt-0.5 hero-text-shadow">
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
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-4xl mx-auto w-full">
              {heroStats.map((stat) => {
                const Icon = stat.icon;
                return (
                  <div
                    key={stat.label}
                    className="rounded-full px-3.5 py-2.5 flex items-center gap-2.5 bg-[#0B4A2E]/32 hover:bg-[#0E5D3A]/44 backdrop-blur-md border border-white/28 shadow-[0_8px_24px_-12px_rgba(4,24,15,0.45),inset_0_1px_0_rgba(255,255,255,0.28)] transition-all duration-300"
                  >
                    <span className="w-8 h-8 rounded-full bg-white/15 border border-white/30 flex items-center justify-center shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.35)]">
                      <Icon className="w-3.5 h-3.5 text-emerald-100" />
                    </span>
                    <div className="text-left min-w-0">
                      <div className="text-[10px] text-[#DCF2E6]/90 truncate leading-tight">
                        {stat.label}
                      </div>
                      <div className="text-xs sm:text-sm font-bold text-white tabular-nums truncate leading-tight mt-0.5 hero-text-shadow">
                        {stat.value}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Discreet Compact Slideshow Controls above the mountain wave connector */}
          <div className="flex items-center justify-end gap-1.5 opacity-60 hover:opacity-100 transition-opacity duration-200">
            <button
              type="button"
              onClick={() => {
                handleSelectScene(
                  (sceneIdx - 1 + HERO_LANDMARK_SCENES.length) % HERO_LANDMARK_SCENES.length
                );
              }}
              className="w-6 h-6 rounded-full bg-black/15 hover:bg-black/30 border border-white/20 text-white/85 hover:text-white flex items-center justify-center transition cursor-pointer"
              aria-label="Slide hero sebelumnya"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <div className="flex items-center gap-1 px-2 py-1.5 rounded-full bg-black/15 border border-white/20">
              {HERO_LANDMARK_SCENES.map((scene, i) => (
                <button
                  key={scene.id}
                  type="button"
                  onClick={() => handleSelectScene(i)}
                  className={`h-1 rounded-full transition-all duration-300 cursor-pointer ${
                    i === sceneIdx ? 'w-4 bg-white/90' : 'w-1 bg-white/45 hover:bg-white/80'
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
              className="w-6 h-6 rounded-full bg-black/15 hover:bg-black/30 border border-white/20 text-white/85 hover:text-white flex items-center justify-center transition cursor-pointer"
              aria-label="Slide hero berikutnya"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Full-Width Layered Translucent Overlapping Mountain Wave Connector (matches reference) */}
        <svg
          aria-hidden="true"
          viewBox="0 0 1440 240"
          preserveAspectRatio="none"
          className="absolute -bottom-px left-0 w-full h-24 sm:h-28 lg:h-36 pointer-events-none z-10"
        >
          {/* Back translucent undulating crest */}
          <path
            d="M0,136 C165,64 335,84 510,138 C680,190 835,48 1045,70 C1225,88 1330,44 1440,124 L1440,240 L0,240 Z"
            fill="rgba(229, 241, 235, 0.38)"
          />
          {/* Mid overlapping translucent crest */}
          <path
            d="M0,166 C145,108 295,164 455,126 C625,86 775,184 965,112 C1135,50 1300,136 1440,102 L1440,240 L0,240 Z"
            fill="rgba(229, 241, 235, 0.62)"
          />
          {/* Foreground wave merging seamlessly into page canvas (#E5F1EB) */}
          <path
            d="M0,168 C215,128 395,204 625,156 C840,112 1065,196 1270,142 C1360,118 1408,130 1440,144 L1440,240 L0,240 Z"
            fill="#E5F1EB"
          />
        </svg>
      </div>
    </section>
  );
};
