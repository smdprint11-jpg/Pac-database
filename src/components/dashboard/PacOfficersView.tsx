import React, { useState, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { Modal } from '../common/Modal';
import { ConfirmModal } from '../common/ConfirmModal';
import { Officer, OrganizationType } from '../../types';
import {
  getOfficerFallbackAvatar,
  getRecordUnitKey,
  getUserScopeId,
  handleImageError,
  isBranchRole,
  LOCAL_FALLBACK_IMAGES,
  resolveImageUrl,
  slugifyIdentifier,
} from '../../utils/rbac';
import {
  uploadMediaFile,
} from '../../lib/mediaUpload';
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
    currentUser,
    addOfficer,
    updateOfficer,
    deleteOfficer,
    showToast,
    settings,
    activities,
    fetchWithAuth,
  } = useApp();
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);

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
      photoUrl: officer.photoUrl || officer.avatar || '',
      photoFileId: officer.photoFileId || '',
      photoViewUrl: officer.photoViewUrl || '',
      period: officer.period || settings.period || '2026 - 2028',
      status: (officer.status as any) || 'Aktif',
      bio: officer.bio || officer.description || '',
      educationLevel: officer.educationLevel || '',
      kaderisasiLevel: officer.kaderisasiLevel || '',
      kaderisasiYear: officer.kaderisasiYear || '',
      orderIndex: officer.orderIndex ?? officer.displayOrder ?? 1,
    });
    setIsModalOpen(true);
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
      avatar: formData.photoUrl,
      photoFileId: formData.photoFileId || undefined,
      photoViewUrl: formData.photoViewUrl || undefined,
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
                const photoSrc = officer.photoUrl || officer.avatar;
                return (
                  <tr key={officer.id} className="hover:bg-slate-50/80 transition">
                    <td className="py-3 px-4 text-center text-slate-400 font-mono">{idx + 1}</td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900 flex items-center gap-2.5">
                        <img
                          src={resolveImageUrl(
                            photoSrc,
                            getOfficerFallbackAvatar(officer.organization)
                          )}
                          alt={officer.fullName}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          onError={(e) => handleImageError(e, getOfficerFallbackAvatar(officer.organization))}
                          className="w-8 h-8 rounded-full object-cover border border-emerald-200 shrink-0"
                        />
                        <div>
                          <div>{officer.fullName}</div>
                          <div className="text-[11px] font-mono text-emerald-700">{officer.nia || '-'}</div>
                          {(officer.educationLevel || officer.kaderisasiLevel) && (
                            <div className="flex flex-wrap items-center gap-1 mt-1">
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
        subtitle={`Masa Khidmat ${settings.period || '2026 - 2028'} • Sinkronisasi Real-Time`}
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
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono focus:ring-2 focus:ring-emerald-500"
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
              <div className="sm:col-span-2">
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
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono focus:ring-2 focus:ring-emerald-500"
                />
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
                      src={resolveImageUrl(formData.photoUrl, getOfficerFallbackAvatar(formData.organization))}
                      alt="Pratinjau"
                      referrerPolicy="no-referrer"
                      onError={(e) => handleImageError(e, getOfficerFallbackAvatar(formData.organization))}
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, photoUrl: '' })}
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
                  onChange={(e) => setFormData({ ...formData, photoUrl: e.target.value })}
                  placeholder="https://..."
                  className="w-full px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500 bg-white"
                />
              </div>
            </div>
          </div>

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
    </div>
  );
};
