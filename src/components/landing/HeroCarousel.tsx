import React, { useState, useEffect, useMemo } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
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

export const HeroCarousel: React.FC<HeroCarouselProps> = ({ onOpenLogin }) => {
  const { slides, activities, settings, units, officers } = useApp();
  const [currentIdx, setCurrentIdx] = useState(0);
  const [isHeroHovered, setIsHeroHovered] = useState(false);
  const prefersReduced = useReducedMotion();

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

  // Reliable auto-play slideshow (default 5000ms)
  const heroAutoPlayMs =
    typeof layout.heroAutoPlayMs === 'number' && Number.isFinite(layout.heroAutoPlayMs)
      ? layout.heroAutoPlayMs
      : 5000;

  useEffect(() => {
    if (heroAutoPlayMs <= 0 || heroSlides.length <= 1 || isHeroHovered) return;
    const timer = window.setInterval(() => {
      setCurrentIdx((prev) => (prev + 1) % heroSlides.length);
    }, heroAutoPlayMs);
    return () => window.clearInterval(timer);
  }, [heroAutoPlayMs, heroSlides.length, isHeroHovered]);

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

  return (
    <section
      id="beranda"
      className="relative pt-16 overflow-hidden"
      onMouseEnter={() => setIsHeroHovered(true)}
      onMouseLeave={() => setIsHeroHovered(false)}
      onPointerLeave={() => setIsHeroHovered(false)}
      onTouchEnd={() => setIsHeroHovered(false)}
    >
      <div className={`relative w-full ${heroHeightClass} flex items-center bg-[#0B2B1E]`}>
        {/* Smooth Automatic Full-bleed Background Slideshow */}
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
              loading={idx === 0 ? 'eager' : 'lazy'}
              decoding="async"
              referrerPolicy="no-referrer"
              onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.activity)}
              className={`w-full h-full object-cover object-center transition-transform duration-[5600ms] ease-out ${
                idx === currentIdx && !prefersReduced ? 'scale-105' : 'scale-100'
              }`}
            />
          </div>
        ))}

        {/* Calm NU-Emerald Liquid Aurora Scrim */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              'radial-gradient(circle at 18% 22%, rgba(45, 198, 133, 0.34), transparent 46%), radial-gradient(circle at 84% 16%, rgba(16, 185, 129, 0.24), transparent 44%), radial-gradient(circle at 72% 88%, rgba(15, 107, 67, 0.38), transparent 48%), linear-gradient(180deg, rgba(10, 38, 26, 0.62) 0%, rgba(10, 38, 26, 0.56) 52%, rgba(7, 26, 18, 0.88) 100%)',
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
              <AnimatePresence mode="wait">
                <motion.div
                  key={currentSlide.id}
                  initial={prefersReduced ? false : { opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={prefersReduced ? undefined : { opacity: 0, y: -10 }}
                  transition={{ duration: 0.48, ease: [0.22, 1, 0.36, 1] }}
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
                        className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:px-5 rounded-xl bg-white/15 hover:bg-gradient-to-r hover:from-emerald-400/25 hover:to-teal-300/20 backdrop-blur-md border border-white/30 hover:border-emerald-200/60 text-white text-xs sm:text-sm font-semibold transition-all duration-300 whitespace-nowrap"
                      >
                        <span>{currentSlide.ctaText}</span>
                        <ArrowRight className="w-4 h-4" />
                      </a>
                    )}
                  </div>
                </motion.div>
              </AnimatePresence>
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

          {/* Clean Right-Aligned Slideshow Controls (bottom-left small caption box removed as requested) */}
          {heroSlides.length > 1 && (
            <div className="flex items-center justify-end gap-2">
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
              <div className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/15 backdrop-blur-md border border-white/25">
                {heroSlides.map((s, i) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setCurrentIdx(i)}
                    className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                      i === currentIdx ? 'w-6 bg-white' : 'w-1.5 bg-white/45 hover:bg-white/75'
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
