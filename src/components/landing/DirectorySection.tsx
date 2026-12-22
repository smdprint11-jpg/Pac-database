import React, { useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../../context/AppContext';
import { Modal } from '../common/Modal';
import { getGradeBadgeColor, getActiveStatusBadge } from '../../utils/scoring';
import {
  findUnitByIdentifier,
  getOfficerFallbackAvatar,
  getUserScopeId,
  handleImageError,
  isBranchRole,
  isSafeFileUrl,
  matchesUnitScope,
  resolveImageUrl,
  slugifyIdentifier,
} from '../../utils/rbac';
import { Officer, SpDocument, UnitOrganization } from '../../types';
import {
  Search,
  Building2,
  School,
  Users,
  CheckCircle,
  AlertTriangle,
  FileText,
  MapPin,
  Calendar,
  ExternalLink,
  Phone,
  Mail,
  ChevronRight,
  ChevronLeft,
  Play,
  Pause,
  Loader2,
  ShieldAlert,
  X,
  Eye,
} from 'lucide-react';

interface DirectorySectionProps {
  initialDetailId?: string | null;
  onClearDetailId?: () => void;
}

export const DirectorySection: React.FC<DirectorySectionProps> = ({
  initialDetailId,
  onClearDetailId,
}) => {
  const { units, officers, spDocuments, settings, currentUser, fetchWithAuth } = useApp();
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

  // Lock body scroll & close drawer on Escape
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
      setDetailError('Akses ditolak (403): Akun operator ranting hanya dapat membuka detail dan dokumen SP milik rantingnya sendiri.');
      return;
    }

    setIsDetailLoading(true);
    if (typeof window !== 'undefined' && key) {
      const slugKey = slugifyIdentifier(key) || encodeURIComponent(key);
      if (window.location.hash !== `#ranting/${slugKey}`) {
        window.history.replaceState(null, '', `#ranting/${slugKey}`);
      }
    }

    try {
      const res = await fetchWithAuth(`/api/units/${encodeURIComponent(key)}`);
      if (res.status === 403) {
        setSelectedUnit(null);
        setRemoteDetail(null);
        setDetailError('Akses ditolak (403): Anda tidak memiliki izin melihat detail & SP milik ranting ini.');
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

  const closeUnitDetail = () => {
    setIsDetailModalOpen(false);
    setSelectedUnit(null);
    setRemoteDetail(null);
    setDetailError(null);
    setPreviewSpDoc(null);
    if (onClearDetailId) onClearDetailId();
    if (typeof window !== 'undefined' && window.location.hash.startsWith('#ranting/')) {
      window.history.replaceState(null, '', '#ranting-pk');
    }
  };

  useEffect(() => {
    if (initialDetailId) {
      openUnitDetail(initialDetailId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialDetailId]);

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
    const matchesSearch =
      u.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.villageOrSchool.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.leaderIpnu.toLowerCase().includes(searchQuery.toLowerCase()) ||
      u.leaderIppnu.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesType = selectedType === 'ALL' || u.type === selectedType;
    const matchesStatus = statusFilter === 'ALL' || u.activeStatus === statusFilter;

    return matchesSearch && matchesType && matchesStatus;
  });

  // 4 items visible per slide, rest accessible via slideshow
  const ITEMS_PER_SLIDE = 4;
  const [currentSlideIndex, setCurrentSlideIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);

  const totalPages = Math.ceil(filteredUnits.length / ITEMS_PER_SLIDE) || 1;

  // Reset slide index when filters change
  useEffect(() => {
    setCurrentSlideIndex(0);
  }, [searchQuery, selectedType, statusFilter]);

  // Automatic slideshow
  useEffect(() => {
    if (isPaused || totalPages <= 1) return;
    const timer = setInterval(() => {
      setCurrentSlideIndex((prev) => (prev + 1) % totalPages);
    }, 4500);
    return () => clearInterval(timer);
  }, [isPaused, totalPages]);

  const displayedUnits = filteredUnits.slice(
    currentSlideIndex * ITEMS_PER_SLIDE,
    (currentSlideIndex + 1) * ITEMS_PER_SLIDE
  );

  return (
    <section id="ranting-pk" className="py-4 sm:py-16 bg-slate-50 border-b border-slate-200/60">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="text-center max-w-3xl mx-auto mb-3.5 sm:mb-8">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] sm:text-[11px] font-bold uppercase tracking-wider mb-1">
            <Building2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            <span>Direktori Basis & Pangkalan</span>
          </div>
          <h2 className="text-lg sm:text-4xl font-extrabold text-slate-900 tracking-tight leading-snug">
            {settings.sectionTitles?.rantingPkTitle || 'Pimpinan Ranting Desa & Pimpinan Komisariat'}
          </h2>
          <p className="mt-1 text-[11px] sm:text-sm text-slate-600 leading-relaxed line-clamp-2 sm:line-clamp-none">
            {settings.sectionTitles?.rantingPkSubtitle ||
              'Pemantauan langsung kelengkapan database administrasi, status surat pengesahan (SP), dan profil pimpinan di 18 Ranting dan 6 Komisariat se-Kecamatan Dukun.'}
          </p>
        </div>

        {/* Search & Filter Toolbar */}
        <div className="bg-white p-2.5 sm:p-5 rounded-2xl border border-slate-200/80 shadow-xs mb-3.5 sm:mb-8 flex flex-col md:flex-row gap-2 sm:gap-4 items-center justify-between">
          {/* Search box */}
          <div className="relative w-full md:w-96">
            <Search className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-400 absolute left-3 top-2.5 sm:top-3.5" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama ranting, sekolah, atau ketua..."
              className="w-full pl-9 pr-3 py-1.5 sm:py-2.5 rounded-xl border border-slate-300 text-xs sm:text-sm focus:outline-hidden focus:ring-2 focus:ring-emerald-500 focus:border-emerald-500 bg-white"
            />
          </div>

          {/* Type & Status Filters */}
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 w-full md:w-auto">
            <div className="flex items-center p-0.5 sm:p-1 bg-slate-100 rounded-xl border border-slate-200">
              <button
                onClick={() => setSelectedType('ALL')}
                className={`px-2 py-1 sm:px-3 sm:py-1.5 rounded-lg text-[10px] sm:text-xs font-semibold transition ${
                  selectedType === 'ALL'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Semua ({units.length})
              </button>
              <button
                onClick={() => setSelectedType('RANTING')}
                className={`px-2 py-1 sm:px-3 sm:py-1.5 rounded-lg text-[10px] sm:text-xs font-semibold transition ${
                  selectedType === 'RANTING'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Ranting ({units.filter((u) => u.type === 'RANTING').length})
              </button>
              <button
                onClick={() => setSelectedType('KOMISARIAT')}
                className={`px-2 py-1 sm:px-3 sm:py-1.5 rounded-lg text-[10px] sm:text-xs font-semibold transition ${
                  selectedType === 'KOMISARIAT'
                    ? 'bg-teal-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                PK ({units.filter((u) => u.type === 'KOMISARIAT').length})
              </button>
            </div>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as any)}
              className="px-2.5 py-1.5 sm:px-3 sm:py-2 rounded-xl border border-slate-300 text-[10px] sm:text-xs font-medium bg-white text-slate-700 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
            >
              <option value="ALL">Semua Status</option>
              <option value="AKTIF">Status Aktif</option>
              <option value="PERLU_PERHATIAN">Perlu Perhatian</option>
            </select>
          </div>
        </div>

        {/* Slideshow Bar & Info */}
        <div className="flex flex-row items-center justify-between gap-2 mb-3 sm:mb-6 pb-1.5 sm:pb-2 border-b border-slate-200/80">
          <div className="min-w-0">
            <span className="text-[11px] sm:text-xs font-bold text-slate-800">
              4 Pangkalan / Slide
            </span>
            <span className="text-[10px] sm:text-xs text-slate-500 ml-1.5">
              ({currentSlideIndex + 1}/{totalPages} • {filteredUnits.length} Unit)
            </span>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setIsPaused(!isPaused)}
                className="p-1.5 sm:p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 shadow-xs transition cursor-pointer"
                title={isPaused ? 'Putar Slideshow Otomatis' : 'Jeda Slideshow'}
              >
                {isPaused ? <Play className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-600" /> : <Pause className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-slate-600" />}
              </button>
              <button
                type="button"
                onClick={() => setCurrentSlideIndex((prev) => (prev - 1 + totalPages) % totalPages)}
                className="p-1.5 sm:p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 shadow-xs transition cursor-pointer"
                title="Slide Sebelumnya"
              >
                <ChevronLeft className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
              <button
                type="button"
                onClick={() => setCurrentSlideIndex((prev) => (prev + 1) % totalPages)}
                className="p-1.5 sm:p-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 shadow-xs transition cursor-pointer"
                title="Slide Berikutnya"
              >
                <ChevronRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              </button>
            </div>
          )}
        </div>

        {/* Directory Grid: 4 items per slide (2x2 on mobile so no long scrolling!) */}
        <div
          onMouseEnter={() => setIsPaused(true)}
          onMouseLeave={() => setIsPaused(false)}
          className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-5"
        >
          {displayedUnits.map((unit) => {
            const gradeStyle = getGradeBadgeColor(unit.completenessGrade);
            const statusStyle = getActiveStatusBadge(unit.activeStatus);
            const isRanting = unit.type === 'RANTING';

            return (
              <div
                key={unit.id}
                onClick={() => openUnitDetail(unit)}
                className="bg-white rounded-xl sm:rounded-2xl border border-slate-200/80 hover:border-emerald-300 p-2.5 sm:p-5 shadow-xs hover:shadow-xl transition-all duration-300 flex flex-col justify-between group cursor-pointer"
              >
                <div>
                  {/* Top Bar with Badges */}
                  <div className="flex items-start justify-between gap-1 mb-1.5 sm:mb-3">
                    <div className="flex items-center gap-1">
                      <div
                        className={`p-1 sm:p-1.5 rounded-lg ${
                          isRanting ? 'bg-emerald-100 text-emerald-800' : 'bg-teal-100 text-teal-800'
                        }`}
                      >
                        {isRanting ? (
                          <Building2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                        ) : (
                          <School className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                        )}
                      </div>
                      <span className="text-[9px] sm:text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                        {isRanting ? 'PR' : 'PK'}
                      </span>
                    </div>

                    <div
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[9px] sm:text-[10px] font-semibold ${statusStyle.bg} ${statusStyle.text}`}
                    >
                      <span className={`w-1.5 h-1.5 rounded-full ${statusStyle.dotColor}`} />
                      <span className="truncate max-w-[60px] sm:max-w-none">{statusStyle.label}</span>
                    </div>
                  </div>

                  {/* Title & Village */}
                  <h3 className="text-xs sm:text-base font-bold text-slate-900 group-hover:text-emerald-700 transition leading-snug mb-0.5 sm:mb-1 line-clamp-1">
                    {unit.name}
                  </h3>
                  <div className="text-[10px] sm:text-[11px] text-slate-500 flex items-center gap-1 mb-1.5 sm:mb-3">
                    <MapPin className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-slate-400 shrink-0" />
                    <span className="truncate">{unit.villageOrSchool}</span>
                  </div>

                  {/* Leaders */}
                  <div className="space-y-0.5 sm:space-y-1 text-xs text-slate-700 bg-slate-50 p-1.5 sm:p-2.5 rounded-lg sm:rounded-xl mb-2 sm:mb-3 border border-slate-100">
                    <div className="flex justify-between items-center text-[10px] sm:text-[11px]">
                      <span className="text-slate-500 font-medium">IPNU:</span>
                      <span className="font-semibold text-slate-900 truncate max-w-[90px] sm:max-w-[130px]">
                        {unit.leaderIpnu || '-'}
                      </span>
                    </div>
                    <div className="flex justify-between items-center text-[10px] sm:text-[11px]">
                      <span className="text-slate-500 font-medium">IPPNU:</span>
                      <span className="font-semibold text-slate-900 truncate max-w-[90px] sm:max-w-[130px]">
                        {unit.leaderIppnu || '-'}
                      </span>
                    </div>
                  </div>

                  {/* Completeness Score Bar */}
                  <div className="mb-1.5 sm:mb-3">
                    <div className="flex items-center justify-between text-[10px] sm:text-[11px] mb-0.5 sm:mb-1">
                      <span className="font-semibold text-slate-700">Database:</span>
                      <span className="font-extrabold text-emerald-800">
                        {unit.completenessScore}%
                      </span>
                    </div>
                    <div className="w-full h-1 sm:h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${gradeStyle.barColor}`}
                        style={{ width: `${unit.completenessScore}%` }}
                      />
                    </div>
                    <div className="hidden sm:flex justify-between items-center mt-1">
                      <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded-md border ${gradeStyle.bg} ${gradeStyle.text} ${gradeStyle.border}`}>
                        Grade {unit.completenessGrade}
                      </span>
                      <span className="text-[9px] text-slate-400">
                        {unit.lastUpdated}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Footer Count stats */}
                <div className="pt-1.5 sm:pt-3 border-t border-slate-100 flex items-center justify-between text-[10px] sm:text-[11px] text-slate-600">
                  <div className="flex items-center gap-1.5 sm:gap-2">
                    <span title="Jumlah Anggota" className="flex items-center gap-0.5 sm:gap-1">
                      <Users className="w-2.5 h-2.5 sm:w-3 sm:h-3 text-slate-400" />
                      <strong className="text-slate-900">{unit.membersCount}</strong>
                    </span>
                    <span>•</span>
                    <span title="Dokumen SP">
                      <strong className={unit.spIpnuStatus === 'AKTIF' ? 'text-emerald-700' : 'text-amber-700'}>
                        {unit.spIpnuStatus === 'AKTIF' ? 'SP Sah' : 'Proses'}
                      </strong>
                    </span>
                  </div>

                  <div className="text-emerald-700 font-semibold group-hover:translate-x-1 transition flex items-center gap-0.5 text-[10px] sm:text-xs">
                    <span>Detail</span>
                    <ChevronRight className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Dots Navigation */}
        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-1.5 pt-3 sm:pt-6">
            {Array.from({ length: totalPages }).map((_, idx) => (
              <button
                key={idx}
                onClick={() => setCurrentSlideIndex(idx)}
                className={`h-1.5 sm:h-2 rounded-full transition-all cursor-pointer ${
                  idx === currentSlideIndex ? 'w-5 sm:w-6 bg-emerald-600' : 'w-1.5 sm:w-2 bg-slate-300 hover:bg-slate-400'
                }`}
                aria-label={`Pindah ke slide ${idx + 1}`}
              />
            ))}
          </div>
        )}

        {filteredUnits.length === 0 && (
          <div className="text-center py-12 bg-white rounded-2xl border border-slate-200">
            <Building2 className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <h4 className="text-base font-bold text-slate-800">Tidak ada data ranting/PK yang cocok</h4>
            <p className="text-xs text-slate-500 mt-1">Coba sesuaikan kata kunci pencarian atau ubah filter status.</p>
          </div>
        )}
      </div>

      {/* Unit Detail Slide-Over Drawer (Portal z-[70], never occluded by sticky navbar) */}
      {isDetailModalOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <div
            className="fixed inset-0 z-[70] flex justify-end bg-slate-900/65 backdrop-blur-xs animate-in fade-in duration-150"
            role="dialog"
            aria-modal="true"
            aria-label={liveSelectedUnit?.name || 'Detail Ranting & Komisariat'}
          >
            <div className="fixed inset-0" onClick={closeUnitDetail} aria-hidden="true" />
            <div className="relative z-10 w-full max-w-2xl h-[100dvh] bg-white shadow-2xl border-l border-slate-200 flex flex-col overflow-hidden animate-in slide-in-from-right duration-200">
              {/* Sticky Drawer Header */}
              <div className="shrink-0 flex items-center justify-between gap-3 px-5 sm:px-6 py-4 bg-gradient-to-r from-emerald-950 via-emerald-900 to-slate-900 text-white border-b border-emerald-800/60">
                <div className="min-w-0">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                    {liveSelectedUnit
                      ? `${liveSelectedUnit.type} • ${liveSelectedUnit.villageOrSchool}`
                      : 'Detail Ranting & Komisariat'}
                  </div>
                  <h3 className="text-base sm:text-lg font-extrabold leading-snug truncate">
                    {liveSelectedUnit?.name || 'Memuat Informasi Unit...'}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={closeUnitDetail}
                  className="shrink-0 p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition cursor-pointer"
                  aria-label="Tutup panel detail unit"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Scrollable Drawer Body */}
              <div className="flex-1 overflow-y-auto overscroll-contain p-5 sm:p-6">
                {isDetailLoading && !liveSelectedUnit ? (
                  <div className="py-16 text-center space-y-2.5 text-slate-500">
                    <Loader2 className="w-8 h-8 animate-spin text-emerald-600 mx-auto" />
                    <p className="text-sm font-semibold text-slate-700">
                      Memuat detail unit, pengurus, dan dokumen SP...
                    </p>
                  </div>
                ) : detailError && !liveSelectedUnit ? (
                  <div className="py-14 text-center space-y-3">
                    <div className="w-12 h-12 rounded-2xl bg-red-100 text-red-700 flex items-center justify-center mx-auto">
                      <ShieldAlert className="w-6 h-6" />
                    </div>
                    <p className="text-sm font-semibold text-slate-800 max-w-md mx-auto">
                      {detailError}
                    </p>
                    <button
                      type="button"
                      onClick={closeUnitDetail}
                      className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
                    >
                      Tutup Panel
                    </button>
                  </div>
                ) : liveSelectedUnit ? (
                  <div className="space-y-5">
                    {isDetailLoading && (
                      <div className="flex items-center gap-2 text-xs text-emerald-700 bg-emerald-50 px-3 py-2 rounded-xl border border-emerald-100">
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                        <span>Menyinkronkan data pengurus &amp; dokumen SP terbaru...</span>
                      </div>
                    )}

                    {/* Top Stat Ribbon */}
                    <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-200 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <span className="text-[11px] font-semibold text-emerald-800 uppercase tracking-wider block">
                          Indeks Kelengkapan Administrasi
                        </span>
                        <div className="flex items-baseline gap-2 mt-0.5">
                          <span className="text-2xl font-extrabold text-emerald-950">
                            {liveSelectedUnit.completenessScore}%
                          </span>
                          <span className="text-xs font-bold text-emerald-700">
                            ({liveSelectedUnit.completenessGrade})
                          </span>
                        </div>
                      </div>

                      <span
                        className={`px-3 py-1 rounded-full text-xs font-bold ${getActiveStatusBadge(liveSelectedUnit.activeStatus).bg} ${getActiveStatusBadge(liveSelectedUnit.activeStatus).text}`}
                      >
                        {getActiveStatusBadge(liveSelectedUnit.activeStatus).label}
                      </span>
                    </div>

                    {/* Profil & Statistik */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                      <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                        <span className="text-slate-500 font-medium block">Pimpinan IPNU</span>
                        <span className="font-bold text-slate-900 text-sm block mt-0.5">
                          {liveSelectedUnit.leaderIpnu || '-'}
                        </span>
                        <span className="text-[11px] text-slate-500 mt-1 block">
                          SP IPNU: {liveSelectedUnit.spIpnuStatus} ({liveSelectedUnit.spIpnuNumber || 'Belum ada'})
                        </span>
                      </div>

                      <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                        <span className="text-slate-500 font-medium block">Pimpinan IPPNU</span>
                        <span className="font-bold text-slate-900 text-sm block mt-0.5">
                          {liveSelectedUnit.leaderIppnu || '-'}
                        </span>
                        <span className="text-[11px] text-slate-500 mt-1 block">
                          SP IPPNU: {liveSelectedUnit.spIppnuStatus} ({liveSelectedUnit.spIppnuNumber || 'Belum ada'})
                        </span>
                      </div>

                      <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                        <span className="text-slate-500 font-medium block">Alamat Sekretariat</span>
                        <span className="font-medium text-slate-800 block mt-0.5">
                          {liveSelectedUnit.address || 'Belum diisi'}
                        </span>
                        {(liveSelectedUnit.phoneLeader || liveSelectedUnit.email) && (
                          <div className="mt-1.5 flex flex-wrap gap-3 text-[11px] text-emerald-700">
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

                      <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                        <span className="text-slate-500 font-medium block">Statistik Anggota &amp; Agenda</span>
                        <span className="font-bold text-slate-900 block mt-0.5">
                          {liveSelectedUnit.membersCount} Anggota Terdata • {liveSelectedUnit.activitiesCount} Kegiatan
                        </span>
                        <span className="text-[11px] text-slate-500 block mt-1">
                          Terakhir diperbarui: {liveSelectedUnit.lastUpdated}
                        </span>
                      </div>
                    </div>

                    {/* Kepengurusan Unit */}
                    <div className="space-y-2">
                      <h4 className="font-bold text-slate-900 text-xs sm:text-sm flex items-center gap-1.5">
                        <Users className="w-4 h-4 text-emerald-600" />
                        <span>Susunan Pengurus Unit ({liveUnitOfficers.length})</span>
                      </h4>
                      {liveUnitOfficers.length > 0 ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {liveUnitOfficers.map((off) => (
                            <div
                              key={off.id}
                              className="p-2.5 rounded-xl bg-white border border-slate-200 flex items-center gap-2.5 text-xs"
                            >
                              <img
                                src={resolveImageUrl(
                                  off.photoUrl || off.avatar,
                                  getOfficerFallbackAvatar(off.organization)
                                )}
                                alt={off.fullName}
                                onError={(e) =>
                                  handleImageError(e, getOfficerFallbackAvatar(off.organization))
                                }
                                className="w-9 h-9 rounded-lg object-cover border border-emerald-200 shrink-0"
                              />
                              <div className="min-w-0">
                                <div className="font-bold text-slate-900 truncate">{off.fullName}</div>
                                <div className="text-[11px] text-emerald-700 truncate">
                                  {off.position} • {off.organization}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="p-3.5 rounded-xl bg-slate-50 border border-dashed border-slate-300 text-xs text-slate-500">
                          Data susunan pengurus belum diinput oleh unit ini. Pimpinan utama tercatat pada bagian profil di atas.
                        </div>
                      )}
                    </div>

                    {/* Daftar & Riwayat Dokumen SP */}
                    <div className="space-y-2">
                      <h4 className="font-bold text-slate-900 text-xs sm:text-sm flex items-center gap-1.5">
                        <FileText className="w-4 h-4 text-emerald-600" />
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
                                ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                                : doc.status === 'MENUNGGU_VERIFIKASI'
                                ? 'bg-amber-100 text-amber-800 border-amber-200'
                                : 'bg-red-100 text-red-800 border-red-200';
                            return (
                              <div
                                key={doc.id}
                                className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs flex flex-col gap-2.5"
                              >
                                <div className="space-y-1 min-w-0">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <span className="font-mono font-bold text-slate-900 break-all">
                                      {doc.spNumber || 'Nomor SP belum tercatat'}
                                    </span>
                                    <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-bold text-slate-700">
                                      {doc.organization}
                                    </span>
                                    <span
                                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusClass}`}
                                    >
                                      {doc.status}
                                    </span>
                                  </div>
                                  <div className="text-[11px] text-slate-500 flex items-center gap-1.5 flex-wrap">
                                    <Calendar className="w-3 h-3 shrink-0" />
                                    <span>
                                      Terbit: {doc.validFrom || doc.legalizationDate || '-'} • Berlaku s/d:{' '}
                                      {doc.validUntil || '-'}
                                    </span>
                                  </div>
                                  {doc.verificationNotes && (
                                    <p className="text-[11px] text-slate-600 italic">
                                      {doc.verificationNotes}
                                    </p>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center gap-2">
                                  {isInlinePreviewable && (
                                    <button
                                      type="button"
                                      onClick={() => setPreviewSpDoc(doc)}
                                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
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
                                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-emerald-200 bg-white hover:bg-emerald-50 text-emerald-700 text-[11px] font-bold"
                                    >
                                      <ExternalLink className="w-3.5 h-3.5" />
                                      <span>Buka Tautan SP</span>
                                    </a>
                                  ) : (
                                    <span className="text-[10px] text-slate-400 italic">
                                      Berkas PDF/scan belum dilampirkan
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="p-3.5 rounded-xl bg-slate-50 border border-dashed border-slate-300 text-xs text-slate-500">
                          Belum ada arsip dokumen SP yang terhubung ke unit ini ({liveSelectedUnit.id}).
                        </div>
                      )}
                    </div>

                    {liveSelectedUnit.statusNotes && (
                      <div className="p-3.5 bg-amber-50 rounded-xl border border-amber-200 text-amber-900 text-xs">
                        <span className="font-bold block mb-0.5">Catatan Evaluasi / Pendampingan PAC:</span>
                        <p>{liveSelectedUnit.statusNotes}</p>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="py-12 text-center text-xs text-slate-500">
                    Data unit belum tersedia.
                  </div>
                )}
              </div>

              {/* Sticky Drawer Footer */}
              <div className="shrink-0 px-5 sm:px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={closeUnitDetail}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl border border-slate-300 bg-white font-semibold text-xs text-slate-700 hover:bg-slate-100 transition cursor-pointer"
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
            ? `${previewSpDoc.organization} • Status: ${previewSpDoc.status}`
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
                className="w-full h-[65dvh] rounded-xl border border-slate-200 bg-slate-50"
              />
            ) : (
              <div className="bg-slate-950 rounded-xl overflow-hidden flex items-center justify-center max-h-[65dvh]">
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
