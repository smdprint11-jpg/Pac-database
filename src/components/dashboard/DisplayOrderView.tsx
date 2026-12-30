import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import {
  ActiveStatus,
  CardAspectOption,
  CardSizeOption,
  LandingLayoutConfig,
  LandingSectionVisibility,
  Officer,
  UnitOrganization,
  WebsiteSettings,
} from '../../types';
import {
  canAccessTab,
  canUserEdit,
  getOfficerFallbackAvatar,
  handleImageError,
  isSuperAdmin,
  normalizeSectionOrder,
  OrderableSectionKey,
  resolveImageUrl,
  sortByDisplayOrder,
} from '../../utils/rbac';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Building2,
  CheckCircle2,
  AlertCircle,
  Eye,
  EyeOff,
  GripVertical,
  LayoutGrid,
  LayoutList,
  Loader2,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  Sliders,
  Type,
  UserCheck,
} from 'lucide-react';

type SubTab = 'sections' | 'layout' | 'officers' | 'units';

interface DraftOfficer {
  id: string;
  fullName: string;
  position: string;
  nia: string;
  organization: Officer['organization'];
  photoUrl: string;
  status?: string;
}

interface DraftUnit {
  id: string;
  name: string;
  villageOrSchool: string;
  type: UnitOrganization['type'];
  activeStatus: ActiveStatus;
}

const SECTION_META: Record<
  OrderableSectionKey,
  {
    defaultLabel: string;
    defaultTitle: string;
    titleKey: 'pengurusTitle' | 'rantingPkTitle' | 'kegiatanTitle' | 'galeriTitle';
    description: string;
  }
> = {
  pengurus: {
    defaultLabel: 'Kepengurusan',
    defaultTitle: 'Struktur Pengurus Harian PAC',
    titleKey: 'pengurusTitle',
    description: 'Bagian slide foto & direktori pengurus harian PAC.',
  },
  rantingPk: {
    defaultLabel: 'Ranting & PK',
    defaultTitle: 'Pimpinan Ranting Desa & Pimpinan Komisariat',
    titleKey: 'rantingPkTitle',
    description: 'Direktori basis ranting desa & komisariat sekolah.',
  },
  kegiatan: {
    defaultLabel: 'Berita & Kegiatan',
    defaultTitle: 'Kabar & Laporan Kegiatan',
    titleKey: 'kegiatanTitle',
    description: 'Daftar berita, liputan kegiatan, dan artikel publik.',
  },
  galeri: {
    defaultLabel: 'Galeri',
    defaultTitle: 'Galeri Kegiatan Pelajar NU Dukun',
    titleKey: 'galeriTitle',
    description: 'Sorotan dokumentasi foto kegiatan se-Kecamatan Dukun.',
  },
};

const DEFAULT_SECTION_VISIBILITY: Required<LandingSectionVisibility> = {
  hero: true,
  quickStats: true,
  profil: true,
  ketuaEstafet: true,
  pelindungPembina: true,
  pengurus: true,
  rantingPk: true,
  kegiatan: true,
  galeri: true,
  kontak: true,
};

const DEFAULT_LANDING_LAYOUT: Required<Omit<LandingLayoutConfig, 'sectionVisibility'>> & {
  sectionVisibility: Required<LandingSectionVisibility>;
} = {
  heroBadgeOverride: '',
  heroTitleOverride: '',
  heroDescriptionOverride: '',
  heroHeight: 'normal',
  heroTextAlign: 'left',
  heroAutoPlayMs: 5200,
  heroSelectedActivityIds: [],
  heroOfficerSectionTitle: 'Ketua & Pengurus Harian PAC',
  heroOfficerSliderPosition: 'bottom',
  heroOfficerCardSize: 'md',
  heroOfficerPerSlide: 3,
  heroOfficerAutoPlayMs: 4600,
  aboutColumnsOrder: 'history_first',
  leadershipColumnsOrder: 'ketua_first',
  ketuaCardSize: 'lg',
  ketuaCardAspect: '3/4',
  ketuaPerSlide: 1,
  patronCardSize: 'lg',
  patronCardAspect: '3/4',
  patronPerSlide: 1,
  leadershipAutoPlayMs: 5500,
  rantingPerRow: 4,
  rantingAutoPlayMs: 5500,
  rantingShowArrows: true,
  sectionVisibility: { ...DEFAULT_SECTION_VISIBILITY },
};

const VISIBILITY_ITEMS: Array<{ key: keyof LandingSectionVisibility; label: string }> = [
  { key: 'hero', label: 'Hero Slideshow & Pengurus Harian' },
  { key: 'quickStats', label: 'Ringkasan Statistik Cepat' },
  { key: 'profil', label: 'Sejarah, Visi & Misi PAC' },
  { key: 'ketuaEstafet', label: 'Estafet Ketua IPNU & IPPNU' },
  { key: 'pelindungPembina', label: 'Dewan Pelindung & Pembina' },
  { key: 'pengurus', label: 'Struktur Pengurus Harian PAC' },
  { key: 'rantingPk', label: 'Direktori Ranting & PK' },
  { key: 'kegiatan', label: 'Berita & Agenda Kegiatan' },
  { key: 'galeri', label: 'Galeri Dokumentasi' },
  { key: 'kontak', label: 'Pusat Layanan & Kontak' },
];

const SECTION_TITLE_FIELDS: Array<{
  key: keyof NonNullable<WebsiteSettings['sectionTitles']>;
  label: string;
  placeholder: string;
}> = [
  { key: 'profilTitle', label: 'Judul Profil & Sejarah', placeholder: 'Mengenal Lebih Dekat Pelajar NU Dukun' },
  { key: 'profilSubtitle', label: 'Subjudul Profil & Sejarah', placeholder: 'Tentang PAC IPNU IPPNU Kecamatan Dukun' },
  { key: 'ketuaTitle', label: 'Judul Estafet Ketua', placeholder: 'Estafet Ketua IPNU & IPPNU' },
  { key: 'ketuaSubtitle', label: 'Subjudul Estafet Ketua', placeholder: 'Kepemimpinan Dari Masa ke Masa' },
  { key: 'pelindungTitle', label: 'Judul Dewan Pelindung & Pembina', placeholder: 'Dewan Pelindung & Pembina' },
  { key: 'pelindungSubtitle', label: 'Subjudul Dewan Pelindung & Pembina', placeholder: 'Masyayikh, MWC NU, & Majelis Alumni' },
  { key: 'pembinaTitle', label: 'Label Pembina', placeholder: 'Majelis Pembina & Alumni' },
  { key: 'pembinaSubtitle', label: 'Subjudul Pembina', placeholder: 'Para pembimbing kaderisasi di Kecamatan Dukun' },
  { key: 'pengurusTitle', label: 'Judul Kepengurusan PAC', placeholder: 'Struktur Pengurus Harian PAC' },
  { key: 'pengurusSubtitle', label: 'Subjudul Kepengurusan PAC', placeholder: 'Direktori pengurus harian & departemen' },
  { key: 'rantingPkTitle', label: 'Judul Ranting & PK', placeholder: 'Pimpinan Ranting Desa & Pimpinan Komisariat' },
  { key: 'rantingPkSubtitle', label: 'Subjudul Ranting & PK', placeholder: 'Basis kaderisasi desa, madrasah, & sekolah' },
  { key: 'kegiatanTitle', label: 'Judul Berita & Kegiatan', placeholder: 'Kabar & Laporan Kegiatan' },
  { key: 'kegiatanSubtitle', label: 'Subjudul Berita & Kegiatan', placeholder: 'Liputan agenda terbaru se-Kecamatan Dukun' },
  { key: 'galeriTitle', label: 'Judul Galeri', placeholder: 'Galeri Kegiatan Pelajar NU Dukun' },
  { key: 'galeriSubtitle', label: 'Subjudul Galeri', placeholder: 'Dokumentasi visual kegiatan organisasi' },
  { key: 'kontakTitle', label: 'Judul Pusat Kontak', placeholder: 'Pusat Layanan & Pengaduan Administrasi' },
  { key: 'kontakSubtitle', label: 'Subjudul Pusat Kontak', placeholder: 'Layanan sekretariat resmi PAC IPNU IPPNU Dukun' },
];

function mergeLandingLayout(raw?: LandingLayoutConfig | null) {
  return {
    ...DEFAULT_LANDING_LAYOUT,
    ...(raw || {}),
    sectionVisibility: {
      ...DEFAULT_SECTION_VISIBILITY,
      ...(raw?.sectionVisibility || {}),
    },
  };
}

function moveItem<T>(list: T[], fromIndex: number, toIndex: number): T[] {
  if (toIndex < 0 || toIndex >= list.length || fromIndex === toIndex) return list;
  const copy = [...list];
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return copy;
}

export const DisplayOrderView: React.FC = () => {
  const { currentUser, settings, officers, units, saveDisplayOrderConfig, fetchWithAuth } = useApp();
  const canAccess = canAccessTab(currentUser, 'display-order');
  const canEdit = canAccess && canUserEdit(currentUser);
  const callerIsSuperAdmin = isSuperAdmin(currentUser);

  const [activeSubTab, setActiveSubTab] = useState<SubTab>('sections');
  const [isLoadingRemote, setIsLoadingRemote] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<string | null>(
    settings.displayConfigUpdatedAt || null
  );
  const [lastSavedBy, setLastSavedBy] = useState<string | null>(
    settings.displayConfigUpdatedBy || null
  );

  // Draft states
  const [sectionOrder, setSectionOrder] = useState<OrderableSectionKey[]>(() =>
    normalizeSectionOrder(settings.sectionOrder)
  );
  const [navLabels, setNavLabels] = useState<Record<string, string>>({});
  const [sectionTitles, setSectionTitles] = useState<Record<string, string>>({});
  const [draftLayout, setDraftLayout] = useState(() => mergeLandingLayout(settings.landingLayout));
  const [draftOfficers, setDraftOfficers] = useState<DraftOfficer[]>([]);
  const [draftUnits, setDraftUnits] = useState<DraftUnit[]>([]);
  const [officerSearch, setOfficerSearch] = useState('');
  const [unitSearch, setUnitSearch] = useState('');

  // Drag-and-drop tracking
  const [dragState, setDragState] = useState<{ list: SubTab; index: number } | null>(null);

  const hydrateDraftFromContext = (
    srcSettings = settings,
    srcOfficers = officers,
    srcUnits = units
  ) => {
    setSectionOrder(normalizeSectionOrder(srcSettings.sectionOrder));
    setNavLabels({
      beranda: srcSettings.navMenuLabels?.beranda || 'Beranda',
      profil: srcSettings.navMenuLabels?.profil || 'Profil PAC',
      pengurus: srcSettings.navMenuLabels?.pengurus || 'Kepengurusan',
      rantingPk: srcSettings.navMenuLabels?.rantingPk || 'Ranting & PK',
      kegiatan: srcSettings.navMenuLabels?.kegiatan || 'Berita & Kegiatan',
      galeri: srcSettings.navMenuLabels?.galeri || 'Galeri',
      kontak: srcSettings.navMenuLabels?.kontak || 'Kontak',
    });

    const nextTitles: Record<string, string> = {};
    for (const field of SECTION_TITLE_FIELDS) {
      nextTitles[field.key] = srcSettings.sectionTitles?.[field.key] || '';
    }
    if (!nextTitles.pengurusTitle) nextTitles.pengurusTitle = SECTION_META.pengurus.defaultTitle;
    if (!nextTitles.rantingPkTitle) nextTitles.rantingPkTitle = SECTION_META.rantingPk.defaultTitle;
    if (!nextTitles.kegiatanTitle) nextTitles.kegiatanTitle = SECTION_META.kegiatan.defaultTitle;
    if (!nextTitles.galeriTitle) nextTitles.galeriTitle = SECTION_META.galeri.defaultTitle;
    setSectionTitles(nextTitles);

    setDraftLayout(mergeLandingLayout(srcSettings.landingLayout));

    const sortedPac = sortByDisplayOrder(srcOfficers.filter((o) => !o.unitId));
    setDraftOfficers(
      sortedPac.map((o) => ({
        id: o.id,
        fullName: o.fullName || '',
        position: o.position || '',
        nia: o.nia || '',
        organization: o.organization,
        photoUrl: resolveImageUrl(o.photoUrl || o.avatar, getOfficerFallbackAvatar(o.organization)),
        status: o.status,
      }))
    );

    const sortedUnits = sortByDisplayOrder(srcUnits);
    setDraftUnits(
      sortedUnits.map((u) => ({
        id: u.id,
        name: u.name || '',
        villageOrSchool: u.villageOrSchool || '',
        type: u.type,
        activeStatus: u.activeStatus,
      }))
    );

    if (srcSettings.displayConfigUpdatedAt) setLastSavedAt(srcSettings.displayConfigUpdatedAt);
    if (srcSettings.displayConfigUpdatedBy) setLastSavedBy(srcSettings.displayConfigUpdatedBy);
  };

  const loadFromServer = async () => {
    setIsLoadingRemote(true);
    setStatusBanner(null);
    try {
      const res = await fetchWithAuth('/api/display-order');
      if (!res.ok) {
        hydrateDraftFromContext();
        return;
      }
      const data = await res.json();
      const mergedSettings: WebsiteSettings = {
        ...settings,
        sectionOrder: data.sectionOrder || settings.sectionOrder,
        navMenuLabels: { ...(settings.navMenuLabels || {}), ...(data.navMenuLabels || {}) },
        sectionTitles: { ...(settings.sectionTitles || {}), ...(data.sectionTitles || {}) },
        landingLayout: mergeLandingLayout(data.landingLayout || settings.landingLayout),
        displayConfigUpdatedAt: data.updatedAt || settings.displayConfigUpdatedAt,
        displayConfigUpdatedBy: data.updatedBy || settings.displayConfigUpdatedBy,
      };
      hydrateDraftFromContext(
        mergedSettings,
        Array.isArray(data.officers) && data.officers.length > 0 ? data.officers : officers,
        Array.isArray(data.units) && data.units.length > 0 ? data.units : units
      );
    } catch {
      hydrateDraftFromContext();
    } finally {
      setIsLoadingRemote(false);
    }
  };

  useEffect(() => {
    if (canAccess) {
      loadFromServer();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canAccess]);

  if (!canAccess) {
    return (
      <div className="bg-white rounded-2xl border border-rose-200 p-8 text-center max-w-xl mx-auto my-8">
        <div className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-3">
          <ShieldAlert className="w-6 h-6" />
        </div>
        <h2 className="text-lg font-bold text-slate-900">Akses Ditolak (403)</h2>
        <p className="text-sm text-slate-600 mt-1">
          Akun Anda tidak memiliki izin untuk mengakses pengaturan tata letak landing page,
          urutan tampil, maupun daftar ranting/komisariat.
        </p>
      </div>
    );
  }

  const handleSaveAll = async () => {
    if (!canEdit) {
      setStatusBanner({
        type: 'error',
        message: 'Akun Anda dalam mode Baca Saja / tidak diizinkan mengubah konfigurasi tata letak.',
      });
      return;
    }

    setIsSaving(true);
    setStatusBanner(null);

    const cleanedTitles: Record<string, string> = {};
    for (const field of SECTION_TITLE_FIELDS) {
      cleanedTitles[field.key] = String(sectionTitles[field.key] || '').trim();
    }

    const result = await saveDisplayOrderConfig({
      sectionOrder,
      navMenuLabels: {
        ...settings.navMenuLabels,
        ...navLabels,
      },
      sectionTitles: cleanedTitles as WebsiteSettings['sectionTitles'],
      landingLayout: {
        ...draftLayout,
        heroBadgeOverride: draftLayout.heroBadgeOverride.trim(),
        heroTitleOverride: draftLayout.heroTitleOverride.trim(),
        heroDescriptionOverride: draftLayout.heroDescriptionOverride.trim(),
        heroOfficerSectionTitle: draftLayout.heroOfficerSectionTitle.trim(),
      },
      officers: draftOfficers.map((o, idx) => ({
        id: o.id,
        displayOrder: idx + 1,
        fullName: o.fullName.trim(),
        position: o.position.trim(),
        nia: o.nia.trim(),
      })),
      units: draftUnits.map((u, idx) => ({
        id: u.id,
        displayOrder: idx + 1,
        name: u.name.trim(),
        villageOrSchool: u.villageOrSchool.trim(),
        activeStatus: u.activeStatus,
      })),
    });

    setIsSaving(false);
    if (result.ok) {
      if (result.updatedAt) setLastSavedAt(result.updatedAt);
      if (result.updatedBy) setLastSavedBy(result.updatedBy);
      setStatusBanner({
        type: 'success',
        message:
          'Berhasil disimpan ke server KV/D1. Tata letak landing page, judul teks, ukuran kartu slideshow, dan urutan tampil langsung aktif di halaman publik.',
      });
    } else {
      setStatusBanner({
        type: 'error',
        message: result.error || 'Gagal menyimpan perubahan ke server.',
      });
    }
  };

  const handleResetLayoutDefaults = () => {
    setDraftLayout(mergeLandingLayout(null));
    const resetTitles: Record<string, string> = {};
    for (const field of SECTION_TITLE_FIELDS) {
      resetTitles[field.key] = '';
    }
    resetTitles.pengurusTitle = SECTION_META.pengurus.defaultTitle;
    resetTitles.rantingPkTitle = SECTION_META.rantingPk.defaultTitle;
    resetTitles.kegiatanTitle = SECTION_META.kegiatan.defaultTitle;
    resetTitles.galeriTitle = SECTION_META.galeri.defaultTitle;
    setSectionTitles(resetTitles);
    setStatusBanner({
      type: 'success',
      message: 'Draft tata letak & judul teks dikembalikan ke standar awal. Klik Simpan Perubahan untuk menerapkan ke server.',
    });
  };

  const formatTimestamp = (iso: string | null) => {
    if (!iso) return null;
    try {
      return new Date(iso).toLocaleString('id-ID', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      });
    } catch {
      return iso;
    }
  };

  const officerQuery = officerSearch.trim().toLowerCase();
  const unitQuery = unitSearch.trim().toLowerCase();
  const isOfficerFiltering = officerQuery.length > 0;
  const isUnitFiltering = unitQuery.length > 0;

  const displayedOfficers = draftOfficers
    .map((item, idx) => ({ item, idx }))
    .filter(
      ({ item }) =>
        !officerQuery ||
        item.fullName.toLowerCase().includes(officerQuery) ||
        item.position.toLowerCase().includes(officerQuery) ||
        item.nia.toLowerCase().includes(officerQuery)
    );

  const displayedUnits = draftUnits
    .map((item, idx) => ({ item, idx }))
    .filter(
      ({ item }) =>
        !unitQuery ||
        item.name.toLowerCase().includes(unitQuery) ||
        item.villageOrSchool.toLowerCase().includes(unitQuery)
    );

  return (
    <div className="space-y-5">
      {/* Header & Action Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-6 shadow-xs flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 text-[11px] font-bold uppercase tracking-wider mb-1.5">
            <ArrowUpDown className="w-3.5 h-3.5" />
            <span>{callerIsSuperAdmin ? 'Panel Tata Letak Super Admin' : 'Pengaturan Tampil Admin PAC'}</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-extrabold text-slate-900 tracking-tight">
            Urutan &amp; Tata Letak Landing Page
          </h1>
          <p className="text-xs sm:text-sm text-slate-500 mt-1">
            Atur urutan menu &amp; bagian beranda, visibilitas blok, judul teks, posisi &amp;
            ukuran kartu slideshow, serta daftar pengurus/ranting.
          </p>
          {lastSavedAt && (
            <p className="text-[11px] text-slate-400 mt-1.5">
              Terakhir disimpan: {formatTimestamp(lastSavedAt)}
              {lastSavedBy ? ` oleh ${lastSavedBy}` : ''}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={loadFromServer}
            disabled={isLoadingRemote || isSaving}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs sm:text-sm font-semibold transition cursor-pointer disabled:opacity-50"
          >
            <RotateCcw className={`w-4 h-4 ${isLoadingRemote ? 'animate-spin' : ''}`} />
            <span>Muat Ulang</span>
          </button>
          <button
            type="button"
            onClick={handleSaveAll}
            disabled={isSaving || isLoadingRemote || !canEdit}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-bold shadow-xs transition cursor-pointer disabled:opacity-60"
          >
            {isSaving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            <span>{isSaving ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
          </button>
        </div>
      </div>

      {/* Status Banner */}
      {statusBanner && (
        <div
          className={`rounded-2xl border p-3.5 flex items-start gap-2.5 text-xs sm:text-sm ${
            statusBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          {statusBanner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 sm:w-5 sm:h-5 shrink-0 mt-0.5 text-emerald-600" />
          ) : (
            <AlertCircle className="w-4 h-4 sm:w-5 sm:h-5 shrink-0 mt-0.5 text-rose-600" />
          )}
          <span className="font-medium leading-relaxed">{statusBanner.message}</span>
        </div>
      )}

      {/* Sub-Tabs */}
      <div className="bg-white rounded-2xl border border-slate-200 p-1.5 flex flex-wrap gap-1.5 shadow-xs">
        {[
          {
            id: 'sections' as SubTab,
            label: 'Menu & Bagian Beranda',
            icon: <LayoutList className="w-4 h-4" />,
            count: sectionOrder.length,
          },
          {
            id: 'layout' as SubTab,
            label: 'Tata Letak & Slideshow',
            icon: <LayoutGrid className="w-4 h-4" />,
            count: VISIBILITY_ITEMS.filter((v) => draftLayout.sectionVisibility[v.key] !== false).length,
          },
          {
            id: 'officers' as SubTab,
            label: 'Pengurus PAC',
            icon: <UserCheck className="w-4 h-4" />,
            count: draftOfficers.length,
          },
          {
            id: 'units' as SubTab,
            label: 'Ranting & Komisariat',
            icon: <Building2 className="w-4 h-4" />,
            count: draftUnits.length,
          },
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveSubTab(tab.id)}
            className={`flex-1 min-w-[150px] inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
              activeSubTab === tab.id
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {tab.icon}
            <span>{tab.label}</span>
            <span
              className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                activeSubTab === tab.id
                  ? 'bg-white/20 text-white'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {isLoadingRemote ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 flex items-center justify-center gap-2.5 text-slate-500 text-sm">
          <Loader2 className="w-5 h-5 animate-spin text-emerald-600" />
          <span>Memuat konfigurasi terbaru dari server...</span>
        </div>
      ) : activeSubTab === 'sections' ? (
        <div className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Urutan &amp; Label Bagian Beranda (Drag &amp; Drop atau Naik/Turun)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Urutan di bawah menentukan susunan bagian halaman beranda sekaligus urutan menu di
                navbar publik.
              </p>
            </div>

            <div className="space-y-2.5">
              {sectionOrder.map((key, idx) => {
                const meta = SECTION_META[key];
                return (
                  <div
                    key={key}
                    draggable
                    onDragStart={() => setDragState({ list: 'sections', index: idx })}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={() => {
                      if (dragState && dragState.list === 'sections') {
                        setSectionOrder((prev) => moveItem(prev, dragState.index, idx));
                      }
                      setDragState(null);
                    }}
                    onDragEnd={() => setDragState(null)}
                    className={`rounded-xl border p-3 sm:p-4 bg-slate-50/70 transition ${
                      dragState?.list === 'sections' && dragState.index === idx
                        ? 'border-emerald-400 ring-2 ring-emerald-200 bg-emerald-50/40'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex flex-col md:flex-row md:items-center gap-3">
                      <div className="flex items-center gap-2.5 shrink-0">
                        <GripVertical className="w-4 h-4 text-slate-400 cursor-grab" />
                        <span className="w-7 h-7 rounded-lg bg-emerald-600 text-white text-xs font-extrabold flex items-center justify-center">
                          {idx + 1}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setSectionOrder((prev) => moveItem(prev, idx, idx - 1))}
                            disabled={idx === 0}
                            className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-emerald-50 hover:text-emerald-700 text-slate-600 disabled:opacity-30 cursor-pointer transition"
                            title="Naikkan"
                            aria-label="Naikkan bagian"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setSectionOrder((prev) => moveItem(prev, idx, idx + 1))}
                            disabled={idx === sectionOrder.length - 1}
                            className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-emerald-50 hover:text-emerald-700 text-slate-600 disabled:opacity-30 cursor-pointer transition"
                            title="Turunkan"
                            aria-label="Turunkan bagian"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 flex-1">
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                            Label Menu Navigasi
                          </label>
                          <input
                            type="text"
                            value={navLabels[key] ?? meta.defaultLabel}
                            onChange={(e) =>
                              setNavLabels((prev) => ({ ...prev, [key]: e.target.value }))
                            }
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm font-medium text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                            Judul Bagian di Beranda
                          </label>
                          <input
                            type="text"
                            value={sectionTitles[meta.titleKey] ?? meta.defaultTitle}
                            onChange={(e) =>
                              setSectionTitles((prev) => ({
                                ...prev,
                                [meta.titleKey]: e.target.value,
                              }))
                            }
                            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm font-medium text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                          />
                        </div>
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-400 mt-2 md:pl-24">{meta.description}</p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Fixed Nav Labels */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
            <h3 className="text-sm font-bold text-slate-900">Label Menu Tetap</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {[
                { key: 'beranda', label: 'Beranda' },
                { key: 'profil', label: 'Profil PAC' },
                { key: 'kontak', label: 'Kontak' },
              ].map((item) => (
                <div key={item.key}>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    {item.label}
                  </label>
                  <input
                    type="text"
                    value={navLabels[item.key] ?? item.label}
                    onChange={(e) =>
                      setNavLabels((prev) => ({ ...prev, [item.key]: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : activeSubTab === 'layout' ? (
        <div className="space-y-4">
          {/* 1. Section Visibility Toggles */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                  <Eye className="w-4 h-4 text-emerald-600" />
                  <span>Visibilitas Bagian Landing Page</span>
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tampilkan atau sembunyikan bagian tertentu di halaman beranda publik &amp; navbar.
                </p>
              </div>
              <button
                type="button"
                onClick={handleResetLayoutDefaults}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer self-start"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Tata Letak Default</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {VISIBILITY_ITEMS.map((item) => {
                const isVisible = draftLayout.sectionVisibility[item.key] !== false;
                return (
                  <label
                    key={item.key}
                    className={`flex items-center justify-between gap-2 p-3 rounded-xl border cursor-pointer transition ${
                      isVisible
                        ? 'bg-emerald-50/50 border-emerald-200 text-slate-900'
                        : 'bg-slate-50 border-slate-200 text-slate-500'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      {isVisible ? (
                        <Eye className="w-4 h-4 text-emerald-600 shrink-0" />
                      ) : (
                        <EyeOff className="w-4 h-4 text-slate-400 shrink-0" />
                      )}
                      <span className="text-xs font-semibold truncate">{item.label}</span>
                    </div>
                    <input
                      type="checkbox"
                      checked={isVisible}
                      onChange={(e) =>
                        setDraftLayout((prev) => ({
                          ...prev,
                          sectionVisibility: {
                            ...prev.sectionVisibility,
                            [item.key]: e.target.checked,
                          },
                        }))
                      }
                      className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                  </label>
                );
              })}
            </div>
          </div>

          {/* 2. Hero Text, Position & Officer Slideshow Config */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                <Sliders className="w-4 h-4 text-emerald-600" />
                <span>Pengaturan Hero &amp; Slideshow Pengurus Harian</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Atur teks override hero, tinggi hero, perataan teks, serta tampilan dan ukuran kartu slideshow
                Ketua &amp; Pengurus Harian di bawah header Profil Organisasi.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Teks Badge Hero (Opsional — kosongkan untuk default slide)
                </label>
                <input
                  type="text"
                  value={draftLayout.heroBadgeOverride}
                  onChange={(e) =>
                    setDraftLayout((prev) => ({ ...prev, heroBadgeOverride: e.target.value }))
                  }
                  placeholder="Contoh: Portal Resmi PAC IPNU IPPNU Dukun"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Judul Slideshow Pengurus di Hero
                </label>
                <input
                  type="text"
                  value={draftLayout.heroOfficerSectionTitle}
                  onChange={(e) =>
                    setDraftLayout((prev) => ({ ...prev, heroOfficerSectionTitle: e.target.value }))
                  }
                  placeholder="Ketua & Pengurus Harian PAC"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Override Judul Utama Hero (Opsional — berlaku di semua slide hero)
                </label>
                <input
                  type="text"
                  value={draftLayout.heroTitleOverride}
                  onChange={(e) =>
                    setDraftLayout((prev) => ({ ...prev, heroTitleOverride: e.target.value }))
                  }
                  placeholder="Kosongkan untuk pakai judul masing-masing slide"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Override Deskripsi Hero (Opsional)
                </label>
                <input
                  type="text"
                  value={draftLayout.heroDescriptionOverride}
                  onChange={(e) =>
                    setDraftLayout((prev) => ({ ...prev, heroDescriptionOverride: e.target.value }))
                  }
                  placeholder="Kosongkan untuk pakai deskripsi masing-masing slide"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-slate-100">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Tinggi Area Hero
                </label>
                <select
                  value={draftLayout.heroHeight}
                  onChange={(e) =>
                    setDraftLayout((prev) => ({
                      ...prev,
                      heroHeight: e.target.value as 'compact' | 'normal' | 'tall',
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900"
                >
                  <option value="compact">Ringkas (Compact)</option>
                  <option value="normal">Standar (Normal)</option>
                  <option value="tall">Tinggi (Tall)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Posisi Teks Hero
                </label>
                <select
                  value={draftLayout.heroTextAlign}
                  onChange={(e) =>
                    setDraftLayout((prev) => ({
                      ...prev,
                      heroTextAlign: e.target.value as 'left' | 'center',
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900"
                >
                  <option value="left">Rata Kiri</option>
                  <option value="center">Tengah (Centered)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Interval Auto-Slide Hero
                </label>
                <select
                  value={String(draftLayout.heroAutoPlayMs)}
                  onChange={(e) =>
                    setDraftLayout((prev) => ({ ...prev, heroAutoPlayMs: Number(e.target.value) }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900"
                >
                  <option value="0">Manual (Nonaktif)</option>
                  <option value="3500">Cepat (3,5 detik)</option>
                  <option value="5200">Normal (5,2 detik)</option>
                  <option value="7500">Santai (7,5 detik)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Posisi Slider Pengurus Hero
                </label>
                <select
                  value={draftLayout.heroOfficerSliderPosition}
                  onChange={(e) =>
                    setDraftLayout((prev) => ({
                      ...prev,
                      heroOfficerSliderPosition: e.target.value as 'bottom' | 'right' | 'hidden',
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900"
                >
                  <option value="bottom">Tampilkan di Bawah Profil Organisasi</option>
                  <option value="right">Tampilkan di Bawah Profil Organisasi</option>
                  <option value="hidden">Sembunyikan Slider Pengurus</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Ukuran Kartu Pengurus Hero
                </label>
                <select
                  value={draftLayout.heroOfficerCardSize}
                  onChange={(e) =>
                    setDraftLayout((prev) => ({
                      ...prev,
                      heroOfficerCardSize: e.target.value as CardSizeOption,
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900"
                >
                  <option value="sm">Kecil (Ringkas)</option>
                  <option value="md">Sedang (Standar)</option>
                  <option value="lg">Besar (Menonjol)</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Kartu Per Slide (Desktop)
                </label>
                <select
                  value={String(draftLayout.heroOfficerPerSlide)}
                  onChange={(e) =>
                    setDraftLayout((prev) => ({
                      ...prev,
                      heroOfficerPerSlide: Number(e.target.value) as 1 | 2 | 3,
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900"
                >
                  <option value="1">1 Kartu Fokus</option>
                  <option value="2">2 Kartu Sejajar</option>
                  <option value="3">3 Kartu Sejajar</option>
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Interval Slider Pengurus Hero
                </label>
                <select
                  value={String(draftLayout.heroOfficerAutoPlayMs)}
                  onChange={(e) =>
                    setDraftLayout((prev) => ({
                      ...prev,
                      heroOfficerAutoPlayMs: Number(e.target.value),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900"
                >
                  <option value="0">Manual (Nonaktif)</option>
                  <option value="3500">Cepat (3,5 detik)</option>
                  <option value="4600">Normal (4,6 detik)</option>
                  <option value="6500">Santai (6,5 detik)</option>
                </select>
              </div>
            </div>
          </div>

          {/* 3. About & Leadership Slideshow Layout */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Posisi Kolom Profil &amp; Ukuran Kartu Slideshow Kepemimpinan
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Atur urutan kiri/kanan pada bagian Profil serta ukuran, proporsi foto potret, dan
                jumlah kartu slideshow Estafet Ketua &amp; Dewan Pelindung/Pembina.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Urutan Kolom Sejarah vs Visi/Misi
                </label>
                <select
                  value={draftLayout.aboutColumnsOrder}
                  onChange={(e) =>
                    setDraftLayout((prev) => ({
                      ...prev,
                      aboutColumnsOrder: e.target.value as 'history_first' | 'vision_first',
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900"
                >
                  <option value="history_first">Sejarah Dulu, lalu Visi &amp; Misi</option>
                  <option value="vision_first">Visi &amp; Misi Dulu, lalu Sejarah</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Urutan Kolom Estafet Ketua vs Pembina
                </label>
                <select
                  value={draftLayout.leadershipColumnsOrder}
                  onChange={(e) =>
                    setDraftLayout((prev) => ({
                      ...prev,
                      leadershipColumnsOrder: e.target.value as 'ketua_first' | 'patron_first',
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900"
                >
                  <option value="ketua_first">Estafet Ketua di Kiri, Pelindung di Kanan</option>
                  <option value="patron_first">Pelindung/Pembina di Kiri, Estafet Ketua di Kanan</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Interval Auto-Slide Ketua &amp; Pembina
                </label>
                <select
                  value={String(draftLayout.leadershipAutoPlayMs)}
                  onChange={(e) =>
                    setDraftLayout((prev) => ({
                      ...prev,
                      leadershipAutoPlayMs: Number(e.target.value),
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-900"
                >
                  <option value="0">Manual (Nonaktif)</option>
                  <option value="4000">Cepat (4 detik)</option>
                  <option value="5500">Normal (5,5 detik)</option>
                  <option value="7500">Santai (7,5 detik)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-100">
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5">
                <div className="text-xs font-bold text-slate-800">Kartu Slideshow Estafet Ketua</div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-1">Ukuran</label>
                    <select
                      value={draftLayout.ketuaCardSize}
                      onChange={(e) =>
                        setDraftLayout((prev) => ({
                          ...prev,
                          ketuaCardSize: e.target.value as CardSizeOption,
                        }))
                      }
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                    >
                      <option value="sm">Kecil</option>
                      <option value="md">Sedang</option>
                      <option value="lg">Besar</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-1">Rasio Foto</label>
                    <select
                      value={draftLayout.ketuaCardAspect}
                      onChange={(e) =>
                        setDraftLayout((prev) => ({
                          ...prev,
                          ketuaCardAspect: e.target.value as CardAspectOption,
                        }))
                      }
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                    >
                      <option value="3/4">Potret 3:4</option>
                      <option value="1/1">Kotak 1:1</option>
                      <option value="4/3">Lanskap 4:3</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-1">Per Slide</label>
                    <select
                      value={String(draftLayout.ketuaPerSlide)}
                      onChange={(e) =>
                        setDraftLayout((prev) => ({
                          ...prev,
                          ketuaPerSlide: Number(e.target.value) as 1 | 2,
                        }))
                      }
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                    >
                      <option value="1">1 Kartu</option>
                      <option value="2">2 Kartu</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200/80 space-y-2.5">
                <div className="text-xs font-bold text-slate-800">Kartu Slideshow Dewan Pelindung &amp; Pembina</div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-1">Ukuran</label>
                    <select
                      value={draftLayout.patronCardSize}
                      onChange={(e) =>
                        setDraftLayout((prev) => ({
                          ...prev,
                          patronCardSize: e.target.value as CardSizeOption,
                        }))
                      }
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                    >
                      <option value="sm">Kecil</option>
                      <option value="md">Sedang</option>
                      <option value="lg">Besar</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-1">Rasio Foto</label>
                    <select
                      value={draftLayout.patronCardAspect}
                      onChange={(e) =>
                        setDraftLayout((prev) => ({
                          ...prev,
                          patronCardAspect: e.target.value as CardAspectOption,
                        }))
                      }
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                    >
                      <option value="3/4">Potret 3:4</option>
                      <option value="1/1">Kotak 1:1</option>
                      <option value="4/3">Lanskap 4:3</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-[10px] font-semibold text-slate-500 mb-1">Per Slide</label>
                    <select
                      value={String(draftLayout.patronPerSlide)}
                      onChange={(e) =>
                        setDraftLayout((prev) => ({
                          ...prev,
                          patronPerSlide: Number(e.target.value) as 1 | 2,
                        }))
                      }
                      className="w-full px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                    >
                      <option value="1">1 Kartu</option>
                      <option value="2">2 Kartu</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>

            {/* Slideshow Ranting & PK (2 Baris) */}
            <div className="p-3.5 rounded-xl bg-emerald-50/60 border border-emerald-200/80 space-y-2.5">
              <div>
                <div className="text-xs font-bold text-emerald-900">
                  Slideshow Ranting &amp; PK (Maksimal 2 Baris Rapi)
                </div>
                <p className="text-[11px] text-emerald-800/80 mt-0.5">
                  Direktori Pimpinan Ranting Desa &amp; Pimpinan Komisariat selalu tampil maksimal 2 baris
                  dalam bentuk slideshow horizontal agar tidak menumpuk.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="block text-[10px] font-semibold text-emerald-900 mb-1">
                    Kartu Per Baris (Desktop)
                  </label>
                  <select
                    value={String(draftLayout.rantingPerRow)}
                    onChange={(e) =>
                      setDraftLayout((prev) => ({
                        ...prev,
                        rantingPerRow: Number(e.target.value) as 2 | 3 | 4,
                      }))
                    }
                    className="w-full px-2.5 py-2 rounded-lg border border-emerald-200 bg-white text-xs font-medium text-slate-900"
                  >
                    <option value="2">2 Kartu × 2 Baris (4/slide)</option>
                    <option value="3">3 Kartu × 2 Baris (6/slide)</option>
                    <option value="4">4 Kartu × 2 Baris (8/slide)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] font-semibold text-emerald-900 mb-1">
                    Interval Auto-Slide Ranting &amp; PK
                  </label>
                  <select
                    value={String(draftLayout.rantingAutoPlayMs)}
                    onChange={(e) =>
                      setDraftLayout((prev) => ({
                        ...prev,
                        rantingAutoPlayMs: Number(e.target.value),
                      }))
                    }
                    className="w-full px-2.5 py-2 rounded-lg border border-emerald-200 bg-white text-xs font-medium text-slate-900"
                  >
                    <option value="0">Manual (Nonaktif)</option>
                    <option value="4000">Cepat (4 detik)</option>
                    <option value="5500">Normal (5,5 detik)</option>
                    <option value="7500">Santai (7,5 detik)</option>
                  </select>
                </div>
                <div className="flex items-end">
                  <label className="w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-emerald-200 bg-white text-xs font-semibold text-slate-800 cursor-pointer">
                    <span>Tampilkan Panah Geser</span>
                    <input
                      type="checkbox"
                      checked={draftLayout.rantingShowArrows !== false}
                      onChange={(e) =>
                        setDraftLayout((prev) => ({
                          ...prev,
                          rantingShowArrows: e.target.checked,
                        }))
                      }
                      className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                    />
                  </label>
                </div>
              </div>
            </div>
          </div>

          {/* 4. All 18 Section Titles & Subtitles */}
          <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-3">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                <Type className="w-4 h-4 text-emerald-600" />
                <span>Judul &amp; Subjudul Lengkap Setiap Bagian</span>
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Ubah teks judul dan keterangan pengantar di seluruh bagian landing page. Kosongkan jika
                ingin memakai teks bawaan.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {SECTION_TITLE_FIELDS.map((field) => (
                <div key={field.key}>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    {field.label}
                  </label>
                  <input
                    type="text"
                    value={sectionTitles[field.key] ?? ''}
                    onChange={(e) =>
                      setSectionTitles((prev) => ({ ...prev, [field.key]: e.target.value }))
                    }
                    placeholder={field.placeholder}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : activeSubTab === 'officers' ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Urutan &amp; Nama Pengurus PAC
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Hanya pengurus tingkat PAC. Perubahan langsung menyinkronkan slider galeri foto
                dan direktori publik.
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={officerSearch}
                onChange={(e) => setOfficerSearch(e.target.value)}
                placeholder="Cari nama, jabatan, NIA..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm bg-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          {isOfficerFiltering && (
            <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              Hapus kata kunci pencarian untuk mengubah urutan naik/turun atau drag-and-drop.
            </p>
          )}

          <div className="space-y-2.5">
            {displayedOfficers.map(({ item: off, idx }) => (
              <div
                key={off.id}
                draggable={!isOfficerFiltering}
                onDragStart={() => setDragState({ list: 'officers', index: idx })}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (!isOfficerFiltering && dragState && dragState.list === 'officers') {
                    setDraftOfficers((prev) => moveItem(prev, dragState.index, idx));
                  }
                  setDragState(null);
                }}
                onDragEnd={() => setDragState(null)}
                className={`rounded-xl border p-3 bg-slate-50/70 transition ${
                  dragState?.list === 'officers' && dragState.index === idx
                    ? 'border-emerald-400 ring-2 ring-emerald-200 bg-emerald-50/40'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center gap-3">
                  <div className="flex items-center gap-2 shrink-0">
                    <GripVertical
                      className={`w-4 h-4 ${
                        isOfficerFiltering ? 'text-slate-200' : 'text-slate-400 cursor-grab'
                      }`}
                    />
                    <span className="w-7 h-7 rounded-lg bg-slate-800 text-white text-xs font-bold flex items-center justify-center">
                      {idx + 1}
                    </span>
                    <img
                      src={off.photoUrl}
                      alt={off.fullName}
                      referrerPolicy="no-referrer"
                      onError={(e) =>
                        handleImageError(e, getOfficerFallbackAvatar(off.organization))
                      }
                      className="w-9 h-9 rounded-full object-cover border border-slate-200 bg-white"
                    />
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setDraftOfficers((prev) => moveItem(prev, idx, idx - 1))}
                        disabled={isOfficerFiltering || idx === 0}
                        className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-emerald-50 hover:text-emerald-700 text-slate-600 disabled:opacity-30 cursor-pointer transition"
                        title="Naikkan"
                        aria-label="Naikkan pengurus"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDraftOfficers((prev) => moveItem(prev, idx, idx + 1))}
                        disabled={isOfficerFiltering || idx === draftOfficers.length - 1}
                        className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-emerald-50 hover:text-emerald-700 text-slate-600 disabled:opacity-30 cursor-pointer transition"
                        title="Turunkan"
                        aria-label="Turunkan pengurus"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                        off.organization === 'IPPNU'
                          ? 'bg-teal-100 text-teal-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {off.organization}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 flex-1">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                        Nama Lengkap
                      </label>
                      <input
                        type="text"
                        value={off.fullName}
                        onChange={(e) =>
                          setDraftOfficers((prev) =>
                            prev.map((row) =>
                              row.id === off.id ? { ...row, fullName: e.target.value } : row
                            )
                          )
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                        Jabatan
                      </label>
                      <input
                        type="text"
                        value={off.position}
                        onChange={(e) =>
                          setDraftOfficers((prev) =>
                            prev.map((row) =>
                              row.id === off.id ? { ...row, position: e.target.value } : row
                            )
                          )
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                        NIA
                      </label>
                      <input
                        type="text"
                        value={off.nia}
                        onChange={(e) =>
                          setDraftOfficers((prev) =>
                            prev.map((row) =>
                              row.id === off.id ? { ...row, nia: e.target.value } : row
                            )
                          )
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm font-mono text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                  </div>
                </div>
              </div>
            ))}
            {displayedOfficers.length === 0 && (
              <div className="text-center py-8 text-xs sm:text-sm text-slate-400">
                Tidak ada pengurus PAC yang cocok dengan pencarian.
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm sm:text-base font-bold text-slate-900">
                Urutan &amp; Nama Ranting / Komisariat
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Perubahan nama unit ikut disinkronkan ke relasi anggota, pengurus, SP, dan kegiatan
                tanpa membuka akses lintas ranting bagi operator.
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
              <input
                type="text"
                value={unitSearch}
                onChange={(e) => setUnitSearch(e.target.value)}
                placeholder="Cari ranting atau desa/sekolah..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-300 text-xs sm:text-sm bg-white focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          {isUnitFiltering && (
            <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
              Hapus kata kunci pencarian untuk mengubah urutan naik/turun atau drag-and-drop.
            </p>
          )}

          <div className="space-y-2.5">
            {displayedUnits.map(({ item: unit, idx }) => (
              <div
                key={unit.id}
                draggable={!isUnitFiltering}
                onDragStart={() => setDragState({ list: 'units', index: idx })}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (!isUnitFiltering && dragState && dragState.list === 'units') {
                    setDraftUnits((prev) => moveItem(prev, dragState.index, idx));
                  }
                  setDragState(null);
                }}
                onDragEnd={() => setDragState(null)}
                className={`rounded-xl border p-3 bg-slate-50/70 transition ${
                  dragState?.list === 'units' && dragState.index === idx
                    ? 'border-emerald-400 ring-2 ring-emerald-200 bg-emerald-50/40'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center gap-3">
                  <div className="flex items-center gap-2 shrink-0">
                    <GripVertical
                      className={`w-4 h-4 ${
                        isUnitFiltering ? 'text-slate-200' : 'text-slate-400 cursor-grab'
                      }`}
                    />
                    <span className="w-7 h-7 rounded-lg bg-slate-800 text-white text-xs font-bold flex items-center justify-center">
                      {idx + 1}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setDraftUnits((prev) => moveItem(prev, idx, idx - 1))}
                        disabled={isUnitFiltering || idx === 0}
                        className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-emerald-50 hover:text-emerald-700 text-slate-600 disabled:opacity-30 cursor-pointer transition"
                        title="Naikkan"
                        aria-label="Naikkan unit"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDraftUnits((prev) => moveItem(prev, idx, idx + 1))}
                        disabled={isUnitFiltering || idx === draftUnits.length - 1}
                        className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-emerald-50 hover:text-emerald-700 text-slate-600 disabled:opacity-30 cursor-pointer transition"
                        title="Turunkan"
                        aria-label="Turunkan unit"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                        unit.type === 'KOMISARIAT'
                          ? 'bg-teal-100 text-teal-800'
                          : 'bg-emerald-100 text-emerald-800'
                      }`}
                    >
                      {unit.type === 'KOMISARIAT' ? 'PK' : 'PR'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 flex-1">
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                        Nama Unit
                      </label>
                      <input
                        type="text"
                        value={unit.name}
                        onChange={(e) =>
                          setDraftUnits((prev) =>
                            prev.map((row) =>
                              row.id === unit.id ? { ...row, name: e.target.value } : row
                            )
                          )
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                        Desa / Sekolah
                      </label>
                      <input
                        type="text"
                        value={unit.villageOrSchool}
                        onChange={(e) =>
                          setDraftUnits((prev) =>
                            prev.map((row) =>
                              row.id === unit.id
                                ? { ...row, villageOrSchool: e.target.value }
                                : row
                            )
                          )
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-semibold text-slate-500 mb-0.5">
                        Status
                      </label>
                      <select
                        value={unit.activeStatus}
                        onChange={(e) =>
                          setDraftUnits((prev) =>
                            prev.map((row) =>
                              row.id === unit.id
                                ? { ...row, activeStatus: e.target.value as ActiveStatus }
                                : row
                            )
                          )
                        }
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                      >
                        <option value="AKTIF">AKTIF</option>
                        <option value="PERLU_PERHATIAN">PERLU PERHATIAN</option>
                        <option value="TIDAK_AKTIF">TIDAK AKTIF</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>
            ))}
            {displayedUnits.length === 0 && (
              <div className="text-center py-8 text-xs sm:text-sm text-slate-400">
                Tidak ada ranting atau komisariat yang cocok dengan pencarian.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
