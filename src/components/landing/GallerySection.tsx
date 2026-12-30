import React, { useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Modal } from '../common/Modal';
import { FadeUp } from '../common/MotionPrimitives';
import { ArrowRight, Camera, ChevronLeft, ChevronRight } from 'lucide-react';
import {
  handleImageError,
  LOCAL_FALLBACK_IMAGES,
  resolveImageUrl,
} from '../../utils/rbac';

interface GallerySectionProps {
  onViewAll?: () => void;
}

interface GalleryPhoto {
  url: string;
  title: string;
  date: string;
  organizer: string;
  category?: string;
}

export const GallerySection: React.FC<GallerySectionProps> = ({ onViewAll }) => {
  const { activities, settings } = useApp();
  const [selectedPhoto, setSelectedPhoto] = useState<GalleryPhoto | null>(null);
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef({ active: false, startX: 0, scrollLeft: 0, moved: false });

  const allPhotos = useMemo<GalleryPhoto[]>(() => {
    const list: GalleryPhoto[] = [];
    const seen = new Set<string>();

    const push = (item: GalleryPhoto) => {
      const clean = (item.url || '').trim();
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      list.push({ ...item, url: clean });
    };

    if (Array.isArray(settings.activityGallery)) {
      settings.activityGallery.forEach((item) => {
        push({
          url: item.imageUrl,
          title: item.title,
          date: item.date || '2026',
          organizer: item.unitName,
          category: item.category || 'Dokumentasi',
        });
      });
    }

    activities.forEach((act) => {
      push({
        url: act.imageUrl || act.coverImage || '',
        title: act.title,
        date: act.date,
        organizer: act.organizer,
        category: act.category,
      });
      if (Array.isArray(act.photos)) {
        act.photos.forEach((p) => {
          push({
            url: p,
            title: act.title,
            date: act.date,
            organizer: act.organizer,
            category: act.category,
          });
        });
      }
    });

    return list;
  }, [activities, settings.activityGallery]);

  // Split photos into 2 balanced stacked horizontal rows (matching Gambar 4)
  const { rowOne, rowTwo } = useMemo(() => {
    if (allPhotos.length === 0) return { rowOne: [], rowTwo: [] };
    if (allPhotos.length === 1) return { rowOne: allPhotos, rowTwo: [] };
    const top: GalleryPhoto[] = [];
    const bottom: GalleryPhoto[] = [];
    allPhotos.forEach((photo, idx) => {
      if (idx % 2 === 0) top.push(photo);
      else bottom.push(photo);
    });
    return { rowOne: top, rowTwo: bottom };
  }, [allPhotos]);

  const scrollGallery = (direction: 'left' | 'right') => {
    const el = scrollerRef.current;
    if (!el) return;
    const distance = Math.max(280, Math.round(el.clientWidth * 0.65));
    el.scrollBy({
      left: direction === 'left' ? -distance : distance,
      behavior: 'smooth',
    });
  };

  const handlePointerDown = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = scrollerRef.current;
    if (!el) return;
    dragStateRef.current = {
      active: true,
      startX: e.pageX,
      scrollLeft: el.scrollLeft,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!dragStateRef.current.active || !scrollerRef.current) return;
    const dx = e.pageX - dragStateRef.current.startX;
    if (Math.abs(dx) > 5) dragStateRef.current.moved = true;
    scrollerRef.current.scrollLeft = dragStateRef.current.scrollLeft - dx;
  };

  const handlePointerEnd = () => {
    dragStateRef.current.active = false;
  };

  const renderTile = (item: GalleryPhoto, idx: number, rowKey: string) => (
    <button
      key={`${rowKey}-${item.url}-${idx}`}
      type="button"
      onClick={() => {
        if (dragStateRef.current.moved) {
          dragStateRef.current.moved = false;
          return;
        }
        setSelectedPhoto(item);
      }}
      className="group relative w-[200px] sm:w-[240px] md:w-[265px] aspect-[4/3] shrink-0 rounded-2xl overflow-hidden glass-card cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F6B43] select-none"
      title={`${item.title} — ${item.organizer}`}
    >
      <img
        src={resolveImageUrl(item.url, LOCAL_FALLBACK_IMAGES.activity)}
        alt={item.title}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.activity)}
        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-[#082618]/80 via-[#082618]/15 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex flex-col justify-end p-3 text-left">
        <p className="text-xs font-semibold text-white line-clamp-1">{item.title}</p>
        <p className="text-[10px] text-emerald-100/90 truncate">
          {item.organizer} · {item.date}
        </p>
      </div>
    </button>
  );

  return (
    <section id="galeri" className="band-clean-frost perf-section py-10 sm:py-14">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-4 sm:space-y-5">
        {/* Minimalist Compact Header */}
        <FadeUp className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <h2 className="text-lg sm:text-2xl font-bold text-[#12211A] tracking-tight truncate">
              {settings.sectionTitles?.galeriTitle || 'Galeri Kegiatan'}
            </h2>
            <span className="text-xs text-[#465950] tabular-nums shrink-0">
              · {allPhotos.length} foto
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {allPhotos.length > 2 && (
              <>
                <button
                  type="button"
                  onClick={() => scrollGallery('left')}
                  className="glass-icon glass-hover-emerald w-8 h-8 sm:w-9 sm:h-9 rounded-xl cursor-pointer"
                  aria-label="Geser galeri ke kiri"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => scrollGallery('right')}
                  className="glass-icon glass-hover-emerald w-8 h-8 sm:w-9 sm:h-9 rounded-xl cursor-pointer"
                  aria-label="Geser galeri ke kanan"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </>
            )}

            {onViewAll && (
              <button
                type="button"
                onClick={onViewAll}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl glass-btn-secondary glass-hover-emerald text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <span className="hidden sm:inline">Lihat Semua</span>
                <span className="sm:hidden">Semua</span>
                <ArrowRight className="w-3.5 h-3.5 text-[#0F6B43]" />
              </button>
            )}
          </div>
        </FadeUp>

        {/* 2-Row Stacked Horizontal Scrollable Strip matching Gambar 4 */}
        {allPhotos.length > 0 ? (
          <div className="gallery-edge-fade">
            <div
              ref={scrollerRef}
              data-lenis-prevent
              onMouseDown={handlePointerDown}
              onMouseMove={handlePointerMove}
              onMouseUp={handlePointerEnd}
              onMouseLeave={handlePointerEnd}
              className="overflow-x-auto no-scrollbar py-1 touch-pan-x cursor-grab active:cursor-grabbing [-webkit-overflow-scrolling:touch]"
            >
              <div className="inline-flex flex-col gap-3 sm:gap-3.5 px-1 sm:px-2">
                <div className="flex items-center gap-3 sm:gap-3.5">
                  {rowOne.map((item, idx) => renderTile(item, idx, 'r1'))}
                </div>
                {rowTwo.length > 0 && (
                  <div className="flex items-center gap-3 sm:gap-3.5 pl-6 sm:pl-10">
                    {rowTwo.map((item, idx) => renderTile(item, idx, 'r2'))}
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="text-center py-8 glass-surface rounded-2xl">
            <span className="glass-icon w-10 h-10 rounded-xl mx-auto mb-2">
              <Camera className="w-5 h-5" />
            </span>
            <p className="text-xs sm:text-sm text-[#465950]">
              Belum ada foto kegiatan di galeri.
            </p>
          </div>
        )}
      </div>

      {selectedPhoto && (
        <Modal
          isOpen={!!selectedPhoto}
          onClose={() => setSelectedPhoto(null)}
          title={selectedPhoto.title}
          subtitle={`${selectedPhoto.organizer} · ${selectedPhoto.date}`}
          maxWidth="4xl"
        >
          <div className="space-y-4">
            <div className="max-h-[70vh] rounded-2xl overflow-hidden bg-[#0B2318]/85 flex items-center justify-center border border-white/30">
              <img
                src={resolveImageUrl(selectedPhoto.url, LOCAL_FALLBACK_IMAGES.activity)}
                alt={selectedPhoto.title}
                onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.activity)}
                className="max-h-[70vh] w-auto max-w-full object-contain"
              />
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#465950] pt-2 border-t border-white/60">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-[#0F6B43]">{selectedPhoto.organizer}</span>
                <span>·</span>
                <span>{selectedPhoto.date}</span>
                {selectedPhoto.category && (
                  <>
                    <span>·</span>
                    <span>{selectedPhoto.category}</span>
                  </>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedPhoto(null)}
                className="px-4 py-1.5 rounded-xl glass-btn-secondary font-semibold cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
};
