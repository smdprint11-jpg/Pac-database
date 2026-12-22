import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { Modal } from '../common/Modal';
import { Activity } from '../../types';
import {
  Calendar,
  MapPin,
  Tag,
  Users,
  ChevronRight,
  ArrowRight,
  BookOpen,
  Loader2,
  AlertCircle,
} from 'lucide-react';
import {
  findActivityByIdentifier,
  handleImageError,
  LOCAL_FALLBACK_IMAGES,
  resolveImageUrl,
  slugifyIdentifier,
} from '../../utils/rbac';

interface NewsSectionProps {
  initialDetailId?: string | null;
  onClearDetailId?: () => void;
  onViewAll?: () => void;
}

export const NewsSection: React.FC<NewsSectionProps> = ({
  initialDetailId,
  onClearDetailId,
  onViewAll,
}) => {
  const { activities, settings, fetchWithAuth } = useApp();
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [activeArticle, setActiveArticle] = useState<Activity | null>(null);
  const [isReaderOpen, setIsReaderOpen] = useState(false);
  const [isReaderLoading, setIsReaderLoading] = useState(false);
  const [readerError, setReaderError] = useState<string | null>(null);

  const openArticleDetail = async (articleOrId: Activity | string) => {
    const key =
      typeof articleOrId === 'string'
        ? articleOrId
        : articleOrId.id || articleOrId.title;
    const localMatch =
      typeof articleOrId === 'string'
        ? findActivityByIdentifier(activities, key)
        : findActivityByIdentifier(activities, articleOrId.id) || articleOrId;

    setActiveArticle(localMatch || null);
    setReaderError(null);
    setIsReaderOpen(true);
    setIsReaderLoading(true);

    if (typeof window !== 'undefined' && key) {
      const slugKey = slugifyIdentifier(key) || encodeURIComponent(key);
      if (window.location.hash !== `#kegiatan/${slugKey}`) {
        window.history.replaceState(null, '', `#kegiatan/${slugKey}`);
      }
    }

    try {
      const res = await fetchWithAuth(`/api/activities/${encodeURIComponent(key)}`);
      if (res.status === 403) {
        setActiveArticle(null);
        setReaderError('Akses ditolak (403): Artikel belum dipublikasikan.');
      } else if (res.ok) {
        const data = await res.json();
        if (data?.activity) {
          setActiveArticle(data.activity as Activity);
        }
      } else if (!localMatch) {
        setReaderError('Berita atau kegiatan tidak ditemukan.');
      }
    } catch {
      if (!localMatch) {
        setReaderError('Gagal memuat detail berita/kegiatan dari server.');
      }
    } finally {
      setIsReaderLoading(false);
    }
  };

  const closeArticleDetail = () => {
    setIsReaderOpen(false);
    setActiveArticle(null);
    setReaderError(null);
    if (onClearDetailId) onClearDetailId();
    if (typeof window !== 'undefined' && window.location.hash.startsWith('#kegiatan/')) {
      window.history.replaceState(null, '', '#kegiatan');
    }
  };

  useEffect(() => {
    if (initialDetailId) {
      openArticleDetail(initialDetailId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialDetailId]);

  const published = activities.filter((a) => a.publicationStatus !== 'DRAFT');
  const filtered = published.filter((a) =>
    selectedCategory === 'ALL' ? true : a.category === selectedCategory
  );
  const categories = ['ALL', 'Kaderisasi', 'Organisasi', 'Keagamaan', 'Sosial', 'Kegiatan PAC'];
  const previewItems = filtered.slice(0, 3);

  return (
    <section id="kegiatan" className="py-12 sm:py-20 border-b border-white/50">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6 sm:space-y-8">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#0F6B43]">
              Berita &amp; Kegiatan
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#12211A] tracking-tight leading-snug">
              {settings.sectionTitles?.kegiatanTitle || 'Kabar & Dokumentasi Kegiatan'}
            </h2>
            <p className="text-sm text-[#465950]">
              {settings.sectionTitles?.kegiatanSubtitle ||
                'Laporan kegiatan, dinamika kaderisasi, dan agenda pelajar NU se-Kecamatan Dukun.'}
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

        {/* Clean Filter Bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setSelectedCategory(cat)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                selectedCategory === cat
                  ? 'glass-btn-primary'
                  : 'glass-btn-secondary text-[#465950] hover:text-[#12211A]'
              }`}
            >
              {cat === 'ALL' ? 'Semua' : cat}
            </button>
          ))}
        </div>

        {/* Clean 1-col mobile / 2-col tablet / 3-col desktop grid */}
        {previewItems.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
            {previewItems.map((item) => (
              <article
                key={item.id}
                onClick={() => openArticleDetail(item)}
                className="glass-card rounded-2xl overflow-hidden hover:-translate-y-0.5 flex flex-col justify-between group cursor-pointer"
              >
                <div>
                  <div className="aspect-[16/10] overflow-hidden bg-white/40 border-b border-white/60">
                    <img
                      src={resolveImageUrl(
                        item.coverImage || item.imageUrl,
                        LOCAL_FALLBACK_IMAGES.activity
                      )}
                      alt={item.title}
                      onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.activity)}
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div className="p-4 sm:p-5 space-y-2">
                    <p className="text-[11px] font-medium text-[#465950]">
                      <span className="font-semibold text-[#0F6B43]">{item.category}</span>
                      {' · '}
                      <span>{item.date}</span>
                    </p>

                    <h3 className="text-base font-bold text-[#12211A] group-hover:text-[#0F6B43] transition-colors leading-snug line-clamp-2">
                      {item.title}
                    </h3>

                    <p className="text-xs text-[#465950] leading-relaxed line-clamp-2">
                      {item.description || item.summary}
                    </p>
                  </div>
                </div>

                <div className="px-4 sm:px-5 py-3 border-t border-white/60 flex items-center justify-between text-xs">
                  <span className="text-[#465950] truncate">{item.organizer}</span>
                  <span className="inline-flex items-center gap-1 font-semibold text-[#0F6B43] shrink-0">
                    <span>Baca</span>
                    <span className="glass-icon w-5 h-5 rounded-md">
                      <ChevronRight className="w-3 h-3" />
                    </span>
                  </span>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="text-center py-10 glass-surface rounded-2xl">
            <span className="glass-icon w-11 h-11 rounded-2xl mx-auto mb-2.5">
              <BookOpen className="w-5 h-5" />
            </span>
            <p className="text-sm font-semibold text-[#12211A]">Belum ada berita pada kategori ini</p>
          </div>
        )}
      </div>

      {/* Reader Modal */}
      {isReaderOpen && (
        <Modal
          isOpen={isReaderOpen}
          onClose={closeArticleDetail}
          title={activeArticle?.title || 'Detail Berita & Kegiatan'}
          subtitle={activeArticle ? `${activeArticle.organizer} · ${activeArticle.date}` : 'Memuat artikel'}
          maxWidth="4xl"
        >
          {isReaderLoading && !activeArticle ? (
            <div className="py-10 text-center space-y-2 text-[#465950]">
              <Loader2 className="w-7 h-7 animate-spin text-[#0F6B43] mx-auto" />
              <p className="text-xs font-semibold">Memuat isi berita &amp; dokumentasi...</p>
            </div>
          ) : readerError && !activeArticle ? (
            <div className="py-8 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-50/80 border border-amber-200/80 text-amber-700 flex items-center justify-center mx-auto">
                <AlertCircle className="w-6 h-6" />
              </div>
              <p className="text-xs font-semibold text-[#12211A]">{readerError}</p>
              <button
                type="button"
                onClick={closeArticleDetail}
                className="px-4 py-2 rounded-xl glass-btn-secondary text-xs font-semibold cursor-pointer"
              >
                Tutup
              </button>
            </div>
          ) : activeArticle ? (
            <div className="space-y-5">
              {isReaderLoading && (
                <div className="flex items-center gap-1.5 text-[11px] text-[#0F6B43] glass-tint px-3 py-1.5 rounded-xl">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Menyinkronkan artikel terbaru...</span>
                </div>
              )}

              <div className="aspect-video w-full rounded-2xl overflow-hidden bg-white/40 border border-white/70">
                <img
                  src={resolveImageUrl(
                    activeArticle.coverImage || activeArticle.imageUrl,
                    LOCAL_FALLBACK_IMAGES.activity
                  )}
                  alt={activeArticle.title}
                  onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.activity)}
                  className="w-full h-full object-cover"
                />
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs text-[#465950] glass-tint p-3.5 rounded-2xl">
                <div className="flex items-center gap-2">
                  <span className="glass-icon w-7 h-7 rounded-lg">
                    <Calendar className="w-3.5 h-3.5" />
                  </span>
                  <strong className="text-[#12211A]">{activeArticle.date}</strong>
                </div>
                <div className="flex items-center gap-2">
                  <span className="glass-icon w-7 h-7 rounded-lg">
                    <MapPin className="w-3.5 h-3.5" />
                  </span>
                  <strong className="text-[#12211A]">{activeArticle.location || '-'}</strong>
                </div>
                <div className="flex items-center gap-2">
                  <span className="glass-icon w-7 h-7 rounded-lg">
                    <Tag className="w-3.5 h-3.5" />
                  </span>
                  <strong className="text-[#12211A]">{activeArticle.category}</strong>
                </div>
                {activeArticle.participantCount && (
                  <div className="flex items-center gap-2">
                    <span className="glass-icon w-7 h-7 rounded-lg">
                      <Users className="w-3.5 h-3.5" />
                    </span>
                    <strong className="text-[#12211A]">{activeArticle.participantCount} Orang</strong>
                  </div>
                )}
              </div>

              {activeArticle.summary &&
                activeArticle.summary !== (activeArticle.content || activeArticle.description) && (
                  <p className="text-sm font-medium text-[#12211A] glass-card p-3.5 rounded-2xl leading-relaxed">
                    {activeArticle.summary}
                  </p>
                )}

              <div className="text-sm text-[#12211A] leading-relaxed whitespace-pre-line">
                {activeArticle.content ||
                  activeArticle.description ||
                  activeArticle.summary ||
                  'Isi lengkap artikel belum tersedia.'}
              </div>

              {activeArticle.photos && activeArticle.photos.length > 0 && (
                <div className="pt-4 border-t border-white/60">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#465950] mb-3">
                    Galeri Foto ({activeArticle.photos.length})
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {activeArticle.photos.map((photo, i) => (
                      <div
                        key={i}
                        className="aspect-[4/3] rounded-xl overflow-hidden bg-white/40 border border-white/70"
                      >
                        <img
                          src={resolveImageUrl(photo, LOCAL_FALLBACK_IMAGES.activity)}
                          alt={`Dokumentasi ${i + 1}`}
                          onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.activity)}
                          className="w-full h-full object-cover"
                        />
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <button
                type="button"
                onClick={closeArticleDetail}
                className="w-full py-2.5 rounded-xl glass-btn-secondary font-semibold text-xs cursor-pointer"
              >
                Tutup Berita
              </button>
            </div>
          ) : (
            <div className="py-8 text-center text-xs text-[#465950]">
              Data berita/kegiatan tidak tersedia.
            </div>
          )}
        </Modal>
      )}
    </section>
  );
};
