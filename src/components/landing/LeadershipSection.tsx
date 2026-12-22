import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { Modal } from '../common/Modal';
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
} from 'lucide-react';
import { Officer } from '../../types';
import {
  findOfficerByIdentifier,
  getOfficerFallbackAvatar,
  handleImageError,
  resolveImageUrl,
  slugifyIdentifier,
} from '../../utils/rbac';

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
  const { officers, settings, fetchWithAuth } = useApp();
  const [filterOrg, setFilterOrg] = useState<'ALL' | 'IPNU' | 'IPPNU'>('ALL');
  const [selectedOfficer, setSelectedOfficer] = useState<Officer | null>(null);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [isDetailLoading, setIsDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [fetchedOfficer, setFetchedOfficer] = useState<Officer | null>(null);
  const [pageIndex, setPageIndex] = useState(0);

  const formattedPeriod = settings.period
    ? settings.period.toLowerCase().includes('masa khidmat')
      ? settings.period
      : `Masa Khidmat ${settings.period}`
    : 'Masa Khidmat 2024 - 2026';

  const pacOfficers = officers
    .filter((o) => !o.unitId)
    .map((o, idx) => ({ o, idx }))
    .sort((a, b) => {
      const oa = a.o.displayOrder ?? a.o.orderIndex ?? 9999;
      const ob = b.o.displayOrder ?? b.o.orderIndex ?? 9999;
      return oa !== ob ? oa - ob : a.idx - b.idx;
    })
    .map((entry) => entry.o);

  const filteredOfficers = pacOfficers.filter((o) => {
    if (filterOrg === 'ALL') return true;
    return o.organization === filterOrg;
  });

  const ITEMS_PER_PAGE = 4;
  const totalPages = Math.max(1, Math.ceil(filteredOfficers.length / ITEMS_PER_PAGE));

  useEffect(() => {
    setPageIndex(0);
  }, [filterOrg]);

  useEffect(() => {
    if (pageIndex >= totalPages) setPageIndex(0);
  }, [pageIndex, totalPages]);

  const displayedOfficers = filteredOfficers.slice(
    pageIndex * ITEMS_PER_PAGE,
    (pageIndex + 1) * ITEMS_PER_PAGE
  );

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
        window.history.replaceState(null, '', `#pengurus/${slugKey}`);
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
          setFetchedOfficer(data.officer as Officer);
        }
      } else if (!localMatch) {
        setDetailError('Data pengurus tidak ditemukan atau telah diperbarui.');
      }
    } catch {
      if (!localMatch) {
        setDetailError('Gagal memuat detail pengurus dari server. Silakan coba beberapa saat lagi.');
      }
    } finally {
      setIsDetailLoading(false);
    }
  };

  const closeOfficerDetail = () => {
    setIsDetailModalOpen(false);
    setSelectedOfficer(null);
    setFetchedOfficer(null);
    setDetailError(null);
    if (onClearDetailId) onClearDetailId();
    if (typeof window !== 'undefined' && window.location.hash.startsWith('#pengurus/')) {
      window.history.replaceState(null, '', '#pengurus');
    }
  };

  useEffect(() => {
    if (initialDetailId) {
      openOfficerDetail(initialDetailId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialDetailId]);

  const liveSelectedOfficer = fetchedOfficer
    ? fetchedOfficer
    : selectedOfficer
    ? findOfficerByIdentifier(officers, selectedOfficer.id) ||
      findOfficerByIdentifier(officers, selectedOfficer.nia) ||
      selectedOfficer
    : null;

  return (
    <section id="pengurus" className="py-12 sm:py-20 border-b border-white/50">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6 sm:space-y-8">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="max-w-2xl space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#0F6B43]">
              Kepengurusan
            </p>
            <h2 className="text-2xl sm:text-3xl font-bold text-[#12211A] tracking-tight leading-snug">
              {settings.sectionTitles?.pengurusTitle || 'Pengurus Harian PAC IPNU IPPNU Dukun'}
            </h2>
            <p className="text-sm text-[#465950]">
              {formattedPeriod}.{' '}
              {settings.sectionTitles?.pengurusSubtitle ||
                'Jajaran pengurus harian tingkat anak cabang yang bertugas menjalankan program dan pendampingan basis.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="inline-flex items-center gap-1 p-1 rounded-xl glass-tint">
              <button
                type="button"
                onClick={() => setFilterOrg('ALL')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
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
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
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
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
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
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass-btn-secondary text-xs font-semibold cursor-pointer"
              >
                <span>Lihat Semua</span>
                <span className="glass-icon w-5 h-5 rounded-md">
                  <ArrowRight className="w-3 h-3" />
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Clean 1-col mobile / 2-col tablet / 4-col desktop grid */}
        {displayedOfficers.length > 0 ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {displayedOfficers.map((officer) => {
              const officerPhoto = officer.photoUrl || officer.avatar;
              const fallback = getOfficerFallbackAvatar(officer.organization);
              return (
                <button
                  key={officer.id}
                  type="button"
                  onClick={() => openOfficerDetail(officer)}
                  className="text-left glass-card rounded-2xl p-4 hover:-translate-y-0.5 flex flex-col justify-between gap-4 cursor-pointer group"
                >
                  <div className="space-y-3">
                    <div className="aspect-[4/3] sm:aspect-[4/4] w-full rounded-xl overflow-hidden bg-white/40 border border-white/70">
                      <img
                        src={resolveImageUrl(officerPhoto, fallback)}
                        alt={officer.fullName}
                        onError={(e) => handleImageError(e, fallback)}
                        className="w-full h-full object-cover object-top"
                      />
                    </div>
                    <div className="space-y-1">
                      <p className="text-[11px] font-semibold text-[#0F6B43] truncate">
                        {officer.organization} · {officer.department || 'Pengurus Harian'}
                      </p>
                      <h3 className="text-sm font-bold text-[#12211A] group-hover:text-[#0F6B43] transition-colors line-clamp-1">
                        {officer.fullName}
                      </h3>
                      <p className="text-xs text-[#465950] line-clamp-1">{officer.position}</p>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-white/60 flex items-center justify-between text-xs">
                    <span className="text-[#465950] font-mono text-[11px] truncate">
                      {officer.nia ? `NIA ${officer.nia}` : formattedPeriod}
                    </span>
                    <span className="inline-flex items-center gap-1 font-semibold text-[#0F6B43] shrink-0">
                      <span>Detail</span>
                      <span className="glass-icon w-5 h-5 rounded-md">
                        <ChevronRight className="w-3 h-3" />
                      </span>
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="glass-surface rounded-2xl p-10 text-center text-sm text-[#465950]">
            Belum ada data pengurus pada filter ini.
          </div>
        )}

        {/* Pagination Controls */}
        {totalPages > 1 && (
          <div className="flex items-center justify-between pt-1">
            <span className="text-xs text-[#465950] tabular-nums">
              Halaman {pageIndex + 1} dari {totalPages} · {filteredOfficers.length} pengurus
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPageIndex((prev) => (prev - 1 + totalPages) % totalPages)}
                className="glass-icon w-9 h-9 rounded-xl hover:scale-105 transition-transform cursor-pointer"
                aria-label="Halaman pengurus sebelumnya"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setPageIndex((prev) => (prev + 1) % totalPages)}
                className="glass-icon w-9 h-9 rounded-xl hover:scale-105 transition-transform cursor-pointer"
                aria-label="Halaman pengurus berikutnya"
              >
                <ChevronRight className="w-4 h-4" />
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
                <img
                  src={resolveImageUrl(
                    liveSelectedOfficer.photoUrl || liveSelectedOfficer.avatar,
                    getOfficerFallbackAvatar(liveSelectedOfficer.organization)
                  )}
                  alt={liveSelectedOfficer.fullName}
                  onError={(e) =>
                    handleImageError(e, getOfficerFallbackAvatar(liveSelectedOfficer.organization))
                  }
                  className="w-16 h-20 rounded-xl object-cover border border-white/80 shrink-0 bg-white/50 shadow-sm"
                />

                <div className="min-w-0 flex-1 space-y-1">
                  <p className="text-[11px] font-semibold text-[#0F6B43] uppercase tracking-wider">
                    {liveSelectedOfficer.organization} · {liveSelectedOfficer.status || 'Aktif'}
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
                    <span className="font-mono font-semibold text-[#12211A] break-all">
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
              </div>

              <div className="space-y-1.5">
                <span className="text-xs font-semibold text-[#12211A]">Profil &amp; Tugas</span>
                <p className="text-xs text-[#465950] leading-relaxed glass-tint p-3.5 rounded-xl">
                  {liveSelectedOfficer.bio ||
                    liveSelectedOfficer.description ||
                    'Belum ada catatan bio atau uraian tugas khusus untuk pengurus ini.'}
                </p>
              </div>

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
    </section>
  );
};
