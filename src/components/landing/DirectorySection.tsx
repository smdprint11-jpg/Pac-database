import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../../context/AppContext';
import { Modal } from '../common/Modal';
import { getActiveStatusBadge, normalizeSocialUrl } from '../../utils/scoring';
import {
  findUnitByIdentifier,
  getOfficerFallbackAvatar,
  getUserScopeId,
  handleImageError,
  isBranchRole,
  isSafeFileUrl,
  matchesUnitScope,
  resolveImageUrl,
  resolveMemberPhotoUrl,
  resolveOfficerPhotoUrl,
  slugifyIdentifier,
} from '../../utils/rbac';
import { Officer, SpDocument, UnitOrganization } from '../../types';
import { useSwipeGesture } from '../../hooks/useSwipeGesture';
import {
  Search,
  Building2,
  School,
  Users,
  FileText,
  MapPin,
  Calendar,
  ExternalLink,
  Phone,
  Mail,
  ChevronRight,
  ChevronLeft,
  Loader2,
  ShieldAlert,
  X,
  Eye,
  Instagram,
  Facebook,
  Youtube,
  Share2,
} from 'lucide-react';

interface DirectorySectionProps {
  initialDetailId?: string | null;
  onClearDetailId?: () => void;
}

export const DirectorySection: React.FC<DirectorySectionProps> = ({
  initialDetailId,
  onClearDetailId,
}) => {
  const { units, officers, members, spDocuments, settings, currentUser, fetchWithAuth } = useApp();
  const isBranchUser = isBranchRole(currentUser);
  const operatorScopeId = getUserScopeId(currentUser);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedType, setSelectedType] = useState<'ALL' | 'RANTING' | 'KOMISARIAT'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'AKTIF' | 'PERLU_PERHATIAN'>('ALL');
  const [selectedUnit, setSelectedUnit] = useState<UnitOrganization | null>(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [remoteDetail, setRemoteDetail] = useState<{
    unit?: UnitOrganization;
    officers?: Officer[];
    spDocs?: SpDocument[];
  } | null>(null);
  const [previewSpDoc, setPreviewSpDoc] = useState<SpDocument | null>(null);

  useEffect(() => {
    if (!isDetailModalOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (previewSpDoc) {
          setPreviewSpDoc(null);
        } else {
          closeUnitDetail();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDetailModalOpen, previewSpDoc]);

  const openUnitDetail = async (unitOrIdentifier: UnitOrganization | string) => {
    const key =
      typeof unitOrIdentifier === 'string'
        ? unitOrIdentifier
        : unitOrIdentifier.id || unitOrIdentifier.name;
    const localMatch =
      typeof unitOrIdentifier === 'string'
        ? findUnitByIdentifier(units, key)
        : findUnitByIdentifier(units, unitOrIdentifier.id) ||
          findUnitByIdentifier(units, unitOrIdentifier.name) ||
          unitOrIdentifier;

    setSelectedUnit(localMatch || null);
    setRemoteDetail(null);
    setDetailError(null);
    setIsDetailModalOpen(true);

    if (isBranchUser && localMatch && operatorScopeId && localMatch.id !== operatorScopeId) {
      setSelectedUnit(null);
      setIsDetailLoading(false);
      setDetailError(
        'Akses ditolak (403): Akun operator ranting hanya dapat membuka detail dan dokumen SP milik rantingnya sendiri.'
      );
      return;
    }

    setIsDetailLoading(true);
    if (typeof window !== 'undefined' && key) {
      const slugKey = slugifyIdentifier(key) || encodeURIComponent(key);
      if (window.location.hash !== `#ranting/${slugKey}`) {
        window.history.pushState({ unitDetail: slugKey }, '', `#ranting/${slugKey}`);
        pushedHistoryRef.current = true;
      }
    }

    try {
      const res = await fetchWithAuth(`/api/units/${encodeURIComponent(key)}`);
      if (res.status === 403) {
        setSelectedUnit(null);
        setRemoteDetail(null);
        setDetailError(
          'Akses ditolak (403): Anda tidak memiliki izin melihat detail & SP milik ranting ini.'
        );
      } else if (res.ok) {
        const data = await res.json();
        setRemoteDetail({
          unit: data?.unit,
          officers: Array.isArray(data?.officers) ? data.officers : undefined,
          spDocs: Array.isArray(data?.spDocs) ? data.spDocs : undefined,
        });
      } else if (!localMatch) {
        setDetailError('Data ranting/komisariat tidak ditemukan.');
      }
    } catch {
      if (!localMatch) {
        setDetailError('Gagal memuat detail pangkalan dari server.');
      }
    } finally {
      setIsDetailLoading(false);
    }
  };

  const pushedHistoryRef = useRef(false);

  const resetUnitDetailState = () => {
    setIsDetailModalOpen(false);
    setSelectedUnit(null);
    setRemoteDetail(null);
    setDetailError(null);
    setPreviewSpDoc(null);
    if (onClearDetailId) onClearDetailId();
  };

  const closeUnitDetail = () => {
    const shouldPop =
      pushedHistoryRef.current &&
      typeof window !== 'undefined' &&
      window.location.hash.startsWith('#ranting/');
    pushedHistoryRef.current = false;
    resetUnitDetailState();
    if (shouldPop) {
      window.history.back();
    } else if (typeof window !== 'undefined' && window.location.hash.startsWith('#ranting/')) {
      window.history.replaceState(null, '', '#ranting-pk');
    }
  };

  useEffect(() => {
    if (initialDetailId) {
      openUnitDetail(initialDetailId);
    } else if (
      isDetailModalOpen &&
      typeof window !== 'undefined' &&
      !window.location.hash.startsWith('#ranting/')
    ) {
      pushedHistoryRef.current = false;
      resetUnitDetailState();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialDetailId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onHistoryBack = () => {
      if (isDetailModalOpen && !window.location.hash.startsWith('#ranting/')) {
        pushedHistoryRef.current = false;
        resetUnitDetailState();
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

  const liveSelectedUnit = remoteDetail?.unit
    ? remoteDetail.unit
    : selectedUnit
    ? findUnitByIdentifier(units, selectedUnit.id) ||
      findUnitByIdentifier(units, selectedUnit.name) ||
      selectedUnit
    : null;

  const liveUnitOfficers = liveSelectedUnit
    ? remoteDetail?.officers && remoteDetail.officers.length > 0
      ? remoteDetail.officers
      : officers.filter((o) => matchesUnitScope(o, liveSelectedUnit))
    : [];

  const liveUnitSps = liveSelectedUnit
    ? remoteDetail?.spDocs && remoteDetail.spDocs.length > 0
      ? remoteDetail.spDocs
      : spDocuments.filter((s) => matchesUnitScope(s, liveSelectedUnit))
    : [];

  const getUnitLeaderPhoto = (
    unit: UnitOrganization,
    org: 'IPNU' | 'IPPNU',
    extraOfficers?: Officer[]
  ): string => {
    const leaderName = (org === 'IPNU' ? unit.leaderIpnu : unit.leaderIppnu) || '';
    const normLeader = leaderName.trim().toLowerCase();
    const targetGender = org === 'IPNU' ? 'L' : 'P';
    const isPrimaryKetua = (position?: string) => {
      const pos = (position || '').toLowerCase();
      return pos.includes('ketua') && !pos.includes('wakil');
    };

    const unitOfficersList = (
      extraOfficers && extraOfficers.length > 0
        ? extraOfficers
        : officers.filter((o) => matchesUnitScope(o, unit))
    ).filter((o) => o.organization === org);
    const unitMembersList = members.filter((m) => matchesUnitScope(m, unit));

    const offByName = normLeader
      ? unitOfficersList.find(
          (o) =>
            (o.fullName || '').trim().toLowerCase() === normLeader &&
            Boolean(resolveOfficerPhotoUrl(o, ''))
        )
      : undefined;
    if (offByName) return resolveOfficerPhotoUrl(offByName, '');

    const memByName = normLeader
      ? unitMembersList.find(
          (m) =>
            (m.fullName || '').trim().toLowerCase() === normLeader &&
            Boolean(resolveMemberPhotoUrl(m, ''))
        )
      : undefined;
    if (memByName) return resolveMemberPhotoUrl(memByName, '');

    const offByRole = unitOfficersList.find(
      (o) => isPrimaryKetua(o.position) && Boolean(resolveOfficerPhotoUrl(o, ''))
    );
    if (offByRole) return resolveOfficerPhotoUrl(offByRole, '');

    const memByRole = unitMembersList.find(
      (m) =>
        m.gender === targetGender &&
        isPrimaryKetua(m.position) &&
        Boolean(resolveMemberPhotoUrl(m, ''))
    );
    return memByRole ? resolveMemberPhotoUrl(memByRole, '') : '';
  };

  const orderedUnits = [...units]
    .map((u, idx) => ({ u, idx }))
    .sort((a, b) => {
      const oa =
        typeof a.u.displayOrder === 'number' && Number.isFinite(a.u.displayOrder)
          ? a.u.displayOrder
          : typeof a.u.orderIndex === 'number' && Number.isFinite(a.u.orderIndex)
          ? a.u.orderIndex
          : 9999;
      const ob =
        typeof b.u.displayOrder === 'number' && Number.isFinite(b.u.displayOrder)
          ? b.u.displayOrder
          : typeof b.u.orderIndex === 'number' && Number.isFinite(b.u.orderIndex)
          ? b.u.orderIndex
          : 9999;
      return oa !== ob ? oa - ob : a.idx - b.idx;
    })
    .map((entry) => entry.u);

  const filteredUnits = orderedUnits.filter((u) => {
    const q = searchQuery.toLowerCase();
    const matchesSearch =
      u.name.toLowerCase().includes(q) ||
      u.villageOrSchool.toLowerCase().includes(q) ||
      u.leaderIpnu.toLowerCase().includes(q) ||
      u.leaderIppnu.toLowerCase().includes(q);

    const matchesType = selectedType === 'ALL' || u.type === selectedType;
    const matchesStatus = statusFilter === 'ALL' || u.activeStatus === statusFilter;

    return matchesSearch && matchesType && matchesStatus;
  });

  const layout = settings.landingLayout || {};
  const configuredPerRow =
    layout.rantingPerRow === 2 || layout.rantingPerRow === 3 || layout.rantingPerRow === 4
      ? layout.rantingPerRow
      : 4;
  const rantingAutoPlayMs =
    typeof layout.rantingAutoPlayMs === 'number' && Number.isFinite(layout.rantingAutoPlayMs)
      ? layout.rantingAutoPlayMs
      : 5500;
  const showArrows = layout.rantingShowArrows !== false;

  const [viewportCols, setViewportCols] = useState<number>(() => {
    if (typeof window === 'undefined') return configuredPerRow;
    if (window.innerWidth < 640) return 2;
    if (window.innerWidth < 1024) return Math.min(2, configuredPerRow);
    return configuredPerRow;
  });
  const [isCarouselHovered, setIsCarouselHovered] = useState(false);

  useEffect(() => {
    const onResize = () => {
      if (window.innerWidth < 640) setViewportCols(2);
      else if (window.innerWidth < 1024) setViewportCols(Math.min(2, configuredPerRow));
      else setViewportCols(configuredPerRow);
    };
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [configuredPerRow]);

  // Strictly 2 rows max per slide
  const ITEMS_PER_PAGE = Math.max(2, viewportCols * 2);
  const [currentPage, setCurrentPage] = useState(0);
  const pages = React.useMemo(() => {
    const chunks: UnitOrganization[][] = [];
    for (let i = 0; i < filteredUnits.length; i += ITEMS_PER_PAGE) {
      chunks.push(filteredUnits.slice(i, i + ITEMS_PER_PAGE));
    }
    return chunks;
  }, [filteredUnits, ITEMS_PER_PAGE]);

  const totalPages = Math.max(1, pages.length);

  useEffect(() => {
    setCurrentPage(0);
  }, [searchQuery, selectedType, statusFilter, ITEMS_PER_PAGE]);

  useEffect(() => {
    if (currentPage >= totalPages) setCurrentPage(0);
  }, [currentPage, totalPages]);

  const unitSwipe = useSwipeGesture({
    onSwipeLeft: () => setCurrentPage((prev) => (prev + 1) % totalPages),
    onSwipeRight: () => setCurrentPage((prev) => (prev - 1 + totalPages) % totalPages),
    enabled: totalPages > 1,
    threshold: 40,
  });

  useEffect(() => {
    if (
      rantingAutoPlayMs <= 0 ||
      totalPages <= 1 ||
      isCarouselHovered ||
      unitSwipe.isDragging ||
      isDetailModalOpen
    ) {
      return;
    }
    const timer = window.setInterval(() => {
      setCurrentPage((prev) => (prev + 1) % totalPages);
    }, rantingAutoPlayMs);
    return () => window.clearInterval(timer);
  }, [rantingAutoPlayMs, totalPages, isCarouselHovered, unitSwipe.isDragging, isDetailModalOpen]);

  const pageGridColsClass =
    configuredPerRow === 2
      ? 'grid-cols-2'
      : configuredPerRow === 3
      ? 'grid-cols-2 lg:grid-cols-3'
      : 'grid-cols-2 lg:grid-cols-4';

  return (
    <section id="ranting-pk" className="band-soft-emerald perf-section py-7 sm:py-16">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 space-y-4 sm:space-y-8">
        {/* Header */}
        <div className="text-center max-w-2xl mx-auto space-y-1 sm:space-y-2">
          <h2 className="text-lg sm:text-3xl font-bold text-[#12211A] tracking-tight leading-snug">
            {settings.sectionTitles?.rantingPkTitle || 'Ranting Desa & Komisariat'}
          </h2>
          <p className="text-xs sm:text-sm text-[#465950] leading-relaxed line-clamp-2 sm:line-clamp-none">
            {settings.sectionTitles?.rantingPkSubtitle ||
              'Data kelengkapan administrasi, pimpinan unit, serta riwayat dokumen Surat Pengesahan (SP) di setiap Ranting dan PK.'}
          </p>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="glass-surface p-2.5 sm:p-4 rounded-2xl flex flex-col lg:flex-row gap-2 sm:gap-3 items-stretch lg:items-center justify-between">
          <div className="relative flex-1 lg:max-w-sm">
            <Search className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-[#465950] absolute left-3 top-1/2 -translate-y-1/2 z-10 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama ranting, sekolah, atau ketua..."
              className="w-full pl-8 sm:pl-9 pr-3 py-1.5 sm:py-2 rounded-xl glass-input text-xs sm:text-sm text-[#12211A] placeholder:text-[#667870]"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between sm:justify-start gap-1.5 sm:gap-2">
            <div className="inline-flex items-center gap-0.5 sm:gap-1 p-0.5 sm:p-1 glass-tint rounded-full sm:rounded-xl">
              <button
                type="button"
                onClick={() => setSelectedType('ALL')}
                className={`px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-full sm:rounded-lg text-[11px] sm:text-xs font-semibold transition-all cursor-pointer ${
                  selectedType === 'ALL'
                    ? 'glass-btn-secondary text-[#0F6B43]'
                    : 'text-[#465950] hover:text-[#12211A]'
                }`}
              >
                Semua ({units.length})
              </button>
              <button
                type="button"
                onClick={() => setSelectedType('RANTING')}
                className={`px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-full sm:rounded-lg text-[11px] sm:text-xs font-semibold transition-all cursor-pointer ${
                  selectedType === 'RANTING'
                    ? 'glass-btn-primary'
                    : 'text-[#465950] hover:text-[#12211A]'
                }`}
              >
                PR ({units.filter((u) => u.type === 'RANTING').length})
              </button>
              <button
                type="button"
                onClick={() => setSelectedType('KOMISARIAT')}
                className={`px-2.5 py-1 sm:px-3 sm:py-1.5 rounded-full sm:rounded-lg text-[11px] sm:text-xs font-semibold transition-all cursor-pointer ${
                  selectedType === 'KOMISARIAT'
                    ? 'glass-btn-primary'
                    : 'text-[#465950] hover:text-[#12211A]'
                }`}
              >
                PK ({units.filter((u) => u.type === 'KOMISARIAT').length})
              </button>
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'AKTIF' | 'PERLU_PERHATIAN')}
              className="px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-full sm:rounded-xl glass-input text-[11px] sm:text-xs font-medium text-[#12211A]"
              aria-label="Filter status unit"
            >
              <option value="ALL">Semua Status</option>
              <option value="AKTIF">Aktif</option>
              <option value="PERLU_PERHATIAN">Perlu Perhatian</option>
            </select>
          </div>
        </div>

        {/* Strictly 2-Row Smooth Horizontal Slideshow */}
        {pages.length > 0 ? (
          <div
            className="overflow-hidden rounded-2xl sm:rounded-3xl touch-pan-y"
            onMouseEnter={() => setIsCarouselHovered(true)}
            onMouseLeave={() => setIsCarouselHovered(false)}
            onPointerLeave={() => setIsCarouselHovered(false)}
            {...unitSwipe.swipeHandlers}
          >
            <div
              className={`flex ${
                unitSwipe.isDragging
                  ? ''
                  : 'transition-transform duration-500 ease-[cubic-bezier(0.22,1,0.36,1)]'
              }`}
              style={{
                transform: `translate3d(calc(-${currentPage * 100}% + ${unitSwipe.dragOffset}px), 0, 0)`,
              }}
            >
              {pages.map((pageUnits, pageIdx) => (
                <div
                  key={`unit-page-${pageIdx}`}
                  className={`w-full shrink-0 grid ${pageGridColsClass} gap-2.5 sm:gap-4 p-0.5`}
                >
                  {pageUnits.map((unit) => {
                    const statusStyle = getActiveStatusBadge(unit.activeStatus);
                    const isRanting = unit.type === 'RANTING';

                    return (
                      <button
                        key={unit.id}
                        type="button"
                        onClick={() => openUnitDetail(unit)}
                        className="text-left glass-card glass-hover-emerald rounded-xl sm:rounded-2xl p-2.5 sm:p-4 hover:-translate-y-0.5 flex flex-col justify-between gap-2 sm:gap-3.5 cursor-pointer group transition-all duration-300"
                      >
                        <div className="space-y-1.5 sm:space-y-3">
                          <div className="flex items-center justify-between gap-1.5 sm:gap-2">
                            <span className="inline-flex items-center gap-1.5 sm:gap-2 text-[9.5px] sm:text-[11px] font-semibold text-[#465950] min-w-0">
                              <span className="glass-icon w-5 h-5 sm:w-7 sm:h-7 rounded-md sm:rounded-lg shrink-0">
                                {isRanting ? (
                                  <Building2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                                ) : (
                                  <School className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                                )}
                              </span>
                              <span className="truncate">{isRanting ? 'Ranting' : 'Komisariat'}</span>
                            </span>
                            <span className="text-[9.5px] sm:text-[11px] font-semibold text-[#0F6B43] shrink-0">
                              {statusStyle.label}
                            </span>
                          </div>

                          <div>
                            <h3 className="text-xs sm:text-sm font-bold text-[#12211A] group-hover:text-[#0F6B43] transition-colors line-clamp-1">
                              {unit.name}
                            </h3>
                            <p className="text-[10px] sm:text-xs text-[#465950] flex items-center gap-1 mt-0.5 truncate">
                              <MapPin className="w-2.5 h-2.5 sm:w-3 sm:h-3 shrink-0" />
                              <span className="truncate">{unit.villageOrSchool}</span>
                            </p>
                          </div>

                          <div className="space-y-1.5 text-[10px] sm:text-xs glass-tint rounded-lg sm:rounded-xl p-1.5 sm:p-2.5">
                            <div className="flex items-center justify-between gap-1.5 sm:gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <img
                                  src={resolveImageUrl(
                                    getUnitLeaderPhoto(unit, 'IPNU'),
                                    getOfficerFallbackAvatar('IPNU')
                                  )}
                                  alt={unit.leaderIpnu || 'Ketua IPNU'}
                                  loading="lazy"
                                  decoding="async"
                                  referrerPolicy="no-referrer"
                                  onError={(e) =>
                                    handleImageError(e, getOfficerFallbackAvatar('IPNU'))
                                  }
                                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-full object-cover object-top shrink-0 border-2 border-white/90 bg-white/70 shadow-2xs"
                                />
                                <span className="text-[#465950] shrink-0">IPNU</span>
                              </div>
                              <span className="font-medium text-[#12211A] truncate">
                                {unit.leaderIpnu || '-'}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-1.5 sm:gap-2">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <img
                                  src={resolveImageUrl(
                                    getUnitLeaderPhoto(unit, 'IPPNU'),
                                    getOfficerFallbackAvatar('IPPNU')
                                  )}
                                  alt={unit.leaderIppnu || 'Ketua IPPNU'}
                                  loading="lazy"
                                  decoding="async"
                                  referrerPolicy="no-referrer"
                                  onError={(e) =>
                                    handleImageError(e, getOfficerFallbackAvatar('IPPNU'))
                                  }
                                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-full object-cover object-top shrink-0 border-2 border-white/90 bg-white/70 shadow-2xs"
                                />
                                <span className="text-[#465950] shrink-0">IPPNU</span>
                              </div>
                              <span className="font-medium text-[#12211A] truncate">
                                {unit.leaderIppnu || '-'}
                              </span>
                            </div>
                          </div>

                          <div className="space-y-1 sm:space-y-1.5">
                            <div className="flex items-center justify-between text-[10px] sm:text-[11px]">
                              <span className="text-[#465950]">Kelengkapan</span>
                              <span className="font-semibold text-[#12211A] tabular-nums">
                                {unit.completenessScore}%
                              </span>
                            </div>
                            <div className="w-full h-1 sm:h-1.5 bg-white/60 border border-white/80 rounded-full overflow-hidden">
                              <div
                                className="h-full rounded-full bg-gradient-to-r from-[#0F6B43] to-[#209E68] transition-all duration-500"
                                style={{ width: `${unit.completenessScore}%` }}
                              />
                            </div>
                          </div>
                        </div>

                        <div className="pt-2 sm:pt-3 border-t border-white/60 flex items-center justify-between gap-1 text-[10px] sm:text-xs">
                          <span className="text-[#465950] tabular-nums truncate">
                            {unit.membersCount} ang ·{' '}
                            <span className="text-[#0F6B43] font-medium">
                              {unit.spIpnuStatus === 'AKTIF' ? 'SP Sah' : 'Proses'}
                            </span>
                          </span>
                          <span className="inline-flex items-center gap-0.5 sm:gap-1 font-semibold text-[#0F6B43] shrink-0">
                            <span>Detail</span>
                            <span className="glass-icon w-4 h-4 sm:w-5 sm:h-5 rounded-md">
                              <ChevronRight className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                            </span>
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="text-center py-8 sm:py-12 glass-surface rounded-2xl">
            <span className="glass-icon w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl mx-auto mb-2.5 sm:mb-3">
              <Building2 className="w-5 h-5 sm:w-6 sm:h-6" />
            </span>
            <h4 className="text-xs sm:text-sm font-bold text-[#12211A]">Tidak ada data ranting/PK yang cocok</h4>
            <p className="text-[11px] sm:text-xs text-[#465950] mt-1">
              Coba sesuaikan kata kunci pencarian atau filter status.
            </p>
          </div>
        )}

        {/* Slideshow Dots & Arrow Controls */}
        {totalPages > 1 && (
          <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3 pt-0.5 sm:pt-1">
            <div className="flex items-center gap-2">
              <span className="text-[11px] sm:text-xs text-[#465950] tabular-nums">
                Slide {currentPage + 1}/{totalPages} · {filteredUnits.length} unit
              </span>
              <div className="flex items-center gap-1 sm:gap-1.5">
                {Array.from({ length: totalPages }).map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setCurrentPage(idx)}
                    className={`h-1.5 sm:h-2 rounded-full transition-all duration-300 cursor-pointer ${
                      idx === currentPage
                        ? 'w-4 sm:w-6 bg-[#0F6B43]'
                        : 'w-1.5 sm:w-2 bg-[#0F6B43]/25 hover:bg-[#0F6B43]/55'
                    }`}
                    aria-label={`Slide ranting ${idx + 1}`}
                  />
                ))}
              </div>
            </div>
            {showArrows && (
              <div className="flex items-center gap-1.5 sm:gap-2">
                <button
                  type="button"
                  onClick={() => setCurrentPage((prev) => (prev - 1 + totalPages) % totalPages)}
                  className="glass-icon glass-hover-emerald w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl hover:scale-105 transition-all cursor-pointer"
                  aria-label="Halaman unit sebelumnya"
                >
                  <ChevronLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setCurrentPage((prev) => (prev + 1) % totalPages)}
                  className="glass-icon glass-hover-emerald w-7 h-7 sm:w-9 sm:h-9 rounded-lg sm:rounded-xl hover:scale-105 transition-all cursor-pointer"
                  aria-label="Halaman unit berikutnya"
                >
                  <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Unit Detail Centered Modal (Portal z-[70], never occluded by sticky navbar) */}
      {isDetailModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-6 bg-[#0B2318]/45 backdrop-blur-md animate-in fade-in duration-150"
            role="dialog"
            aria-modal="true"
            aria-label={liveSelectedUnit?.name || 'Detail Ranting & Komisariat'}
          >
            <div className="fixed inset-0" onClick={closeUnitDetail} aria-hidden="true" />
            <div className="relative z-10 w-full max-w-3xl max-h-[88dvh] glass-surface-strong rounded-3xl flex flex-col overflow-hidden">
              {/* Modal Header */}
              <div className="shrink-0 flex items-center justify-between gap-3 px-5 sm:px-6 py-4 bg-white/45 backdrop-blur-md border-b border-white/70">
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-[#0F6B43]">
                    {liveSelectedUnit
                      ? `${liveSelectedUnit.type} · ${liveSelectedUnit.villageOrSchool}`
                      : 'Detail Ranting & Komisariat'}
                  </div>
                  <h3 className="text-base sm:text-lg font-bold text-[#12211A] leading-snug truncate">
                    {liveSelectedUnit?.name || 'Memuat Informasi Unit...'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={closeUnitDetail}
                  className="shrink-0 glass-icon w-9 h-9 rounded-xl hover:scale-105 transition-transform cursor-pointer"
                  aria-label="Tutup panel detail unit"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Scrollable Drawer Body */}
              <div className="flex-1 overflow-y-auto overscroll-contain p-5 sm:p-6">
                {isDetailLoading && !liveSelectedUnit ? (
                  <div className="py-16 text-center space-y-2.5 text-[#55605A]">
                    <Loader2 className="w-8 h-8 animate-spin text-[#0F6B43] mx-auto" />
                    <p className="text-sm font-semibold text-[#18201C]">
                      Memuat detail unit, pengurus, dan dokumen SP...
                    </p>
                  </div>
                ) : detailError && !liveSelectedUnit ? (
                  <div className="py-14 text-center space-y-3">
                    <div className="w-12 h-12 rounded-[10px] bg-red-50 border border-red-200 text-red-700 flex items-center justify-center mx-auto">
                      <ShieldAlert className="w-6 h-6" />
                    </div>
                    <p className="text-sm font-semibold text-[#18201C] max-w-md mx-auto">
                      {detailError}
                    </p>
                    <button
                      type="button"
                      onClick={closeUnitDetail}
                      className="px-4 py-2 rounded-[8px] border border-[#E2E6E3] text-xs font-semibold text-[#18201C] hover:bg-[#F7F8F6] cursor-pointer"
                    >
                      Tutup Panel
                    </button>
                  </div>
                ) : liveSelectedUnit ? (
                  <div className="space-y-5">
                    {isDetailLoading && (
                      <div className="flex items-center gap-2 text-xs text-[#0F6B43] glass-tint px-3 py-2 rounded-xl">
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        <span>Menyinkronkan data pengurus &amp; dokumen SP terbaru...</span>
                      </div>
                    )}

                    {/* Top Stat Ribbon */}
                    <div className="p-4 glass-dark rounded-2xl flex flex-wrap items-center justify-between gap-3 text-white">
                      <div>
                        <span className="text-[11px] font-semibold text-emerald-100/80 uppercase tracking-wider block">
                          Indeks Kelengkapan Administrasi
                        </span>
                        <div className="flex items-baseline gap-2 mt-0.5">
                          <span className="text-2xl font-bold text-white tabular-nums">
                            {liveSelectedUnit.completenessScore}%
                          </span>
                          <span className="text-xs font-semibold text-emerald-200">
                            Grade {liveSelectedUnit.completenessGrade}
                          </span>
                        </div>
                      </div>

                      <span className="px-3 py-1 rounded-xl bg-white/15 border border-white/25 backdrop-blur-md text-xs font-semibold text-white">
                        {getActiveStatusBadge(liveSelectedUnit.activeStatus).label}
                      </span>
                    </div>

                    {/* Profil & Statistik */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="p-3.5 glass-card rounded-2xl flex items-center gap-3">
                        <img
                          src={resolveImageUrl(
                            getUnitLeaderPhoto(liveSelectedUnit, 'IPNU', liveUnitOfficers),
                            getOfficerFallbackAvatar('IPNU')
                          )}
                          alt={liveSelectedUnit.leaderIpnu || 'Ketua IPNU'}
                          referrerPolicy="no-referrer"
                          onError={(e) => handleImageError(e, getOfficerFallbackAvatar('IPNU'))}
                          className="w-11 h-11 rounded-xl object-cover object-top border border-white/85 bg-white/60 shrink-0"
                        />
                        <div className="min-w-0">
                          <span className="text-[#465950] font-medium block">Pimpinan IPNU</span>
                          <span className="font-bold text-[#12211A] text-sm block mt-0.5 truncate">
                            {liveSelectedUnit.leaderIpnu || '-'}
                          </span>
                          <span className="text-[11px] text-[#465950] mt-1 block truncate">
                            SP IPNU: {liveSelectedUnit.spIpnuStatus} ({liveSelectedUnit.spIpnuNumber || 'Belum ada'})
                          </span>
                        </div>
                      </div>

                      <div className="p-3.5 glass-card rounded-2xl flex items-center gap-3">
                        <img
                          src={resolveImageUrl(
                            getUnitLeaderPhoto(liveSelectedUnit, 'IPPNU', liveUnitOfficers),
                            getOfficerFallbackAvatar('IPPNU')
                          )}
                          alt={liveSelectedUnit.leaderIppnu || 'Ketua IPPNU'}
                          referrerPolicy="no-referrer"
                          onError={(e) => handleImageError(e, getOfficerFallbackAvatar('IPPNU'))}
                          className="w-11 h-11 rounded-xl object-cover object-top border border-white/85 bg-white/60 shrink-0"
                        />
                        <div className="min-w-0">
                          <span className="text-[#465950] font-medium block">Pimpinan IPPNU</span>
                          <span className="font-bold text-[#12211A] text-sm block mt-0.5 truncate">
                            {liveSelectedUnit.leaderIppnu || '-'}
                          </span>
                          <span className="text-[11px] text-[#465950] mt-1 block truncate">
                            SP IPPNU: {liveSelectedUnit.spIppnuStatus} ({liveSelectedUnit.spIppnuNumber || 'Belum ada'})
                          </span>
                        </div>
                      </div>

                      <div className="p-3.5 glass-card rounded-2xl">
                        <span className="text-[#465950] font-medium block">Alamat Sekretariat</span>
                        <span className="font-medium text-[#12211A] block mt-0.5">
                          {liveSelectedUnit.address || 'Belum diisi'}
                        </span>
                        {(liveSelectedUnit.phoneLeader || liveSelectedUnit.email) && (
                          <div className="mt-1.5 flex flex-wrap gap-3 text-[11px] text-[#0F6B43]">
                            {liveSelectedUnit.phoneLeader && (
                              <span className="inline-flex items-center gap-1 font-mono">
                                <Phone className="w-3 h-3" /> {liveSelectedUnit.phoneLeader}
                              </span>
                            )}
                            {liveSelectedUnit.email && (
                              <span className="inline-flex items-center gap-1 font-mono">
                                <Mail className="w-3 h-3" /> {liveSelectedUnit.email}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="p-3.5 glass-card rounded-2xl">
                        <span className="text-[#465950] font-medium block">
                          Statistik Anggota &amp; Agenda
                        </span>
                        <span className="font-bold text-[#12211A] block mt-0.5 tabular-nums">
                          {liveSelectedUnit.membersCount} Anggota · {liveSelectedUnit.activitiesCount} Kegiatan
                        </span>
                        <span className="text-[11px] text-[#465950] block mt-1">
                          Diperbarui: {liveSelectedUnit.lastUpdated}
                        </span>
                      </div>
                    </div>

                    {/* Media Sosial Resmi Unit */}
                    {(() => {
                      const igUrl = normalizeSocialUrl('instagram', liveSelectedUnit.socialLinks?.instagram);
                      const fbUrl = normalizeSocialUrl('facebook', liveSelectedUnit.socialLinks?.facebook);
                      const ytUrl = normalizeSocialUrl('youtube', liveSelectedUnit.socialLinks?.youtube);
                      const ttUrl = normalizeSocialUrl('tiktok', liveSelectedUnit.socialLinks?.tiktok);
                      if (!igUrl && !fbUrl && !ytUrl && !ttUrl) return null;
                      return (
                        <div className="flex flex-wrap items-center gap-2 p-3 glass-card rounded-2xl text-xs">
                          <span className="font-semibold text-[#465950] mr-1">Sosmed Resmi:</span>
                          {igUrl && (
                            <a
                              href={igUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/80 border border-white text-pink-700 hover:bg-pink-50 font-semibold text-[11px] transition"
                            >
                              <Instagram className="w-3.5 h-3.5" />
                              <span>Instagram</span>
                            </a>
                          )}
                          {fbUrl && (
                            <a
                              href={fbUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/80 border border-white text-blue-700 hover:bg-blue-50 font-semibold text-[11px] transition"
                            >
                              <Facebook className="w-3.5 h-3.5" />
                              <span>Facebook</span>
                            </a>
                          )}
                          {ytUrl && (
                            <a
                              href={ytUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/80 border border-white text-red-700 hover:bg-red-50 font-semibold text-[11px] transition"
                            >
                              <Youtube className="w-3.5 h-3.5" />
                              <span>YouTube</span>
                            </a>
                          )}
                          {ttUrl && (
                            <a
                              href={ttUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-white/80 border border-white text-slate-800 hover:bg-slate-100 font-semibold text-[11px] transition"
                            >
                              <Share2 className="w-3.5 h-3.5" />
                              <span>TikTok</span>
                            </a>
                          )}
                        </div>
                      );
                    })()}

                    {/* Kepengurusan Unit */}
                    <div className="space-y-2">
                      <h4 className="font-bold text-[#12211A] text-xs sm:text-sm flex items-center gap-2">
                        <span className="glass-icon w-7 h-7 rounded-lg">
                          <Users className="w-3.5 h-3.5" />
                        </span>
                        <span>Susunan Pengurus Unit ({liveUnitOfficers.length})</span>
                      </h4>
                      {liveUnitOfficers.length > 0 ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {liveUnitOfficers.map((off) => {
                            const offFallback = getOfficerFallbackAvatar(off.organization);
                            const offPhotoSrc = resolveOfficerPhotoUrl(off, offFallback);
                            return (
                              <div
                                key={off.id}
                                className="p-2.5 rounded-xl glass-card flex items-center gap-2.5 text-xs"
                              >
                                <img
                                  key={offPhotoSrc}
                                  src={offPhotoSrc}
                                  alt={off.fullName}
                                  referrerPolicy="no-referrer"
                                  onError={(e) => handleImageError(e, offFallback)}
                                  className="w-9 h-9 rounded-lg object-cover object-top border border-white/80 shrink-0"
                                />
                              <div className="min-w-0">
                                <div className="font-bold text-[#12211A] truncate">
                                  {off.fullName}
                                </div>
                                <div className="text-[11px] text-[#0F6B43] truncate">
                                  {off.position} · {off.organization}
                                </div>
                              </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="p-3.5 rounded-xl glass-tint border border-dashed border-[#0F6B43]/25 text-xs text-[#465950]">
                          Data susunan pengurus belum diinput oleh unit ini. Pimpinan utama tercatat pada bagian profil di atas.
                        </div>
                      )}
                    </div>

                    {/* Daftar & Riwayat Dokumen SP */}
                    <div className="space-y-2">
                      <h4 className="font-bold text-[#12211A] text-xs sm:text-sm flex items-center gap-2">
                        <span className="glass-icon w-7 h-7 rounded-lg">
                          <FileText className="w-3.5 h-3.5" />
                        </span>
                        <span>Riwayat Dokumen SP ({liveUnitSps.length} Dokumen)</span>
                      </h4>
                      {liveUnitSps.length > 0 ? (
                        <div className="space-y-2.5">
                          {liveUnitSps.map((doc) => {
                            const canPreview = isSafeFileUrl(doc.fileUrl);
                            const isInlinePreviewable =
                              canPreview &&
                              (doc.fileUrl!.startsWith('data:image/') ||
                                doc.fileUrl!.startsWith('data:application/pdf') ||
                                /\.(png|jpe?g|webp|svg|pdf)(\?.*)?$/i.test(doc.fileUrl!));
                            const statusClass =
                              doc.status === 'AKTIF'
                                ? 'bg-emerald-50/80 text-[#0F6B43] border-emerald-200/80'
                                : doc.status === 'MENUNGGU_VERIFIKASI'
                                ? 'bg-amber-50/80 text-amber-800 border-amber-200/80'
                                : 'bg-red-50/80 text-red-700 border-red-200/80';
                            return (
                              <div
                                key={doc.id}
                                className="p-3.5 rounded-xl glass-card text-xs flex flex-col gap-2.5"
                              >
                                <div className="space-y-1 min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-mono font-bold text-[#12211A] break-all">
                                      {doc.spNumber || 'Nomor SP belum tercatat'}
                                    </span>
                                    <span className="px-1.5 py-0.5 rounded-md bg-white/60 border border-white/80 text-[10px] font-semibold text-[#465950]">
                                      {doc.organization}
                                    </span>
                                    <span
                                      className={`px-2 py-0.5 rounded-md text-[10px] font-semibold border ${statusClass}`}
                                    >
                                      {doc.status}
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-[#465950] flex items-center gap-1.5 flex-wrap">
                                    <Calendar className="w-3 h-3 shrink-0 text-[#0F6B43]" />
                                    <span>
                                      Terbit: {doc.validFrom || doc.legalizationDate || '-'} · Berlaku s/d:{' '}
                                      {doc.validUntil || '-'}
                                    </span>
                                  </div>
                                  {doc.verificationNotes && (
                                    <p className="text-[11px] text-[#465950] italic">
                                      {doc.verificationNotes}
                                    </p>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                  {isInlinePreviewable && (
                                    <button
                                      type="button"
                                      onClick={() => setPreviewSpDoc(doc)}
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl glass-btn-primary text-[11px] font-semibold cursor-pointer"
                                    >
                                      <Eye className="w-3.5 h-3.5" />
                                      <span>Pratinjau Dokumen</span>
                                    </button>
                                  )}
                                  {canPreview ? (
                                    <a
                                      href={doc.fileUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl glass-btn-secondary text-[#0F6B43] text-[11px] font-semibold"
                                    >
                                      <ExternalLink className="w-3.5 h-3.5" />
                                      <span>Buka Tautan SP</span>
                                    </a>
                                  ) : (
                                    <span className="text-[11px] text-[#465950] italic">
                                      Berkas PDF/scan belum dilampirkan
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="p-3.5 rounded-xl glass-tint border border-dashed border-[#0F6B43]/25 text-xs text-[#465950]">
                          Belum ada arsip dokumen SP yang terhubung ke unit ini ({liveSelectedUnit.id}).
                        </div>
                      )}
                    </div>

                    {liveSelectedUnit.statusNotes && (
                      <div className="p-3.5 bg-amber-50/80 backdrop-blur-md rounded-xl border border-amber-200/80 text-amber-900 text-xs">
                        <span className="font-bold block mb-0.5">
                          Catatan Evaluasi / Pendampingan PAC:
                        </span>
                        <p>{liveSelectedUnit.statusNotes}</p>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="py-12 text-center text-xs text-[#465950]">
                    Data unit belum tersedia.
                  </div>
                )}
              </div>

              {/* Drawer Footer */}
              <div className="shrink-0 px-5 sm:px-6 py-3.5 bg-white/45 backdrop-blur-md border-t border-white/70 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={closeUnitDetail}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl glass-btn-secondary font-semibold text-xs cursor-pointer"
                >
                  Tutup Detail
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Inline SP Document Preview Modal (Portal z-[70]) */}
      <Modal
        isOpen={!!previewSpDoc}
        onClose={() => setPreviewSpDoc(null)}
        title={previewSpDoc?.spNumber || 'Pratinjau Dokumen SP'}
        subtitle={
          previewSpDoc
            ? `${previewSpDoc.organization} · Status: ${previewSpDoc.status}`
            : undefined
        }
        maxWidth="4xl"
      >
        {previewSpDoc && previewSpDoc.fileUrl && (
          <div className="space-y-3">
            {previewSpDoc.fileUrl.startsWith('data:application/pdf') ||
            /\.pdf(\?.*)?$/i.test(previewSpDoc.fileUrl) ? (
              <iframe
                src={previewSpDoc.fileUrl}
                title={previewSpDoc.spNumber}
                className="w-full h-[65dvh] rounded-[10px] border border-[#E2E6E3] bg-[#F7F8F6]"
              />
            ) : (
              <div className="bg-[#18201C] rounded-[10px] overflow-hidden flex items-center justify-center max-h-[65dvh]">
                <img
                  src={previewSpDoc.fileUrl}
                  alt={previewSpDoc.spNumber}
                  onError={(e) => handleImageError(e, '/images/activity-default.svg')}
                  className="max-h-[65dvh] w-auto max-w-full object-contain"
                />
              </div>
            )}
          </div>
        )}
      </Modal>
    </section>
  );
};
