import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BookOpen,
  Building2,
  Calendar,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  Facebook,
  FileText,
  IdCard,
  Instagram,
  Loader2,
  Mail,
  MapPin,
  MessageCircle,
  Music2,
  Phone,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  Tag,
  Users,
  Youtube,
  ZoomIn,
} from 'lucide-react';
import { useApp } from '../../context/AppContext';
import { Activity, Officer, SpDocument } from '../../types';
import { Modal } from '../common/Modal';
import { DocumentPreviewModal } from '../common/DocumentPreviewModal';
import { BreadcrumbBar } from './DedicatedPages';
import {
  findActivityByIdentifier,
  findOfficerByIdentifier,
  getOfficerFallbackAvatar,
  handleImageError,
  inferOfficerOrganization,
  isSafeFileUrl,
  LOCAL_FALLBACK_IMAGES,
  mergeOfficerPreferRealPhoto,
  resolveImageUrl,
  resolveOfficerPhotoUrl,
  resolveOfficerPhotoWithLeaderFallback,
  slugifyIdentifier,
  sortByDisplayOrder,
} from '../../utils/rbac';
import { normalizeSocialUrl } from '../../utils/scoring';
import { renderTextWithLinks } from '../../utils/linkify';
import {
  buildWhatsAppShareUrl,
  copyNewsShareLink,
} from '../../utils/shareNews';
import { getActivityDownloadLinks } from '../../utils/activityMedia';

interface DedicatedPageBaseProps {
  onBackHome: () => void;
}

/* =====================================================================
 * 1. HALAMAN KHUSUS BERITA & KEGIATAN (Daftar + Filter + Detail Reader)
 * ===================================================================== */
interface BeritaDedicatedPageProps extends DedicatedPageBaseProps {
  initialDetailId?: string | null;
  onClearDetailId?: () => void;
}

export const BeritaDedicatedPage: React.FC<BeritaDedicatedPageProps> = ({
  onBackHome,
  initialDetailId,
  onClearDetailId,
}) => {
  const { activities, settings, fetchWithAuth, showToast } = useApp();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('ALL');
  const [activeArticle, setActiveArticle] = useState<Activity | null>(null);
  const [isReaderLoading, setIsReaderLoading] = useState(false);
  const [readerError, setReaderError] = useState<string | null>(null);
  const [zoomedPhoto, setZoomedPhoto] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleCopyArticle = async (e: React.MouseEvent, article: Activity) => {
    e.stopPropagation();
    const ok = await copyNewsShareLink(article, '#berita');
    if (ok) {
      setCopiedId(article.id);
      showToast('Link berita berhasil disalin', 'success');
      window.setTimeout(() => setCopiedId((prev) => (prev === article.id ? null : prev)), 2200);
    } else {
      showToast('Gagal menyalin link berita', 'error');
    }
  };

  const published = useMemo(
    () => activities.filter((a) => a.publicationStatus !== 'DRAFT'),
    [activities]
  );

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
      if (item.category && !base.includes(item.category)) base.push(item.category);
    });
    return base;
  }, [published]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return published.filter((item) => {
      const matchCat = selectedCategory === 'ALL' || item.category === selectedCategory;
      const matchSearch =
        !q ||
        item.title.toLowerCase().includes(q) ||
        (item.organizer || '').toLowerCase().includes(q) ||
        (item.location || '').toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
  }, [published, selectedCategory, searchQuery]);

  const openArticle = async (articleOrId: Activity | string) => {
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
    setIsReaderLoading(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });

    if (typeof window !== 'undefined' && key) {
      const slugKey = slugifyIdentifier(key) || encodeURIComponent(key);
      if (window.location.hash !== `#berita/${slugKey}`) {
        window.history.pushState({ beritaDetail: slugKey }, '', `#berita/${slugKey}`);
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
        setReaderError('Berita atau kegiatan yang dicari tidak ditemukan.');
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

  const resetArticleState = () => {
    setActiveArticle(null);
    setReaderError(null);
    if (onClearDetailId) onClearDetailId();
  };

  const closeArticle = () => {
    const shouldPop =
      pushedHistoryRef.current &&
      typeof window !== 'undefined' &&
      window.location.hash.startsWith('#berita/');
    pushedHistoryRef.current = false;
    resetArticleState();
    if (shouldPop) {
      window.history.back();
    } else if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', '#berita');
    }
  };

  useEffect(() => {
    if (initialDetailId) {
      openArticle(initialDetailId);
    } else if (
      activeArticle &&
      typeof window !== 'undefined' &&
      !window.location.hash.startsWith('#berita/')
    ) {
      pushedHistoryRef.current = false;
      resetArticleState();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialDetailId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onHistoryBack = () => {
      if (activeArticle && !window.location.hash.startsWith('#berita/')) {
        pushedHistoryRef.current = false;
        resetArticleState();
      }
    };
    window.addEventListener('popstate', onHistoryBack);
    window.addEventListener('hashchange', onHistoryBack);
    return () => {
      window.removeEventListener('popstate', onHistoryBack);
      window.removeEventListener('hashchange', onHistoryBack);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeArticle]);

  const pageTitle =
    settings.navMenuLabels?.kegiatan ||
    settings.sectionTitles?.kegiatanTitle ||
    'Berita & Kegiatan';

  return (
    <div className="min-h-screen pb-16">
      <BreadcrumbBar
        currentPageLabel={activeArticle ? activeArticle.title : pageTitle}
        sectionLabel={activeArticle ? pageTitle : ''}
        onBackHome={onBackHome}
      />

      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 pt-6 sm:pt-8">
        {/* Full Article Reader View */}
        {activeArticle || isReaderLoading || readerError ? (
          <div className="space-y-5">
            <button
              type="button"
              onClick={closeArticle}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white border border-slate-200 text-xs sm:text-sm font-semibold text-slate-700 hover:bg-emerald-50 hover:text-emerald-700 hover:border-emerald-200 transition cursor-pointer shadow-2xs"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Kembali ke Daftar Berita</span>
            </button>

            {isReaderLoading && !activeArticle ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-2.5">
                <Loader2 className="w-8 h-8 animate-spin text-emerald-600 mx-auto" />
                <p className="text-sm font-semibold text-slate-600">
                  Memuat isi berita &amp; dokumentasi...
                </p>
              </div>
            ) : readerError && !activeArticle ? (
              <div className="bg-white rounded-2xl border border-amber-200 p-10 text-center space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
                  <AlertCircle className="w-6 h-6" />
                </div>
                <p className="text-sm font-semibold text-slate-800">{readerError}</p>
                <button
                  type="button"
                  onClick={closeArticle}
                  className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
                >
                  Lihat Semua Berita
                </button>
              </div>
            ) : activeArticle ? (
              <article className="bg-white rounded-2xl sm:rounded-3xl border border-slate-200 shadow-xs overflow-hidden">
                <div className="aspect-[16/9] max-h-[480px] w-full bg-slate-100 relative overflow-hidden">
                  <img
                    src={resolveImageUrl(
                      activeArticle.coverImage || activeArticle.imageUrl,
                      LOCAL_FALLBACK_IMAGES.activity
                    )}
                    alt={activeArticle.title}
                    onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.activity)}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute top-3 left-3 sm:top-5 sm:left-5 flex flex-wrap gap-2">
                    <span className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold uppercase shadow">
                      {activeArticle.category}
                    </span>
                    {activeArticle.isFeatured && (
                      <span className="px-2.5 py-1 rounded-lg bg-amber-500 text-white text-[11px] font-bold inline-flex items-center gap-1 shadow">
                        <Sparkles className="w-3 h-3" />
                        Unggulan
                      </span>
                    )}
                  </div>
                </div>

                <div className="p-5 sm:p-8 lg:p-10 space-y-6">
                  {isReaderLoading && (
                    <div className="flex items-center gap-1.5 text-xs text-emerald-700 bg-emerald-50 px-3 py-1.5 rounded-lg border border-emerald-100">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>Menyinkronkan artikel terbaru...</span>
                    </div>
                  )}

                  <div className="space-y-3">
                    <h2 className="text-xl sm:text-3xl font-extrabold text-slate-900 leading-tight">
                      {activeArticle.title}
                    </h2>
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs sm:text-sm text-slate-600 bg-slate-50 p-3.5 rounded-xl border border-slate-200/80">
                      <span className="inline-flex items-center gap-1.5">
                        <Building2 className="w-4 h-4 text-emerald-600" />
                        <strong className="text-slate-900">{activeArticle.organizer || 'PAC IPNU IPPNU Dukun'}</strong>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Calendar className="w-4 h-4 text-emerald-600" />
                        <span>{activeArticle.date}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="w-4 h-4 text-emerald-600" />
                        <span>{activeArticle.location || '-'}</span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Tag className="w-4 h-4 text-emerald-600" />
                        <span>{activeArticle.category}</span>
                      </span>
                      {activeArticle.participantCount && (
                        <span className="inline-flex items-center gap-1.5">
                          <Users className="w-4 h-4 text-emerald-600" />
                          <span>{activeArticle.participantCount} Peserta</span>
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 mr-1">
                        <Share2 className="w-3.5 h-3.5 text-emerald-700" />
                        <span>Bagikan:</span>
                      </span>
                      <button
                        type="button"
                        onClick={(e) => handleCopyArticle(e, activeArticle)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-emerald-50 border border-slate-200 hover:border-emerald-200 text-xs font-semibold text-slate-700 hover:text-emerald-800 transition cursor-pointer"
                      >
                        {copiedId === activeArticle.id ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-700" />
                            <span>Link Disalin</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Salin Link</span>
                          </>
                        )}
                      </button>
                      <a
                        href={buildWhatsAppShareUrl(activeArticle, '#berita')}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold transition"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>Share ke WA</span>
                      </a>
                    </div>
                  </div>

                  {activeArticle.summary &&
                    activeArticle.summary !== (activeArticle.content || activeArticle.description) && (
                      <p className="text-sm sm:text-base font-semibold text-emerald-950 bg-emerald-50/70 p-4 rounded-xl border border-emerald-100 leading-relaxed break-words">
                        {renderTextWithLinks(activeArticle.summary)}
                      </p>
                    )}

                  <div
                    className={`prose prose-slate max-w-none text-sm sm:text-base text-slate-700 leading-relaxed whitespace-pre-line break-words ${
                      activeArticle.paragraphStyle === 'quote'
                        ? 'border-l-4 border-emerald-600 pl-4 italic bg-slate-50 py-3 rounded-r-xl'
                        : ''
                    }`}
                  >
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
                      <div className="p-4 sm:p-5 rounded-2xl bg-emerald-50 border border-emerald-200 space-y-3">
                        <h3 className="text-xs sm:text-sm font-bold text-emerald-950 flex items-center gap-2">
                          <Download className="w-4 h-4 text-emerald-700" />
                          <span>Unduhan Media &amp; Template ({dlLinks.length})</span>
                        </h3>
                        <div className="flex flex-wrap gap-2.5">
                          {dlLinks.map((dl) => (
                            <a
                              key={dl.id}
                              href={dl.href}
                              target="_blank"
                              rel="noopener noreferrer"
                              download
                              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs sm:text-sm font-bold shadow-xs transition"
                            >
                              <Download className="w-4 h-4 shrink-0" />
                              <span>{dl.label}</span>
                              {dl.size && (
                                <span className="text-[11px] font-normal text-emerald-100">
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
                    <div className="pt-5 border-t border-slate-200 space-y-3">
                      <h3 className="text-xs sm:text-sm font-bold uppercase tracking-wider text-slate-700">
                        Dokumentasi Foto ({activeArticle.photos.length})
                      </h3>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                        {activeArticle.photos.map((photo, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setZoomedPhoto(photo)}
                            className="group relative aspect-[4/3] rounded-xl overflow-hidden bg-slate-100 border border-slate-200 cursor-pointer"
                          >
                            <img
                              src={resolveImageUrl(photo, LOCAL_FALLBACK_IMAGES.activity)}
                              alt={`Dokumentasi ${idx + 1}`}
                              onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.activity)}
                              className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                            />
                            <span className="absolute inset-0 bg-slate-950/35 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                              <ZoomIn className="w-6 h-6 text-white" />
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </article>
            ) : null}
          </div>
        ) : (
          /* List View with Filter & Search */
          <div className="space-y-5">
            <div className="glass-surface rounded-2xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg sm:text-xl font-bold text-[#12211A]">
                    {settings.sectionTitles?.kegiatanTitle || 'Arsip Berita & Dokumentasi Kegiatan'}
                  </h2>
                  <p className="text-xs sm:text-sm text-[#465950] mt-0.5">
                    {settings.sectionTitles?.kegiatanSubtitle ||
                      'Telusuri seluruh laporan kegiatan, kabar organisasi, dan liputan pelajar NU Dukun.'}
                  </p>
                </div>
                <div className="relative w-full md:w-80">
                  <Search className="w-4 h-4 text-[#465950] absolute left-3 top-2.5 z-10 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Cari judul, lokasi, penyelenggara..."
                    className="w-full pl-9 pr-3 py-2 rounded-xl glass-input text-xs sm:text-sm text-[#12211A] placeholder:text-[#667870]"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setSelectedCategory(cat)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                      selectedCategory === cat
                        ? 'glass-btn-primary'
                        : 'glass-btn-secondary text-[#465950] hover:text-[#12211A]'
                    }`}
                  >
                    {cat === 'ALL' ? `Semua (${published.length})` : cat}
                  </button>
                ))}
              </div>
            </div>

            {filtered.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
                {filtered.map((item) => (
                  <article
                    key={item.id}
                    onClick={() => openArticle(item)}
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
                      <div className="p-4 space-y-2">
                        <p className="text-[11px] font-medium text-[#465950]">
                          <span className="font-semibold text-[#0F6B43]">{item.category}</span>
                          {' · '}
                          <span>{item.date}</span>
                        </p>
                        <h3 className="text-base font-bold text-[#12211A] group-hover:text-[#0F6B43] transition-colors leading-snug line-clamp-2">
                          {item.title}
                        </h3>
                        <p className="text-xs text-[#465950] leading-relaxed line-clamp-2">
                          {item.description || item.summary || item.content}
                        </p>
                        {(() => {
                          const dlLinks = getActivityDownloadLinks(item);
                          if (dlLinks.length === 0) return null;
                          return (
                            <div className="pt-1">
                              <a
                                href={dlLinks[0].href}
                                target="_blank"
                                rel="noopener noreferrer"
                                download
                                onClick={(e) => e.stopPropagation()}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-bold shadow-xs transition max-w-full"
                              >
                                <Download className="w-3.5 h-3.5 shrink-0" />
                                <span className="truncate">{dlLinks[0].label}</span>
                              </a>
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                    <div className="px-4 py-3 border-t border-white/60 flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-[#465950] truncate min-w-0">
                        {item.organizer}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={(e) => handleCopyArticle(e, item)}
                          className="glass-icon glass-hover-emerald w-7 h-7 rounded-lg cursor-pointer"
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
                          href={buildWhatsAppShareUrl(item, '#berita')}
                          target="_blank"
                          rel="noopener noreferrer"
                          onClick={(e) => e.stopPropagation()}
                          className="glass-icon glass-hover-emerald w-7 h-7 rounded-lg text-[#0F6B43]"
                          title="Bagikan ke WhatsApp"
                          aria-label="Bagikan ke WhatsApp"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                        </a>
                        <span className="text-[#0F6B43] font-semibold inline-flex items-center gap-1 pl-1">
                          <span>Baca</span>
                          <span className="glass-icon w-5 h-5 rounded-md">
                            <ChevronRight className="w-3 h-3" />
                          </span>
                        </span>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="glass-surface rounded-2xl p-12 text-center">
                <span className="glass-icon w-12 h-12 rounded-2xl mx-auto mb-3">
                  <BookOpen className="w-6 h-6" />
                </span>
                <h3 className="text-sm font-bold text-[#12211A]">
                  Tidak ada berita yang cocok
                </h3>
                <p className="text-xs text-[#465950] mt-1">
                  Coba ubah kategori atau kata kunci pencarian.
                </p>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Lightbox for inline article photo */}
      <Modal
        isOpen={!!zoomedPhoto}
        onClose={() => setZoomedPhoto(null)}
        title="Pratinjau Foto Dokumentasi"
        maxWidth="4xl"
      >
        {zoomedPhoto && (
          <div className="bg-slate-950 rounded-xl overflow-hidden flex items-center justify-center max-h-[70dvh]">
            <img
              src={resolveImageUrl(zoomedPhoto, LOCAL_FALLBACK_IMAGES.activity)}
              alt="Pratinjau dokumentasi"
              onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.activity)}
              className="max-h-[70dvh] w-auto max-w-full object-contain"
            />
          </div>
        )}
      </Modal>
    </div>
  );
};

/* =====================================================================
 * 2. HALAMAN KHUSUS GALERI (Filter Album/Kegiatan + Grid + Lightbox)
 * ===================================================================== */
export const GaleriDedicatedPage: React.FC<DedicatedPageBaseProps> = ({ onBackHome }) => {
  const { activities, settings } = useApp();
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [selectedAlbum, setSelectedAlbum] = useState('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const allPhotos = useMemo(() => {
    const list: {
      url: string;
      title: string;
      date: string;
      organizer: string;
      category: string;
    }[] = [];

    if (settings.activityGallery && settings.activityGallery.length > 0) {
      settings.activityGallery.forEach((item) => {
        if (!item.imageUrl) return;
        list.push({
          url: item.imageUrl,
          title: item.title,
          date: item.date || '2026',
          organizer: item.unitName || 'PAC Dukun',
          category: item.category || 'Dokumentasi',
        });
      });
    }

    activities.forEach((act) => {
      const mainImg = act.imageUrl || act.coverImage;
      if (mainImg && !list.some((ap) => ap.url === mainImg)) {
        list.push({
          url: mainImg,
          title: act.title,
          date: act.date,
          organizer: act.organizer || 'PAC Dukun',
          category: act.category || 'Kegiatan',
        });
      }
      if (act.photos && act.photos.length > 0) {
        act.photos.forEach((p) => {
          if (p && !list.some((ap) => ap.url === p)) {
            list.push({
              url: p,
              title: act.title,
              date: act.date,
              organizer: act.organizer || 'PAC Dukun',
              category: act.category || 'Kegiatan',
            });
          }
        });
      }
    });

    return list;
  }, [activities, settings.activityGallery]);

  const categories = useMemo(
    () => ['ALL', ...Array.from(new Set(allPhotos.map((p) => p.category).filter(Boolean)))],
    [allPhotos]
  );

  const albums = useMemo(
    () => ['ALL', ...Array.from(new Set(allPhotos.map((p) => p.organizer).filter(Boolean)))],
    [allPhotos]
  );

  const filteredPhotos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allPhotos.filter((photo) => {
      const matchCat = selectedCategory === 'ALL' || photo.category === selectedCategory;
      const matchAlbum = selectedAlbum === 'ALL' || photo.organizer === selectedAlbum;
      const matchSearch =
        !q ||
        photo.title.toLowerCase().includes(q) ||
        photo.organizer.toLowerCase().includes(q) ||
        photo.category.toLowerCase().includes(q);
      return matchCat && matchAlbum && matchSearch;
    });
  }, [allPhotos, selectedCategory, selectedAlbum, searchQuery]);

  const activePhoto =
    lightboxIndex !== null && filteredPhotos[lightboxIndex]
      ? filteredPhotos[lightboxIndex]
      : null;

  const pageTitle =
    settings.navMenuLabels?.galeri || settings.sectionTitles?.galeriTitle || 'Galeri Kegiatan';

  return (
    <div className="min-h-screen pb-16">
      <BreadcrumbBar currentPageLabel={pageTitle} sectionLabel="" onBackHome={onBackHome} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 space-y-5">
        <div className="glass-surface rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-[#12211A]">
                {settings.sectionTitles?.galeriTitle || 'Galeri Foto & Dokumentasi'}
              </h2>
              <p className="text-xs sm:text-sm text-[#465950] mt-0.5">
                {settings.sectionTitles?.galeriSubtitle ||
                  'Arsip visual kegiatan PAC, ranting desa, dan komisariat se-Kecamatan Dukun.'}
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2 w-full md:w-auto">
              <div className="relative flex-1 sm:w-64">
                <Search className="w-4 h-4 text-[#465950] absolute left-3 top-2.5 z-10 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setLightboxIndex(null);
                  }}
                  placeholder="Cari judul foto / kegiatan..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl glass-input text-xs sm:text-sm text-[#12211A] placeholder:text-[#667870]"
                />
              </div>
              <select
                value={selectedAlbum}
                onChange={(e) => {
                  setSelectedAlbum(e.target.value);
                  setLightboxIndex(null);
                }}
                className="px-3 py-2 rounded-xl glass-input text-xs sm:text-sm text-[#12211A]"
                aria-label="Filter album penyelenggara"
              >
                {albums.map((alb) => (
                  <option key={alb} value={alb}>
                    {alb === 'ALL' ? 'Semua Album / Unit' : alb}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setSelectedCategory(cat);
                  setLightboxIndex(null);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  selectedCategory === cat
                    ? 'glass-btn-primary'
                    : 'glass-btn-secondary text-[#465950] hover:text-[#12211A]'
                }`}
              >
                {cat === 'ALL' ? `Semua (${allPhotos.length})` : cat}
              </button>
            ))}
          </div>
        </div>

        {filteredPhotos.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {filteredPhotos.map((photo, idx) => (
              <button
                key={`${photo.url}-${idx}`}
                type="button"
                onClick={() => setLightboxIndex(idx)}
                className="group glass-card rounded-2xl overflow-hidden text-left hover:-translate-y-0.5 cursor-pointer flex flex-col"
              >
                <div className="aspect-[16/10] w-full overflow-hidden bg-white/40 border-b border-white/60">
                  <img
                    src={resolveImageUrl(photo.url, LOCAL_FALLBACK_IMAGES.activity)}
                    alt={photo.title}
                    onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.activity)}
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="p-3.5 space-y-1">
                  <p className="text-[11px] font-medium text-[#465950] truncate">
                    {photo.category} · {photo.date}
                  </p>
                  <div className="text-sm font-semibold text-[#12211A] group-hover:text-[#0F6B43] transition-colors line-clamp-1">
                    {photo.title}
                  </div>
                  <div className="text-xs text-[#465950] truncate">{photo.organizer}</div>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="glass-surface rounded-2xl p-12 text-center">
            <span className="glass-icon w-12 h-12 rounded-2xl mx-auto mb-3">
              <Camera className="w-6 h-6" />
            </span>
            <h3 className="text-sm font-bold text-[#12211A]">
              Belum ada foto pada filter ini
            </h3>
            <p className="text-xs text-[#465950] mt-1">
              Coba pilih album atau kategori lain untuk melihat dokumentasi kegiatan.
            </p>
          </div>
        )}
      </div>

      {/* Lightbox Modal with Prev/Next navigation */}
      <Modal
        isOpen={!!activePhoto}
        onClose={() => setLightboxIndex(null)}
        title={activePhoto?.title || 'Detail Foto'}
        subtitle={activePhoto ? `${activePhoto.organizer} • ${activePhoto.date}` : undefined}
        maxWidth="4xl"
      >
        {activePhoto && (
          <div className="space-y-4">
            <div className="relative rounded-2xl overflow-hidden bg-slate-950 flex items-center justify-center min-h-[240px] max-h-[65dvh]">
              <img
                src={resolveImageUrl(activePhoto.url, LOCAL_FALLBACK_IMAGES.activity)}
                alt={activePhoto.title}
                onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.activity)}
                className="max-h-[65dvh] w-auto max-w-full object-contain"
              />
              {filteredPhotos.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxIndex((prev) =>
                        prev === null
                          ? 0
                          : (prev - 1 + filteredPhotos.length) % filteredPhotos.length
                      )
                    }
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/90 hover:bg-white text-slate-900 shadow-lg cursor-pointer"
                    aria-label="Foto sebelumnya"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setLightboxIndex((prev) =>
                        prev === null ? 0 : (prev + 1) % filteredPhotos.length
                      )
                    }
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/90 hover:bg-white text-slate-900 shadow-lg cursor-pointer"
                    aria-label="Foto berikutnya"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-bold text-emerald-700">{activePhoto.organizer}</span>
                <span>•</span>
                <span>{activePhoto.date}</span>
                <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 font-semibold">
                  {activePhoto.category}
                </span>
                {lightboxIndex !== null && (
                  <span className="text-slate-400">
                    ({lightboxIndex + 1}/{filteredPhotos.length})
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setLightboxIndex(null)}
                className="px-4 py-1.5 rounded-xl border border-slate-300 hover:bg-slate-100 font-semibold text-slate-700 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};

/* =====================================================================
 * 3. HALAMAN KHUSUS PENGURUS PAC (Filter + Pencarian + Detail Portal)
 * ===================================================================== */
interface PengurusDedicatedPageProps extends DedicatedPageBaseProps {
  initialDetailId?: string | null;
  onClearDetailId?: () => void;
}

export const PengurusDedicatedPage: React.FC<PengurusDedicatedPageProps> = ({
  onBackHome,
  initialDetailId,
  onClearDetailId,
}) => {
  const { officers, spDocuments, settings, fetchWithAuth } = useApp();
  const [orgFilter, setOrgFilter] = useState<'ALL' | 'IPNU' | 'IPPNU'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedOfficer, setSelectedOfficer] = useState<Officer | null>(null);
  const [fetchedOfficer, setFetchedOfficer] = useState<Officer | null>(null);
  const [isDetailOpen, setIsDetailOpen] = useState(false);
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [previewSpDoc, setPreviewSpDoc] = useState<SpDocument | null>(null);
  const [showCvPreview, setShowCvPreview] = useState(false);

  const formattedPeriod = settings.period
    ? settings.period.toLowerCase().includes('masa khidmat')
      ? settings.period
      : `Masa Khidmat ${settings.period}`
    : 'Masa Khidmat 2024 - 2026';

  const pacOfficers = useMemo(
    () => sortByDisplayOrder(officers.filter((o) => !o.unitId)),
    [officers]
  );

  const pacSpDocs = useMemo(
    () => spDocuments.filter((d) => d.scopeLevel === 'PAC' || d.unitId === 'pac-dukun'),
    [spDocuments]
  );
  const pacSpIpnu = pacSpDocs.find((d) => d.organization === 'IPNU');
  const pacSpIppnu = pacSpDocs.find((d) => d.organization === 'IPPNU');

  const filteredOfficers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return pacOfficers.filter((o) => {
      const matchOrg = orgFilter === 'ALL' || o.organization === orgFilter;
      const matchSearch =
        !q ||
        o.fullName.toLowerCase().includes(q) ||
        o.position.toLowerCase().includes(q) ||
        (o.nia || '').toLowerCase().includes(q) ||
        (o.department || '').toLowerCase().includes(q);
      return matchOrg && matchSearch;
    });
  }, [pacOfficers, orgFilter, searchQuery]);

  const openOfficerDetail = async (officerOrId: Officer | string) => {
    const key =
      typeof officerOrId === 'string'
        ? officerOrId
        : officerOrId.id || officerOrId.nia || officerOrId.fullName;
    const localMatch =
      typeof officerOrId === 'string'
        ? findOfficerByIdentifier(officers, key)
        : findOfficerByIdentifier(officers, officerOrId.id) ||
          findOfficerByIdentifier(officers, officerOrId.nia) ||
          officerOrId;

    setSelectedOfficer(localMatch || null);
    setFetchedOfficer(null);
    setDetailError(null);
    setIsDetailOpen(true);
    setIsDetailLoading(true);

    if (typeof window !== 'undefined' && key) {
      const slugKey = slugifyIdentifier(key) || encodeURIComponent(key);
      if (window.location.hash !== `#pengurus/${slugKey}`) {
        window.history.pushState({ pengurusDetail: slugKey }, '', `#pengurus/${slugKey}`);
        pushedHistoryRef.current = true;
      }
    }

    try {
      const res = await fetchWithAuth(`/api/officers/${encodeURIComponent(key)}`);
      if (res.status === 403) {
        setFetchedOfficer(null);
        setSelectedOfficer(null);
        setDetailError('Akses ditolak (403): Anda tidak memiliki izin melihat detail pengurus ini.');
      } else if (res.ok) {
        const data = await res.json();
        if (data?.officer) {
          const remoteOfficer = data.officer as Officer;
          setFetchedOfficer(
            localMatch ? mergeOfficerPreferRealPhoto(localMatch, remoteOfficer) : remoteOfficer
          );
        }
      } else if (res.status === 404) {
        // Pertahankan data & foto pengurus lokal yang sudah termuat saat endpoint detail 404
        if (!localMatch) {
          setDetailError('Data pengurus tidak ditemukan atau telah diperbarui.');
        }
      } else if (!localMatch) {
        setDetailError('Data pengurus tidak ditemukan atau telah diperbarui.');
      }
    } catch {
      if (!localMatch) {
        setDetailError('Gagal memuat detail pengurus dari server.');
      }
    } finally {
      setIsDetailLoading(false);
    }
  };

  const pushedHistoryRef = useRef(false);

  const resetOfficerState = () => {
    setIsDetailOpen(false);
    setSelectedOfficer(null);
    setFetchedOfficer(null);
    setDetailError(null);
    setShowCvPreview(false);
    if (onClearDetailId) onClearDetailId();
  };

  const closeOfficerDetail = () => {
    const shouldPop =
      pushedHistoryRef.current &&
      typeof window !== 'undefined' &&
      window.location.hash.startsWith('#pengurus/');
    pushedHistoryRef.current = false;
    resetOfficerState();
    if (shouldPop) {
      window.history.back();
    } else if (typeof window !== 'undefined') {
      window.history.replaceState(null, '', '#pengurus');
    }
  };

  useEffect(() => {
    if (initialDetailId) {
      openOfficerDetail(initialDetailId);
    } else if (
      isDetailOpen &&
      typeof window !== 'undefined' &&
      !window.location.hash.startsWith('#pengurus/')
    ) {
      pushedHistoryRef.current = false;
      resetOfficerState();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialDetailId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onHistoryBack = () => {
      if (isDetailOpen && !window.location.hash.startsWith('#pengurus/')) {
        pushedHistoryRef.current = false;
        resetOfficerState();
      }
    };
    window.addEventListener('popstate', onHistoryBack);
    window.addEventListener('hashchange', onHistoryBack);
    return () => {
      window.removeEventListener('popstate', onHistoryBack);
      window.removeEventListener('hashchange', onHistoryBack);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDetailOpen]);

  const baseLocalOfficer = selectedOfficer
    ? findOfficerByIdentifier(officers, selectedOfficer.id) ||
      findOfficerByIdentifier(officers, selectedOfficer.nia) ||
      selectedOfficer
    : null;
  const liveOfficer = fetchedOfficer
    ? baseLocalOfficer
      ? mergeOfficerPreferRealPhoto(baseLocalOfficer, fetchedOfficer)
      : fetchedOfficer
    : baseLocalOfficer;
  const pageTitle =
    settings.navMenuLabels?.pengurus || 'Kepengurusan PAC';

  return (
    <div className="min-h-screen pb-16">
      <BreadcrumbBar currentPageLabel={pageTitle} sectionLabel="" onBackHome={onBackHome} />

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8 space-y-5">
        <div className="glass-surface rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <h2 className="text-lg sm:text-xl font-bold text-[#12211A]">
                {settings.sectionTitles?.pengurusTitle || 'Struktur Pengurus Harian PAC'}
              </h2>
              <p className="text-xs sm:text-sm text-[#465950] mt-0.5">
                {formattedPeriod} · Total {pacOfficers.length} pengurus terdaftar. Klik kartu untuk melihat profil lengkap.
              </p>
            </div>
            <div className="relative w-full md:w-80">
              <Search className="w-4 h-4 text-[#465950] absolute left-3 top-2.5 z-10 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari nama, jabatan, NIA..."
                className="w-full pl-9 pr-3 py-2 rounded-xl glass-input text-xs sm:text-sm text-[#12211A] placeholder:text-[#667870]"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {([
              { id: 'ALL', label: `Semua (${pacOfficers.length})` },
              {
                id: 'IPNU',
                label: `IPNU (${pacOfficers.filter((o) => o.organization === 'IPNU').length})`,
              },
              {
                id: 'IPPNU',
                label: `IPPNU (${pacOfficers.filter((o) => o.organization === 'IPPNU').length})`,
              },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setOrgFilter(tab.id)}
                className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer ${
                  orgFilter === tab.id
                    ? 'glass-btn-primary'
                    : 'glass-btn-secondary text-[#465950] hover:text-[#12211A]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {(pacSpIpnu || pacSpIppnu) && (
            <div className="pt-3 border-t border-white/65 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
              <div className="flex items-center gap-2 text-xs font-bold text-[#0F6B43] shrink-0">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Surat Pengesahan (SP) PAC</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {([
                  { label: 'SP PAC IPNU', doc: pacSpIpnu },
                  { label: 'SP PAC IPPNU', doc: pacSpIppnu },
                ] as const).map(({ label, doc }) => {
                  if (!doc) return null;
                  const canOpen = isSafeFileUrl(doc.fileUrl);
                  return (
                    <div
                      key={label}
                      className="inline-flex flex-wrap items-center gap-2 px-3 py-1.5 rounded-xl bg-white/75 border border-white/90 text-[11px]"
                    >
                      <span className="font-bold text-[#12211A]">{label}</span>
                      {doc.spNumber && (
                        <span className="nia-font text-[#465950]">{doc.spNumber}</span>
                      )}
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                          doc.status === 'AKTIF'
                            ? 'bg-emerald-50 text-[#0F6B43] border border-emerald-200/80'
                            : 'bg-amber-50 text-amber-800 border border-amber-200/80'
                        }`}
                      >
                        {doc.status === 'AKTIF' ? 'Sah / Aktif' : doc.status}
                      </span>
                      {canOpen && (
                        <button
                          type="button"
                          onClick={() => setPreviewSpDoc(doc)}
                          className="inline-flex items-center gap-1 font-semibold text-[#0F6B43] hover:underline cursor-pointer"
                        >
                          <Eye className="w-3 h-3" />
                          <span>Lihat Berkas</span>
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {filteredOfficers.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredOfficers.map((officer) => {
              const orgLabel = inferOfficerOrganization(officer);
              const fallback = getOfficerFallbackAvatar(orgLabel);
              const photoSrc = resolveOfficerPhotoWithLeaderFallback(
                officer,
                settings.historicalLeaders,
                fallback
              );
              const socialItems = [
                {
                  key: 'instagram',
                  label: 'Instagram',
                  url: normalizeSocialUrl('instagram', officer.socialLinks?.instagram),
                  icon: <Instagram className="w-3 h-3 text-pink-600" />,
                },
                {
                  key: 'facebook',
                  label: 'Facebook',
                  url: normalizeSocialUrl('facebook', officer.socialLinks?.facebook),
                  icon: <Facebook className="w-3 h-3 text-blue-600" />,
                },
                {
                  key: 'youtube',
                  label: 'YouTube',
                  url: normalizeSocialUrl('youtube', officer.socialLinks?.youtube),
                  icon: <Youtube className="w-3 h-3 text-red-600" />,
                },
                {
                  key: 'tiktok',
                  label: 'TikTok',
                  url: normalizeSocialUrl('tiktok', officer.socialLinks?.tiktok),
                  icon: <Music2 className="w-3 h-3 text-slate-800" />,
                },
              ].filter((item) => item.url && isSafeFileUrl(item.url));
              return (
                <div
                  key={officer.id}
                  onClick={() => openOfficerDetail(officer)}
                  className="glass-card rounded-2xl p-4 hover:-translate-y-0.5 flex flex-col justify-between group cursor-pointer"
                >
                  <div className="space-y-3">
                    <div className="flex items-start gap-3">
                      <img
                        key={photoSrc}
                        src={photoSrc}
                        alt={officer.fullName}
                        referrerPolicy="no-referrer"
                        onError={(e) =>
                          handleImageError(e, fallback, {
                            id: officer.id,
                            label: officer.fullName,
                            rawUrl: officer.photoUrl || officer.avatar || officer.photoFileId || '',
                          })
                        }
                        className="w-20 h-24 sm:w-24 sm:h-28 rounded-xl object-cover object-top border border-white/80 bg-white/40 shrink-0"
                      />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="text-[11px] font-semibold text-[#0F6B43] truncate">
                          {orgLabel} · {officer.position}
                        </div>
                        <h3 className="text-sm font-bold text-[#12211A] group-hover:text-[#0F6B43] transition-colors leading-snug line-clamp-2">
                          {officer.fullName}
                        </h3>
                        <div className="text-[11px] nia-font text-[#465950] truncate">
                          NIA: {officer.nia || '-'}
                        </div>
                      </div>
                    </div>

                    {(officer.bio || officer.description) && (
                      <p className="text-xs text-[#465950] line-clamp-2 leading-relaxed">
                        {officer.bio || officer.description}
                      </p>
                    )}

                    {socialItems.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {socialItems.map((item) => (
                          <a
                            key={item.key}
                            href={item.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            aria-label={`${item.label} ${officer.fullName}`}
                            title={`${item.label} ${officer.fullName}`}
                            className="inline-flex items-center justify-center w-6 h-6 rounded-lg bg-white/85 hover:bg-white border border-white/90 shadow-2xs transition hover:scale-105"
                          >
                            {item.icon}
                          </a>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="pt-2.5 mt-3 border-t border-white/60 flex items-center justify-between text-xs">
                    <span className="text-[#465950] truncate max-w-[150px]">
                      {officer.department || 'Pengurus Harian'}
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold text-[#0F6B43] shrink-0">
                      <span>Detail</span>
                      <span className="glass-icon w-5 h-5 rounded-md">
                        <ChevronRight className="w-3 h-3" />
                      </span>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="glass-surface rounded-2xl p-12 text-center">
            <span className="glass-icon w-12 h-12 rounded-2xl mx-auto mb-3">
              <Users className="w-6 h-6" />
            </span>
            <h3 className="text-sm font-bold text-[#12211A]">
              Tidak ada pengurus yang cocok
            </h3>
            <p className="text-xs text-[#465950] mt-1">
              Coba ubah filter organisasi atau kata kunci pencarian.
            </p>
          </div>
        )}
      </div>

      {/* Officer Detail Modal (Portal z-[70], centered, scrollable max-h-[90dvh]) */}
      <Modal
        isOpen={isDetailOpen}
        onClose={closeOfficerDetail}
        title="Profil Pengurus Harian PAC"
        subtitle={liveOfficer?.period || formattedPeriod}
        maxWidth="md"
      >
        {isDetailLoading && !liveOfficer ? (
          <div className="py-10 text-center space-y-2 text-slate-500">
            <Loader2 className="w-7 h-7 animate-spin text-emerald-600 mx-auto" />
            <p className="text-xs font-semibold">Memuat detail pengurus...</p>
          </div>
        ) : detailError && !liveOfficer ? (
          <div className="py-8 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-amber-100 text-amber-700 flex items-center justify-center mx-auto">
              <AlertCircle className="w-6 h-6" />
            </div>
            <p className="text-xs font-semibold text-slate-700">{detailError}</p>
            <button
              type="button"
              onClick={closeOfficerDetail}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Tutup
            </button>
          </div>
        ) : liveOfficer ? (
          <div className="space-y-4">
            <div className="flex items-center gap-4 p-4 rounded-2xl bg-emerald-50/70 border border-emerald-100">
              {(() => {
                const modalOrg = inferOfficerOrganization(liveOfficer);
                const modalFallback = getOfficerFallbackAvatar(modalOrg);
                const modalPhotoSrc = resolveOfficerPhotoWithLeaderFallback(
                  liveOfficer,
                  settings.historicalLeaders,
                  modalFallback
                );
                return (
                  <img
                    key={modalPhotoSrc}
                    src={modalPhotoSrc}
                    alt={liveOfficer.fullName}
                    referrerPolicy="no-referrer"
                    onError={(e) =>
                      handleImageError(e, modalFallback, {
                        id: liveOfficer.id,
                        label: liveOfficer.fullName,
                        rawUrl: liveOfficer.photoUrl || liveOfficer.avatar || liveOfficer.photoFileId || '',
                      })
                    }
                    className="w-16 h-20 rounded-2xl object-cover border-2 border-emerald-600 shadow-md shrink-0 bg-white"
                  />
                );
              })()}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5 mb-1">
                  <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-200 text-emerald-900 uppercase">
                    {inferOfficerOrganization(liveOfficer)}
                  </span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-white text-slate-700 border border-slate-200">
                    {liveOfficer.status || 'Aktif'}
                  </span>
                </div>
                <h3 className="font-extrabold text-slate-900 text-base leading-snug">
                  {liveOfficer.fullName}
                </h3>
                <p className="text-xs text-emerald-800 font-semibold">{liveOfficer.position}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-start gap-2">
                <IdCard className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <span className="text-[10px] text-slate-500 block">Nomor Induk Anggota (NIA)</span>
                  <span className="nia-font font-bold text-slate-900 break-all">
                    {liveOfficer.nia || 'Belum tercatat'}
                  </span>
                </div>
              </div>
              <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-start gap-2">
                <Calendar className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <span className="text-[10px] text-slate-500 block">Masa Khidmat</span>
                  <span className="font-bold text-slate-900">
                    {liveOfficer.period || formattedPeriod}
                  </span>
                </div>
              </div>
              <div className="sm:col-span-2 p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-start gap-2">
                <Building2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                <div>
                  <span className="text-[10px] text-slate-500 block">Departemen / Tingkat</span>
                  <span className="font-semibold text-slate-900">
                    {liveOfficer.department || 'Pengurus Harian'} •{' '}
                    {liveOfficer.unitName || 'PAC Kecamatan Dukun'}
                  </span>
                </div>
              </div>
              {(liveOfficer.birthPlace || liveOfficer.birthDate) && (
                <div className="sm:col-span-2 p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-start gap-2">
                  <Calendar className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="text-[10px] text-slate-500 block">Tempat, Tanggal Lahir</span>
                    <span className="font-semibold text-slate-900">
                      {[
                        liveOfficer.birthPlace,
                        liveOfficer.birthDate
                          ? new Date(liveOfficer.birthDate).toLocaleDateString('id-ID', {
                              day: 'numeric',
                              month: 'long',
                              year: 'numeric',
                            })
                          : '',
                      ]
                        .filter(Boolean)
                        .join(', ')}
                    </span>
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-1">
              <span className="text-xs font-bold text-slate-700">Profil, Tugas &amp; Dedikasi:</span>
              <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 p-3 rounded-xl border border-slate-100">
                {liveOfficer.bio ||
                  liveOfficer.description ||
                  'Belum ada catatan bio atau uraian tugas khusus untuk pengurus ini.'}
              </p>
            </div>

            {liveOfficer.cvUrl && isSafeFileUrl(liveOfficer.cvUrl) && (() => {
              const cvUrl = liveOfficer.cvUrl;
              const driveMatch = cvUrl.match(/\/file\/d\/([a-zA-Z0-9_-]+)/) || cvUrl.match(/[?&]id=([a-zA-Z0-9_-]+)/);
              const cvFileId = liveOfficer.cvFileId || (driveMatch ? driveMatch[1] : '');
              const isImg =
                (liveOfficer.cvMimeType || '').startsWith('image/') ||
                /\.(jpg|jpeg|png|webp|gif)(\?|$)/i.test(cvUrl);
              const embedUrl = cvFileId
                ? `https://drive.google.com/file/d/${encodeURIComponent(cvFileId)}/preview`
                : cvUrl;
              return (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                    <div className="inline-flex items-center gap-2 min-w-0 text-xs font-semibold text-slate-900">
                      <FileText className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span className="truncate">{liveOfficer.cvName || 'Berkas CV Pengurus'}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowCvPreview((prev) => !prev)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold shrink-0 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{showCvPreview ? 'Tutup CV' : 'Preview CV'}</span>
                    </button>
                  </div>
                  {showCvPreview && (
                    <div className="rounded-xl border border-emerald-200 bg-white overflow-hidden">
                      {isImg && !cvFileId ? (
                        <img
                          src={resolveImageUrl(cvUrl, getOfficerFallbackAvatar(liveOfficer.organization))}
                          alt={`CV ${liveOfficer.fullName}`}
                          referrerPolicy="no-referrer"
                          className="w-full max-h-[380px] object-contain bg-slate-50"
                        />
                      ) : (
                        <iframe
                          src={embedUrl}
                          title={`Preview CV ${liveOfficer.fullName}`}
                          className="w-full h-[360px] bg-slate-50 border-0"
                          sandbox="allow-scripts allow-same-origin allow-popups"
                          loading="lazy"
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            <div className="space-y-2 pt-2 border-t border-slate-100 text-xs text-slate-600">
              {liveOfficer.phone && (
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-2 font-mono truncate">
                    <Phone className="w-4 h-4 text-emerald-600 shrink-0" />
                    {liveOfficer.phone}
                  </span>
                  <a
                    href={`https://wa.me/${liveOfficer.phone
                      .replace(/[^0-9]/g, '')
                      .replace(/^0/, '62')}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shrink-0"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    WhatsApp
                  </a>
                </div>
              )}
              {liveOfficer.email && (
                <a
                  href={`mailto:${liveOfficer.email}`}
                  className="flex items-center gap-2 text-slate-700 hover:text-emerald-700"
                >
                  <Mail className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="font-mono truncate">{liveOfficer.email}</span>
                </a>
              )}
              {!liveOfficer.phone && !liveOfficer.email && (
                <p className="text-[11px] text-slate-400 italic">Kontak pengurus belum ditambahkan.</p>
              )}
              {(() => {
                const socialItems = [
                  {
                    key: 'instagram',
                    label: 'Instagram',
                    url: normalizeSocialUrl('instagram', liveOfficer.socialLinks?.instagram),
                    icon: <Instagram className="w-3.5 h-3.5 text-pink-600" />,
                  },
                  {
                    key: 'facebook',
                    label: 'Facebook',
                    url: normalizeSocialUrl('facebook', liveOfficer.socialLinks?.facebook),
                    icon: <Facebook className="w-3.5 h-3.5 text-blue-600" />,
                  },
                  {
                    key: 'youtube',
                    label: 'YouTube',
                    url: normalizeSocialUrl('youtube', liveOfficer.socialLinks?.youtube),
                    icon: <Youtube className="w-3.5 h-3.5 text-red-600" />,
                  },
                  {
                    key: 'tiktok',
                    label: 'TikTok',
                    url: normalizeSocialUrl('tiktok', liveOfficer.socialLinks?.tiktok),
                    icon: <Music2 className="w-3.5 h-3.5 text-slate-800" />,
                  },
                ].filter((item) => item.url && isSafeFileUrl(item.url));
                if (socialItems.length === 0) return null;
                return (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {socialItems.map((item) => (
                      <a
                        key={item.key}
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-50 border border-slate-200/80 text-[11px] font-semibold text-slate-800 hover:text-emerald-700 hover:border-emerald-300"
                      >
                        {item.icon}
                        <span>{item.label}</span>
                      </a>
                    ))}
                  </div>
                );
              })()}
            </div>

            <button
              type="button"
              onClick={closeOfficerDetail}
              className="w-full py-2.5 rounded-xl border border-slate-300 font-semibold text-xs text-slate-700 hover:bg-slate-100 transition cursor-pointer"
            >
              Tutup Profil
            </button>
          </div>
        ) : (
          <div className="py-8 text-center text-xs text-slate-500">
            Data pengurus belum tersedia.
          </div>
        )}
      </Modal>

      <DocumentPreviewModal
        doc={previewSpDoc}
        isOpen={!!previewSpDoc}
        onClose={() => setPreviewSpDoc(null)}
        canVerify={false}
      />
    </div>
  );
};
