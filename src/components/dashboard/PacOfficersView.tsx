import React, { useState, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { Modal } from '../common/Modal';
import { ConfirmModal } from '../common/ConfirmModal';
import { DocumentPreviewModal } from '../common/DocumentPreviewModal';
import { Officer, OrganizationType, SpDocument } from '../../types';
import {
  getOfficerFallbackAvatar,
  getRecordUnitKey,
  getUserScopeId,
  handleImageError,
  isAdminRole,
  isBranchRole,
  isSafeFileUrl,
  LOCAL_FALLBACK_IMAGES,
  normalizeDriveImageUrl,
  resolveImageUrl,
  resolveOfficerPhotoUrl,
  resolveOfficerPhotoWithLeaderFallback,
  slugifyIdentifier,
} from '../../utils/rbac';
import {
  formatFileSize,
  uploadMediaFile,
} from '../../lib/mediaUpload';
import { normalizeSocialUrl } from '../../utils/scoring';
import {
  Users,
  UserPlus,
  Search,
  Filter,
  Edit,
  Trash2,
  Download,
  Mail,
  Phone,
  CheckCircle2,
  Award,
  User,
  Upload,
  Camera,
  Image as ImageIcon,
  MessageCircle,
  X,
  FileText,
  ExternalLink,
  Loader2,
  ShieldCheck,
  Eye,
  Instagram,
  Facebook,
  Youtube,
  Share2,
} from 'lucide-react';
import { exportOfficersToPdf } from '../../utils/pdfExport';

const EDUCATION_LEVEL_OPTIONS = [
  'SD/MI',
  'SMP/MTs',
  'SMA/SMK/MA',
  'D1-D3',
  'D4/S1',
  'S2',
  'S3',
];

const KADERISASI_LEVEL_OPTIONS = [
  'Belum Mengikuti',
  'MAKESTA',
  'LAKMUD',
  'LAKUT',
  'LATIN',
  'LATPEL',
  'Lainnya',
];

export const PacOfficersView: React.FC = () => {
  const {
    officers,
    units,
    spDocuments,
    currentUser,
    addOfficer,
    updateOfficer,
    deleteOfficer,
    addSpDocument,
    verifySpDocument,
    deleteSpDocument,
    showToast,
    settings,
    activities,
    fetchWithAuth,
  } = useApp();
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [isUploadingKaderisasiCert, setIsUploadingKaderisasiCert] = useState(false);
  const [isUploadingCv, setIsUploadingCv] = useState(false);
  const [previewCvDoc, setPreviewCvDoc] = useState<SpDocument | null>(null);

  const isAdmin = isAdminRole(currentUser);
  const isBranchUser = isBranchRole(currentUser);
  const targetUnitId = getUserScopeId(currentUser);
  const targetUnitName = currentUser?.targetUnitName || '';

  const [searchQuery, setSearchQuery] = useState('');
  const [orgFilter, setOrgFilter] = useState<'ALL' | OrganizationType>('ALL');
  const [scopeFilter, setScopeFilter] = useState<string>(
    isBranchUser ? targetUnitId : 'PAC'
  );
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedOfficer, setSelectedOfficer] = useState<Officer | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [isGalleryPickerOpen, setIsGalleryPickerOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const kaderisasiCertInputRef = useRef<HTMLInputElement>(null);
  const cvInputRef = useRef<HTMLInputElement>(null);

  // SP khusus PAC (dipindahkan dari Database Ranting & PK ke dalam Edit Pengurus PAC)
  const pacSpDocs = spDocuments.filter(
    (d) => d.scopeLevel === 'PAC' || d.unitId === 'pac-dukun'
  );
  const latestPacSpIpnu = pacSpDocs.find((d) => d.organization === 'IPNU') || null;
  const latestPacSpIppnu = pacSpDocs.find((d) => d.organization === 'IPPNU') || null;
  const [isPacSpModalOpen, setIsPacSpModalOpen] = useState(false);
  const [isUploadingPacSp, setIsUploadingPacSp] = useState(false);
  const [pacSpPendingFile, setPacSpPendingFile] = useState<File | null>(null);
  const [pacSpUploadError, setPacSpUploadError] = useState<string | null>(null);
  const [previewPacSp, setPreviewPacSp] = useState<SpDocument | null>(null);
  const [deletePacSpId, setDeletePacSpId] = useState<string | null>(null);
  const [pacSpForm, setPacSpForm] = useState({
    organization: 'IPNU' as OrganizationType,
    spNumber: '',
    validFrom: new Date().toISOString().split('T')[0],
    validUntil: '2028-12-31',
    legalizationDate: new Date().toISOString().split('T')[0],
    leaderName: '',
    secretaryName: '',
    fileName: '',
    fileUrl: '',
    fileId: '',
    viewUrl: '',
    downloadUrl: '',
    mimeType: '',
    fileSize: '',
  });

  // Form state
  const [formData, setFormData] = useState({
    fullName: '',
    nia: '',
    gender: 'L' as 'L' | 'P',
    position: '',
    department: 'Badan Pengurus Harian',
    organization: 'IPNU' as OrganizationType,
    unitId: isBranchUser && targetUnitId ? targetUnitId : '',
    unitName: isBranchUser && targetUnitName ? targetUnitName : '',
    phone: '',
    email: '',
    photoUrl: '',
    photoFileId: '',
    photoViewUrl: '',
    period: settings.period || '2026 - 2028',
    status: 'Aktif' as 'Aktif' | 'Demisioner' | 'Nonaktif',
    bio: '',
    educationLevel: '',
    kaderisasiLevel: '',
    kaderisasiYear: '',
    originUnitId: '',
    originUnitName: '',
    kaderisasiCertUrl: '',
    kaderisasiCertFileId: '',
    kaderisasiCertName: '',
    birthPlace: '',
    birthDate: '',
    cvUrl: '',
    cvFileId: '',
    cvName: '',
    cvMimeType: '',
    socialLinks: {
      instagram: '',
      facebook: '',
      youtube: '',
      tiktok: '',
    },
    orderIndex: 1,
  });

  const buildNextNia2026 = (existingList: Officer[]): string => {
    const existing = new Set(
      existingList.map((o) => String(o.nia || '').trim()).filter(Boolean)
    );
    let seq = 1;
    for (const o of existingList) {
      const m = String(o.nia || '').match(/^35\.25\.04\.2026\.(\d+)$/);
      if (m) {
        const parsed = Number.parseInt(m[1], 10);
        if (Number.isFinite(parsed) && parsed >= seq) {
          seq = parsed + 1;
        }
      }
    }
    let candidate = `35.25.04.2026.${String(seq).padStart(2, '0')}`;
    while (existing.has(candidate)) {
      seq += 1;
      candidate = `35.25.04.2026.${String(seq).padStart(2, '0')}`;
    }
    return candidate;
  };

  const scopedOfficers = officers.filter((o) => {
    const recUnitKey = getRecordUnitKey(o);
    if (isBranchUser) {
      return !!targetUnitId && slugifyIdentifier(recUnitKey) === slugifyIdentifier(targetUnitId);
    }
    if (scopeFilter === 'PAC') return !recUnitKey;
    if (scopeFilter === 'ALL_UNITS') return true;
    return slugifyIdentifier(recUnitKey) === slugifyIdentifier(scopeFilter);
  });

  const filteredOfficers = scopedOfficers
    .filter((o) => {
      const matchesSearch =
        o.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (o.nia ? o.nia.toLowerCase().includes(searchQuery.toLowerCase()) : false) ||
        o.position.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (o.department ? o.department.toLowerCase().includes(searchQuery.toLowerCase()) : false);

      const matchesOrg = orgFilter === 'ALL' || o.organization === orgFilter;
      return matchesSearch && matchesOrg;
    })
    .map((o, idx) => ({ o, idx }))
    .sort((a, b) => {
      const oa = a.o.displayOrder ?? a.o.orderIndex ?? 9999;
      const ob = b.o.displayOrder ?? b.o.orderIndex ?? 9999;
      return oa !== ob ? oa - ob : a.idx - b.idx;
    })
    .map((entry) => entry.o);

  const handleOpenAdd = () => {
    setSelectedOfficer(null);
    const defaultUnitId =
      isBranchUser && targetUnitId
        ? targetUnitId
        : scopeFilter !== 'PAC' && scopeFilter !== 'ALL_UNITS'
        ? scopeFilter
        : '';
    const defaultUnitObj = units.find((u) => u.id === defaultUnitId);

    setFormData({
      fullName: '',
      nia: buildNextNia2026(officers),
      gender: 'L',
      position: 'Ketua',
      department: 'Badan Pengurus Harian',
      organization: 'IPNU',
      unitId: defaultUnitId,
      unitName: defaultUnitObj ? defaultUnitObj.name : '',
      phone: '081234567890',
      email: '',
      photoUrl: '',
      photoFileId: '',
      photoViewUrl: '',
      period: settings.period || '2026 - 2028',
      status: 'Aktif',
      bio: '',
      educationLevel: '',
      kaderisasiLevel: '',
      kaderisasiYear: '',
      originUnitId: '',
      originUnitName: '',
      kaderisasiCertUrl: '',
      kaderisasiCertFileId: '',
      kaderisasiCertName: '',
      birthPlace: '',
      birthDate: '',
      cvUrl: '',
      cvFileId: '',
      cvName: '',
      cvMimeType: '',
      socialLinks: {
        instagram: '',
        facebook: '',
        youtube: '',
        tiktok: '',
      },
      orderIndex: scopedOfficers.length + 1,
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (officer: Officer) => {
    if (isBranchUser && officer.unitId !== targetUnitId) {
      showToast('Akses ditolak: Anda hanya dapat mengedit pengurus unit sendiri', 'error');
      return;
    }
    setSelectedOfficer(officer);
    setFormData({
      fullName: officer.fullName,
      nia: officer.nia || '',
      gender: officer.gender || 'L',
      position: officer.position,
      department: officer.department || 'Badan Pengurus Harian',
      organization: (officer.organization === 'IPPNU' ? 'IPPNU' : 'IPNU') as any,
      unitId: officer.unitId || '',
      unitName: officer.unitName || '',
      phone: officer.phone || '',
      email: officer.email || '',
      photoUrl: resolveOfficerPhotoUrl(officer, ''),
      photoFileId: officer.photoFileId || '',
      photoViewUrl: officer.photoViewUrl || '',
      period: officer.period || settings.period || '2026 - 2028',
      status: (officer.status as any) || 'Aktif',
      bio: officer.bio || officer.description || '',
      educationLevel: officer.educationLevel || '',
      kaderisasiLevel: officer.kaderisasiLevel || '',
      kaderisasiYear: officer.kaderisasiYear || '',
      originUnitId: officer.originUnitId || '',
      originUnitName: officer.originUnitName || '',
      kaderisasiCertUrl: officer.kaderisasiCertUrl || '',
      kaderisasiCertFileId: officer.kaderisasiCertFileId || '',
      kaderisasiCertName: officer.kaderisasiCertName || '',
      birthPlace: officer.birthPlace || '',
      birthDate: officer.birthDate || '',
      cvUrl: officer.cvUrl || '',
      cvFileId: officer.cvFileId || '',
      cvName: officer.cvName || '',
      cvMimeType: officer.cvMimeType || '',
      socialLinks: {
        instagram: officer.socialLinks?.instagram || '',
        facebook: officer.socialLinks?.facebook || '',
        youtube: officer.socialLinks?.youtube || '',
        tiktok: officer.socialLinks?.tiktok || '',
      },
      orderIndex: officer.orderIndex ?? officer.displayOrder ?? 1,
    });
    setIsModalOpen(true);
  };

  const handleKaderisasiCertUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setIsUploadingKaderisasiCert(true);
      showToast('Mengunggah lampiran sertifikat kaderisasi ke Google Drive...', 'info');
      const uploaded = await uploadMediaFile({
        file,
        folder: isBranchUser ? 'gallery' : 'sp-docs',
        entityId: `kaderisasi-cert-${selectedOfficer?.id || formData.nia || Date.now()}`,
        fetchWithAuth,
      });
      setFormData((prev) => ({
        ...prev,
        kaderisasiCertUrl: uploaded.viewUrl || uploaded.url,
        kaderisasiCertFileId: uploaded.fileId,
        kaderisasiCertName: uploaded.name || file.name,
      }));
      showToast('Sertifikat kaderisasi berhasil diunggah', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Gagal mengunggah sertifikat kaderisasi', 'error');
    } finally {
      setIsUploadingKaderisasiCert(false);
    }
  };

  const handleCvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setIsUploadingCv(true);
      showToast('Mengunggah berkas CV pengurus ke Google Drive...', 'info');
      const uploaded = await uploadMediaFile({
        file,
        folder: 'sp-docs',
        entityId: `cv-${selectedOfficer?.id || formData.nia || Date.now()}`,
        fetchWithAuth,
      });
      setFormData((prev) => ({
        ...prev,
        cvUrl: uploaded.viewUrl || uploaded.url,
        cvFileId: uploaded.fileId,
        cvName: uploaded.name || file.name,
        cvMimeType: uploaded.mimeType || file.type || '',
      }));
      showToast('Berkas CV berhasil diunggah', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Gagal mengunggah berkas CV', 'error');
    } finally {
      setIsUploadingCv(false);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setIsUploadingPhoto(true);
      showToast('Mengompres ke WebP & mengunggah foto pengurus ke Google Drive...', 'info');
      const uploaded = await uploadMediaFile({
        file,
        folder: isBranchUser ? 'gallery' : 'avatars',
        entityId: selectedOfficer?.id || formData.nia || formData.fullName || 'officer',
        fetchWithAuth,
        maxWidth: 1280,
        quality: 0.82,
      });
      setFormData((prev) => ({
        ...prev,
        photoUrl: uploaded.url || uploaded.viewUrl,
        photoFileId: uploaded.fileId,
        photoViewUrl: uploaded.viewUrl,
      }));
      showToast('Pas foto pengurus berhasil diunggah ke Google Drive (WebP)', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Gagal mengunggah foto pengurus ke Google Drive', 'error');
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  // Collect photos from settings gallery and activities
  const availableGalleryPhotos: { url: string; title: string; category?: string }[] = [];
  if (settings.activityGallery) {
    settings.activityGallery.forEach((item) => {
      if (item.imageUrl && !availableGalleryPhotos.some((p) => p.url === item.imageUrl)) {
        availableGalleryPhotos.push({
          url: item.imageUrl,
          title: item.title,
          category: item.category || 'Galeri Kegiatan',
        });
      }
    });
  }
  activities.forEach((act) => {
    if (act.coverImage && !availableGalleryPhotos.some((p) => p.url === act.coverImage)) {
      availableGalleryPhotos.push({
        url: act.coverImage,
        title: act.title,
        category: act.category,
      });
    }
    if (act.photos) {
      act.photos.forEach((photo) => {
        if (!availableGalleryPhotos.some((p) => p.url === photo)) {
          availableGalleryPhotos.push({
            url: photo,
            title: act.title,
            category: 'Dokumentasi',
          });
        }
      });
    }
  });

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const assignedUnitId = isBranchUser && targetUnitId ? targetUnitId : formData.unitId;
    const assignedUnitObj = units.find((u) => u.id === assignedUnitId);
    const payload = {
      ...formData,
      unitId: assignedUnitId || undefined,
      unitName: assignedUnitObj ? assignedUnitObj.name : undefined,
      originUnitId: formData.originUnitId || undefined,
      originUnitName: formData.originUnitName.trim() || undefined,
      kaderisasiCertUrl: formData.kaderisasiCertUrl.trim() || undefined,
      kaderisasiCertFileId: formData.kaderisasiCertFileId || undefined,
      kaderisasiCertName: formData.kaderisasiCertName || undefined,
      birthPlace: formData.birthPlace.trim() || undefined,
      birthDate: formData.birthDate.trim() || undefined,
      cvUrl: formData.cvUrl.trim() || undefined,
      cvFileId: formData.cvFileId || undefined,
      cvName: formData.cvName || undefined,
      cvMimeType: formData.cvMimeType || undefined,
      socialLinks: {
        instagram: normalizeSocialUrl('instagram', formData.socialLinks.instagram),
        facebook: normalizeSocialUrl('facebook', formData.socialLinks.facebook),
        youtube: normalizeSocialUrl('youtube', formData.socialLinks.youtube),
        tiktok: normalizeSocialUrl('tiktok', formData.socialLinks.tiktok),
      },
      photoUrl: normalizeDriveImageUrl(formData.photoUrl) || formData.photoUrl.trim(),
      avatar: normalizeDriveImageUrl(formData.photoUrl) || formData.photoUrl.trim(),
      photoFileId: formData.photoFileId || '',
      photoViewUrl: formData.photoViewUrl || '',
      clearPhoto:
        !formData.photoUrl.trim() &&
        !formData.photoFileId &&
        Boolean(selectedOfficer?.photoUrl || selectedOfficer?.avatar || selectedOfficer?.photoFileId)
          ? true
          : undefined,
      description: formData.bio,
      displayOrder: formData.orderIndex,
    };
    if (selectedOfficer) {
      updateOfficer(selectedOfficer.id, payload as any);
    } else {
      addOfficer(payload as any);
    }
    setIsModalOpen(false);
  };

  const handleExportCsv = () => {
    const headers = [
      'No',
      'Nama Lengkap',
      'NIA',
      'Gender',
      'Jabatan',
      'Departemen',
      'Organisasi',
      'Asal Ranting',
      'Tempat Lahir',
      'Tanggal Lahir',
      'Jenjang Pendidikan',
      'Jenjang Kaderisasi',
      'Tahun Kaderisasi',
      'No HP',
      'Periode',
      'Status',
    ];
    const rows = filteredOfficers.map((o, idx) => [
      idx + 1,
      `"${o.fullName}"`,
      `"${o.nia}"`,
      o.gender === 'L' ? 'Laki-laki' : 'Perempuan',
      `"${o.position}"`,
      `"${o.department}"`,
      o.organization,
      `"${o.originUnitName || ''}"`,
      `"${o.birthPlace || ''}"`,
      `"${o.birthDate || ''}"`,
      `"${o.educationLevel || ''}"`,
      `"${o.kaderisasiLevel || ''}"`,
      `"${o.kaderisasiYear || ''}"`,
      `"${o.phone}"`,
      `"${o.period}"`,
      o.status,
    ]);

    const csvContent =
      'data:text/csv;charset=utf-8,' +
      [headers.join(','), ...rows.map((e) => e.join(','))].join('\n');

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Pengurus_IPNU_IPPNU_DUKUN_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('File CSV berhasil diunduh', 'success');
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">
            {isBranchUser
              ? `Database Pengurus ${targetUnitName || 'Ranting/PK'}`
              : 'Database Pengurus PAC & Pangkalan IPNU IPPNU Dukun'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {isBranchUser
              ? `Daftar susunan pengurus aktif ${targetUnitName} — tersinkronisasi otomatis ke Direktori & Profil`
              : `Daftar jajaran Pimpinan Harian, Departemen, dan Lembaga (${settings.period || '2024 - 2026'}) — tersinkronisasi realtime ke seluruh halaman`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isExportingPdf || filteredOfficers.length === 0}
            onClick={async () => {
              try {
                setIsExportingPdf(true);
                showToast('Menyiapkan dokumen PDF beserta pas foto pengurus...', 'info');
                const scopeLabel = isBranchUser
                  ? `Pengurus ${targetUnitName}`
                  : scopeFilter === 'PAC'
                  ? 'Pengurus PAC IPNU & IPPNU Kecamatan Dukun'
                  : scopeFilter === 'ALL_UNITS'
                  ? 'Seluruh Pengurus PAC, Ranting & Komisariat se-Kecamatan Dukun'
                  : `Pengurus ${units.find((u) => u.id === scopeFilter)?.name || ''}`;
                await exportOfficersToPdf(filteredOfficers, settings, scopeLabel);
                showToast('PDF Data Real & Foto Pengurus berhasil diunduh', 'success');
              } catch {
                showToast('Gagal mengekspor PDF', 'error');
              } finally {
                setIsExportingPdf(false);
              }
            }}
            className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>{isExportingPdf ? 'Memproses PDF...' : 'Export PDF (Data & Foto)'}</span>
          </button>
          <button
            onClick={handleExportCsv}
            className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            <span>Export CSV</span>
          </button>
          <button
            onClick={handleOpenAdd}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition cursor-pointer"
          >
            <UserPlus className="w-4 h-4" />
            <span>Tambah Pengurus</span>
          </button>
        </div>
      </div>

      {/* Toolbar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col md:flex-row gap-3 items-center justify-between">
        <div className="relative w-full md:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama, NIA, atau jabatan..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-emerald-500 bg-white"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
          {!isBranchUser && (
            <select
              value={scopeFilter}
              onChange={(e) => setScopeFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-emerald-300 text-xs font-bold bg-emerald-50/60 text-emerald-900 focus:outline-hidden"
            >
              <option value="PAC">Tingkat PAC Kecamatan ({officers.filter((o) => !getRecordUnitKey(o)).length})</option>
              <option value="ALL_UNITS">Semua Pengurus PAC + Ranting/PK ({officers.length})</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name} ({officers.filter((o) => slugifyIdentifier(getRecordUnitKey(o)) === slugifyIdentifier(u.id)).length})
                </option>
              ))}
            </select>
          )}

          <select
            value={orgFilter}
            onChange={(e) => setOrgFilter(e.target.value as any)}
            className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium bg-white text-slate-700 focus:outline-hidden"
          >
            <option value="ALL">Semua Organisasi ({scopedOfficers.length})</option>
            <option value="IPNU">IPNU</option>
            <option value="IPPNU">IPPNU</option>
          </select>

          <span className="text-xs font-semibold text-slate-500 ml-auto">
            Total: <strong>{filteredOfficers.length}</strong> Pengurus
          </span>
        </div>
      </div>

      {/* Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold uppercase tracking-wider text-[11px]">
                <th className="py-3 px-4 w-12 text-center">No</th>
                <th className="py-3 px-4">Nama Lengkap & NIA</th>
                <th className="py-3 px-4">Jabatan</th>
                <th className="py-3 px-4">Unit / Departemen</th>
                <th className="py-3 px-4">Organisasi</th>
                <th className="py-3 px-4">Kontak WhatsApp</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredOfficers.map((officer, idx) => {
                const isIpnu = officer.organization === 'IPNU';
                const officerFallback = getOfficerFallbackAvatar(officer.organization);
                const photoSrc = resolveOfficerPhotoWithLeaderFallback(
                  officer,
                  settings.historicalLeaders,
                  officerFallback
                );
                return (
                  <tr key={officer.id} className="hover:bg-slate-50/80 transition">
                    <td className="py-3 px-4 text-center text-slate-400 font-mono">{idx + 1}</td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900 flex items-center gap-2.5">
                        <img
                          key={photoSrc}
                          src={photoSrc}
                          alt={officer.fullName}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          onError={(e) =>
                            handleImageError(e, officerFallback, {
                              id: officer.id,
                              label: officer.fullName,
                              rawUrl: officer.photoUrl || officer.avatar || officer.photoFileId || '',
                            })
                          }
                          className="w-8 h-8 rounded-full object-cover border border-emerald-200 shrink-0"
                        />
                        <div>
                          <div>{officer.fullName}</div>
                          <div className="text-[11px] nia-font font-semibold text-emerald-700">{officer.nia || '-'}</div>
                          {(officer.originUnitName || officer.educationLevel || officer.kaderisasiLevel || officer.kaderisasiCertUrl) && (
                            <div className="flex flex-wrap items-center gap-1 mt-1">
                              {officer.originUnitName && (
                                <span className="inline-block px-1.5 py-0.5 rounded bg-teal-50 text-teal-700 border border-teal-200/70 text-[10px] font-medium">
                                  Asal: {officer.originUnitName}
                                </span>
                              )}
                              {officer.educationLevel && (
                                <span className="inline-block px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-medium">
                                  {officer.educationLevel}
                                </span>
                              )}
                              {officer.kaderisasiLevel && (
                                <span className="inline-block px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200/70 text-[10px] font-semibold">
                                  {officer.kaderisasiLevel}
                                  {officer.kaderisasiYear ? ` ${officer.kaderisasiYear}` : ''}
                                </span>
                              )}
                              {officer.kaderisasiCertUrl && isSafeFileUrl(officer.kaderisasiCertUrl) && (
                                <a
                                  href={officer.kaderisasiCertUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200/70 text-[10px] font-semibold hover:bg-blue-100"
                                >
                                  <FileText className="w-2.5 h-2.5" />
                                  <span>Sertifikat</span>
                                </a>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 font-semibold text-slate-800">{officer.position}</td>
                    <td className="py-3 px-4 text-slate-600">
                      <div className="font-semibold text-slate-800">{officer.unitName || 'PAC Kecamatan Dukun'}</div>
                      <div className="text-[11px] text-slate-500">{officer.department || 'Pengurus Harian'}</div>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-bold ${
                          isIpnu ? 'bg-emerald-100 text-emerald-800' : 'bg-green-100 text-green-800'
                        }`}
                      >
                        {officer.organization}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      {officer.phone ? (
                        <a
                          href={`https://wa.me/${officer.phone.replace(/[^0-9]/g, '')}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-emerald-700 hover:text-emerald-800 font-semibold hover:underline"
                          title="Hubungi via WhatsApp"
                        >
                          <MessageCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span>{officer.phone}</span>
                        </a>
                      ) : (
                        <span className="text-slate-400 italic">-</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                        {officer.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <div className="flex items-center justify-center gap-1">
                        <button
                          onClick={() => handleOpenEdit(officer)}
                          className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 transition"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => setDeleteTargetId(officer.id)}
                          className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 transition"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal Add / Edit */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={selectedOfficer ? 'Edit Data Pengurus' : 'Tambah Data Pengurus Baru'}
        subtitle={`${
          (settings.period || '2026 - 2028').toLowerCase().includes('masa khidmat')
            ? settings.period
            : `Masa Khidmat ${settings.period || '2026 - 2028'}`
        } • Sinkronisasi Real-Time`}
        maxWidth="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          {!isBranchUser && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tingkat / Pangkalan Kepengurusan *</label>
              <select
                value={formData.unitId}
                onChange={(e) => {
                  const uid = e.target.value;
                  const uName = units.find((u) => u.id === uid)?.name || 'PAC Kecamatan Dukun';
                  setFormData({ ...formData, unitId: uid, unitName: uName });
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold focus:ring-2 focus:ring-emerald-500"
              >
                <option value="">PAC Kecamatan Dukun (Pengurus Anak Cabang)</option>
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name} ({u.type})
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap *</label>
              <input
                type="text"
                required
                value={formData.fullName}
                onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1 gap-2">
                <label className="block text-xs font-semibold text-slate-700">
                  Nomor Induk Anggota (NIA) *
                </label>
                <button
                  type="button"
                  onClick={() => setFormData((prev) => ({ ...prev, nia: buildNextNia2026(officers) }))}
                  className="text-[10px] font-bold text-emerald-700 hover:text-emerald-800 hover:underline cursor-pointer"
                >
                  Buat NIA 2026
                </button>
              </div>
              <input
                type="text"
                required
                value={formData.nia}
                onChange={(e) => setFormData({ ...formData, nia: e.target.value })}
                placeholder="35.25.04.2026.01"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs nia-font font-semibold focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jabatan *</label>
              <input
                type="text"
                required
                value={formData.position}
                onChange={(e) => setFormData({ ...formData, position: e.target.value })}
                placeholder="Contoh: Ketua, Sekretaris, Koordinator..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Departemen / Lembaga *</label>
              <input
                type="text"
                required
                value={formData.department}
                onChange={(e) => setFormData({ ...formData, department: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Organisasi *</label>
              <select
                value={formData.organization}
                onChange={(e) => setFormData({ ...formData, organization: e.target.value as any })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
              >
                <option value="IPNU">IPNU</option>
                <option value="IPPNU">IPPNU</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor HP / WhatsApp *</label>
              <input
                type="tel"
                required
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tempat Lahir
              </label>
              <input
                type="text"
                value={formData.birthPlace}
                onChange={(e) => setFormData({ ...formData, birthPlace: e.target.value })}
                placeholder="Contoh: Gresik"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tanggal Lahir
              </label>
              <input
                type="date"
                value={formData.birthDate}
                onChange={(e) => setFormData({ ...formData, birthDate: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            {!isBranchUser && !formData.unitId && (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Asal Ranting / Pangkalan
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <select
                    value={formData.originUnitId}
                    onChange={(e) => {
                      const uid = e.target.value;
                      const found = units.find((u) => u.id === uid);
                      setFormData((prev) => ({
                        ...prev,
                        originUnitId: uid,
                        originUnitName: found ? found.name : uid ? prev.originUnitName : '',
                      }));
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="">-- Pilih Asal Ranting / PK --</option>
                    {units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={formData.originUnitName}
                    onChange={(e) =>
                      setFormData((prev) => ({ ...prev, originUnitName: e.target.value }))
                    }
                    placeholder="Atau ketik nama asal ranting..."
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>
            )}
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jenjang Pendidikan</label>
              <select
                value={formData.educationLevel}
                onChange={(e) => setFormData({ ...formData, educationLevel: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white focus:ring-2 focus:ring-emerald-500"
              >
                <option value="">-- Pilih Jenjang Pendidikan --</option>
                {EDUCATION_LEVEL_OPTIONS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jenjang Kaderisasi</label>
              <select
                value={formData.kaderisasiLevel}
                onChange={(e) => setFormData({ ...formData, kaderisasiLevel: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white focus:ring-2 focus:ring-emerald-500"
              >
                <option value="">-- Pilih Jenjang Kaderisasi --</option>
                {KADERISASI_LEVEL_OPTIONS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
              </select>
            </div>
            {formData.kaderisasiLevel && formData.kaderisasiLevel !== 'Belum Mengikuti' && (
              <div className="sm:col-span-2 p-3 rounded-xl bg-emerald-50/70 border border-emerald-200/80 space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Tahun Kaderisasi (Opsional)
                    </label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={4}
                      value={formData.kaderisasiYear}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          kaderisasiYear: e.target.value.replace(/[^0-9]/g, '').slice(0, 4),
                        })
                      }
                      placeholder="Contoh: 2026"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs nia-font bg-white focus:ring-2 focus:ring-emerald-500"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Sertifikat Kaderisasi (Opsional)
                    </label>
                    <input
                      type="file"
                      ref={kaderisasiCertInputRef}
                      accept=".pdf,image/jpeg,image/png,image/webp"
                      onChange={handleKaderisasiCertUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      disabled={isUploadingKaderisasiCert}
                      onClick={() => kaderisasiCertInputRef.current?.click()}
                      className="w-full px-3 py-2 rounded-xl border border-emerald-300 bg-white hover:bg-emerald-50 disabled:opacity-60 text-emerald-800 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      {isUploadingKaderisasiCert ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Upload className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {isUploadingKaderisasiCert ? 'Mengunggah...' : 'Unggah Sertifikat (PDF/Gambar)'}
                      </span>
                    </button>
                  </div>
                </div>
                <div className="space-y-1">
                  <input
                    type="url"
                    value={formData.kaderisasiCertUrl}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        kaderisasiCertUrl: e.target.value,
                        kaderisasiCertName: e.target.value ? prev.kaderisasiCertName || 'Tautan Sertifikat' : '',
                      }))
                    }
                    placeholder="Atau tempel URL sertifikat kaderisasi (https://...)"
                    className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs bg-white focus:ring-2 focus:ring-emerald-500"
                  />
                  {formData.kaderisasiCertUrl && (
                    <div className="flex items-center justify-between gap-2 text-[11px] bg-white px-2.5 py-1.5 rounded-lg border border-emerald-200">
                      <a
                        href={isSafeFileUrl(formData.kaderisasiCertUrl) ? formData.kaderisasiCertUrl : '#'}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-emerald-700 font-semibold hover:underline truncate"
                      >
                        <ExternalLink className="w-3 h-3 shrink-0" />
                        <span className="truncate">{formData.kaderisasiCertName || 'Lihat Sertifikat Kaderisasi'}</span>
                      </a>
                      <button
                        type="button"
                        onClick={() =>
                          setFormData((prev) => ({
                            ...prev,
                            kaderisasiCertUrl: '',
                            kaderisasiCertFileId: '',
                            kaderisasiCertName: '',
                          }))
                        }
                        className="text-red-600 hover:text-red-700 font-semibold shrink-0 cursor-pointer"
                      >
                        Hapus
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Pas Foto Upload & Gallery Picker */}
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-bold text-slate-800">
                Pas Foto Pengurus PAC
              </label>
              <span className="text-[10px] text-slate-500">Maks. 3MB (JPG, PNG, WebP)</span>
            </div>

            <div className="flex items-start gap-4">
              {/* Photo Preview */}
              <div className="relative w-20 h-24 rounded-xl border-2 border-dashed border-emerald-300 bg-white overflow-hidden shrink-0 flex items-center justify-center shadow-xs">
                {formData.photoUrl ? (
                  <>
                    <img
                      key={normalizeDriveImageUrl(formData.photoUrl) || formData.photoUrl}
                      src={resolveImageUrl(formData.photoUrl, getOfficerFallbackAvatar(formData.organization))}
                      alt="Pratinjau"
                      referrerPolicy="no-referrer"
                      onError={(e) => handleImageError(e, getOfficerFallbackAvatar(formData.organization))}
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setFormData({
                          ...formData,
                          photoUrl: '',
                          photoFileId: '',
                          photoViewUrl: '',
                        })
                      }
                      className="absolute top-1 right-1 p-1 bg-red-600/90 hover:bg-red-700 text-white rounded-full shadow-xs transition"
                      title="Hapus foto"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </>
                ) : (
                  <div className="flex flex-col items-center justify-center text-slate-400 p-2 text-center">
                    <User className="w-7 h-7 text-slate-300 mb-1" />
                    <span className="text-[9px] font-medium leading-tight">Belum ada foto</span>
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex-1 space-y-2">
                <input
                  type="file"
                  ref={fileInputRef}
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={isUploadingPhoto}
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{isUploadingPhoto ? 'Mengunggah ke Drive...' : 'Upload Pas Foto (Drive)'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsGalleryPickerOpen(true)}
                    className="px-3 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-emerald-700" />
                    <span>Pilih dari Galeri</span>
                  </button>
                </div>

                <div className="text-[11px] text-slate-500">
                  Atau masukkan tautan URL foto langsung:
                </div>
                <input
                  type="url"
                  value={formData.photoUrl}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      photoUrl: e.target.value,
                      photoFileId: '',
                      photoViewUrl: '',
                    })
                  }
                  placeholder="https://..."
                  className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500 bg-white"
                />
              </div>
            </div>
          </div>

          {/* Upload Berkas CV Pengurus (Opsional) */}
          <div className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <label className="block text-xs font-bold text-slate-800">
                  Berkas CV / Daftar Riwayat Hidup (Opsional)
                </label>
                <p className="text-[10.5px] text-slate-500">
                  Format PDF, JPG, PNG, atau WebP. Akan tampil sebagai pratinjau langsung di modal Detail Pengurus.
                </p>
              </div>
              <input
                type="file"
                ref={cvInputRef}
                accept=".pdf,image/jpeg,image/png,image/webp"
                onChange={handleCvUpload}
                className="hidden"
              />
              <button
                type="button"
                disabled={isUploadingCv}
                onClick={() => cvInputRef.current?.click()}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
              >
                {isUploadingCv ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Upload className="w-3.5 h-3.5" />
                )}
                <span>{isUploadingCv ? 'Mengunggah...' : 'Unggah Berkas CV'}</span>
              </button>
            </div>
            <input
              type="url"
              value={formData.cvUrl}
              onChange={(e) =>
                setFormData((prev) => ({
                  ...prev,
                  cvUrl: e.target.value,
                  cvFileId: e.target.value === prev.cvUrl ? prev.cvFileId : '',
                  cvName: e.target.value ? prev.cvName || 'Berkas CV Pengurus' : '',
                }))
              }
              placeholder="Atau tempel tautan URL berkas CV / Google Drive (https://...)"
              className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500 bg-white"
            />
            {formData.cvUrl && (
              <div className="flex items-center justify-between gap-2 text-[11px] bg-white px-3 py-2 rounded-xl border border-emerald-200">
                <div className="inline-flex items-center gap-1.5 min-w-0 text-emerald-800 font-semibold">
                  <FileText className="w-3.5 h-3.5 shrink-0 text-emerald-600" />
                  <span className="truncate">{formData.cvName || 'Berkas CV Terlampir'}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {isSafeFileUrl(formData.cvUrl) && (
                    <button
                      type="button"
                      onClick={() =>
                        setPreviewCvDoc({
                          id: `cv-preview-${selectedOfficer?.id || 'draft'}`,
                          unitId: formData.unitId || 'pac-dukun',
                          unitName: formData.fullName || 'Pengurus PAC',
                          unitType: 'RANTING',
                          organization: formData.organization,
                          spNumber: 'CV Pengurus',
                          fileUrl: formData.cvUrl,
                          viewUrl: formData.cvUrl,
                          fileId: formData.cvFileId || undefined,
                          driveFileId: formData.cvFileId || undefined,
                          fileName: formData.cvName || 'CV_Pengurus.pdf',
                          mimeType: formData.cvMimeType || undefined,
                          status: 'AKTIF',
                          validFrom: '',
                          validUntil: '',
                          submittedAt: new Date().toISOString(),
                          uploadedAt: new Date().toISOString(),
                        })
                      }
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-semibold cursor-pointer"
                    >
                      <Eye className="w-3 h-3" />
                      <span>Preview</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setFormData((prev) => ({
                        ...prev,
                        cvUrl: '',
                        cvFileId: '',
                        cvName: '',
                        cvMimeType: '',
                      }))
                    }
                    className="text-red-600 hover:text-red-700 font-semibold cursor-pointer"
                  >
                    Hapus
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Upload & Arsip SP Khusus PAC (Dipindahkan dari Database Ranting & PK) */}
          {isAdmin && !isBranchUser && !formData.unitId && (
            <div className="p-3.5 rounded-2xl bg-emerald-50/60 border border-emerald-200/80 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                    <span>Surat Pengesahan (SP) PAC Kecamatan Dukun</span>
                  </div>
                  <p className="text-[10.5px] text-slate-600">
                    Arsip khusus SP tingkat PAC (IPNU &amp; IPPNU). Otomatis tampil di halaman Pengurus publik.
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {(['IPNU', 'IPPNU'] as OrganizationType[]).map((org) => (
                    <button
                      key={org}
                      type="button"
                      onClick={() => {
                        setPacSpPendingFile(null);
                        setPacSpUploadError(null);
                        setPacSpForm({
                          organization: org,
                          spNumber: `SP/PAC/${org}/2026`,
                          validFrom: new Date().toISOString().split('T')[0],
                          validUntil: '2028-12-31',
                          legalizationDate: new Date().toISOString().split('T')[0],
                          leaderName: '',
                          secretaryName: '',
                          fileName: '',
                          fileUrl: '',
                          fileId: '',
                          viewUrl: '',
                          downloadUrl: '',
                          mimeType: '',
                          fileSize: '',
                        });
                        setIsPacSpModalOpen(true);
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1 shadow-xs transition cursor-pointer"
                    >
                      <Upload className="w-3 h-3" />
                      <span>Upload SP PAC {org}</span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {([
                  { org: 'IPNU' as OrganizationType, doc: latestPacSpIpnu },
                  { org: 'IPPNU' as OrganizationType, doc: latestPacSpIppnu },
                ]).map(({ org, doc }) => {
                  const statusBadge = !doc
                    ? 'bg-slate-100 text-slate-600 border-slate-200'
                    : doc.status === 'AKTIF'
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                    : doc.status === 'MENUNGGU_VERIFIKASI'
                    ? 'bg-amber-100 text-amber-800 border-amber-200'
                    : 'bg-red-100 text-red-800 border-red-200';
                  const statusLabel = !doc
                    ? 'Belum Diunggah'
                    : doc.status === 'AKTIF'
                    ? 'Aktif / Sah'
                    : doc.status === 'MENUNGGU_VERIFIKASI'
                    ? 'Menunggu'
                    : 'Perlu Revisi';
                  return (
                    <div
                      key={org}
                      className="rounded-xl border border-slate-200 bg-white p-2.5 flex flex-col justify-between gap-2"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] font-bold text-slate-900">SP PAC {org}</span>
                          <span className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded-full border ${statusBadge}`}>
                            {statusLabel}
                          </span>
                        </div>
                        {doc ? (
                          <div className="text-[10.5px] nia-font font-semibold text-emerald-700 truncate">
                            {doc.spNumber}
                          </div>
                        ) : (
                          <div className="text-[10.5px] text-slate-500">Belum diunggah.</div>
                        )}
                      </div>
                      {doc && (
                        <div className="flex items-center gap-1.5 pt-1.5 border-t border-slate-100">
                          <button
                            type="button"
                            onClick={() => setPreviewPacSp(doc)}
                            className="px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-[10.5px] font-semibold text-slate-700 flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3 h-3 text-slate-500" />
                            <span>Tinjau</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeletePacSpId(doc.id)}
                            className="p-1 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 transition cursor-pointer ml-auto"
                            title={`Hapus SP PAC ${org}`}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Media Sosial Pengurus PAC (Opsional) */}
          {!isBranchUser && !formData.unitId && (
            <div className="p-3.5 rounded-2xl bg-emerald-50/60 border border-emerald-200/80 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                  <Share2 className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Media Sosial Pengurus PAC (Opsional)</span>
                </div>
                <span className="text-[10px] font-semibold text-emerald-700">
                  Tampil di kartu profil publik
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-700 mb-1">
                    <Instagram className="w-3 h-3 text-pink-600" />
                    <span>Instagram (IG)</span>
                  </label>
                  <input
                    type="text"
                    value={formData.socialLinks.instagram}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        socialLinks: { ...prev.socialLinks, instagram: e.target.value },
                      }))
                    }
                    placeholder="@username atau https://instagram.com/..."
                    className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs bg-white focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-700 mb-1">
                    <Facebook className="w-3 h-3 text-blue-600" />
                    <span>Facebook (FB)</span>
                  </label>
                  <input
                    type="text"
                    value={formData.socialLinks.facebook}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        socialLinks: { ...prev.socialLinks, facebook: e.target.value },
                      }))
                    }
                    placeholder="username atau https://facebook.com/..."
                    className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs bg-white focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-700 mb-1">
                    <Youtube className="w-3 h-3 text-red-600" />
                    <span>YouTube (YT)</span>
                  </label>
                  <input
                    type="text"
                    value={formData.socialLinks.youtube}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        socialLinks: { ...prev.socialLinks, youtube: e.target.value },
                      }))
                    }
                    placeholder="@channel atau https://youtube.com/..."
                    className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs bg-white focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
                <div>
                  <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-700 mb-1">
                    <Share2 className="w-3 h-3 text-slate-800" />
                    <span>TikTok</span>
                  </label>
                  <input
                    type="text"
                    value={formData.socialLinks.tiktok}
                    onChange={(e) =>
                      setFormData((prev) => ({
                        ...prev,
                        socialLinks: { ...prev.socialLinks, tiktok: e.target.value },
                      }))
                    }
                    placeholder="@akun atau https://tiktok.com/@..."
                    className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs bg-white focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </div>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Biografi Singkat</label>
            <textarea
              rows={2}
              value={formData.bio}
              onChange={(e) => setFormData({ ...formData, bio: e.target.value })}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500 resize-none"
            />
          </div>

          <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs"
            >
              Simpan Data Pengurus
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Modal */}
      <ConfirmModal
        isOpen={!!deleteTargetId}
        onClose={() => setDeleteTargetId(null)}
        onConfirm={() => {
          if (deleteTargetId) {
            deleteOfficer(deleteTargetId);
            setDeleteTargetId(null);
          }
        }}
        title="Hapus Data Pengurus"
        message="Apakah Anda yakin ingin menghapus pengurus ini dari susunan kepengurusan PAC?"
        confirmLabel="Ya, Hapus"
        variant="danger"
      />

      {/* Modal Picker dari Galeri Kegiatan */}
      <Modal
        isOpen={isGalleryPickerOpen}
        onClose={() => setIsGalleryPickerOpen(false)}
        title="Pilih Pas Foto dari Galeri"
        subtitle="Pilih salah satu dokumentasi kegiatan atau foto tersimpan untuk pengurus"
        maxWidth="4xl"
      >
        <div className="space-y-4">
          {availableGalleryPhotos.length > 0 ? (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 max-h-[60vh] overflow-y-auto p-1">
              {availableGalleryPhotos.map((photo, idx) => (
                <div
                  key={idx}
                  onClick={() => {
                    setFormData((prev) => ({ ...prev, photoUrl: photo.url }));
                    setIsGalleryPickerOpen(false);
                    showToast('Foto berhasil dipilih dari galeri', 'success');
                  }}
                  className="group relative aspect-square rounded-xl overflow-hidden border border-slate-200 bg-slate-100 hover:border-emerald-500 cursor-pointer shadow-xs transition"
                >
                  <img
                    src={resolveImageUrl(photo.url, LOCAL_FALLBACK_IMAGES.activity)}
                    alt={photo.title}
                    referrerPolicy="no-referrer"
                    onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.activity)}
                    className="w-full h-full object-cover group-hover:scale-105 transition"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition p-2 flex flex-col justify-end text-white">
                    <span className="text-[10px] font-bold line-clamp-1">{photo.title}</span>
                    {photo.category && (
                      <span className="text-[9px] text-emerald-300">{photo.category}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-8 text-slate-500 text-xs">
              Belum ada foto kegiatan di galeri. Silakan unggah foto dari perangkat.
            </div>
          )}

          <div className="flex justify-end pt-3 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setIsGalleryPickerOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Tutup
            </button>
          </div>
        </div>
      </Modal>

      {/* Modal Upload SP Khusus PAC */}
      <Modal
        isOpen={isPacSpModalOpen}
        onClose={() => {
          if (!isUploadingPacSp) setIsPacSpModalOpen(false);
        }}
        title={`Upload SP Khusus PAC (${pacSpForm.organization})`}
        subtitle="Arsip resmi PAC IPNU IPPNU Kecamatan Dukun (tampil di halaman Pengurus publik)"
        maxWidth="lg"
      >
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (isUploadingPacSp) return;
            setPacSpUploadError(null);
            let resolved = { ...pacSpForm };
            const hasFile = Boolean(resolved.fileUrl || resolved.viewUrl || resolved.fileId);
            if (!hasFile && !pacSpPendingFile) {
              setPacSpUploadError('Pilih berkas PDF/JPG/PNG/WebP Surat Pengesahan PAC terlebih dahulu.');
              return;
            }
            if (!hasFile && pacSpPendingFile) {
              try {
                setIsUploadingPacSp(true);
                const uploaded = await uploadMediaFile({
                  file: pacSpPendingFile,
                  folder: 'sp-docs',
                  entityId: resolved.organization === 'IPPNU' ? 'pac-sp-ippnu' : 'pac-sp-ipnu',
                  fetchWithAuth,
                });
                resolved = {
                  ...resolved,
                  fileName: uploaded.name,
                  fileUrl: uploaded.url || uploaded.viewUrl,
                  fileId: uploaded.fileId,
                  viewUrl: uploaded.viewUrl || uploaded.url,
                  downloadUrl: uploaded.downloadUrl,
                  mimeType: uploaded.mimeType,
                  fileSize: formatFileSize(uploaded.size),
                };
                setPacSpForm(resolved);
                setPacSpPendingFile(null);
              } catch (err: any) {
                const msg = err?.message || 'Gagal mengunggah berkas SP PAC ke Google Drive.';
                setPacSpUploadError(msg);
                showToast(msg, 'error');
                setIsUploadingPacSp(false);
                return;
              } finally {
                setIsUploadingPacSp(false);
              }
            }

            addSpDocument({
              scopeLevel: 'PAC',
              unitId: 'pac-dukun',
              unitName: 'PAC IPNU IPPNU Kecamatan Dukun',
              unitType: 'RANTING',
              organization: resolved.organization,
              spNumber: resolved.spNumber.trim(),
              validFrom: resolved.validFrom,
              validUntil: resolved.validUntil,
              legalizationDate: resolved.legalizationDate,
              leaderName: resolved.leaderName.trim(),
              secretaryName: resolved.secretaryName.trim(),
              url: resolved.viewUrl || resolved.fileUrl,
              fileUrl: resolved.fileUrl || resolved.viewUrl,
              fileId: resolved.fileId || undefined,
              driveFileId: resolved.fileId || undefined,
              viewUrl: resolved.viewUrl || resolved.fileUrl,
              downloadUrl: resolved.downloadUrl || undefined,
              mimeType: resolved.mimeType || undefined,
              fileName: resolved.fileName || `SP_PAC_${resolved.organization}.pdf`,
              fileSize: resolved.fileSize || '-',
              uploadedAt: new Date().toISOString(),
              status: 'AKTIF',
            });
            setIsPacSpModalOpen(false);
            setPacSpPendingFile(null);
          }}
          className="space-y-4"
        >
          {pacSpUploadError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
              {pacSpUploadError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Organisasi *</label>
              <select
                value={pacSpForm.organization}
                onChange={(e) => setPacSpForm({ ...pacSpForm, organization: e.target.value as OrganizationType })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold bg-white"
              >
                <option value="IPNU">IPNU</option>
                <option value="IPPNU">IPPNU</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor SP PAC *</label>
              <input
                type="text"
                required
                value={pacSpForm.spNumber}
                onChange={(e) => setPacSpForm({ ...pacSpForm, spNumber: e.target.value })}
                placeholder="Contoh: SP/012/PW-IPNU/2026"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs nia-font font-semibold"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal Terbit</label>
              <input
                type="date"
                value={pacSpForm.validFrom}
                onChange={(e) => setPacSpForm({ ...pacSpForm, validFrom: e.target.value, legalizationDate: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Masa Berlaku Hingga</label>
              <input
                type="date"
                value={pacSpForm.validUntil}
                onChange={(e) => setPacSpForm({ ...pacSpForm, validUntil: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Ketua PAC</label>
              <input
                type="text"
                value={pacSpForm.leaderName}
                onChange={(e) => setPacSpForm({ ...pacSpForm, leaderName: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Sekretaris PAC</label>
              <input
                type="text"
                value={pacSpForm.secretaryName}
                onChange={(e) => setPacSpForm({ ...pacSpForm, secretaryName: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-slate-50 border border-dashed border-emerald-300 space-y-2">
            <label className="block text-xs font-bold text-slate-800">
              Berkas Scan / PDF Surat Pengesahan (SP) *
            </label>
            <input
              type="file"
              accept=".pdf,image/jpeg,image/png,image/webp"
              onChange={(e) => {
                const file = e.target.files?.[0] || null;
                setPacSpPendingFile(file);
                setPacSpUploadError(null);
                if (file) {
                  setPacSpForm((prev) => ({
                    ...prev,
                    fileName: file.name,
                    fileSize: formatFileSize(file.size),
                    fileUrl: '',
                    fileId: '',
                    viewUrl: '',
                  }));
                }
              }}
              className="block w-full text-xs text-slate-600 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-emerald-50 file:text-emerald-700 hover:file:bg-emerald-100"
            />
            {pacSpForm.fileName && (
              <div className="text-[11px] text-emerald-700 font-medium">
                Terpilih: {pacSpForm.fileName} ({pacSpForm.fileSize})
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
            <button
              type="button"
              disabled={isUploadingPacSp}
              onClick={() => setIsPacSpModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isUploadingPacSp}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold shadow-xs flex items-center gap-1.5 cursor-pointer"
            >
              {isUploadingPacSp && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{isUploadingPacSp ? 'Mengunggah...' : 'Simpan SP PAC'}</span>
            </button>
          </div>
        </form>
      </Modal>

      <DocumentPreviewModal
        doc={previewPacSp}
        isOpen={!!previewPacSp}
        onClose={() => setPreviewPacSp(null)}
        canVerify={isAdmin}
        onVerify={(id, status, notes) => verifySpDocument(id, status, notes)}
      />

      <DocumentPreviewModal
        doc={previewCvDoc}
        isOpen={!!previewCvDoc}
        onClose={() => setPreviewCvDoc(null)}
        canVerify={false}
      />

      <ConfirmModal
        isOpen={!!deletePacSpId}
        onClose={() => setDeletePacSpId(null)}
        onConfirm={() => {
          if (deletePacSpId) {
            deleteSpDocument(deletePacSpId);
            if (previewPacSp?.id === deletePacSpId) setPreviewPacSp(null);
            setDeletePacSpId(null);
          }
        }}
        title="Hapus SP Khusus PAC"
        message="Apakah Anda yakin ingin menghapus arsip Surat Pengesahan (SP) PAC ini?"
        confirmLabel="Ya, Hapus"
        variant="danger"
      />
    </div>
  );
};
