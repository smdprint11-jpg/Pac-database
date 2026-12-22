import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Modal } from '../common/Modal';
import { ArrowRight, Camera } from 'lucide-react';
import {
  handleImageError,
  LOCAL_FALLBACK_IMAGES,
  resolveImageUrl,
} from '../../utils/rbac';

interface GallerySectionProps {
  onViewAll?: () => void;
}

export const GallerySection: React.FC<GallerySectionProps> = ({ onViewAll }) => {
  const { activities, settings } = useApp();
  const [selectedPhoto, setSelectedPhoto] = useState<{
    url: string;
    title: string;
    date: string;
    organizer: string;
    category?: string;
  } | null>(null);

  const allPhotos: {
    url: string;
    title: string;
    date: string;
    organizer: string;
    category?: string;
  }[] = [];

  if (settings.activityGallery && settings.activityGallery.length > 0) {
    settings.activityGallery.forEach((item) => {
      if (!item.imageUrl) return;
      allPhotos.push({
        url: item.imageUrl,
        title: item.title,
        date: item.date || '2026',
        organizer: item.unitName,
        category: item.category || 'Dokumentasi',
      });
    });
  }

  activities.forEach((act) => {
    const mainImg = act.imageUrl || act.coverImage;
    if (mainImg && !allPhotos.some((ap) => ap.url === mainImg)) {
      allPhotos.push({
        url: mainImg,
        title: act.title,
        date: act.date,
        organizer: act.organizer,
        category: act.category,
      });
    }
    if (act.photos && act.photos.length > 0) {
      act.photos.forEach((p) => {
        if (p && !allPhotos.some((ap) => ap.url === p)) {
          allPhotos.push({
            url: p,
            title: act.title,
            date: act.date,
            organizer: act.organizer,
            category: act.category,
          });
        }
      });
    }
  });

  const previewPhotos = allPhotos.slice(0, 4);

  return (
    <section id="galeri" className="py-12 sm:py-20 border-b border-white/50">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6 sm:space-y-8">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#0F6B43]">
              Galeri Foto
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#12211A] tracking-tight leading-snug">
              {settings.sectionTitles?.galeriTitle || 'Dokumentasi Kegiatan Pelajar NU'}
            </h2>
            <p className="text-sm text-[#465950]">
              {settings.sectionTitles?.galeriSubtitle ||
                'Arsip visual kegiatan PAC, ranting desa, dan komisariat se-Kecamatan Dukun.'}
            </p>
          </div>

          {onViewAll && (
            <button
              type="button"
              onClick={onViewAll}
              className="self-start md:self-auto inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass-btn-secondary text-xs font-semibold cursor-pointer shrink-0"
            >
              <span>Lihat Semua</span>
              <span className="glass-icon w-5 h-5 rounded-md">
                <ArrowRight className="w-3 h-3" />
              </span>
            </button>
          )}
        </div>

        {/* Clean 1-col mobile / 2-col tablet / 4-col desktop grid with caption below image */}
        {previewPhotos.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {previewPhotos.map((item, idx) => (
              <button
                key={`${item.url}-${idx}`}
                type="button"
                onClick={() => setSelectedPhoto(item)}
                className="text-left glass-card rounded-2xl overflow-hidden hover:-translate-y-0.5 cursor-pointer group flex flex-col"
              >
                <div className="aspect-[16/10] w-full overflow-hidden bg-white/40 border-b border-white/60">
                  <img
                    src={resolveImageUrl(item.url, LOCAL_FALLBACK_IMAGES.activity)}
                    alt={item.title}
                    onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.activity)}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-3.5 space-y-1">
                  <p className="text-[11px] font-medium text-[#465950] truncate">
                    {item.category ? `${item.category} · ` : ''}
                    {item.date}
                  </p>
                  <h3 className="text-sm font-semibold text-[#12211A] group-hover:text-[#0F6B43] transition-colors line-clamp-1">
                    {item.title}
                  </h3>
                  <p className="text-xs text-[#465950] truncate">{item.organizer}</p>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="text-center py-10 glass-surface rounded-2xl">
            <span className="glass-icon w-11 h-11 rounded-2xl mx-auto mb-2.5">
              <Camera className="w-5 h-5" />
            </span>
            <p className="text-sm text-[#465950]">Belum ada foto kegiatan di galeri.</p>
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
