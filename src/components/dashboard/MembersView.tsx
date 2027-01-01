import React, { useState, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { Modal } from '../common/Modal';
import { ConfirmModal } from '../common/ConfirmModal';
import { Member, MemberDocument, MemberDocumentCategory } from '../../types';
import {
  getOfficerFallbackAvatar,
  getUserScopeId,
  handleImageError,
  isBranchRole,
  LOCAL_FALLBACK_IMAGES,
  normalizeDriveImageUrl,
  resolveImageUrl,
  resolveMemberPhotoUrl,
} from '../../utils/rbac';
import {
  formatFileSize,
  getSafeDriveViewUrl,
  uploadMediaFile,
} from '../../lib/mediaUpload';
import {
  Users,
  UserPlus,
  Search,
  Filter,
  Download,
  Upload,
  CreditCard,
  Edit,
  Trash2,
  Phone,
  Camera,
  X,
  Printer,
  ShieldCheck,
  CheckCircle2,
  Sparkles,
  Lock,
  FileText,
  ExternalLink,
} from 'lucide-react';
import { exportMembersToPdf } from '../../utils/pdfExport';

const MEMBER_EDUCATION_OPTIONS = [
  'MI',
  'MTs/SMP',
  'MA/SMK/SMA',
  'D1–D3',
  'D4/S1',
  'S2',
  'S3',
];

export const MembersView: React.FC = () => {
  const {
    members,
    units,
    currentUser,
    addMember,
    updateMember,
    deleteMember,
    bulkAddMembers,
    showToast,
    settings,
    fetchWithAuth,
  } = useApp();
  const [isExportingPdf, setIsExportingPdf] = useState(false);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [isUploadingDoc, setIsUploadingDoc] = useState(false);
  const [isUploadingKaderisasiDoc, setIsUploadingKaderisasiDoc] = useState(false);
  const [docCategory, setDocCategory] = useState<MemberDocumentCategory>('KTP / Kartu Pelajar');
  const [docNotes, setDocNotes] = useState('');

  const isBranchUser = isBranchRole(currentUser);
  const targetUnitId = getUserScopeId(currentUser);
  const targetUnitName = currentUser?.targetUnitName;

  // Search & Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [unitFilter, setUnitFilter] = useState<string>(isBranchUser ? targetUnitId : 'ALL');
  const [genderFilter, setGenderFilter] = useState<'ALL' | 'L' | 'P'>('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | string>('ALL');

  // Modals
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [isKtaModalOpen, setIsKtaModalOpen] = useState(false);
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
  const kaderisasiDocInputRef = useRef<HTMLInputElement>(null);

  // Form state
  const [formData, setFormData] = useState({
    fullName: '',
    nia: '',
    nik: '',
    gender: 'L' as 'L' | 'P',
    birthPlace: 'Gresik',
    birthDate: '2006-01-01',
    address: '',
    phone: '',
    schoolOrOccupation: '',
    educationLevel: '',
    unitId: isBranchUser && targetUnitId ? targetUnitId : units[0]?.id || '',
    membershipStatus: 'Aktif',
    position: 'Anggota',
    lastKaderisasi: 'MAKESTA' as 'MAKESTA' | 'LAKMUD' | 'LAKUT' | 'BELUM',
    kaderisasiYear: String(new Date().getFullYear()),
    joinYear: new Date().getFullYear(),
    avatar: '',
    avatarFileId: '',
    avatarViewUrl: '',
    documents: [] as MemberDocument[],
  });

  // Bulk import state
  const [bulkCsvText, setBulkCsvText] = useState('');

  // Scoped members: if branch user, strictly lock to own scopeId (fail closed)
  const availableMembers = isBranchUser
    ? targetUnitId
      ? members.filter((m) => m.unitId === targetUnitId)
      : []
    : members;

  const filteredMembers = availableMembers.filter((m) => {
    const matchesSearch =
      m.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.nia.toLowerCase().includes(searchQuery.toLowerCase()) ||
      m.address.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (m.occupation && m.occupation.toLowerCase().includes(searchQuery.toLowerCase()));

    const matchesUnit = unitFilter === 'ALL' || m.unitId === unitFilter;
    const matchesGender = genderFilter === 'ALL' || m.gender === genderFilter;
    const matchesStatus = statusFilter === 'ALL';

    return matchesSearch && matchesUnit && matchesGender && matchesStatus;
  });

  // Compress & upload avatar to Google Drive (use branch-allowed 'gallery' folder for Ranting/PK)
  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setIsUploadingAvatar(true);
      showToast('Mengompres & mengunggah pas foto ke Google Drive...', 'info');
      const uploaded = await uploadMediaFile({
        file,
        folder: isBranchUser ? 'gallery' : 'avatars',
        entityId: selectedMember?.id || formData.nia || formData.fullName || 'member',
        fetchWithAuth,
        maxWidth: 1280,
        quality: 0.82,
      });
      setFormData((prev) => ({
        ...prev,
        avatar: uploaded.url || uploaded.viewUrl,
        avatarFileId: uploaded.fileId,
        avatarViewUrl: uploaded.viewUrl,
      }));
      showToast('Pas foto berhasil diunggah ke Google Drive', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Gagal mengunggah pas foto ke Google Drive', 'error');
    } finally {
      setIsUploadingAvatar(false);
    }
  };

  // Upload optional kaderisasi certificate/document (PDF/JPG/PNG/WebP)
  const handleKaderisasiDocUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setIsUploadingKaderisasiDoc(true);
      showToast('Mengunggah berkas kaderisasi ke Google Drive...', 'info');
      const uploaded = await uploadMediaFile({
        file,
        folder: 'sp-docs',
        entityId: `${selectedMember?.id || formData.nia || 'kader'}-kaderisasi`,
        fetchWithAuth,
      });
      const kaderLabel = `Kaderisasi ${formData.lastKaderisasi}${formData.kaderisasiYear ? ` (${formData.kaderisasiYear})` : ''}`;
      const newDoc: MemberDocument = {
        id: 'mkad-' + Date.now(),
        name: uploaded.name || file.name,
        category: 'Sertifikat',
        fileId: uploaded.fileId,
        url: uploaded.url,
        viewUrl: uploaded.viewUrl,
        downloadUrl: uploaded.downloadUrl,
        mimeType: uploaded.mimeType,
        size: uploaded.size,
        uploadedAt: uploaded.uploadedAt,
        notes: kaderLabel,
      };
      setFormData((prev) => ({
        ...prev,
        documents: [
          ...prev.documents.filter((d) => !String(d.notes || '').startsWith('Kaderisasi ')),
          newDoc,
        ],
      }));
      showToast(`Berkas kaderisasi ${newDoc.name} berhasil disimpan`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Gagal mengunggah berkas kaderisasi', 'error');
    } finally {
      setIsUploadingKaderisasiDoc(false);
    }
  };

  // Upload member document (PDF/JPG/PNG/WebP) to private Drive sp-docs folder
  const handleDocumentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setIsUploadingDoc(true);
      showToast('Mengunggah berkas anggota ke Google Drive (privat)...', 'info');
      const uploaded = await uploadMediaFile({
        file,
        folder: 'sp-docs',
        entityId: selectedMember?.id || formData.nia || 'member-doc',
        fetchWithAuth,
      });
      const newDoc: MemberDocument = {
        id: 'mdoc-' + Date.now(),
        name: uploaded.name || file.name,
        category: docCategory,
        fileId: uploaded.fileId,
        url: uploaded.url,
        viewUrl: uploaded.viewUrl,
        downloadUrl: uploaded.downloadUrl,
        mimeType: uploaded.mimeType,
        size: uploaded.size,
        uploadedAt: uploaded.uploadedAt,
        notes: docNotes.trim() || undefined,
      };
      setFormData((prev) => ({
        ...prev,
        documents: [...prev.documents, newDoc],
      }));
      setDocNotes('');
      showToast(`Berkas ${newDoc.name} berhasil disimpan di Google Drive`, 'success');
    } catch (err: any) {
      showToast(err?.message || 'Gagal mengunggah berkas anggota ke Google Drive', 'error');
    } finally {
      setIsUploadingDoc(false);
    }
  };

  // Open add modal
  const generateUniqueNia2026 = (): string => {
    const existing = new Set(members.map((m) => String(m.nia || '').trim()).filter(Boolean));
    let candidate = '';
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const rand = Math.floor(1000 + Math.random() * 9000);
      candidate = `35.25.04.2026.${rand}`;
      if (!existing.has(candidate)) return candidate;
    }
    return `35.25.04.2026.${String(Date.now()).slice(-4)}`;
  };

  const handleOpenAdd = () => {
    setSelectedMember(null);
    setDocNotes('');
    setFormData({
      fullName: '',
      nia: generateUniqueNia2026(),
      nik: '',
      gender: 'L',
      birthPlace: 'Gresik',
      birthDate: '2006-05-10',
      address: '',
      phone: '',
      schoolOrOccupation: '',
      educationLevel: '',
      unitId: isBranchUser && targetUnitId ? targetUnitId : units[0]?.id || '',
      membershipStatus: 'Aktif',
      position: 'Anggota',
      lastKaderisasi: 'MAKESTA',
      kaderisasiYear: String(new Date().getFullYear()),
      joinYear: new Date().getFullYear(),
      avatar: '',
      avatarFileId: '',
      avatarViewUrl: '',
      documents: [],
    });
    setIsAddModalOpen(true);
  };

  // Open edit modal
  const handleOpenEdit = (m: Member) => {
    // Branch user can only edit their own members
    if (isBranchUser && m.unitId !== targetUnitId) {
      showToast('Anda hanya memiliki izin mengedit data anggota pangkalan sendiri', 'error');
      return;
    }
    setSelectedMember(m);
    setDocNotes('');
    setFormData({
      fullName: m.fullName,
      nia: m.nia,
      nik: m.nik || '',
      gender: m.gender,
      birthPlace: m.birthPlace,
      birthDate: m.birthDate,
      address: m.address,
      phone: m.phone || '',
      schoolOrOccupation: m.occupation || m.schoolOrOccupation || '',
      educationLevel: m.educationLevel || '',
      unitId: m.unitId,
      membershipStatus: m.membershipStatus || 'Aktif',
      position: m.position || 'Anggota',
      lastKaderisasi: m.lastKaderisasi || 'MAKESTA',
      kaderisasiYear: m.kaderisasiYear || String(m.joinYear || new Date().getFullYear()),
      joinYear: Number(m.kaderisasiYear) || m.joinYear || new Date().getFullYear(),
      avatar: resolveMemberPhotoUrl(m, ''),
      avatarFileId: m.avatarFileId || '',
      avatarViewUrl: m.avatarViewUrl || '',
      documents: Array.isArray(m.documents) ? m.documents : [],
    });
    setIsAddModalOpen(true);
  };

  const handleSaveMember = (e: React.FormEvent) => {
    e.preventDefault();
    const assignedUnitId = isBranchUser ? targetUnitId : formData.unitId;
    const assignedUnit = units.find((u) => u.id === assignedUnitId);
    if (!assignedUnit) {
      showToast('Pangkalan ranting/PK belum terhubung pada akun Anda', 'error');
      return;
    }

    const cleanYear = formData.kaderisasiYear.trim() || String(formData.joinYear || new Date().getFullYear());
    const cleanPosition = formData.position.trim() || 'Anggota';

    if (selectedMember) {
      updateMember(selectedMember.id, {
        fullName: formData.fullName,
        nia: formData.nia,
        nik: formData.nik,
        gender: formData.gender,
        birthPlace: formData.birthPlace,
        birthDate: formData.birthDate,
        address: formData.address,
        phone: formData.phone,
        unitId: assignedUnit.id,
        unitName: assignedUnit.name,
        occupation: formData.educationLevel || formData.schoolOrOccupation,
        educationLevel: formData.educationLevel || undefined,
        position: cleanPosition,
        lastKaderisasi: formData.lastKaderisasi,
        kaderisasiYear: cleanYear,
        membershipStatus: formData.membershipStatus,
        avatar: normalizeDriveImageUrl(formData.avatar) || formData.avatar.trim(),
        avatarFileId: formData.avatarFileId || '',
        avatarViewUrl: formData.avatarViewUrl || '',
        documents: formData.documents,
      });
    } else {
      const res = addMember({
        fullName: formData.fullName,
        nia: formData.nia,
        nik: formData.nik,
        gender: formData.gender,
        birthPlace: formData.birthPlace,
        birthDate: formData.birthDate,
        address: formData.address,
        phone: formData.phone,
        unitId: assignedUnit.id,
        unitName: assignedUnit.name,
        occupation: formData.educationLevel || formData.schoolOrOccupation,
        educationLevel: formData.educationLevel || undefined,
        position: cleanPosition,
        lastKaderisasi: formData.lastKaderisasi,
        kaderisasiYear: cleanYear,
        membershipStatus: formData.membershipStatus,
        avatar: normalizeDriveImageUrl(formData.avatar) || formData.avatar.trim(),
        avatarFileId: formData.avatarFileId || '',
        avatarViewUrl: formData.avatarViewUrl || '',
        documents: formData.documents,
      });
      if (!res.success) return;
    }
    setIsAddModalOpen(false);
  };

  const handleExportCsv = () => {
    const headers = [
      'ID',
      'Nama Lengkap',
      'NIA',
      'Gender',
      'Pangkalan',
      'Tempat Lahir',
      'Tgl Lahir',
      'No HP/WA',
      'Alamat',
      'Jenjang Pendidikan',
    ];
    const rows = filteredMembers.map((m) => [
      m.id,
      `"${m.fullName}"`,
      `"${m.nia}"`,
      m.gender === 'L' ? 'IPNU' : 'IPPNU',
      `"${m.unitName}"`,
      `"${m.birthPlace}"`,
      m.birthDate,
      `"${m.phone || ''}"`,
      `"${m.address.replace(/"/g, '""')}"`,
      `"${m.educationLevel || m.occupation || ''}"`,
    ]);

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute(
      'download',
      `database_anggota_${isBranchUser ? targetUnitName || 'ranting' : 'pac_dukun'}_${new Date().toISOString().split('T')[0]}.csv`
    );
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('Data anggota berhasil diekspor ke CSV', 'success');
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">
              Database Kader Santri & Pelajar NU
            </h2>
            {isBranchUser && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                <Lock className="w-3 h-3 text-emerald-700" />
                <span>Data Khusus {targetUnitName || 'Ranting Anda'}</span>
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {isBranchUser
              ? `Manajemen data keanggotaan dan pencetakan KTA resmi pangkalan ${targetUnitName}`
              : 'Pusat data kader IPNU & IPPNU dari seluruh ranting desa dan komisariat se-Kecamatan Dukun'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={isExportingPdf || filteredMembers.length === 0}
            onClick={async () => {
              try {
                setIsExportingPdf(true);
                showToast('Menyiapkan dokumen PDF beserta pas foto anggota...', 'info');
                const scopeLabel = isBranchUser
                  ? targetUnitName || 'Pangkalan Ranting/PK'
                  : unitFilter !== 'ALL'
                  ? units.find((u) => u.id === unitFilter)?.name || 'Unit Terpilih'
                  : 'Seluruh Pangkalan PAC & Ranting/PK';
                await exportMembersToPdf(filteredMembers, settings, scopeLabel);
                showToast('PDF Data Real & Foto Anggota berhasil diunduh', 'success');
              } catch {
                showToast('Gagal mengekspor PDF', 'error');
              } finally {
                setIsExportingPdf(false);
              }
            }}
            className="px-3.5 py-2 rounded-xl bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
          >
            <FileText className="w-4 h-4" />
            <span>{isExportingPdf ? 'Memproses PDF...' : 'Export PDF (Data & Foto)'}</span>
          </button>

          <button
            onClick={handleExportCsv}
            className="px-3 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
          >
            <Download className="w-4 h-4 text-slate-500" />
            <span>Ekspor CSV</span>
          </button>

          <button
            onClick={() => setIsImportModalOpen(true)}
            className="px-3 py-2 rounded-xl border border-emerald-300 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 text-xs font-semibold flex items-center gap-1.5 transition"
          >
            <Upload className="w-4 h-4 text-emerald-600" />
            <span>Impor Data CSV</span>
          </button>

          <button
            onClick={handleOpenAdd}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition active:scale-95"
          >
            <UserPlus className="w-4 h-4" />
            <span>Input Anggota Baru</span>
          </button>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex-1 min-w-[240px] relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Cari nama anggota, NIA, alamat, atau sekolah..."
              className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
            />
          </div>

          {!isBranchUser && (
            <select
              value={unitFilter}
              onChange={(e) => setUnitFilter(e.target.value)}
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium bg-white text-slate-700 focus:outline-hidden"
            >
              <option value="ALL">Semua Ranting & PK ({units.length})</option>
              {units.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </select>
          )}

          <select
            value={genderFilter}
            onChange={(e) => setGenderFilter(e.target.value as any)}
            className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium bg-white text-slate-700 focus:outline-hidden"
          >
            <option value="ALL">Semua Gender</option>
            <option value="L">Laki-laki (IPNU)</option>
            <option value="P">Perempuan (IPPNU)</option>
          </select>

          <span className="text-xs font-semibold text-slate-500 ml-auto">
            Total: <strong>{filteredMembers.length}</strong> Kader Terdaftar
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
                <th className="py-3 px-4">Pas Foto & Nama</th>
                <th className="py-3 px-4">Gender</th>
                <th className="py-3 px-4">Pangkalan / Ranting</th>
                <th className="py-3 px-4">Jenjang Pendidikan</th>
                <th className="py-3 px-4">WhatsApp / HP</th>
                <th className="py-3 px-4 text-center">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredMembers.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    Tidak ada data anggota yang cocok dengan pencarian / filter.
                  </td>
                </tr>
              ) : (
                filteredMembers.map((member, index) => {
                  const isIpnu = member.gender === 'L';
                  const canEdit = !isBranchUser || member.unitId === targetUnitId;
                  return (
                    <tr key={member.id} className="hover:bg-slate-50/80 transition">
                      <td className="py-3 px-4 text-center text-slate-400 font-mono">
                        {index + 1}
                      </td>
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          {(() => {
                            const memberFallback = getOfficerFallbackAvatar(isIpnu ? 'IPNU' : 'IPPNU');
                            const memberPhotoSrc = resolveMemberPhotoUrl(member, '');
                            return memberPhotoSrc ? (
                              <img
                                key={memberPhotoSrc}
                                src={memberPhotoSrc}
                                alt={member.fullName}
                                loading="lazy"
                                decoding="async"
                                referrerPolicy="no-referrer"
                                onError={(e) => handleImageError(e, memberFallback)}
                                className="w-9 h-9 rounded-full object-cover object-top border border-slate-200 shadow-2xs shrink-0"
                              />
                            ) : (
                              <div className="w-9 h-9 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-500 font-bold text-xs shrink-0">
                                {member.fullName.charAt(0)}
                              </div>
                            );
                          })()}
                          <div>
                            <div className="font-bold text-slate-900 flex items-center gap-1.5 flex-wrap">
                              <span>{member.fullName}</span>
                              {member.position && member.position !== 'Anggota' && (
                                <span className="px-1.5 py-0.5 rounded bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-semibold">
                                  {member.position}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] nia-font font-semibold text-emerald-700 flex items-center gap-1.5 flex-wrap">
                              <span>{member.nia}</span>
                              {member.lastKaderisasi && (
                                <span className="font-sans text-[10px] text-slate-500">
                                  • {member.lastKaderisasi}
                                  {member.kaderisasiYear ? ` (${member.kaderisasiYear})` : ''}
                                </span>
                              )}
                              {member.documents && member.documents.length > 0 && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-sans font-semibold text-slate-500">
                                  <FileText className="w-3 h-3 text-emerald-600" />
                                  {member.documents.length}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`inline-block px-2 py-0.5 rounded-md font-bold text-[10px] uppercase ${
                            isIpnu ? 'bg-emerald-100 text-emerald-800' : 'bg-green-100 text-green-800'
                          }`}
                        >
                          {isIpnu ? 'IPNU' : 'IPPNU'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-700 font-medium">
                        {member.unitName}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        <div>{member.educationLevel || member.occupation || '-'}</div>
                        <div className="text-[11px] text-slate-400">Asal: {member.birthPlace}</div>
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-600">
                        {member.phone ? (
                          <a
                            href={`https://wa.me/${member.phone.replace(/[^0-9]/g, '')}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-emerald-700 hover:text-emerald-800 hover:underline"
                            title="Chat via WhatsApp"
                          >
                            <Phone className="w-3.5 h-3.5 text-emerald-600" />
                            <span>{member.phone}</span>
                          </a>
                        ) : (
                          <span className="text-slate-400">-</span>
                        )}
                      </td>
                      <td className="py-3 px-4 text-center">
                        <div className="flex items-center justify-center gap-1">
                          <button
                            onClick={() => {
                              setSelectedMember(member);
                              setIsKtaModalOpen(true);
                            }}
                            className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 transition cursor-pointer"
                            title="Cetak Kartu Tanda Anggota (KTA)"
                          >
                            <CreditCard className="w-4 h-4" />
                          </button>
                          {canEdit && (
                            <>
                              <button
                                onClick={() => handleOpenEdit(member)}
                                className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 transition cursor-pointer"
                                title="Edit Data Anggota"
                              >
                                <Edit className="w-4 h-4" />
                              </button>
                              <button
                                onClick={() => setDeleteTargetId(member.id)}
                                className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 transition cursor-pointer"
                                title="Hapus Anggota"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Member Modal */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title={selectedMember ? 'Edit Data Anggota' : 'Input Anggota Baru'}
        subtitle="Lengkapi data kader santri dan unggah pas foto resmi"
        maxWidth="2xl"
      >
        <form onSubmit={handleSaveMember} className="space-y-4">
          {/* Pas Foto Upload Area */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl">
            <label className="block text-xs font-bold text-slate-800 mb-2">
              Pas Foto Resmi Anggota (Ukuran 3x4 / 4x6)
            </label>
            <div className="flex items-center gap-4">
              {formData.avatar ? (
                <div className="relative group w-20 h-24 rounded-xl overflow-hidden border-2 border-emerald-500 shadow-sm shrink-0 bg-slate-100">
                  <img
                    key={normalizeDriveImageUrl(formData.avatar) || formData.avatar}
                    src={resolveImageUrl(
                      formData.avatar,
                      getOfficerFallbackAvatar(formData.gender === 'L' ? 'IPNU' : 'IPPNU')
                    )}
                    alt="Preview"
                    referrerPolicy="no-referrer"
                    onError={(e) =>
                      handleImageError(
                        e,
                        getOfficerFallbackAvatar(formData.gender === 'L' ? 'IPNU' : 'IPPNU')
                      )
                    }
                    className="w-full h-full object-cover object-top"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      setFormData({ ...formData, avatar: '', avatarFileId: '', avatarViewUrl: '' })
                    }
                    className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white"
                    title="Hapus Foto"
                  >
                    <X className="w-5 h-5 text-red-400" />
                  </button>
                </div>
              ) : (
                <div className="w-20 h-24 rounded-xl border-2 border-dashed border-slate-300 flex flex-col items-center justify-center text-slate-400 text-[10px] shrink-0 bg-white">
                  <Camera className="w-6 h-6 mb-1 text-slate-400" />
                  <span>Pas Foto</span>
                </div>
              )}

              <div className="space-y-2 flex-1">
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
                    disabled={isUploadingAvatar}
                    onClick={() => fileInputRef.current?.click()}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{isUploadingAvatar ? 'Mengunggah ke Drive...' : 'Upload Foto (Drive WebP)'}</span>
                  </button>
                  {formData.avatar && (
                    <button
                      type="button"
                      onClick={() =>
                        setFormData({
                          ...formData,
                          avatar: '',
                          avatarFileId: '',
                          avatarViewUrl: '',
                        })
                      }
                      className="px-3 py-1.5 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 text-xs font-semibold"
                    >
                      Hapus Foto
                    </button>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] text-slate-400">Atau masukkan URL:</span>
                  <input
                    type="url"
                    value={formData.avatar}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        avatar: e.target.value,
                        avatarFileId: '',
                        avatarViewUrl: '',
                      })
                    }
                    placeholder="https://contoh.com/foto.jpg"
                    className="flex-1 px-2.5 py-1 text-xs border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500"
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Lengkap Anggota *
              </label>
              <input
                type="text"
                required
                value={formData.fullName}
                onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                placeholder="Contoh: Muhammad Fatih"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nomor Induk Anggota (NIA) *
                {!selectedMember && (
                  <span className="ml-1.5 text-[10px] font-medium text-emerald-700">
                    (Otomatis &amp; Terkunci)
                  </span>
                )}
              </label>
              <input
                type="text"
                required
                readOnly={!selectedMember || isBranchUser}
                disabled={!selectedMember || isBranchUser}
                value={formData.nia}
                onChange={(e) => {
                  if (!selectedMember || isBranchUser) return;
                  setFormData({ ...formData, nia: e.target.value });
                }}
                placeholder="35.25.04.2026.0001"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs nia-font font-semibold focus:ring-2 focus:ring-emerald-500 read-only:bg-slate-100 read-only:text-slate-600 disabled:bg-slate-100 disabled:text-slate-600 disabled:cursor-not-allowed"
              />
              {!selectedMember && (
                <p className="text-[10px] text-slate-500 mt-1">
                  NIA digenerate otomatis oleh sistem dan akan tersimpan saat data disubmit.
                </p>
              )}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Organisasi / Gender *
              </label>
              <select
                value={formData.gender}
                onChange={(e) => setFormData({ ...formData, gender: e.target.value as any })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
              >
                <option value="L">Laki-laki (IPNU)</option>
                <option value="P">Perempuan (IPPNU)</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Pangkalan Ranting / PK *
              </label>
              <select
                disabled={isBranchUser}
                value={isBranchUser && targetUnitId ? targetUnitId : formData.unitId}
                onChange={(e) => setFormData({ ...formData, unitId: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100"
              >
                {units.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nomor WhatsApp Aktif
              </label>
              <input
                type="tel"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                placeholder="081234567890"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500 font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Jenjang Pendidikan
              </label>
              <select
                value={formData.educationLevel}
                onChange={(e) =>
                  setFormData({
                    ...formData,
                    educationLevel: e.target.value,
                    schoolOrOccupation: e.target.value,
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white focus:ring-2 focus:ring-emerald-500"
              >
                <option value="">-- Pilih Jenjang Pendidikan --</option>
                {MEMBER_EDUCATION_OPTIONS.map((lvl) => (
                  <option key={lvl} value={lvl}>
                    {lvl}
                  </option>
                ))}
                {formData.educationLevel &&
                  !MEMBER_EDUCATION_OPTIONS.includes(formData.educationLevel) && (
                    <option value={formData.educationLevel}>{formData.educationLevel}</option>
                  )}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tempat Lahir
              </label>
              <input
                type="text"
                value={formData.birthPlace}
                onChange={(e) => setFormData({ ...formData, birthPlace: e.target.value })}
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

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Jabatan dalam Ranting / PK *
              </label>
              <select
                value={formData.position}
                onChange={(e) => setFormData({ ...formData, position: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500 bg-white font-semibold"
              >
                <option value="Anggota">Anggota</option>
                <option value="Ketua">Ketua</option>
                <option value="Wakil Ketua">Wakil Ketua</option>
                <option value="Sekretaris">Sekretaris</option>
                <option value="Wakil Sekretaris">Wakil Sekretaris</option>
                <option value="Bendahara">Bendahara</option>
                <option value="Wakil Bendahara">Wakil Bendahara</option>
                <option value="Koordinator Departemen">Koordinator Departemen</option>
                <option value="Departemen / Bidang">Departemen / Bidang</option>
                {![
                  'Anggota',
                  'Ketua',
                  'Wakil Ketua',
                  'Sekretaris',
                  'Wakil Sekretaris',
                  'Bendahara',
                  'Wakil Bendahara',
                  'Koordinator Departemen',
                  'Departemen / Bidang',
                ].includes(formData.position) && (
                  <option value={formData.position}>{formData.position}</option>
                )}
              </select>
              {formData.position.toLowerCase().includes('ketua') &&
                !formData.position.toLowerCase().includes('wakil') && (
                  <p className="text-[10px] text-emerald-700 mt-1">
                    Otomatis tersinkron sebagai Ketua {formData.gender === 'L' ? 'IPNU' : 'IPPNU'} pada data pangkalan (menggantikan ketua sebelumnya).
                  </p>
                )}
            </div>
          </div>

          {/* Blok Kaderisasi: Tingkat, Tahun, Lampiran Berkas (Opsional) */}
          <div className="p-4 bg-emerald-50/60 border border-emerald-200/80 rounded-2xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <label className="block text-xs font-bold text-emerald-950">
                  Jenjang Kaderisasi Anggota
                </label>
                <p className="text-[11px] text-emerald-800/80">
                  Pilih tingkat kaderisasi, tahun pelaksanaan, dan lampiran sertifikat/berkas (opsional).
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Tingkat Kaderisasi
                </label>
                <select
                  value={formData.lastKaderisasi}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      lastKaderisasi: e.target.value as 'MAKESTA' | 'LAKMUD' | 'LAKUT' | 'BELUM',
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="MAKESTA">Makesta</option>
                  <option value="LAKMUD">Lakmud</option>
                  <option value="LAKUT">Lakut</option>
                  <option value="BELUM">Belum Kaderisasi</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Tahun Kaderisasi
                </label>
                <input
                  type="number"
                  min={1990}
                  max={2100}
                  value={formData.kaderisasiYear}
                  onChange={(e) => setFormData({ ...formData, kaderisasiYear: e.target.value })}
                  placeholder="Contoh: 2025"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-mono focus:ring-2 focus:ring-emerald-500"
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Berkas Kaderisasi (Opsional)
                </label>
                <input
                  type="file"
                  ref={kaderisasiDocInputRef}
                  accept=".pdf,application/pdf,image/*"
                  onChange={handleKaderisasiDocUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isUploadingKaderisasiDoc}
                  onClick={() => kaderisasiDocInputRef.current?.click()}
                  className="w-full px-3 py-2 rounded-xl bg-white border border-emerald-300 hover:bg-emerald-100/70 disabled:opacity-60 text-emerald-800 text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>
                    {isUploadingKaderisasiDoc ? 'Mengunggah...' : 'Unggah Sertifikat / Berkas'}
                  </span>
                </button>
              </div>
            </div>

            {formData.documents.some((d) => String(d.notes || '').startsWith('Kaderisasi ')) && (
              <div className="space-y-1.5">
                {formData.documents
                  .filter((d) => String(d.notes || '').startsWith('Kaderisasi '))
                  .map((doc) => {
                    const viewHref = getSafeDriveViewUrl(doc.viewUrl || doc.url, doc.fileId);
                    return (
                      <div
                        key={doc.id}
                        className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white border border-emerald-200 text-xs"
                      >
                        <div className="min-w-0 flex items-center gap-2">
                          <FileText className="w-4 h-4 text-emerald-600 shrink-0" />
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-800 truncate">{doc.name}</div>
                            <div className="text-[10px] text-emerald-700">
                              {doc.notes} • {formatFileSize(doc.size)}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {viewHref && (
                            <a
                              href={viewHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-[11px] font-semibold inline-flex items-center gap-1"
                            >
                              <ExternalLink className="w-3 h-3" />
                              <span>Buka</span>
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              setFormData((prev) => ({
                                ...prev,
                                documents: prev.documents.filter((d) => d.id !== doc.id),
                              }))
                            }
                            className="p-1 rounded-lg text-red-500 hover:bg-red-50 cursor-pointer"
                            title="Hapus berkas kaderisasi"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Alamat Lengkap Domisili
            </label>
            <textarea
              rows={2}
              value={formData.address}
              onChange={(e) => setFormData({ ...formData, address: e.target.value })}
              placeholder="Jalan, RT/RW, Dusun, Desa"
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500 resize-none"
            />
          </div>

          {/* Member Documents (Google Drive sp-docs private folder) */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <label className="block text-xs font-bold text-slate-800">
                  Berkas Anggota (Google Drive Privat · sp-docs)
                </label>
                <p className="text-[11px] text-slate-500">
                  KTP, Kartu Kader, Surat Tugas, atau SK/SP (PDF, JPG, PNG, WebP • maks 5 MB)
                </p>
              </div>
              <span className="text-[11px] font-semibold text-emerald-700">
                {formData.documents.length} Berkas
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={docCategory}
                onChange={(e) => setDocCategory(e.target.value as MemberDocumentCategory)}
                className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-medium"
              >
                <option value="KTP / Kartu Pelajar">KTP / Kartu Pelajar</option>
                <option value="Kartu Kader">Kartu Kader</option>
                <option value="Surat Tugas">Surat Tugas</option>
                <option value="SK / SP">SK / SP</option>
                <option value="Sertifikat">Sertifikat</option>
                <option value="Lainnya">Lainnya</option>
              </select>
              <input
                type="text"
                value={docNotes}
                onChange={(e) => setDocNotes(e.target.value)}
                placeholder="Catatan singkat (opsional)"
                className="px-2.5 py-1.5 rounded-xl border border-slate-300 bg-white text-xs"
              />
              <div>
                <input
                  type="file"
                  ref={docInputRef}
                  accept=".pdf,application/pdf,image/*"
                  onChange={handleDocumentUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isUploadingDoc}
                  onClick={() => docInputRef.current?.click()}
                  className="w-full px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isUploadingDoc ? 'Mengunggah...' : 'Unggah Berkas'}</span>
                </button>
              </div>
            </div>

            {formData.documents.length > 0 && (
              <div className="space-y-1.5">
                {formData.documents.map((doc) => {
                  const viewHref = getSafeDriveViewUrl(doc.viewUrl || doc.url, doc.fileId);
                  return (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-white border border-slate-200 text-xs"
                    >
                      <div className="min-w-0 flex items-center gap-2">
                        <FileText className="w-4 h-4 text-emerald-600 shrink-0" />
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-800 truncate">{doc.name}</div>
                          <div className="text-[10px] text-slate-500">
                            {doc.category} • {formatFileSize(doc.size)}
                            {doc.notes ? ` • ${doc.notes}` : ''}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {viewHref && (
                          <a
                            href={viewHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-2 py-1 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-[11px] font-semibold inline-flex items-center gap-1"
                          >
                            <ExternalLink className="w-3 h-3" />
                            <span>Buka</span>
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() =>
                            setFormData((prev) => ({
                              ...prev,
                              documents: prev.documents.filter((d) => d.id !== doc.id),
                            }))
                          }
                          className="p-1 rounded-lg text-red-500 hover:bg-red-50 cursor-pointer"
                          title="Hapus berkas dari daftar"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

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
              disabled={isUploadingAvatar || isUploadingDoc || isUploadingKaderisasiDoc}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold shadow-xs cursor-pointer"
            >
              {selectedMember ? 'Simpan Perubahan' : 'Tambah Anggota'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Digital KTA Modal */}
      {selectedMember && (
        <Modal
          isOpen={isKtaModalOpen}
          onClose={() => setIsKtaModalOpen(false)}
          title="Pratinjau Kartu Tanda Anggota (KTA)"
          subtitle="KTA Digital Resmi PAC IPNU IPPNU Kecamatan Dukun"
          maxWidth="lg"
        >
          <div className="space-y-4">
            <div className="relative w-full aspect-[1.586] rounded-2xl overflow-hidden shadow-xl border-2 border-emerald-600 bg-gradient-to-br from-emerald-800 via-emerald-700 to-green-900 text-white p-5 flex flex-col justify-between">
              {/* Card Header */}
              <div className="flex items-center justify-between pb-3 border-b border-white/20">
                <div className="flex items-center gap-2.5">
                  {settings.navbarLogoUrl || settings.logoUrl ? (
                    <img
                      src={settings.navbarLogoUrl || settings.logoUrl}
                      alt="Logo"
                      className="w-10 h-10 rounded-xl bg-white object-contain p-1 shadow-sm"
                    />
                  ) : (
                    <div className="w-10 h-10 rounded-xl bg-white text-emerald-800 font-bold flex items-center justify-center font-serif text-base shadow-sm">
                      NU
                    </div>
                  )}
                  <div>
                    <div className="text-[10px] font-bold tracking-wider uppercase text-amber-300">
                      KARTU TANDA ANGGOTA
                    </div>
                    <div className="text-sm font-extrabold tracking-tight">
                      {selectedMember.gender === 'L' ? 'IPNU' : 'IPPNU'} KECAMATAN DUKUN
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <span className="text-[9px] font-mono px-2 py-0.5 rounded-full bg-emerald-900/60 border border-emerald-400/40 text-emerald-200">
                    RESMI & TERVERIFIKASI
                  </span>
                </div>
              </div>

              {/* Card Body */}
              <div className="flex items-center gap-4 py-2">
                <div className="w-20 h-24 rounded-xl overflow-hidden bg-white/10 border border-white/30 shrink-0 shadow-inner flex items-center justify-center">
                  {(() => {
                    const ktaFallback = getOfficerFallbackAvatar(selectedMember.gender === 'L' ? 'IPNU' : 'IPPNU');
                    const ktaPhotoSrc = resolveMemberPhotoUrl(selectedMember, '');
                    return ktaPhotoSrc ? (
                      <img
                        key={ktaPhotoSrc}
                        src={ktaPhotoSrc}
                        alt={selectedMember.fullName}
                        referrerPolicy="no-referrer"
                        onError={(e) => handleImageError(e, ktaFallback)}
                        className="w-full h-full object-cover object-top"
                      />
                    ) : (
                      <div className="text-white/60 font-bold text-2xl">
                        {selectedMember.fullName.charAt(0)}
                      </div>
                    );
                  })()}
                </div>

                <div className="space-y-1 text-xs leading-tight">
                  <div className="text-base font-black text-white">{selectedMember.fullName}</div>
                  <div className="text-amber-300 nia-font text-[11px] font-bold">
                    NIA: {selectedMember.nia}
                  </div>
                  <div className="text-emerald-100 text-[11px]">{selectedMember.unitName}</div>
                  <div className="text-white/80 text-[10px] pt-1">
                    TTL: {selectedMember.birthPlace}, {selectedMember.birthDate}
                  </div>
                  {selectedMember.phone && (
                    <div className="text-white/70 text-[10px]">WA: {selectedMember.phone}</div>
                  )}
                </div>
              </div>

              {/* Card Footer */}
              <div className="pt-2 border-t border-white/20 flex items-center justify-between text-[9px] text-emerald-200">
                <div>PAC IPNU IPPNU DUKUN • KABUPATEN GRESIK</div>
                <div className="font-mono">BERLAKU: SEUMUR HIDUP</div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs"
              >
                <Printer className="w-4 h-4" />
                <span>Cetak Kartu (Print)</span>
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Bulk Import Modal */}
      <Modal
        isOpen={isImportModalOpen}
        onClose={() => setIsImportModalOpen(false)}
        title="Upload & Import Massal Data Anggota"
        subtitle="Salin dan tempel data CSV atau isi sesuai template"
        maxWidth="2xl"
      >
        <div className="space-y-4">
          <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-900 text-xs">
            <span className="font-bold block mb-1">Format Kolom CSV:</span>
            <code className="text-[11px] block nia-font bg-white p-2 rounded-lg border border-emerald-200 overflow-x-auto">
              NIA, Nama Lengkap, Gender(L/P), Tempat Lahir, Tgl Lahir(YYYY-MM-DD), Alamat, No HP, Jenjang Pendidikan
            </code>
          </div>

          <textarea
            rows={6}
            value={bulkCsvText}
            onChange={(e) => setBulkCsvText(e.target.value)}
            placeholder="35.25.04.2026.1001, Ahmad Fauzi, L, Gresik, 2006-03-12, Desa Dukun RT 01, 08123456789, MA/SMK/SMA"
            className="w-full px-3 py-2 text-xs nia-font border border-slate-300 rounded-xl focus:ring-2 focus:ring-emerald-500"
          />

          <div className="flex justify-end gap-2">
            <button
              onClick={() => setIsImportModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Tutup
            </button>
            <button
              onClick={() => {
                if (!bulkCsvText.trim()) {
                  showToast('Masukkan teks CSV terlebih dahulu', 'error');
                  return;
                }
                const lines = bulkCsvText.trim().split('\n');
                const defaultUnit = units.find((u) => u.id === (isBranchUser && targetUnitId ? targetUnitId : units[0]?.id)) || units[0];
                const newItems = lines.map((line, idx) => {
                  const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
                  return {
                    nia: cols[0] || `35.25.04.2026.${Math.floor(1000 + Math.random() * 9000)}`,
                    fullName: cols[1] || `Kader Baru ${idx + 1}`,
                    gender: (cols[2]?.toUpperCase() === 'P' ? 'P' : 'L') as 'L' | 'P',
                    birthPlace: cols[3] || 'Gresik',
                    birthDate: cols[4] || '2006-01-01',
                    address: cols[5] || 'Kecamatan Dukun',
                    phone: cols[6] || '',
                    occupation: cols[7] || '',
                    educationLevel: cols[7] || '',
                    unitId: defaultUnit.id,
                    unitName: defaultUnit.name,
                    lastKaderisasi: 'MAKESTA' as const,
                  };
                });
                const res = bulkAddMembers(newItems);
                showToast(`Berhasil mengimpor ${res.addedCount} anggota`, 'success');
                setIsImportModalOpen(false);
                setBulkCsvText('');
              }}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer"
            >
              Proses Impor
            </button>
          </div>
        </div>
      </Modal>

      {/* Confirm Delete Modal */}
      <ConfirmModal
        isOpen={!!deleteTargetId}
        onClose={() => setDeleteTargetId(null)}
        onConfirm={() => {
          if (deleteTargetId) {
            deleteMember(deleteTargetId);
            setDeleteTargetId(null);
          }
        }}
        title="Hapus Data Anggota"
        message="Apakah Anda yakin ingin menghapus data anggota ini dari database? Tindakan ini tidak dapat dibatalkan."
        confirmText="Hapus Sekarang"
        type="danger"
      />
    </div>
  );
};
