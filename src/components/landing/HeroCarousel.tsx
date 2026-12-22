import React, { useState, useEffect, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { ArrowRight, LogIn, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  handleImageError,
  LOCAL_FALLBACK_IMAGES,
  resolveImageUrl,
} from '../../utils/rbac';

interface HeroCarouselProps {
  onOpenLogin: () => void;
}

interface HeroPhotoSlide {
  id: string;
  imageUrl: string;
  title: string;
  caption?: string;
}

export const HeroCarousel: React.FC<HeroCarouselProps> = ({ onOpenLogin }) => {
  const { slides, activities, settings } = useApp();
  const [currentIdx, setCurrentIdx] = useState(0);

  // Build auto-sliding photo deck from real activity photos, gallery, and configured hero slides
  const photoSlides = useMemo<HeroPhotoSlide[]>(() => {
    const list: HeroPhotoSlide[] = [];
    const seen = new Set<string>();

    const pushSlide = (id: string, rawUrl: string | undefined, title: string, caption?: string) => {
      if (!rawUrl || typeof rawUrl !== 'string') return;
      const trimmed = rawUrl.trim();
      if (!trimmed || seen.has(trimmed)) return;
      seen.add(trimmed);
      list.push({
        id,
        imageUrl: resolveImageUrl(trimmed, LOCAL_FALLBACK_IMAGES.activity),
        title,
        caption,
      });
    };

    // 1. Curated gallery items
    if (Array.isArray(settings.activityGallery)) {
      settings.activityGallery.forEach((item, idx) => {
        pushSlide(
          `gal-${item.id || idx}`,
          item.imageUrl,
          item.title,
          item.unitName || item.category
        );
      });
    }

    // 2. Published activity documentation photos
    activities
      .filter((a) => a.publicationStatus !== 'DRAFT')
      .forEach((act) => {
        pushSlide(
          `act-${act.id}`,
          act.coverImage || act.imageUrl,
          act.title,
          act.organizer || act.category
        );
        if (Array.isArray(act.photos)) {
          act.photos.slice(0, 2).forEach((p, idx) => {
            pushSlide(`actp-${act.id}-${idx}`, p, act.title, act.organizer || act.category);
          });
        }
      });

    // 3. Configured hero slides
    slides
      .filter((s) => s.isActive !== false)
      .sort((a, b) => (a.orderIndex || 0) - (b.orderIndex || 0))
      .forEach((s) => {
        pushSlide(`hero-${s.id}`, s.imageUrl, s.title, s.tagline || s.subtitle);
      });

    if (list.length === 0) {
      list.push({
        id: 'fallback-hero',
        imageUrl: LOCAL_FALLBACK_IMAGES.activity,
        title: settings.navbarBrandTitle || 'PAC IPNU IPPNU Dukun',
        caption: settings.period || '2024 – 2026',
      });
    }

    return list.slice(0, 8);
  }, [activities, settings.activityGallery, settings.navbarBrandTitle, settings.period, slides]);

  const activeHeroConfig = useMemo(() => {
    const active = slides
      .filter((s) => s.isActive !== false)
      .sort((a, b) => (a.orderIndex || 0) - (b.orderIndex || 0));
    return active[0];
  }, [slides]);

  useEffect(() => {
    if (photoSlides.length <= 1) return;
    const timer = setInterval(() => {
      setCurrentIdx((prev) => (prev + 1) % photoSlides.length);
    }, 4500);
    return () => clearInterval(timer);
  }, [photoSlides.length]);

  useEffect(() => {
    if (currentIdx >= photoSlides.length) setCurrentIdx(0);
  }, [currentIdx, photoSlides.length]);

  const cta = settings.heroCtaConfig || {};
  const formattedPeriod = settings.period
    ? settings.period.toLowerCase().includes('masa khidmat')
      ? settings.period
      : `Masa Khidmat ${settings.period}`
    : 'Masa Khidmat 2024 – 2026';

  const kickerText =
    cta.badgeText ||
    `${settings.navbarBrandSubtitle || settings.organization || 'PAC IPNU IPPNU Dukun'} · ${formattedPeriod}`;

  const headline =
    activeHeroConfig?.title || 'Pangkalan Data Pelajar NU Dukun';
  const shortDescription =
    activeHeroConfig?.description ||
    'Data anggota, pengurus, arsip SP, dan dokumentasi kegiatan dalam satu portal terpadu.';

  const currentSlide = photoSlides[currentIdx] || photoSlides[0];

  const handleScrollToDirectory = (e: React.MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    const el = document.getElementById('ranting-pk');
    if (el) {
      const offset = el.getBoundingClientRect().top + window.pageYOffset - 72;
      window.scrollTo({ top: offset, behavior: 'smooth' });
    }
  };

  return (
    <section id="beranda" className="relative pt-16 overflow-hidden">
      <div className="relative w-full min-h-[380px] sm:min-h-[470px] lg:min-h-[540px] flex items-center bg-[#0D2B1E]">
        {/* Full-bleed Auto-sliding Activity Photo Background */}
        {photoSlides.map((slide, idx) => (
          <div
            key={slide.id}
            className={`absolute inset-0 transition-opacity duration-1000 ease-in-out ${
              idx === currentIdx ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          >
            <img
              src={slide.imageUrl}
              alt={slide.title}
              onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.activity)}
              className={`w-full h-full object-cover object-center transition-transform duration-[4500ms] ease-out ${
                idx === currentIdx ? 'scale-105' : 'scale-100'
              }`}
            />
          </div>
        ))}

        {/* Calm Emerald Atmospheric Scrim */}
        <div className="absolute inset-0 bg-[#0B261B]/52" />
        <div className="absolute inset-0 bg-gradient-to-t from-[#092017]/80 via-transparent to-[#0B261B]/35" />

        {/* Foreground Content inside Smoked Glass Card */}
        <div className="relative z-10 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-16 flex flex-col justify-between gap-6">
          <div className="max-w-xl glass-dark rounded-3xl p-5 sm:p-8 space-y-3.5 sm:space-y-4">
            <p className="inline-flex items-center px-3 py-1 rounded-full bg-white/15 border border-white/25 text-[11px] sm:text-xs font-semibold tracking-wide text-[#C9F0DA] max-w-full truncate">
              {kickerText}
            </p>

            <h1 className="text-[clamp(1.5rem,3.6vw,2.75rem)] font-bold tracking-[-0.025em] leading-[1.15] text-white">
              {headline}
            </h1>

            <p className="text-xs sm:text-[15px] text-[#E4F2EA] leading-relaxed line-clamp-2 max-w-md">
              {shortDescription}
            </p>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={onOpenLogin}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 sm:px-5 rounded-xl glass-btn-primary text-xs sm:text-sm font-semibold cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>{cta.secondaryBtnText || settings.navMenuLabels?.loginBtn || 'Login Pengurus'}</span>
              </button>

              <a
                href="#ranting-pk"
                onClick={handleScrollToDirectory}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 sm:px-5 rounded-xl bg-white/20 hover:bg-white/30 backdrop-blur-md border border-white/35 text-white text-xs sm:text-sm font-semibold transition-all"
              >
                <span>Direktori</span>
                <ArrowRight className="w-4 h-4" />
              </a>
            </div>
          </div>

          {/* Bottom Caption & Glass Arrow Controls */}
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

            {photoSlides.length > 1 && (
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    setCurrentIdx((prev) => (prev - 1 + photoSlides.length) % photoSlides.length)
                  }
                  className="w-9 h-9 rounded-xl glass-icon-dark hover:scale-105 transition cursor-pointer"
                  aria-label="Foto kegiatan sebelumnya"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-white/15 backdrop-blur-md border border-white/25">
                  {photoSlides.map((s, i) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setCurrentIdx(i)}
                      className={`h-1.5 rounded-full transition-all cursor-pointer ${
                        i === currentIdx ? 'w-5 bg-white' : 'w-1.5 bg-white/45 hover:bg-white/75'
                      }`}
                      aria-label={`Slide foto ${i + 1}`}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setCurrentIdx((prev) => (prev + 1) % photoSlides.length)}
                  className="w-9 h-9 rounded-xl glass-icon-dark hover:scale-105 transition cursor-pointer"
                  aria-label="Foto kegiatan berikutnya"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
