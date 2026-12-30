import React, { useState, useEffect, useMemo, useRef } from 'react';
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
  Camera,
  Newspaper,
  Copy,
  Check,
  MessageCircle,
  Share2,
  Download,
} from 'lucide-react';
import {
  findActivityByIdentifier,
  handleImageError,
  LOCAL_FALLBACK_IMAGES,
  resolveImageUrl,
  slugifyIdentifier,
} from '../../utils/rbac';
import { renderTextWithLinks } from '../../utils/linkify';
import {
  buildWhatsAppShareUrl,
  copyNewsShareLink,
} from '../../utils/shareNews';
import {
  getActivityDownloadLinks,
  isArticleActivity,
} from '../../utils/activityMedia';
import { FadeUp } from '../common/MotionPrimitives';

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
  const { activities, settings, fetchWithAuth, showToast } = useApp();
  const [contentMode, setContentMode] = useState<'berita' | 'artikel' | 'foto'>('berita');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [showAllNews, setShowAllNews] = useState(false);
  const [activeArticle, setActiveArticle] = useState<Activity | null>(null);
  const [isReaderOpen, setIsReaderOpen] = useState(false);
  const [isReaderLoading, setIsReaderLoading] = useState(false);
  const [readerError, setReaderError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [activePhoto, setActivePhoto] = useState<{
    url: string;
    title: string;
    organizer: string;
    date: string;
    category: string;
  } | null>(null);

  const handleCopyNews = async (e: React.MouseEvent, article: Activity) => {
    e.stopPropagation();
    const ok = await copyNewsShareLink(article, '#kegiatan');
    if (ok) {
      setCopiedId(article.id);
      showToast('Link berita berhasil disalin', 'success');
      window.setTimeout(() => setCopiedId((prev) => (prev === article.id ? null : prev)), 2200);
    } else {
      showToast('Gagal menyalin link berita', 'error');
    }
  };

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
        window.history.pushState({ newsDetail: slugKey }, '', `#kegiatan/${slugKey}`);
        pushedHistoryRef.current = true;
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

  const pushedHistoryRef = useRef(false);

  const resetArticleDetailState = () => {
    setIsReaderOpen(false);
    setActiveArticle(null);
    setReaderError(null);
    if (onClearDetailId) onClearDetailId();
  };

  const closeArticleDetail = () => {
    const shouldPop =
      pushedHistoryRef.current &&
      typeof window !== 'undefined' &&
      window.location.hash.startsWith('#kegiatan/');
    pushedHistoryRef.current = false;
    resetArticleDetailState();
    if (shouldPop) {
      window.history.back();
    } else if (typeof window !== 'undefined' && window.location.hash.startsWith('#kegiatan/')) {
      window.history.replaceState(null, '', '#kegiatan');
    }
  };

  useEffect(() => {
    if (initialDetailId) {
      setContentMode('berita');
      openArticleDetail(initialDetailId);
    } else if (
      isReaderOpen &&
      typeof window !== 'undefined' &&
      !window.location.hash.startsWith('#kegiatan/')
    ) {
      pushedHistoryRef.current = false;
      resetArticleDetailState();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialDetailId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onHistoryBack = () => {
      if (isReaderOpen && !window.location.hash.startsWith('#kegiatan/')) {
        pushedHistoryRef.current = false;
        resetArticleDetailState();
      }
    };
    window.addEventListener('popstate', onHistoryBack);
    window.addEventListener('hashchange', onHistoryBack);
    return () => {
      window.removeEventListener('popstate', onHistoryBack);
      window.removeEventListener('hashchange', onHistoryBack);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReaderOpen]);

  const published = useMemo(
    () => activities.filter((a) => a.publicationStatus !== 'DRAFT'),
    [activities]
  );

  const publishedArticles = useMemo(
    () => published.filter((a) => isArticleActivity(a)),
    [published]
  );

  // Dynamically include EVERY category present in published activities
  const categories = useMemo(() => {
    const base = [
      'ALL',
      'Artikel',
      'Template SP',
      'Logo & Desain',
      'Kaderisasi',
      'Organisasi',
      'Keagamaan',
      'Sosial',
      'Kegiatan PAC',
      'Kegiatan Ranting',
      'Kegiatan PK',
    ];
    published.forEach((item) => {
      if (item.category && !base.includes(item.category)) {
        base.push(item.category);
      }
    });
    return base.filter(
      (cat) => cat === 'ALL' || published.some((a) => a.category === cat)
    );
  }, [published]);

  const filtered = useMemo(() => {
    const pool = contentMode === 'artikel' ? publishedArticles : published;
    return pool.filter((a) =>
      selectedCategory === 'ALL' ? true : a.category === selectedCategory
    );
  }, [contentMode, published, publishedArticles, selectedCategory]);

  const visibleItems = showAllNews ? filtered : filtered.slice(0, 6);

  // Combined photo gallery items for the Foto tab
  const photoItems = useMemo(() => {
    const list: Array<{
      url: string;
      title: string;
      organizer: string;
      date: string;
      category: string;
    }> = [];
    const seen = new Set<string>();
    const pushPhoto = (item: {
      url?: string;
      title: string;
      organizer: string;
      date: string;
      category: string;
    }) => {
      const clean = (item.url || '').trim();
      if (!clean || seen.has(clean)) return;
      seen.add(clean);
      list.push({ ...item, url: clean });
    };

    if (Array.isArray(settings.activityGallery)) {
      settings.activityGallery.forEach((g) =>
        pushPhoto({
          url: g.imageUrl,
          title: g.title,
          organizer: g.unitName || 'PAC IPNU IPPNU Dukun',
          date: g.date || '-',
          category: g.category || 'Dokumentasi',
        })
      );
    }
    published.forEach((act) => {
      pushPhoto({
        url: act.coverImage || act.imageUrl,
        title: act.title,
        organizer: act.organizer || 'PAC IPNU IPPNU Dukun',
        date: act.date || '-',
        category: act.category || 'Dokumentasi',
      });
      if (Array.isArray(act.photos)) {
        act.photos.forEach((p, idx) =>
          pushPhoto({
            url: p,
            title: `${act.title} (${idx + 1})`,
            organizer: act.organizer || 'PAC IPNU IPPNU Dukun',
            date: act.date || '-',
            category: act.category || 'Dokumentasi',
          })
        );
      }
    });
    return list;
  }, [published, settings.activityGallery]);

  const filteredPhotos = useMemo(
    () =>
      photoItems.filter((p) =>
        selectedCategory === 'ALL' ? true : p.category === selectedCategory
      ),
    [photoItems, selectedCategory]
  );

  return (
    <section id="kegiatan" className="band-clean-frost perf-section py-7 sm:py-16">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 space-y-4 sm:space-y-8">
        {/* Header */}
        <FadeUp className="flex flex-col md:flex-row md:items-end justify-between gap-3 sm:gap-4">
          <div className="max-w-2xl space-y-1 sm:space-y-2">
            <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-[#0F6B43]">
              Berita &amp; Kegiatan
            </p>
            <h2 className="text-lg sm:text-3xl font-bold text-[#12211A] tracking-tight leading-snug">
              {settings.sectionTitles?.kegiatanTitle || 'Kabar & Dokumentasi Kegiatan'}
            </h2>
            <p className="text-xs sm:text-sm text-[#465950] line-clamp-2 sm:line-clamp-none">
              {settings.sectionTitles?.kegiatanSubtitle ||
                'Laporan kegiatan, dinamika kaderisasi, dan agenda pelajar NU se-Kecamatan Dukun.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 self-start md:self-auto">
            {/* Berita / Artikel / Foto Tab Switcher */}
            <div className="inline-flex items-center gap-1 p-0.5 sm:p-1 glass-tint rounded-full sm:rounded-xl">
              <button
                type="button"
                onClick={() => setContentMode('berita')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-full sm:rounded-lg text-[11px] sm:text-xs font-semibold transition-all cursor-pointer ${
                  contentMode === 'berita'
                    ? 'glass-btn-primary'
                    : 'text-[#465950] hover:text-[#12211A]'
                }`}
              >
                <Newspaper className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                <span>Berita ({published.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setContentMode('artikel')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-full sm:rounded-lg text-[11px] sm:text-xs font-semibold transition-all cursor-pointer ${
                  contentMode === 'artikel'
                    ? 'glass-btn-primary'
                    : 'text-[#465950] hover:text-[#12211A]'
                }`}
              >
                <Download className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                <span>Artikel ({publishedArticles.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setContentMode('foto')}
                className={`inline-flex items-center gap-1 px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-full sm:rounded-lg text-[11px] sm:text-xs font-semibold transition-all cursor-pointer ${
                  contentMode === 'foto'
                    ? 'glass-btn-primary'
                    : 'text-[#465950] hover:text-[#12211A]'
                }`}
              >
                <Camera className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                <span>Foto ({photoItems.length})</span>
              </button>
            </div>

            {onViewAll && (
              <button
                type="button"
                onClick={onViewAll}
                className="inline-flex items-center gap-1 sm:gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-full sm:rounded-xl glass-btn-secondary glass-hover-emerald text-[11px] sm:text-xs font-semibold cursor-pointer shrink-0"
              >
                <span>Semua</span>
                <span className="glass-icon w-4 h-4 sm:w-5 sm:h-5 rounded-full sm:rounded-md">
                  <ArrowRight className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                </span>
              </button>
            )}
          </div>
        </FadeUp>

        {/* Dynamic Filter Bar */}
        <div className="flex items-center gap-1 sm:gap-1.5 overflow-x-auto no-scrollbar pb-0.5 sm:pb-1">
          {categories.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => {
                setSelectedCategory(cat);
                setShowAllNews(false);
              }}
              className={`px-2.5 py-1 sm:px-3.5 sm:py-1.5 rounded-full sm:rounded-xl text-[11px] sm:text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                selectedCategory === cat
                  ? 'glass-btn-primary'
                  : 'glass-btn-secondary glass-hover-emerald text-[#465950] hover:text-[#12211A]'
              }`}
            >
              {cat === 'ALL' ? `Semua (${published.length})` : cat}
            </button>
          ))}
        </div>

        {/* Content Grid: Berita / Artikel vs Foto */}
        {contentMode === 'berita' || contentMode === 'artikel' ? (
          visibleItems.length > 0 ? (
            <div className="space-y-4 sm:space-y-5">
              <div className="grid grid-cols-2 lg:grid-cols-3 gap-2.5 sm:gap-5">
                {visibleItems.map((item) => {
                  const dlLinks = getActivityDownloadLinks(item);
                  return (
                  <article
                    key={item.id}
                    onClick={() => openArticleDetail(item)}
                    className="glass-card glass-hover-emerald rounded-xl sm:rounded-2xl overflow-hidden hover:-translate-y-0.5 flex flex-col justify-between group cursor-pointer transition-all duration-300"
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
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        />
                      </div>

                      <div className="p-2.5 sm:p-5 space-y-1 sm:space-y-2">
                        <p className="text-[9.5px] sm:text-[11px] font-medium text-[#465950] truncate">
                          <span className="font-semibold text-[#0F6B43]">{item.category}</span>
                          {' · '}
                          <span>{item.date}</span>
                        </p>

                        <h3 className="text-xs sm:text-base font-bold text-[#12211A] group-hover:text-[#0F6B43] transition-colors leading-snug line-clamp-2">
                          {item.title}
                        </h3>

                        <p className="hidden sm:line-clamp-2 text-xs text-[#465950] leading-relaxed">
                          {renderTextWithLinks(item.description || item.summary || '')}
                        </p>

                        {dlLinks.length > 0 && (
                          <div className="pt-1">
                            <a
                              href={dlLinks[0].href}
                              target="_blank"
                              rel="noopener noreferrer"
                              download
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg glass-btn-primary text-[10px] sm:text-[11px] font-semibold max-w-full"
                            >
                              <Download className="w-3 h-3 shrink-0" />
                              <span className="truncate">{dlLinks[0].label}</span>
                            </a>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="px-2.5 sm:px-5 py-2 sm:py-3 border-t border-white/60 flex items-center justify-between gap-1.5 sm:gap-2 text-[10.5px] sm:text-xs">
                      <span className="text-[#465950] truncate min-w-0">{item.organizer}</span>
                      <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => handleCopyNews(e, item)}
                          className="hidden sm:inline-flex glass-icon glass-hover-emerald w-7 h-7 rounded-lg cursor-pointer"
                          title="Salin link berita"
                          aria-label="Salin link berita"
                        >
                          {copiedId === item.id ? (
                            <Check className="w-3.5 h-3.5 text-[#0F6B43]" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <a
                          href={buildWhatsAppShareUrl(item, '#kegiatan')}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="hidden sm:inline-flex glass-icon glass-hover-emerald w-7 h-7 rounded-lg text-[#0F6B43]"
                          title="Bagikan ke WhatsApp"
                          aria-label="Bagikan ke WhatsApp"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                        </a>
                        <span className="inline-flex items-center gap-0.5 sm:gap-1 font-semibold text-[#0F6B43] pl-0.5 sm:pl-1">
                          <span>Baca</span>
                          <span className="glass-icon w-4 h-4 sm:w-5 sm:h-5 rounded-md">
                            <ChevronRight className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                          </span>
                        </span>
                      </div>
                    </div>
                  </article>
                  );
                })}
              </div>

              {filtered.length > 6 && (
                <div className="flex justify-center">
                  <button
                    type="button"
                    onClick={() => setShowAllNews((prev) => !prev)}
                    className="inline-flex items-center gap-1.5 sm:gap-2 px-4 py-2 sm:px-5 sm:py-2.5 rounded-full sm:rounded-xl glass-btn-secondary glass-hover-emerald text-[11px] sm:text-xs font-semibold cursor-pointer"
                  >
                    <span>
                      {showAllNews
                        ? 'Tampilkan Lebih Ringkas'
                        : `Tampilkan Semua Berita (${filtered.length})`}
                    </span>
                    <ArrowRight className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#0F6B43]" />
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className="text-center py-7 sm:py-10 glass-surface rounded-2xl">
              <span className="glass-icon w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl mx-auto mb-2 sm:mb-2.5">
                <BookOpen className="w-4 h-4 sm:w-5 sm:h-5" />
              </span>
              <p className="text-xs sm:text-sm font-semibold text-[#12211A]">
                {contentMode === 'artikel'
                  ? 'Belum ada artikel atau media unduhan pada kategori ini'
                  : 'Belum ada berita pada kategori ini'}
              </p>
            </div>
          )
        ) : filteredPhotos.length > 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
            {filteredPhotos.map((photo, idx) => (
              <button
                key={`${photo.url}-${idx}`}
                type="button"
                onClick={() => setActivePhoto(photo)}
                className="group glass-card glass-hover-emerald rounded-xl sm:rounded-2xl overflow-hidden text-left hover:-translate-y-0.5 cursor-pointer flex flex-col transition-all duration-300"
              >
                <div className="aspect-[4/3] w-full overflow-hidden bg-white/40 border-b border-white/60">
                  <img
                    src={resolveImageUrl(photo.url, LOCAL_FALLBACK_IMAGES.activity)}
                    alt={photo.title}
                    onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.activity)}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                </div>
                <div className="p-2 sm:p-3 space-y-0.5">
                  <p className="text-[9.5px] sm:text-[10px] font-semibold text-[#0F6B43] truncate">
                    {photo.category} · {photo.date}
                  </p>
                  <h4 className="text-[11px] sm:text-xs font-bold text-[#12211A] line-clamp-1 group-hover:text-[#0F6B43] transition-colors">
                    {photo.title}
                  </h4>
                  <p className="text-[10px] sm:text-[11px] text-[#465950] truncate">{photo.organizer}</p>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="text-center py-7 sm:py-10 glass-surface rounded-2xl">
            <span className="glass-icon w-9 h-9 sm:w-11 sm:h-11 rounded-xl sm:rounded-2xl mx-auto mb-2 sm:mb-2.5">
              <Camera className="w-4 h-4 sm:w-5 sm:h-5" />
            </span>
            <p className="text-xs sm:text-sm font-semibold text-[#12211A]">
              Belum ada foto dokumentasi pada kategori ini
            </p>
          </div>
        )}
      </div>

      {/* Article Reader Modal */}
      {isReaderOpen && (
        <Modal
          isOpen={isReaderOpen}
          onClose={closeArticleDetail}
          title={activeArticle?.title || 'Detail Berita & Kegiatan'}
          subtitle={
            activeArticle ? `${activeArticle.organizer} · ${activeArticle.date}` : 'Memuat artikel'
          }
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
                    {renderTextWithLinks(activeArticle.summary)}
                  </p>
                )}

              <div className="text-sm text-[#12211A] leading-relaxed whitespace-pre-line break-words">
                {renderTextWithLinks(
                  activeArticle.content ||
                    activeArticle.description ||
                    activeArticle.summary ||
                    'Isi lengkap artikel belum tersedia.'
                )}
              </div>

              {(() => {
                const dlLinks = getActivityDownloadLinks(activeArticle);
                if (dlLinks.length === 0) return null;
                return (
                  <div className="glass-tint rounded-2xl p-3.5 sm:p-4 space-y-2.5 border border-emerald-200/80">
                    <div className="flex items-center gap-2 text-xs font-bold text-[#0B5D3A]">
                      <Download className="w-4 h-4 text-[#0F6B43]" />
                      <span>Unduhan Media &amp; Template ({dlLinks.length})</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {dlLinks.map((dl) => (
                        <a
                          key={dl.id}
                          href={dl.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          download
                          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl glass-btn-primary text-xs font-semibold shadow-xs"
                        >
                          <Download className="w-3.5 h-3.5 shrink-0" />
                          <span>{dl.label}</span>
                          {dl.size && (
                            <span className="text-[10px] font-normal text-emerald-100">
                              ({dl.size})
                            </span>
                          )}
                        </a>
                      ))}
                    </div>
                  </div>
                );
              })()}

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

              {/* Bagikan Berita Bar (Salin Link & Share ke WhatsApp) */}
              <div className="glass-tint rounded-2xl p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
                <span className="inline-flex items-center gap-2 text-xs font-semibold text-[#12211A]">
                  <Share2 className="w-4 h-4 text-[#0F6B43]" />
                  <span>Bagikan Berita</span>
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={(e) => handleCopyNews(e, activeArticle)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass-btn-secondary glass-hover-emerald text-xs font-semibold cursor-pointer"
                  >
                    {copiedId === activeArticle.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#0F6B43]" />
                        <span>Link Disalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-[#0F6B43]" />
                        <span>Salin Link</span>
                      </>
                    )}
                  </button>
                  <a
                    href={buildWhatsAppShareUrl(activeArticle, '#kegiatan')}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass-btn-primary text-xs font-semibold"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Share ke WA</span>
                  </a>
                </div>
              </div>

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

      {/* Photo Preview Lightbox */}
      <Modal
        isOpen={!!activePhoto}
        onClose={() => setActivePhoto(null)}
        title={activePhoto?.title || 'Dokumentasi Foto'}
        subtitle={
          activePhoto
            ? `${activePhoto.organizer} · ${activePhoto.category} · ${activePhoto.date}`
            : undefined
        }
        maxWidth="4xl"
      >
        {activePhoto && (
          <div className="space-y-3">
            <div className="bg-slate-950 rounded-2xl overflow-hidden flex items-center justify-center max-h-[68dvh]">
              <img
                src={resolveImageUrl(activePhoto.url, LOCAL_FALLBACK_IMAGES.activity)}
                alt={activePhoto.title}
                onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.activity)}
                className="max-h-[68dvh] w-auto max-w-full object-contain"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setActivePhoto(null)}
                className="px-4 py-2 rounded-xl glass-btn-secondary text-xs font-semibold cursor-pointer"
              >
                Tutup Foto
              </button>
            </div>
          </div>
        )}
      </Modal>
    </section>
  );
};
