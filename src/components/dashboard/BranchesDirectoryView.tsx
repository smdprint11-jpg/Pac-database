import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Modal } from '../common/Modal';
import { ConfirmModal } from '../common/ConfirmModal';
import { DocumentPreviewModal } from '../common/DocumentPreviewModal';
import { UnitOrganization, UnitType, ActiveStatus, SpDocument, OrganizationType } from '../../types';
import {
  getGradeBadgeColor,
  getActiveStatusBadge,
  normalizeSocialUrl,
  countUnitSocialLinks,
  DEFAULT_WEIGHTS,
} from '../../utils/scoring';
import { formatFileSize, uploadMediaFile } from '../../lib/mediaUpload';
import {
  findUnitByIdentifier,
  getOfficerFallbackAvatar,
  getUserScopeId,
  handleImageError,
  isAdminRole,
  isBranchRole,
  isSafeFileUrl,
  LOCAL_FALLBACK_IMAGES,
  matchesUnitScope,
  resolveImageUrl,
} from '../../utils/rbac';
import {
  Building2,
  School,
  Search,
  Plus,
  Edit,
  Trash2,
  Users,
  FileText,
  Calendar,
  ExternalLink,
  MapPin,
  Clock,
  Phone,
  Mail,
  CheckCircle2,
  AlertCircle,
  Eye,
  Camera,
  Activity as ActivityIcon,
  BarChart3,
  Layers,
  MessageCircle,
  Instagram,
  Facebook,
  Youtube,
  Share2,
  Upload,
  Loader2,
  ShieldCheck,
} from 'lucide-react';

export const BranchesDirectoryView: React.FC = () => {
  const {
    units,
    members,
    officers,
    spDocuments,
    activities,
    logs,
    addUnit,
    updateUnit,
    deleteUnit,
    addSpDocument,
    verifySpDocument,
    deleteSpDocument,
    currentUser,
    settings,
    weights,
    fetchWithAuth,
    showToast,
  } = useApp();
  const socialWeight = Number(weights.socialMedia ?? DEFAULT_WEIGHTS.socialMedia ?? 10);

  const rawPacPhone = (settings.footerPhone || settings.phone || '6281234567890').replace(/[^0-9]/g, '');
  const pacWaNumber = rawPacPhone.startsWith('0') ? '62' + rawPacPhone.slice(1) : rawPacPhone;

  const buildWaConfirmationUrl = (unit: UnitOrganization) => {
    const unitMembersCount = members.filter((m) => matchesUnitScope(m, unit)).length;
    const unitOfficersCount = officers.filter((o) => matchesUnitScope(o, unit)).length || unit.officersCount;
    const text = encodeURIComponent(
      `Assalamu'alaikum Wr. Wb.\nKepada Yth. Admin Sekretariat *PAC IPNU IPPNU Kecamatan Dukun*,\n\nKami dari pimpinan pangkalan *${unit.name}* (${unit.villageOrSchool}) mengonfirmasi telah selesai mengisi dan memperbarui data di Sistem Database Organisasi:\n• Ketua IPNU: ${unit.leaderIpnu || '-'}\n• Ketua IPPNU: ${unit.leaderIppnu || '-'}\n• Total Anggota Terdata: ${unitMembersCount} Kader\n• Total Pengurus: ${unitOfficersCount} Orang\n• Status SP: ${unit.spIpnuStatus === 'AKTIF' ? 'SP Sah & Aktif' : unit.spIpnuStatus}\n• Indeks Kelengkapan: *${unit.completenessScore}% (${unit.completenessGrade})*\n\nMohon kiranya dilakukan pengecekan dan verifikasi. Terima kasih.\n*Belajar, Berjuang, Bertaqwa!*`
    );
    return `https://wa.me/${pacWaNumber}?text=${text}`;
  };

  const isAdmin = isAdminRole(currentUser);
  const isBranchUser = isBranchRole(currentUser);
  const targetUnitId = getUserScopeId(currentUser);

  const [searchQuery, setSearchQuery] = useState('');
  const [typeFilter, setTypeFilter] = useState<'ALL' | UnitType>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ActiveStatus>('ALL');

  // Modals
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [selectedUnit, setSelectedUnit] = useState<UnitOrganization | null>(null);
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [activeDetailTab, setActiveDetailTab] = useState<
    'profil' | 'pengurus' | 'anggota' | 'sp' | 'kegiatan' | 'dokumentasi' | 'statistik' | 'riwayat'
  >('profil');
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);

  const [isUploadingLogo, setIsUploadingLogo] = useState(false);

  // Admin-only PAC SP (IPNU & IPPNU) state — completely separate from Ranting/PK table & scoring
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
  const [formUnit, setFormUnit] = useState({
    name: '',
    villageOrSchool: '',
    type: 'RANTING' as UnitType,
    logo: '',
    leaderIpnu: '',
    leaderIppnu: '',
    phoneLeader: '',
    email: '',
    address: '',
    foundedYear: '2000',
    activeStatus: 'AKTIF' as ActiveStatus,
    statusNotes: '',
    spIpnuStatus: 'BELUM_TERSEDIA' as any,
    spIppnuStatus: 'BELUM_TERSEDIA' as any,
    membersCount: 20,
    officersCount: 12,
    activitiesCount: 3,
    socialLinks: {
      instagram: '',
      facebook: '',
      youtube: '',
      tiktok: '',
    },
  });

  const availableUnits = isBranchUser
    ? targetUnitId
      ? units.filter((u) => u.id === targetUnitId)
      : []
    : units;

  const filteredUnits = availableUnits
    .filter((u) => {
      const matchesSearch =
        u.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        u.villageOrSchool.toLowerCase().includes(searchQuery.toLowerCase()) ||
        u.leaderIpnu.toLowerCase().includes(searchQuery.toLowerCase());

      const matchesType = typeFilter === 'ALL' || u.type === typeFilter;
      const matchesStatus = statusFilter === 'ALL' || u.activeStatus === statusFilter;

      return matchesSearch && matchesType && matchesStatus;
    })
    .map((u, idx) => ({ u, idx }))
    .sort((a, b) => {
      const oa = a.u.displayOrder ?? a.u.orderIndex ?? 9999;
      const ob = b.u.displayOrder ?? b.u.orderIndex ?? 9999;
      return oa !== ob ? oa - ob : a.idx - b.idx;
    })
    .map((entry) => entry.u);

  const handleOpenAdd = () => {
    setSelectedUnit(null);
    setFormUnit({
      name: 'PR IPNU IPPNU Desa Baru',
      villageOrSchool: 'Desa Baru',
      type: 'RANTING',
      logo: '',
      leaderIpnu: '',
      leaderIppnu: '',
      phoneLeader: '',
      email: '',
      address: '',
      foundedYear: '2024',
      activeStatus: 'AKTIF',
      statusNotes: 'Ranting baru dibentuk, dalam proses pelengkapan administrasi.',
      spIpnuStatus: 'BELUM_TERSEDIA',
      spIppnuStatus: 'BELUM_TERSEDIA',
      membersCount: 15,
      officersCount: 10,
      activitiesCount: 1,
      socialLinks: {
        instagram: '',
        facebook: '',
        youtube: '',
        tiktok: '',
      },
    });
    setIsAddModalOpen(true);
  };

  const handleOpenEdit = (unit: UnitOrganization) => {
    if (isBranchUser && unit.id !== targetUnitId) return;
    const isKetuaPos = (pos?: string) => {
      const low = String(pos || '').toLowerCase();
      return low.includes('ketua') && !low.includes('wakil') && !low.includes('sekretaris') && !low.includes('bendahara');
    };
    const unitMembers = members.filter((m) => matchesUnitScope(m, unit));
    const unitOfficers = officers.filter((o) => matchesUnitScope(o, unit));
    const syncedIpnu =
      unit.leaderIpnu ||
      unitMembers.find((m) => m.gender === 'L' && isKetuaPos(m.position))?.fullName ||
      unitOfficers.find((o) => o.organization === 'IPNU' && isKetuaPos(o.position))?.fullName ||
      '';
    const syncedIppnu =
      unit.leaderIppnu ||
      unitMembers.find((m) => m.gender === 'P' && isKetuaPos(m.position))?.fullName ||
      unitOfficers.find((o) => o.organization === 'IPPNU' && isKetuaPos(o.position))?.fullName ||
      '';

    setSelectedUnit(unit);
    setFormUnit({
      name: unit.name,
      villageOrSchool: unit.villageOrSchool,
      type: unit.type,
      logo: unit.logo || '',
      leaderIpnu: syncedIpnu,
      leaderIppnu: syncedIppnu,
      phoneLeader: unit.phoneLeader || '',
      email: unit.email || '',
      address: unit.address || '',
      foundedYear: unit.foundedYear || '2000',
      activeStatus: unit.activeStatus,
      statusNotes: unit.statusNotes || '',
      spIpnuStatus: unit.spIpnuStatus,
      spIppnuStatus: unit.spIppnuStatus,
      membersCount: unit.membersCount,
      officersCount: unit.officersCount,
      activitiesCount: unit.activitiesCount,
      socialLinks: {
        instagram: unit.socialLinks?.instagram || '',
        facebook: unit.socialLinks?.facebook || '',
        youtube: unit.socialLinks?.youtube || '',
        tiktok: unit.socialLinks?.tiktok || '',
      },
    });
    setIsAddModalOpen(true);
  };

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsUploadingLogo(true);
    try {
      const uploaded = await uploadMediaFile({
        file,
        folder: isBranchUser ? 'gallery' : 'avatars',
        entityId: selectedUnit?.id || 'unit-new',
        fetchWithAuth,
        maxWidth: 960,
        quality: 0.84,
      });
      setFormUnit((prev) => ({ ...prev, logo: uploaded.url || uploaded.viewUrl }));
      showToast('Foto profil pangkalan berhasil diunggah', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Gagal mengunggah foto profil pangkalan', 'error');
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const handleSaveUnit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedSocialLinks = {
      instagram: normalizeSocialUrl('instagram', formUnit.socialLinks.instagram),
      facebook: normalizeSocialUrl('facebook', formUnit.socialLinks.facebook),
      youtube: normalizeSocialUrl('youtube', formUnit.socialLinks.youtube),
      tiktok: normalizeSocialUrl('tiktok', formUnit.socialLinks.tiktok),
    };
    if (selectedUnit) {
      if (isBranchUser && selectedUnit.id !== targetUnitId) return;
      const safePayload = isBranchUser
        ? {
            logo: formUnit.logo.trim(),
            villageOrSchool: formUnit.villageOrSchool,
            type: formUnit.type,
            address: formUnit.address.trim(),
            phoneLeader: formUnit.phoneLeader.trim(),
            email: formUnit.email.trim(),
            foundedYear: formUnit.foundedYear.trim(),
            socialLinks: cleanedSocialLinks,
          }
        : { ...formUnit, logo: formUnit.logo.trim(), socialLinks: cleanedSocialLinks };
      updateUnit(selectedUnit.id, safePayload);
    } else {
      if (!isAdmin) return;
      addUnit({ ...formUnit, logo: formUnit.logo.trim(), socialLinks: cleanedSocialLinks });
    }
    setIsAddModalOpen(false);
  };

  const handleOpenDetailModal = (unit: UnitOrganization) => {
    if (isBranchUser && unit.id !== targetUnitId) return;
    setSelectedUnit(unit);
    setActiveDetailTab('profil');
    setDetailModalOpen(true);
  };

  // Always resolve the live unit consistently by ID or name
  const liveSelectedUnit = selectedUnit
    ? findUnitByIdentifier(availableUnits, selectedUnit.id) ||
      findUnitByIdentifier(availableUnits, selectedUnit.name) ||
      null
    : null;

  // Associated records for active detail unit
  const activeMembers = liveSelectedUnit
    ? members.filter((m) => matchesUnitScope(m, liveSelectedUnit))
    : [];
  const activeOfficers = liveSelectedUnit
    ? officers.filter((o) => matchesUnitScope(o, liveSelectedUnit))
    : [];
  const activeSps = liveSelectedUnit
    ? spDocuments.filter((s) => matchesUnitScope(s, liveSelectedUnit))
    : [];
  const activeActs = liveSelectedUnit
    ? activities.filter((a) => matchesUnitScope(a, liveSelectedUnit))
    : [];
  const activeLogs = liveSelectedUnit ? logs.filter((l) => l.target.includes(liveSelectedUnit.name) || l.target.includes(liveSelectedUnit.id)) : [];

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">
            Database Pangkalan Ranting & Komisariat (PK)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Kelola profil, pemantauan kelengkapan data, dan rekam jejak 18 Ranting dan 6 Komisariat se-Kecamatan Dukun
          </p>
        </div>

        {isAdmin && (
          <button
            onClick={handleOpenAdd}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition self-start sm:self-auto cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Tambah Pangkalan Baru</span>
          </button>
        )}
      </div>

      {/* Admin-only PAC Surat Pengesahan (SP) Card — separated from Ranting/PK data & scoring */}
      {isAdmin && (
        <div className="bg-white rounded-2xl border border-emerald-200/80 shadow-xs p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Surat Pengesahan (SP) PAC Kecamatan Dukun</span>
              </h3>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Arsip khusus SP tingkat PAC (IPNU &amp; IPPNU). Tidak memengaruhi filter maupun skor kelengkapan Ranting/PK.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {(['IPNU', 'IPPNU'] as OrganizationType[]).map((org) => (
                <button
                  key={org}
                  type="button"
                  onClick={() => {
                    setPacSpPendingFile(null);
                    setPacSpUploadError(null);
                    setPacSpForm({
                      organization: org,
                      spNumber: `SP/PAC/${org}/${new Date().getFullYear()}`,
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
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Upload SP PAC {org}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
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
                ? 'Menunggu Verifikasi'
                : 'Perlu Revisi / Ditolak';
              return (
                <div
                  key={org}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-slate-900">
                        SP PAC {org}
                      </span>
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${statusBadge}`}>
                        {statusLabel}
                      </span>
                    </div>
                    {doc ? (
                      <>
                        <div className="text-[11px] font-mono font-semibold text-emerald-700 truncate">
                          {doc.spNumber}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Masa berlaku: <span className="font-mono text-slate-700">{doc.validUntil || '-'}</span>
                        </div>
                      </>
                    ) : (
                      <div className="text-[11px] text-slate-500">
                        Belum ada berkas SP PAC {org} yang diunggah.
                      </div>
                    )}
                  </div>
                  {doc && (
                    <div className="flex items-center gap-2 pt-2 border-t border-slate-200/80">
                      <button
                        type="button"
                        onClick={() => setPreviewPacSp(doc)}
                        className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 flex items-center gap-1 cursor-pointer"
                      >
                        <Eye className="w-3.5 h-3.5 text-slate-500" />
                        <span>Tinjau Berkas</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeletePacSpId(doc.id)}
                        className="p-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 transition cursor-pointer ml-auto"
                        title={`Hapus SP PAC ${org}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Filter Toolbar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-slate-100">
          <button
            onClick={() => setTypeFilter('ALL')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
              typeFilter === 'ALL'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Semua Pangkalan ({availableUnits.length})</span>
          </button>
          <button
            onClick={() => setTypeFilter('RANTING')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
              typeFilter === 'RANTING'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <Building2 className="w-3.5 h-3.5" />
            <span>Ranting Desa PR ({availableUnits.filter((u) => u.type === 'RANTING').length})</span>
          </button>
          <button
            onClick={() => setTypeFilter('KOMISARIAT')}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer ${
              typeFilter === 'KOMISARIAT'
                ? 'bg-emerald-600 text-white shadow-xs'
                : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
            }`}
          >
            <School className="w-3.5 h-3.5" />
            <span>Komisariat Sekolah/Madrasah PK ({availableUnits.filter((u) => u.type === 'KOMISARIAT').length})</span>
          </button>
        </div>

        <div className="flex flex-col md:flex-row gap-3 items-center justify-between">
          <div className="relative w-full md:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari ranting, sekolah, atau ketua..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-hidden focus:ring-2 focus:ring-emerald-500 bg-white"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium bg-white text-slate-700 focus:outline-hidden"
          >
            <option value="ALL">Semua Status Keaktifan</option>
            <option value="AKTIF">Aktif Beroperasi</option>
            <option value="PERLU_PERHATIAN">Perlu Perhatian</option>
            <option value="TIDAK_AKTIF">Tidak Aktif</option>
          </select>

          <span className="text-xs font-semibold text-slate-500 ml-auto">
            Total: <strong>{filteredUnits.length}</strong> Unit
          </span>
        </div>
      </div>
    </div>

    {/* Data Table */}
      <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-50 border-b border-slate-200 text-slate-700 font-bold uppercase tracking-wider text-[11px]">
                <th className="py-3 px-4 w-12 text-center">No</th>
                <th className="py-3 px-4">Nama Ranting / PK</th>
                <th className="py-3 px-4">Pimpinan (Ketua IPNU & IPPNU)</th>
                <th className="py-3 px-4 text-center">Anggota</th>
                <th className="py-3 px-4 text-center">Kegiatan</th>
                <th className="py-3 px-4">Status SP</th>
                <th className="py-3 px-4">Status Keaktifan</th>
                <th className="py-3 px-4">Kelengkapan</th>
                <th className="py-3 px-4 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredUnits.map((unit, idx) => {
                const gradeStyle = getGradeBadgeColor(unit.completenessGrade);
                const statusStyle = getActiveStatusBadge(unit.activeStatus);

                return (
                  <tr key={unit.id} className="hover:bg-slate-50/80 transition">
                    <td className="py-3 px-4 text-center text-slate-400 font-mono">
                      {idx + 1}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900 flex items-center gap-1.5">
                        {unit.logo ? (
                          <img
                            src={resolveImageUrl(unit.logo, LOCAL_FALLBACK_IMAGES.logo)}
                            alt={unit.name}
                            referrerPolicy="no-referrer"
                            onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.logo)}
                            className="w-6 h-6 rounded-md object-cover border border-slate-200 shrink-0"
                          />
                        ) : unit.type === 'RANTING' ? (
                          <Building2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        ) : (
                          <School className="w-3.5 h-3.5 text-teal-600 shrink-0" />
                        )}
                        <span>{unit.name}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5 flex flex-wrap items-center gap-1.5">
                        <span>{unit.villageOrSchool}</span>
                        <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/70 px-1.5 py-0.2 rounded-md">
                          {countUnitSocialLinks(unit.socialLinks)}/4 Sosmed
                        </span>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-700">
                      <div className="truncate max-w-[170px]">
                        <span className="text-slate-400">IPNU:</span> {unit.leaderIpnu || '-'}
                      </div>
                      <div className="truncate max-w-[170px] text-[11px] text-slate-500">
                        <span className="text-slate-400">IPPNU:</span> {unit.leaderIppnu || '-'}
                      </div>
                    </td>
                    <td className="py-3 px-4 text-center font-bold text-slate-900">
                      {unit.membersCount}
                    </td>
                    <td className="py-3 px-4 text-center font-bold text-slate-900">
                      {unit.activitiesCount}
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-block px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-700 font-mono">
                        {unit.spIpnuStatus === 'AKTIF' ? 'SP Sah' : 'Menunggu SP'}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-bold ${statusStyle.bg} ${statusStyle.text}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${statusStyle.dotColor}`} />
                        <span>{statusStyle.label}</span>
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        <div className="w-16 h-2 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full ${gradeStyle.barColor}`}
                            style={{ width: `${unit.completenessScore}%` }}
                          />
                        </div>
                        <span className="font-extrabold text-[11px] text-slate-800">
                          {unit.completenessScore}%
                        </span>
                      </div>
                      <span className="text-[10px] text-slate-400 block mt-0.5">
                        {unit.completenessGrade}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-center">
                      <div className="flex items-center justify-center gap-1">
                        <a
                          href={buildWaConfirmationUrl(unit)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold inline-flex items-center gap-1 transition shadow-2xs"
                          title="Konfirmasi Pengisian Data ke WhatsApp PAC"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span className="hidden xl:inline">Konfirmasi WA</span>
                        </a>
                        <button
                          onClick={() => handleOpenDetailModal(unit)}
                          className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 transition cursor-pointer"
                          title="Buka 8 Tab Detail Ranting"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => handleOpenEdit(unit)}
                          className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 transition cursor-pointer"
                          title="Edit Data Pangkalan"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        {isAdmin && (
                          <button
                            onClick={() => setDeleteTargetId(unit.id)}
                            className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 transition cursor-pointer"
                            title="Hapus Pangkalan"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 8-Tab Deep Dive Detail Modal (Section 5) */}
      {liveSelectedUnit && detailModalOpen && (
        <Modal
          isOpen={detailModalOpen}
          onClose={() => setDetailModalOpen(false)}
          title={`Pusat Informasi: ${liveSelectedUnit.name}`}
          subtitle={`Struktur lengkap, kepengurusan, berkas SP, dan histori audit`}
          maxWidth="4xl"
        >
          <div className="space-y-6">
            {/* 8-Tab Navigation */}
            <div className="flex items-center gap-1 overflow-x-auto pb-2 border-b border-slate-200">
              {[
                { id: 'profil', label: '1. Profil' },
                { id: 'pengurus', label: '2. Pengurus' },
                { id: 'anggota', label: '3. Anggota' },
                { id: 'sp', label: '4. SP' },
                { id: 'kegiatan', label: '5. Kegiatan' },
                { id: 'dokumentasi', label: '6. Dokumentasi' },
                { id: 'statistik', label: '7. Statistik' },
                { id: 'riwayat', label: '8. Riwayat Update' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveDetailTab(tab.id as any)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                    activeDetailTab === tab.id
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* Tab 1: Profil Ranting */}
            {activeDetailTab === 'profil' && (
              <div className="space-y-4 text-xs">
                <div className="flex flex-col sm:flex-row items-center gap-4 p-3.5 bg-slate-50 rounded-xl border border-slate-200">
                  <div className="w-20 h-20 rounded-xl overflow-hidden border border-slate-200 bg-white flex items-center justify-center shrink-0">
                    {liveSelectedUnit.logo ? (
                      <img
                        src={resolveImageUrl(liveSelectedUnit.logo, LOCAL_FALLBACK_IMAGES.logo)}
                        alt={liveSelectedUnit.name}
                        referrerPolicy="no-referrer"
                        onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.logo)}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <Building2 className="w-7 h-7 text-emerald-600/60" />
                    )}
                  </div>
                  <div className="text-center sm:text-left min-w-0">
                    <div className="text-[11px] font-semibold uppercase text-emerald-700">
                      {liveSelectedUnit.type} • {liveSelectedUnit.villageOrSchool}
                    </div>
                    <strong className="text-slate-900 text-base block">{liveSelectedUnit.name}</strong>
                    <span className="text-[11px] text-slate-500">
                      {liveSelectedUnit.email || 'Email belum diisi'}
                      {liveSelectedUnit.foundedYear ? ` · Berdiri ${liveSelectedUnit.foundedYear}` : ''}
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                    <span className="text-slate-400 block">Ketua IPNU</span>
                    <strong className="text-slate-900">{liveSelectedUnit.leaderIpnu || '-'}</strong>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                    <span className="text-slate-400 block">Ketua IPPNU</span>
                    <strong className="text-slate-900">{liveSelectedUnit.leaderIppnu || '-'}</strong>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                    <span className="text-slate-400 block">Alamat Sekretariat</span>
                    <span className="text-slate-800">{liveSelectedUnit.address || 'Belum diisi'}</span>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                    <span className="text-slate-400 block">Nomor HP / WhatsApp</span>
                    <span className="text-slate-800">{liveSelectedUnit.phoneLeader || '-'}</span>
                  </div>
                </div>

                {/* Media Sosial Resmi Unit */}
                {(() => {
                  const igUrl = normalizeSocialUrl('instagram', liveSelectedUnit.socialLinks?.instagram);
                  const fbUrl = normalizeSocialUrl('facebook', liveSelectedUnit.socialLinks?.facebook);
                  const ytUrl = normalizeSocialUrl('youtube', liveSelectedUnit.socialLinks?.youtube);
                  const ttUrl = normalizeSocialUrl('tiktok', liveSelectedUnit.socialLinks?.tiktok);
                  const filledCount = countUnitSocialLinks(liveSelectedUnit.socialLinks);
                  return (
                    <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-slate-700 flex items-center gap-1.5">
                          <Share2 className="w-3.5 h-3.5 text-emerald-600" />
                          <span>Media Sosial Resmi ({filledCount}/4)</span>
                        </span>
                        <span className="text-[10px] font-semibold text-emerald-700">
                          Masuk nilai keaktifan unit
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {igUrl && (
                          <a
                            href={igUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-pink-700 hover:bg-pink-50 font-semibold text-[11px] transition"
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
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-blue-700 hover:bg-blue-50 font-semibold text-[11px] transition"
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
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-red-700 hover:bg-red-50 font-semibold text-[11px] transition"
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
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-slate-800 hover:bg-slate-100 font-semibold text-[11px] transition"
                          >
                            <Share2 className="w-3.5 h-3.5" />
                            <span>TikTok</span>
                          </a>
                        )}
                        {filledCount === 0 && (
                          <span className="text-slate-400 italic text-[11px]">
                            Belum ada akun media sosial yang ditambahkan.
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })()}

                {liveSelectedUnit.historySummary && (
                  <div className="p-4 bg-emerald-50 rounded-xl border border-emerald-200 text-emerald-950">
                    <strong className="block mb-1">Catatan Sejarah Singkat:</strong>
                    <p>{liveSelectedUnit.historySummary}</p>
                  </div>
                )}
              </div>
            )}

            {/* Tab 2: Data Pengurus */}
            {activeDetailTab === 'pengurus' && (
              <div className="space-y-3">
                <div className="flex justify-between items-center text-xs">
                  <span className="font-semibold text-slate-700">
                    Total Pengurus: <strong>{activeOfficers.length || liveSelectedUnit.officersCount}</strong>
                  </span>
                </div>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden text-xs">
                  <div className="p-3 bg-slate-50 font-bold text-slate-700 flex justify-between">
                    <span>Ketua IPNU: {liveSelectedUnit.leaderIpnu}</span>
                    <span className="text-emerald-700">Mandat Sah</span>
                  </div>
                  <div className="p-3 bg-slate-50 font-bold text-slate-700 flex justify-between">
                    <span>Ketua IPPNU: {liveSelectedUnit.leaderIppnu}</span>
                    <span className="text-emerald-700">Mandat Sah</span>
                  </div>
                  {activeOfficers.length > 0 ? (
                    activeOfficers.map((off) => {
                      const fallbackAvatar = getOfficerFallbackAvatar(off.organization);
                      return (
                        <div key={off.id} className="p-2.5 flex items-center justify-between gap-2 bg-white">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <img
                              src={resolveImageUrl(off.photoUrl || off.avatar, fallbackAvatar)}
                              alt={off.fullName}
                              referrerPolicy="no-referrer"
                              onError={(e) => handleImageError(e, fallbackAvatar)}
                              className="w-8 h-8 rounded-full object-cover border border-emerald-200 shrink-0"
                            />
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 truncate">{off.fullName}</div>
                              <div className="text-[11px] text-slate-500 truncate">
                                {off.position} • {off.organization}
                                {off.phone ? ` • ${off.phone}` : ''}
                              </div>
                            </div>
                          </div>
                          <span className="text-[11px] font-mono text-emerald-700 shrink-0">{off.nia || '-'}</span>
                        </div>
                      );
                    })
                  ) : (
                    <div className="p-3 text-slate-500 text-[11px] italic text-center">
                      Daftar lengkap anggota susunan pengurus sesuai SK/SP PC IPNU IPPNU Kabupaten Gresik.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Tab 3: Data Anggota */}
            {activeDetailTab === 'anggota' && (
              <div className="space-y-3 text-xs">
                <span className="font-semibold text-slate-700 block">
                  Anggota Terdaftar di Database ({activeMembers.length} Orang):
                </span>
                {activeMembers.length > 0 ? (
                  <div className="border border-slate-200 rounded-xl overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200">
                        <tr>
                          <th className="p-2.5">Nama</th>
                          <th className="p-2.5">NIA</th>
                          <th className="p-2.5">Sekolah / Pekerjaan</th>
                          <th className="p-2.5">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {activeMembers.map((m) => (
                          <tr key={m.id}>
                            <td className="p-2.5 font-bold">{m.fullName}</td>
                            <td className="p-2.5 font-mono text-emerald-700">{m.nia}</td>
                            <td className="p-2.5">{m.schoolOrOccupation || m.occupation}</td>
                            <td className="p-2.5">{m.membershipStatus}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="p-6 bg-slate-50 rounded-xl text-center text-slate-500">
                    Belum ada anggota terdaftar untuk unit ini.
                  </div>
                )}
              </div>
            )}

            {/* Tab 4: Data SP */}
            {activeDetailTab === 'sp' && (
              <div className="space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex justify-between items-center gap-2">
                    <div className="min-w-0">
                      <strong className="block text-slate-900 truncate">
                        SP IPNU: {liveSelectedUnit.spIpnuNumber || 'Belum Terbit'}
                      </strong>
                      <span className="text-slate-500">Status: {liveSelectedUnit.spIpnuStatus}</span>
                    </div>
                    <span className="px-2.5 py-1 rounded-md bg-emerald-100 text-emerald-800 font-bold shrink-0">
                      {liveSelectedUnit.spIpnuStatus}
                    </span>
                  </div>

                  <div className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 flex justify-between items-center gap-2">
                    <div className="min-w-0">
                      <strong className="block text-slate-900 truncate">
                        SP IPPNU: {liveSelectedUnit.spIppnuNumber || 'Belum Terbit'}
                      </strong>
                      <span className="text-slate-500">Status: {liveSelectedUnit.spIppnuStatus}</span>
                    </div>
                    <span className="px-2.5 py-1 rounded-md bg-emerald-100 text-emerald-800 font-bold shrink-0">
                      {liveSelectedUnit.spIppnuStatus}
                    </span>
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800 flex items-center gap-1.5">
                      <FileText className="w-3.5 h-3.5 text-emerald-600" />
                      <span>Riwayat Dokumen SP ({activeSps.length} Dokumen)</span>
                    </span>
                  </div>

                  {activeSps.length > 0 ? (
                    <div className="space-y-2.5">
                      {activeSps.map((sp) => {
                        const hasSafeLink = isSafeFileUrl(sp.fileUrl);
                        const statusBadge =
                          sp.status === 'AKTIF'
                            ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                            : sp.status === 'MENUNGGU_VERIFIKASI'
                            ? 'bg-amber-100 text-amber-800 border-amber-200'
                            : 'bg-red-100 text-red-800 border-red-200';
                        return (
                          <div
                            key={sp.id}
                            className="p-3.5 bg-white rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold text-[10px]">
                                  {sp.organization}
                                </span>
                                <span className={`px-2 py-0.5 rounded-full border font-bold text-[10px] ${statusBadge}`}>
                                  {sp.status}
                                </span>
                              </div>
                              <div className="font-mono font-bold text-slate-900 break-all">
                                {sp.spNumber || 'Nomor SP belum tercatat'}
                              </div>
                              <div className="text-[11px] text-slate-500">
                                Terbit: {sp.validFrom || sp.legalizationDate || '-'} • Berlaku s/d:{' '}
                                <span className="font-mono text-slate-700">{sp.validUntil || '-'}</span>
                              </div>
                              {(sp.leaderName || sp.secretaryName) && (
                                <div className="text-[11px] text-slate-600">
                                  Ketua: <strong>{sp.leaderName || '-'}</strong>
                                  {sp.secretaryName ? ` • Sekretaris: ${sp.secretaryName}` : ''}
                                </div>
                              )}
                              {sp.verificationNotes && (
                                <div className="text-[11px] text-amber-800 bg-amber-50 px-2 py-1 rounded-lg border border-amber-200">
                                  Catatan: {sp.verificationNotes}
                                </div>
                              )}
                            </div>

                            <div className="shrink-0">
                              {hasSafeLink ? (
                                <a
                                  href={sp.fileUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] transition"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                  <span>Pratinjau SP</span>
                                </a>
                              ) : (
                                <span className="inline-block px-2.5 py-1 rounded-lg bg-slate-100 text-slate-500 text-[10px] font-medium">
                                  {sp.fileName ? `${sp.fileName} (tautan belum tersedia)` : 'Berkas belum dilampirkan'}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="p-5 bg-slate-50 rounded-xl border border-slate-200 text-center text-slate-500">
                      Belum ada dokumen SP yang terhubung ke pangkalan ini.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Tab 5: Kegiatan */}
            {activeDetailTab === 'kegiatan' && (
              <div className="space-y-3 text-xs">
                {activeActs.length > 0 ? (
                  activeActs.map((act) => (
                    <div key={act.id} className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex justify-between">
                      <div>
                        <strong className="block text-slate-900">{act.title}</strong>
                        <span className="text-slate-500">{act.date} • {act.location}</span>
                      </div>
                      <span className="text-emerald-700 font-bold">{act.category}</span>
                    </div>
                  ))
                ) : (
                  <div className="p-6 bg-slate-50 rounded-xl text-center text-slate-500">
                    Belum ada laporan kegiatan spesifik pangkalan ini.
                  </div>
                )}
              </div>
            )}

            {/* Tab 6: Dokumentasi */}
            {activeDetailTab === 'dokumentasi' && (
              <div className="text-xs">
                <div className="grid grid-cols-3 gap-3">
                  {activeActs.some((a) => a.imageUrl || a.coverImage) ? (
                    activeActs
                      .filter((a) => a.imageUrl || a.coverImage)
                      .map((act) => (
                        <div key={act.id} className="aspect-video bg-slate-100 rounded-xl border border-slate-200 overflow-hidden relative group">
                          <img
                            src={resolveImageUrl(act.imageUrl || act.coverImage, LOCAL_FALLBACK_IMAGES.activity)}
                            alt={act.title}
                            referrerPolicy="no-referrer"
                            onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.activity)}
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute inset-x-0 bottom-0 bg-black/60 text-white p-1.5 text-[10px] font-medium truncate">
                            {act.title}
                          </div>
                        </div>
                      ))
                  ) : (
                    <div className="col-span-3 p-6 bg-slate-50 rounded-xl border border-slate-200 text-center text-slate-500">
                      <img
                        src={LOCAL_FALLBACK_IMAGES.activity}
                        alt="Belum ada dokumentasi"
                        className="w-40 aspect-video object-cover rounded-lg mx-auto mb-2 opacity-80"
                      />
                      Belum ada foto dokumentasi kegiatan yang diunggah untuk pangkalan ini.
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Tab 7: Statistik */}
            {activeDetailTab === 'statistik' && (
              <div className="grid grid-cols-3 gap-3 text-center text-xs">
                <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-200">
                  <span className="text-emerald-700 block">Indeks Kelengkapan</span>
                  <strong className="text-2xl font-black text-emerald-950">{liveSelectedUnit.completenessScore}%</strong>
                </div>
                <div className="p-4 bg-teal-50 rounded-2xl border border-teal-200">
                  <span className="text-teal-700 block">Total Anggota</span>
                  <strong className="text-2xl font-black text-teal-950">{liveSelectedUnit.membersCount}</strong>
                </div>
                <div className="p-4 bg-blue-50 rounded-2xl border border-blue-200">
                  <span className="text-blue-700 block">Agenda Terlaksana</span>
                  <strong className="text-2xl font-black text-blue-950">{liveSelectedUnit.activitiesCount}</strong>
                </div>
              </div>
            )}

            {/* Tab 8: Riwayat Update */}
            {activeDetailTab === 'riwayat' && (
              <div className="space-y-2 text-xs">
                {activeLogs.length > 0 ? (
                  activeLogs.slice(0, 5).map((log) => (
                    <div key={log.id} className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                      <div className="flex justify-between font-mono text-slate-400 text-[10px]">
                        <span>{log.timestamp}</span>
                        <span>{log.userName}</span>
                      </div>
                      <div className="font-semibold text-slate-800 mt-1">
                        {log.action}: {log.details || log.target}
                      </div>
                    </div>
                  ))
                ) : (
                  <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                    <div className="flex justify-between font-mono text-slate-400 text-[10px]">
                      <span>{liveSelectedUnit.lastUpdated}</span>
                      <span>Sistem PAC</span>
                    </div>
                    <div className="font-semibold text-slate-800 mt-1">
                      Sinkronisasi skor kelengkapan administrasi otomatis
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-col sm:flex-row items-center gap-2 pt-2 border-t border-slate-100">
              <a
                href={buildWaConfirmationUrl(liveSelectedUnit)}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full sm:flex-1 py-2.5 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center justify-center gap-2 shadow-xs transition"
              >
                <MessageCircle className="w-4 h-4" />
                <span>Konfirmasi Pengisian Data ke WhatsApp PAC</span>
              </a>
              <button
                onClick={() => setDetailModalOpen(false)}
                className="w-full sm:w-auto px-5 py-2.5 rounded-xl border border-slate-300 font-semibold text-xs text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Tutup Rincian
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Add / Edit Unit Modal */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title={selectedUnit ? 'Edit Data Pangkalan Ranting/PK' : 'Tambah Pangkalan Baru'}
        subtitle="Konfigurasi unit organisasi dan status legalitas"
        maxWidth="xl"
      >
        <form onSubmit={handleSaveUnit} className="space-y-4">
          {/* Foto Profil / Logo Pangkalan */}
          <div className="flex flex-col sm:flex-row items-center gap-3.5 p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="w-16 h-16 rounded-xl overflow-hidden border border-slate-200 bg-white flex items-center justify-center shrink-0">
              {formUnit.logo ? (
                <img
                  src={resolveImageUrl(formUnit.logo, LOCAL_FALLBACK_IMAGES.logo)}
                  alt="Preview foto profil unit"
                  referrerPolicy="no-referrer"
                  onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.logo)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Camera className="w-5 h-5 text-slate-400" />
              )}
            </div>
            <div className="flex-1 w-full space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold cursor-pointer">
                  {isUploadingLogo ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  <span>{isUploadingLogo ? 'Mengunggah...' : 'Upload Foto Profil'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={isUploadingLogo}
                    onChange={handleLogoFileChange}
                    className="hidden"
                  />
                </label>
                {formUnit.logo && (
                  <button
                    type="button"
                    onClick={() => setFormUnit((prev) => ({ ...prev, logo: '' }))}
                    className="px-2.5 py-1.5 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 text-[11px] font-semibold cursor-pointer"
                  >
                    Hapus Foto
                  </button>
                )}
              </div>
              <input
                type="text"
                value={formUnit.logo}
                onChange={(e) => setFormUnit({ ...formUnit, logo: e.target.value })}
                placeholder="Atau tempel URL foto / link Google Drive"
                className="w-full px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-[11px] focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Lengkap Unit *
                {isBranchUser && !!selectedUnit && (
                  <span className="ml-1.5 text-[10px] font-medium text-slate-500">
                    (Terkunci oleh Admin PAC)
                  </span>
                )}
              </label>
              <input
                type="text"
                required
                readOnly={isBranchUser && !!selectedUnit}
                disabled={isBranchUser && !!selectedUnit}
                value={isBranchUser && selectedUnit ? selectedUnit.name : formUnit.name}
                onChange={(e) => {
                  if (isBranchUser && selectedUnit) return;
                  setFormUnit({ ...formUnit, name: e.target.value });
                }}
                placeholder="Contoh: PR IPNU IPPNU Sumber"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500 read-only:bg-slate-100 read-only:text-slate-600 disabled:bg-slate-100 disabled:text-slate-500 disabled:cursor-not-allowed"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Jenis Pangkalan *
              </label>
              <select
                value={formUnit.type}
                onChange={(e) => setFormUnit({ ...formUnit, type: e.target.value as any })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
              >
                <option value="RANTING">Pimpinan Ranting (Desa)</option>
                <option value="KOMISARIAT">Pimpinan Komisariat (Sekolah/Madrasah)</option>
              </select>
            </div>

            <div className={isBranchUser ? 'sm:col-span-2' : ''}>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Desa / Asal Lembaga *
              </label>
              <input
                type="text"
                required
                value={formUnit.villageOrSchool}
                onChange={(e) => setFormUnit({ ...formUnit, villageOrSchool: e.target.value })}
                placeholder="Contoh: Desa Sumber atau MA Maarif"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            {!isBranchUser && (
              <>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Status Keaktifan Organisasi *
                  </label>
                  <select
                    value={formUnit.activeStatus}
                    onChange={(e) => setFormUnit({ ...formUnit, activeStatus: e.target.value as any })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500 font-bold"
                  >
                    <option value="AKTIF">Aktif Beroperasi</option>
                    <option value="PERLU_PERHATIAN">Perlu Perhatian</option>
                    <option value="TIDAK_AKTIF">Tidak Aktif</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nama Ketua IPNU
                  </label>
                  <input
                    type="text"
                    value={formUnit.leaderIpnu}
                    onChange={(e) => setFormUnit({ ...formUnit, leaderIpnu: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nama Ketua IPPNU
                  </label>
                  <input
                    type="text"
                    value={formUnit.leaderIppnu}
                    onChange={(e) => setFormUnit({ ...formUnit, leaderIppnu: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              </>
            )}
          </div>

          {isBranchUser && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-600 leading-relaxed">
              Status keaktifan ditentukan oleh Admin PAC berdasarkan statistik penilaian &amp; kelengkapan database. Nama Ketua IPNU &amp; IPPNU otomatis tersinkron dari data yang diinput pada menu <strong>Database Anggota</strong>. Catatan pembinaan dari PAC akan tampil di Dashboard jika ada.
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Alamat Sekretariat
              </label>
              <input
                type="text"
                value={formUnit.address}
                onChange={(e) => setFormUnit({ ...formUnit, address: e.target.value })}
                placeholder="Contoh: Gedung MWCNU / Balai Desa RT 02"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                No. HP / WhatsApp
              </label>
              <input
                type="text"
                value={formUnit.phoneLeader}
                onChange={(e) => setFormUnit({ ...formUnit, phoneLeader: e.target.value })}
                placeholder="08xx..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Email Resmi
              </label>
              <input
                type="email"
                value={formUnit.email}
                onChange={(e) => setFormUnit({ ...formUnit, email: e.target.value })}
                placeholder="ranting@email.com"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-emerald-50/60 border border-emerald-200/80 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                <Share2 className="w-3.5 h-3.5 text-emerald-700" />
                <span>Media Sosial Resmi Ranting / PK</span>
              </div>
              <span className="text-[10px] font-semibold text-emerald-700">
                {countUnitSocialLinks(formUnit.socialLinks)}/4 terisi · Bobot keaktifan {socialWeight}%
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-700 mb-1">
                  <Instagram className="w-3.5 h-3.5 text-pink-600" />
                  <span>Instagram (IG)</span>
                </label>
                <input
                  type="text"
                  value={formUnit.socialLinks.instagram}
                  onChange={(e) =>
                    setFormUnit({
                      ...formUnit,
                      socialLinks: { ...formUnit.socialLinks, instagram: e.target.value },
                    })
                  }
                  placeholder="@pr_ipnuippnu atau https://instagram.com/..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-700 mb-1">
                  <Facebook className="w-3.5 h-3.5 text-blue-600" />
                  <span>Facebook (FB)</span>
                </label>
                <input
                  type="text"
                  value={formUnit.socialLinks.facebook}
                  onChange={(e) =>
                    setFormUnit({
                      ...formUnit,
                      socialLinks: { ...formUnit.socialLinks, facebook: e.target.value },
                    })
                  }
                  placeholder="nama halaman atau https://facebook.com/..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-700 mb-1">
                  <Youtube className="w-3.5 h-3.5 text-red-600" />
                  <span>YouTube (YT)</span>
                </label>
                <input
                  type="text"
                  value={formUnit.socialLinks.youtube}
                  onChange={(e) =>
                    setFormUnit({
                      ...formUnit,
                      socialLinks: { ...formUnit.socialLinks, youtube: e.target.value },
                    })
                  }
                  placeholder="@channel atau https://youtube.com/..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="flex items-center gap-1 text-[11px] font-semibold text-slate-700 mb-1">
                  <Share2 className="w-3.5 h-3.5 text-slate-700" />
                  <span>TikTok</span>
                </label>
                <input
                  type="text"
                  value={formUnit.socialLinks.tiktok}
                  onChange={(e) =>
                    setFormUnit({
                      ...formUnit,
                      socialLinks: { ...formUnit.socialLinks, tiktok: e.target.value },
                    })
                  }
                  placeholder="@akun atau https://tiktok.com/@..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>
          </div>

          {!isBranchUser && (
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Catatan Pembinaan / Evaluasi PAC
              </label>
              <textarea
                rows={2}
                value={formUnit.statusNotes}
                onChange={(e) => setFormUnit({ ...formUnit, statusNotes: e.target.value })}
                placeholder="Catatan aktivitas, kepengurusan, atau koordinasi..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500 resize-none"
              />
            </div>
          )}

          <div className="pt-4 border-t border-slate-200 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsAddModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs"
            >
              {selectedUnit ? 'Simpan Perubahan' : 'Buat Pangkalan'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirm */}
      <ConfirmModal
        isOpen={!!deleteTargetId}
        onClose={() => setDeleteTargetId(null)}
        onConfirm={() => {
          if (deleteTargetId) {
            deleteUnit(deleteTargetId);
            setDeleteTargetId(null);
          }
        }}
        title="Hapus Data Pangkalan"
        message="Apakah Anda yakin ingin menghapus data ranting/komisariat ini? Seluruh data yang terkait akan terpengaruh."
        confirmLabel="Ya, Hapus Pangkalan"
        variant="danger"
      />

      {/* Modal Upload SP Khusus PAC */}
      <Modal
        isOpen={isPacSpModalOpen}
        onClose={() => {
          if (!isUploadingPacSp) setIsPacSpModalOpen(false);
        }}
        title={`Upload SP Khusus PAC (${pacSpForm.organization})`}
        subtitle="Arsip resmi PAC IPNU IPPNU Kecamatan Dukun (terpisah dari skor Ranting/PK)"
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
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono"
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
