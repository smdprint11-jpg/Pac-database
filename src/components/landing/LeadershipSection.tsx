import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { Modal } from '../common/Modal';
import { DocumentPreviewModal } from '../common/DocumentPreviewModal';
import { FadeUp } from '../common/MotionPrimitives';
import {
  Phone,
  Mail,
  ChevronRight,
  ChevronLeft,
  ArrowRight,
  Loader2,
  AlertCircle,
  MessageCircle,
  IdCard,
  Calendar,
  Building2,
  ShieldCheck,
  FileText,
  Eye,
  Instagram,
  Facebook,
  Youtube,
  Music2,
} from 'lucide-react';
import { Officer, SpDocument } from '../../types';
import {
  findOfficerByIdentifier,
  getOfficerFallbackAvatar,
  handleImageError,
  inferOfficerOrganization,
  isSafeFileUrl,
  mergeOfficerPreferRealPhoto,
  resolveImageUrl,
  resolveOfficerPhotoUrl,
  resolveOfficerPhotoWithLeaderFallback,
  slugifyIdentifier,
} from '../../utils/rbac';
import { normalizeSocialUrl } from '../../utils/scoring';
import { useSwipeGesture } from '../../hooks/useSwipeGesture';

interface LeadershipSectionProps {
  initialDetailId?: string | null;
  onClearDetailId?: () => void;
  onViewAll?: () => void;
}

export const LeadershipSection: React.FC<LeadershipSectionProps> = ({
  initialDetailId,
  onClearDetailId,
  onViewAll,
}) => {
  const { officers, spDocuments, settings, fetchWithAuth } = useApp();
  const [filterOrg, setFilterOrg] = useState<'ALL' | 'IPNU' | 'IPPNU'>('ALL');
  const [selectedOfficer, setSelectedOfficer] = useState<Officer | null>(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [fetchedOfficer, setFetchedOfficer] = useState<Officer | null>(null);
  const [pageIndex, setPageIndex] = useState(0);
  const [isHovered, setIsHovered] = useState(false);
  const [previewSpDoc, setPreviewSpDoc] = useState<SpDocument | null>(null);
  const [showCvPreview, setShowCvPreview] = useState(false);

  const [itemsPerSlide, setItemsPerSlide] = useState<number>(() => {
    if (typeof window === 'undefined') return 3;
    if (window.innerWidth < 640) return 2;
    if (window.innerWidth < 1024) return 2;
    return 3;
  });

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth < 640) setItemsPerSlide(2);
      else if (window.innerWidth < 1024) setItemsPerSlide(2);
      else setItemsPerSlide(3);
    };
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const formattedPeriod = settings.period
    ? settings.period.toLowerCase().includes('masa khidmat')
      ? settings.period
      : `Masa Khidmat ${settings.period}`
    : 'Masa Khidmat 2024 - 2026';

  const pacOfficers = useMemo(
    () =>
      officers
        .filter((o) => !o.unitId)
        .map((o, idx) => ({ o, idx }))
        .sort((a, b) => {
          const oa = a.o.displayOrder ?? a.o.orderIndex ?? 9999;
          const ob = b.o.displayOrder ?? b.o.orderIndex ?? 9999;
          return oa !== ob ? oa - ob : a.idx - b.idx;
        })
        .map((entry) => entry.o),
    [officers]
  );

  const pacSpDocs = useMemo(
    () => spDocuments.filter((d) => d.scopeLevel === 'PAC' || d.unitId === 'pac-dukun'),
    [spDocuments]
  );
  const pacSpIpnu = pacSpDocs.find((d) => d.organization === 'IPNU');
  const pacSpIppnu = pacSpDocs.find((d) => d.organization === 'IPPNU');

  const filteredOfficers = useMemo(
    () =>
      pacOfficers.filter((o) => {
        if (filterOrg === 'ALL') return true;
        return o.organization === filterOrg;
      }),
    [pacOfficers, filterOrg]
  );

  const pages = useMemo(() => {
    const chunks: Officer[][] = [];
    for (let i = 0; i < filteredOfficers.length; i += itemsPerSlide) {
      chunks.push(filteredOfficers.slice(i, i + itemsPerSlide));
    }
    return chunks;
  }, [filteredOfficers, itemsPerSlide]);

  const totalPages = Math.max(1, pages.length);

  useEffect(() => {
    setPageIndex(0);
  }, [filterOrg, itemsPerSlide]);

  useEffect(() => {
    if (pageIndex >= totalPages) setPageIndex(0);
  }, [pageIndex, totalPages]);

  // Smooth auto-play slideshow (paused on hover or modal open)
  const autoPlayMs =
    typeof settings.landingLayout?.leadershipAutoPlayMs === 'number' &&
    Number.isFinite(settings.landingLayout.leadershipAutoPlayMs)
      ? settings.landingLayout.leadershipAutoPlayMs
      : 4800;

  const leadSwipe = useSwipeGesture({
    onSwipeLeft: () => setPageIndex((prev) => (prev + 1) % totalPages),
    onSwipeRight: () => setPageIndex((prev) => (prev - 1 + totalPages) % totalPages),
    enabled: totalPages > 1,
    threshold: 40,
  });

  useEffect(() => {
    if (
      autoPlayMs <= 0 ||
      totalPages <= 1 ||
      isHovered ||
      leadSwipe.isDragging ||
      isDetailModalOpen
    )
      return;
    const timer = window.setInterval(() => {
      setPageIndex((prev) => (prev + 1) % totalPages);
    }, autoPlayMs);
    return () => window.clearInterval(timer);
  }, [autoPlayMs, totalPages, isHovered, leadSwipe.isDragging, isDetailModalOpen]);

  const openOfficerDetail = async (officerOrIdentifier: Officer | string) => {
    const key =
      typeof officerOrIdentifier === 'string'
        ? officerOrIdentifier
        : officerOrIdentifier.id || officerOrIdentifier.nia || officerOrIdentifier.fullName;
    const localMatch =
      typeof officerOrIdentifier === 'string'
        ? findOfficerByIdentifier(officers, key)
        : findOfficerByIdentifier(officers, officerOrIdentifier.id) ||
          findOfficerByIdentifier(officers, officerOrIdentifier.nia) ||
          officerOrIdentifier;

    setSelectedOfficer(localMatch || null);
    setFetchedOfficer(null);
    setDetailError(null);
    setIsDetailModalOpen(true);
    setIsDetailLoading(true);

    if (typeof window !== 'undefined' && key) {
      const slugKey = slugifyIdentifier(key) || encodeURIComponent(key);
      if (window.location.hash !== `#pengurus/${slugKey}`) {
        window.history.pushState({ officerDetail: slugKey }, '', `#pengurus/${slugKey}`);
        pushedHistoryRef.current = true;
      }
    }

    try {
      const res = await fetchWithAuth(`/api/officers/${encodeURIComponent(key)}`);
      if (res.status === 403) {
        setFetchedOfficer(null);
        setSelectedOfficer(null);
        setDetailError(
          'Akses ditolak (403): Anda tidak memiliki izin melihat detail pengurus ini.'
        );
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
        setDetailError(
          'Gagal memuat detail pengurus dari server. Silakan coba beberapa saat lagi.'
        );
      }
    } finally {
      setIsDetailLoading(false);
    }
  };

  const pushedHistoryRef = useRef(false);

  const resetOfficerDetailState = () => {
    setIsDetailModalOpen(false);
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
    resetOfficerDetailState();
    if (shouldPop) {
      window.history.back();
    } else if (typeof window !== 'undefined' && window.location.hash.startsWith('#pengurus/')) {
      window.history.replaceState(null, '', '#pengurus');
    }
  };

  useEffect(() => {
    if (initialDetailId) {
      openOfficerDetail(initialDetailId);
    } else if (
      isDetailModalOpen &&
      typeof window !== 'undefined' &&
      !window.location.hash.startsWith('#pengurus/')
    ) {
      pushedHistoryRef.current = false;
      resetOfficerDetailState();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialDetailId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onHistoryBack = () => {
      if (isDetailModalOpen && !window.location.hash.startsWith('#pengurus/')) {
        pushedHistoryRef.current = false;
        resetOfficerDetailState();
      }
    };
    window.addEventListener('popstate', onHistoryBack);
    window.addEventListener('hashchange', onHistoryBack);
    return () => {
      window.removeEventListener('popstate', onHistoryBack);
      window.removeEventListener('hashchange', onHistoryBack);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDetailModalOpen]);

  const baseLocalOfficer = selectedOfficer
    ? findOfficerByIdentifier(officers, selectedOfficer.id) ||
      findOfficerByIdentifier(officers, selectedOfficer.nia) ||
      selectedOfficer
    : null;
  const liveSelectedOfficer = fetchedOfficer
    ? baseLocalOfficer
      ? mergeOfficerPreferRealPhoto(baseLocalOfficer, fetchedOfficer)
      : fetchedOfficer
    : baseLocalOfficer;

  const gridColsClass =
    itemsPerSlide === 1
      ? 'grid-cols-1'
      : itemsPerSlide === 2
      ? 'grid-cols-2'
      : 'grid-cols-3';

  return (
    <section
      id="pengurus"
      className="band-soft-emerald perf-section py-7 sm:py-16 scroll-mt-16"
    >
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 space-y-4 sm:space-y-8">
        {/* Header matching Gambar 3 */}
        <FadeUp className="flex flex-col md:flex-row md:items-end justify-between gap-3 sm:gap-4">
          <div className="max-w-2xl space-y-1 sm:space-y-2">
            <p className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-[#0F6B43]">
              Kepengurusan
            </p>
            <h2 className="text-lg sm:text-3xl lg:text-[2rem] font-bold text-[#12211A] tracking-tight leading-snug">
              {settings.sectionTitles?.pengurusTitle ||
                'Pimpinan Harian PAC IPNU IPPNU DUKUN'}
            </h2>
            <p className="text-xs sm:text-sm text-[#465950] leading-relaxed line-clamp-2 sm:line-clamp-none">
              {formattedPeriod}.{' '}
              {settings.sectionTitles?.pengurusSubtitle ||
                'Berikhtiar mengayomi dan menggerakkan pelajar Nahdliyin dengan kepemimpinan yang amanah, cerdas, dan transformatif.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
            <div className="inline-flex items-center gap-0.5 sm:gap-1 p-0.5 sm:p-1 rounded-full sm:rounded-xl glass-tint">
              <button
                type="button"
                onClick={() => setFilterOrg('ALL')}
                className={`px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-full sm:rounded-lg text-[11px] sm:text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  filterOrg === 'ALL'
                    ? 'glass-btn-secondary text-[#0F6B43]'
                    : 'text-[#465950] hover:text-[#12211A]'
                }`}
              >
                Semua ({pacOfficers.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterOrg('IPNU')}
                className={`px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-full sm:rounded-lg text-[11px] sm:text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  filterOrg === 'IPNU'
                    ? 'glass-btn-primary'
                    : 'text-[#465950] hover:text-[#12211A]'
                }`}
              >
                IPNU
              </button>
              <button
                type="button"
                onClick={() => setFilterOrg('IPPNU')}
                className={`px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-full sm:rounded-lg text-[11px] sm:text-xs font-semibold transition-all cursor-pointer whitespace-nowrap ${
                  filterOrg === 'IPPNU'
                    ? 'glass-btn-primary'
                    : 'text-[#465950] hover:text-[#12211A]'
                }`}
              >
                IPPNU
              </button>
            </div>

            {onViewAll && (
              <button
                type="button"
                onClick={onViewAll}
                className="inline-flex items-center gap-1 sm:gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-full sm:rounded-xl glass-btn-secondary glass-hover-emerald text-[11px] sm:text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <span>Semua</span>
                <span className="glass-icon w-4 h-4 sm:w-5 sm:h-5 rounded-full sm:rounded-md">
                  <ArrowRight className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                </span>
              </button>
            )}
          </div>
        </FadeUp>

        {/* Arsip Legalitas SP PAC IPNU & IPPNU */}
        {(pacSpIpnu || pacSpIppnu) && (
          <div className="glass-surface rounded-2xl p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 sm:gap-4">
            <div className="flex items-center gap-2 text-xs font-bold text-[#0F6B43] shrink-0">
              <span className="glass-icon-emerald w-7 h-7 rounded-lg shrink-0">
                <ShieldCheck className="w-3.5 h-3.5" />
              </span>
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

        {/* Smooth Larger Portrait Slideshow (2 cards side-by-side on mobile) */}
        {pages.length > 0 ? (
          <div
            className="overflow-hidden rounded-2xl sm:rounded-3xl touch-pan-y"
            onMouseEnter={() => setIsHovered(true)}
            onMouseLeave={() => setIsHovered(false)}
            onPointerLeave={() => setIsHovered(false)}
            {...leadSwipe.swipeHandlers}
          >
            <div
              className={`flex ${
                leadSwipe.isDragging
                  ? ''
                  : 'transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]'
              }`}
              style={{
                transform: `translate3d(calc(-${pageIndex * 100}% + ${leadSwipe.dragOffset}px), 0, 0)`,
              }}
            >
              {pages.map((pageItems, pIdx) => (
                <div
                  key={`lead-page-${pIdx}`}
                  className={`w-full shrink-0 grid ${gridColsClass} gap-2.5 sm:gap-5 p-0.5`}
                >
                  {pageItems.map((officer) => {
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
                        role="button"
                        tabIndex={0}
                        onClick={() => openOfficerDetail(officer)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            openOfficerDetail(officer);
                          }
                        }}
                        className="text-left glass-card glass-hover-emerald rounded-2xl sm:rounded-3xl p-2.5 sm:p-5 hover:-translate-y-1 flex flex-col justify-between gap-2 sm:gap-4 cursor-pointer group transition-all duration-300"
                      >
                        <div className="space-y-2 sm:space-y-4">
                          {/* Portrait frame: compact on mobile 2-col, larger on desktop */}
                          <div className="aspect-[3/4] max-h-[155px] sm:max-h-[340px] w-full rounded-xl sm:rounded-2xl overflow-hidden bg-white/55 border border-white/80 shadow-xs">
                            <img
                              key={photoSrc}
                              src={photoSrc}
                              alt={officer.fullName}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              onError={(e) =>
                                handleImageError(e, fallback, {
                                  id: officer.id,
                                  label: officer.fullName,
                                  rawUrl: officer.photoUrl || officer.avatar || officer.photoFileId || '',
                                })
                              }
                              className="w-full h-full object-cover object-top group-hover:scale-[1.04] transition-transform duration-500"
                            />
                          </div>
                          <div className="space-y-0.5 sm:space-y-1">
                            <p className="text-[9.5px] sm:text-[11px] font-semibold text-[#0F6B43] truncate">
                              {orgLabel} · {officer.department || 'BPH'}
                            </p>
                            <h3 className="text-xs sm:text-[17px] font-bold text-[#12211A] group-hover:text-[#0F6B43] transition-colors line-clamp-1">
                              {officer.fullName}
                            </h3>
                            <p className="text-[10.5px] sm:text-sm text-[#465950] line-clamp-1">
                              {officer.position}
                            </p>
                          </div>
                        </div>

                        <div className="space-y-2">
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
                                  className="inline-flex items-center justify-center w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-white/85 hover:bg-white border border-white/90 shadow-2xs transition hover:scale-105"
                                >
                                  {item.icon}
                                </a>
                              ))}
                            </div>
                          )}

                          <div className="pt-2 sm:pt-3 border-t border-white/65 flex items-center justify-between gap-1 text-[10px] sm:text-xs">
                            <span className="text-[#465950] nia-font text-[9.5px] sm:text-[11px] truncate">
                              {officer.nia ? `NIA ${officer.nia}` : formattedPeriod}
                            </span>
                            <span className="inline-flex items-center gap-0.5 sm:gap-1 font-semibold text-[#0F6B43] shrink-0">
                              <span>Detail</span>
                              <span className="glass-icon w-4 h-4 sm:w-5 sm:h-5 rounded-md">
                                <ChevronRight className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                              </span>
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="glass-surface rounded-2xl p-6 sm:p-10 text-center text-xs sm:text-sm text-[#465950]">
            Belum ada data pengurus pada filter ini.
          </div>
        )}

        {/* Centered Slideshow Dots + Arrows */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between gap-2 sm:gap-3 pt-0.5 sm:pt-1">
            <span className="text-xs text-[#465950] tabular-nums hidden sm:inline">
              Slide {pageIndex + 1} dari {totalPages} · {filteredOfficers.length} pengurus
            </span>
            <div className="flex items-center gap-1 sm:gap-1.5 mx-auto sm:mx-0">
              {Array.from({ length: totalPages }).map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setPageIndex(idx)}
                  className={`h-1.5 sm:h-2 rounded-full transition-all duration-300 cursor-pointer ${
                    idx === pageIndex
                      ? 'w-4 sm:w-6 bg-[#0F6B43]'
                      : 'w-1.5 sm:w-2 bg-[#0F6B43]/25 hover:bg-[#0F6B43]/55'
                  }`}
                  aria-label={`Slide pengurus ${idx + 1}`}
                />
              ))}
            </div>
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setPageIndex((prev) => (prev - 1 + totalPages) % totalPages)}
                className="glass-icon glass-hover-emerald w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl hover:scale-105 transition-transform cursor-pointer"
                aria-label="Slide pengurus sebelumnya"
              >
                <ChevronLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
              <button
                type="button"
                onClick={() => setPageIndex((prev) => (prev + 1) % totalPages)}
                className="glass-icon glass-hover-emerald w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl hover:scale-105 transition-transform cursor-pointer"
                aria-label="Slide pengurus berikutnya"
              >
                <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Officer Detail Modal (Portal z-[70]) */}
      {isDetailModalOpen && (
        <Modal
          isOpen={isDetailModalOpen}
          onClose={closeOfficerDetail}
          title="Profil Pengurus Harian PAC"
          subtitle={liveSelectedOfficer?.period || formattedPeriod}
          maxWidth="md"
        >
          {isDetailLoading && !liveSelectedOfficer ? (
            <div className="py-10 text-center space-y-2 text-[#465950]">
              <Loader2 className="w-7 h-7 animate-spin text-[#0F6B43] mx-auto" />
              <p className="text-xs font-semibold">Memuat detail pengurus...</p>
            </div>
          ) : detailError && !liveSelectedOfficer ? (
            <div className="py-8 text-center space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-amber-50/80 backdrop-blur-md text-amber-700 border border-amber-200/80 flex items-center justify-center mx-auto shadow-sm">
                <AlertCircle className="w-6 h-6" />
              </div>
              <p className="text-xs font-semibold text-[#12211A] max-w-xs mx-auto">
                {detailError}
              </p>
              <button
                type="button"
                onClick={closeOfficerDetail}
                className="px-4 py-2 rounded-xl glass-btn-secondary text-xs font-semibold cursor-pointer"
              >
                Tutup
              </button>
            </div>
          ) : liveSelectedOfficer ? (
            <div className="space-y-4">
              {isDetailLoading && (
                <div className="flex items-center gap-1.5 text-[11px] text-[#0F6B43] glass-tint px-3 py-1.5 rounded-xl">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Menyinkronkan data terbaru...</span>
                </div>
              )}

              <div className="flex items-center gap-4 p-4 rounded-2xl glass-tint">
                {(() => {
                  const modalOrg = inferOfficerOrganization(liveSelectedOfficer);
                  const modalFallback = getOfficerFallbackAvatar(modalOrg);
                  const modalPhotoSrc = resolveOfficerPhotoWithLeaderFallback(
                    liveSelectedOfficer,
                    settings.historicalLeaders,
                    modalFallback
                  );
                  return (
                    <img
                      key={modalPhotoSrc}
                      src={modalPhotoSrc}
                      alt={liveSelectedOfficer.fullName}
                      referrerPolicy="no-referrer"
                      onError={(e) =>
                        handleImageError(e, modalFallback, {
                          id: liveSelectedOfficer.id,
                          label: liveSelectedOfficer.fullName,
                          rawUrl:
                            liveSelectedOfficer.photoUrl ||
                            liveSelectedOfficer.avatar ||
                            liveSelectedOfficer.photoFileId ||
                            '',
                        })
                      }
                      className="w-16 h-20 rounded-xl object-cover object-top border border-white/80 shrink-0 bg-white/50 shadow-sm"
                    />
                  );
                })()}

                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-[11px] font-semibold text-[#0F6B43] uppercase tracking-wider">
                    {inferOfficerOrganization(liveSelectedOfficer)} · {liveSelectedOfficer.status || 'Aktif'}
                  </p>
                  <h3 className="font-bold text-[#12211A] text-base leading-snug">
                    {liveSelectedOfficer.fullName}
                  </h3>
                  <p className="text-xs text-[#465950] font-medium">
                    {liveSelectedOfficer.position}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                <div className="p-3 rounded-xl glass-card flex items-start gap-2.5">
                  <span className="glass-icon w-8 h-8 rounded-lg shrink-0">
                    <IdCard className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <span className="text-[11px] text-[#465950] block">NIA</span>
                    <span className="nia-font font-semibold text-[#12211A] break-all">
                      {liveSelectedOfficer.nia || 'Belum tercatat'}
                    </span>
                  </div>
                </div>
                <div className="p-3 rounded-xl glass-card flex items-start gap-2.5">
                  <span className="glass-icon w-8 h-8 rounded-lg shrink-0">
                    <Calendar className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <span className="text-[11px] text-[#465950] block">Masa Khidmat</span>
                    <span className="font-semibold text-[#12211A]">
                      {liveSelectedOfficer.period || formattedPeriod}
                    </span>
                  </div>
                </div>
                <div className="sm:col-span-2 p-3 rounded-xl glass-card flex items-start gap-2.5">
                  <span className="glass-icon w-8 h-8 rounded-lg shrink-0">
                    <Building2 className="w-4 h-4" />
                  </span>
                  <div className="min-w-0">
                    <span className="text-[11px] text-[#465950] block">Departemen / Tingkat</span>
                    <span className="font-semibold text-[#12211A]">
                      {liveSelectedOfficer.department || 'Pengurus Harian'} ·{' '}
                      {liveSelectedOfficer.unitName || 'PAC Kecamatan Dukun'}
                    </span>
                  </div>
                </div>
                {(liveSelectedOfficer.birthPlace || liveSelectedOfficer.birthDate) && (
                  <div className="sm:col-span-2 p-3 rounded-xl glass-card flex items-start gap-2.5">
                    <span className="glass-icon w-8 h-8 rounded-lg shrink-0">
                      <Calendar className="w-4 h-4" />
                    </span>
                    <div className="min-w-0">
                      <span className="text-[11px] text-[#465950] block">Tempat, Tanggal Lahir</span>
                      <span className="font-semibold text-[#12211A]">
                        {[
                          liveSelectedOfficer.birthPlace,
                          liveSelectedOfficer.birthDate
                            ? new Date(liveSelectedOfficer.birthDate).toLocaleDateString('id-ID', {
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

              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-[#12211A]">Profil &amp; Tugas</span>
                <p className="text-xs text-[#465950] leading-relaxed glass-tint p-3.5 rounded-xl">
                  {liveSelectedOfficer.bio ||
                    liveSelectedOfficer.description ||
                    'Belum ada catatan bio atau uraian tugas khusus untuk pengurus ini.'}
                </p>
              </div>

              {liveSelectedOfficer.cvUrl && isSafeFileUrl(liveSelectedOfficer.cvUrl) && (() => {
                const cvUrl = liveSelectedOfficer.cvUrl;
                const driveMatch = cvUrl.match(/\/file\/d\/([a-zA-Z0-9_-]+)/) || cvUrl.match(/[?&]id=([a-zA-Z0-9_-]+)/);
                const cvFileId = liveSelectedOfficer.cvFileId || (driveMatch ? driveMatch[1] : '');
                const isImg =
                  (liveSelectedOfficer.cvMimeType || '').startsWith('image/') ||
                  /\.(jpg|jpeg|png|webp|gif)(\?|$)/i.test(cvUrl);
                const embedUrl = cvFileId
                  ? `https://drive.google.com/file/d/${encodeURIComponent(cvFileId)}/preview`
                  : cvUrl;
                return (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2 p-3 rounded-xl glass-card">
                      <div className="inline-flex items-center gap-2 min-w-0 text-xs font-semibold text-[#12211A]">
                        <FileText className="w-4 h-4 text-[#0F6B43] shrink-0" />
                        <span className="truncate">
                          {liveSelectedOfficer.cvName || 'Berkas CV Pengurus'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowCvPreview((prev) => !prev)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg glass-btn-primary text-[11px] font-semibold shrink-0 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>{showCvPreview ? 'Tutup CV' : 'Preview CV'}</span>
                      </button>
                    </div>
                    {showCvPreview && (
                      <div className="rounded-xl border border-emerald-200/80 bg-white/90 overflow-hidden">
                        {isImg && !cvFileId ? (
                          <img
                            src={resolveImageUrl(cvUrl, getOfficerFallbackAvatar(liveSelectedOfficer.organization))}
                            alt={`CV ${liveSelectedOfficer.fullName}`}
                            referrerPolicy="no-referrer"
                            className="w-full max-h-[380px] object-contain bg-slate-50"
                          />
                        ) : (
                          <iframe
                            src={embedUrl}
                            title={`Preview CV ${liveSelectedOfficer.fullName}`}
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

              <div className="space-y-2.5 pt-3 border-t border-white/60 text-xs text-[#465950]">
                {liveSelectedOfficer.phone && (
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="glass-icon w-8 h-8 rounded-lg shrink-0">
                        <Phone className="w-3.5 h-3.5" />
                      </span>
                      <span className="font-mono text-[#12211A] truncate">
                        {liveSelectedOfficer.phone}
                      </span>
                    </div>
                    <a
                      href={`https://wa.me/${liveSelectedOfficer.phone
                        .replace(/[^0-9]/g, '')
                        .replace(/^0/, '62')}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl glass-btn-primary text-[11px] font-semibold shrink-0"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>WhatsApp</span>
                    </a>
                  </div>
                )}
                {liveSelectedOfficer.email && (
                  <a
                    href={`mailto:${liveSelectedOfficer.email}`}
                    className="flex items-center gap-2.5 text-[#12211A] hover:text-[#0F6B43]"
                  >
                    <span className="glass-icon w-8 h-8 rounded-lg shrink-0">
                      <Mail className="w-3.5 h-3.5" />
                    </span>
                    <span className="font-mono truncate">{liveSelectedOfficer.email}</span>
                  </a>
                )}
                {!liveSelectedOfficer.phone && !liveSelectedOfficer.email && (
                  <p className="text-[11px] text-[#465950] italic">Kontak pengurus belum ditambahkan.</p>
                )}
                {(() => {
                  const socialItems = [
                    {
                      key: 'instagram',
                      label: 'Instagram',
                      url: normalizeSocialUrl('instagram', liveSelectedOfficer.socialLinks?.instagram),
                      icon: <Instagram className="w-3.5 h-3.5 text-pink-600" />,
                    },
                    {
                      key: 'facebook',
                      label: 'Facebook',
                      url: normalizeSocialUrl('facebook', liveSelectedOfficer.socialLinks?.facebook),
                      icon: <Facebook className="w-3.5 h-3.5 text-blue-600" />,
                    },
                    {
                      key: 'youtube',
                      label: 'YouTube',
                      url: normalizeSocialUrl('youtube', liveSelectedOfficer.socialLinks?.youtube),
                      icon: <Youtube className="w-3.5 h-3.5 text-red-600" />,
                    },
                    {
                      key: 'tiktok',
                      label: 'TikTok',
                      url: normalizeSocialUrl('tiktok', liveSelectedOfficer.socialLinks?.tiktok),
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
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl glass-card text-[11px] font-semibold text-[#12211A] hover:text-[#0F6B43]"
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
                className="w-full py-2.5 rounded-xl glass-btn-secondary font-semibold text-xs cursor-pointer"
              >
                Tutup Profil
              </button>
            </div>
          ) : (
            <div className="py-8 text-center text-xs text-[#465950]">
              Data pengurus belum tersedia.
            </div>
          )}
        </Modal>
      )}

      <DocumentPreviewModal
        doc={previewSpDoc}
        isOpen={!!previewSpDoc}
        onClose={() => setPreviewSpDoc(null)}
        canVerify={false}
      />
    </section>
  );
};
