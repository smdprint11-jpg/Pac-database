import React, { useState, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { Modal } from '../common/Modal';
import { ConfirmModal } from '../common/ConfirmModal';
import { Activity, ActivityAttachment, ActivityCategory } from '../../types';
import {
  getUserScopeId,
  handleImageError,
  isAdminRole,
  isBranchRole,
  isSuperAdmin,
  LOCAL_FALLBACK_IMAGES,
  resolveImageUrl,
} from '../../utils/rbac';
import {
  getSafeDriveImageUrl,
  getSafeDriveViewUrl,
  uploadMediaFile,
} from '../../lib/mediaUpload';
import { ActivitiesBase64MigrationPanel } from './ActivitiesBase64MigrationPanel';
import { renderTextWithLinks } from '../../utils/linkify';
import {
  formatAttachmentSize,
  getActivityDownloadLinks,
  isArticleActivity,
} from '../../utils/activityMedia';
import {
  Calendar,
  Plus,
  Search,
  Edit,
  Trash2,
  CheckCircle2,
  Clock,
  Sparkles,
  MapPin,
  Users,
  Eye,
  ShieldCheck,
  Tag,
  Upload,
  Camera,
  Image as ImageIcon,
  Type,
  AlignLeft,
  X,
  Lock,
  ExternalLink,
  Download,
  FileText,
  Link2,
} from 'lucide-react';

export const ActivitiesView: React.FC = () => {
  const {
    activities,
    settings,
    currentUser,
    addActivity,
    updateActivity,
    deleteActivity,
    moderateActivity,
    showToast,
    fetchWithAuth,
  } = useApp();

  const isAdmin = isAdminRole(currentUser);
  const callerIsSuperAdmin = isSuperAdmin(currentUser);
  const isBranchUser = isBranchRole(currentUser);
  const targetUnitId = getUserScopeId(currentUser);
  const targetUnitName = currentUser?.targetUnitName;

  const [viewMode, setViewMode] = useState<'berita' | 'artikel' | 'foto'>('berita');
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | string>('ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | ActivityCategory>('ALL');

  // Modals
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isGalleryPickerOpen, setIsGalleryPickerOpen] = useState(false);
  const [selectedActivity, setSelectedActivity] = useState<Activity | null>(null);
  const [detailActivity, setDetailActivity] = useState<Activity | null>(null);
  const [lightboxImage, setLightboxImage] = useState<{ url: string; viewUrl?: string | null; title: string } | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [isUploadingCover, setIsUploadingCover] = useState(false);
  const [isUploadingPhotos, setIsUploadingPhotos] = useState(false);
  const [isUploadingAttachment, setIsUploadingAttachment] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const docPhotosInputRef = useRef<HTMLInputElement>(null);
  const attachmentInputRef = useRef<HTMLInputElement>(null);

  // Form state
  const [formData, setFormData] = useState({
    title: '',
    contentType: 'BERITA' as 'BERITA' | 'ARTIKEL',
    category: 'Kaderisasi' as ActivityCategory,
    organizer: isBranchUser && targetUnitName ? targetUnitName : 'PAC IPNU IPPNU DUKUN',
    unitId: isBranchUser && targetUnitId ? targetUnitId : '',
    date: new Date().toISOString().split('T')[0],
    location: '',
    summary: '',
    content: '',
    imageUrl: LOCAL_FALLBACK_IMAGES.activity as string,
    coverFileId: '',
    coverViewUrl: '',
    photos: [] as string[],
    galleryMeta: [] as NonNullable<Activity['galleryMeta']>,
    downloadUrl: '',
    downloadLabel: '',
    attachments: [] as ActivityAttachment[],
    fontFamily: 'font-sans',
    paragraphStyle: 'normal',
    publicationStatus: (isAdmin ? 'PUBLISHED' : 'PENDING_MODERATION') as Activity['publicationStatus'],
    isFeatured: false,
  });

  // Strict scoping: branch users ONLY see their own unit's activities (fail closed)
  const availableActivities = isBranchUser
    ? targetUnitId || targetUnitName
      ? activities.filter(
          (a) =>
            (targetUnitId && a.unitId === targetUnitId) ||
            (!targetUnitId && targetUnitName && a.organizer === targetUnitName)
        )
      : []
    : activities;

  const artikelCount = availableActivities.filter((a) => isArticleActivity(a)).length;

  const filtered = availableActivities.filter((a) => {
    const matchesSearch =
      a.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      a.organizer.toLowerCase().includes(searchQuery.toLowerCase()) ||
      a.location.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesStatus = statusFilter === 'ALL' || a.publicationStatus === statusFilter;
    const matchesCategory = categoryFilter === 'ALL' || a.category === categoryFilter;
    const matchesMode = viewMode === 'artikel' ? isArticleActivity(a) : true;

    return matchesSearch && matchesStatus && matchesCategory && matchesMode;
  });

  // Compress & upload cover image to Google Drive (use branch-allowed 'gallery' folder for Ranting/PK)
  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      setIsUploadingCover(true);
      showToast('Mengompres & mengunggah foto sampul ke Google Drive...', 'info');
      const uploaded = await uploadMediaFile({
        file,
        folder: isBranchUser ? 'gallery' : 'news',
        entityId: selectedActivity?.id || formData.title || 'cover',
        fetchWithAuth,
        maxWidth: 1280,
        quality: 0.82,
      });
      setFormData((prev) => ({
        ...prev,
        imageUrl: uploaded.url || uploaded.viewUrl,
        coverFileId: uploaded.fileId,
        coverViewUrl: uploaded.viewUrl,
      }));
      showToast('Foto sampul berhasil diunggah ke Google Drive (WebP)', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Gagal mengunggah foto sampul ke Google Drive', 'error');
    } finally {
      setIsUploadingCover(false);
    }
  };

  // Multi-upload compressed WebP documentation photos to Google Drive (folder: gallery)
  const handleDocPhotosUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = '';
    if (files.length === 0) return;
    try {
      setIsUploadingPhotos(true);
      showToast(`Mengompres & mengunggah ${files.length} foto ke Google Drive...`, 'info');
      const uploadedItems: NonNullable<Activity['galleryMeta']> = [];
      const failedNames: string[] = [];
      for (let i = 0; i < files.length; i++) {
        const f = files[i];
        try {
          const uploaded = await uploadMediaFile({
            file: f,
            folder: 'gallery',
            entityId: `${selectedActivity?.id || 'act'}-${i + 1}`,
            fetchWithAuth,
            maxWidth: 1280,
            quality: 0.82,
          });
          uploadedItems.push({
            fileId: uploaded.fileId,
            url: uploaded.url || uploaded.viewUrl,
            viewUrl: uploaded.viewUrl,
            downloadUrl: uploaded.downloadUrl,
            name: uploaded.name,
            uploadedAt: uploaded.uploadedAt,
          });
        } catch {
          failedNames.push(f.name);
        }
      }
      if (uploadedItems.length > 0) {
        setFormData((prev) => ({
          ...prev,
          photos: [...prev.photos, ...uploadedItems.map((u) => u.url)],
          galleryMeta: [...prev.galleryMeta, ...uploadedItems],
        }));
        showToast(`${uploadedItems.length} foto dokumentasi berhasil diunggah ke Google Drive`, 'success');
      }
      if (failedNames.length > 0) {
        showToast(`Gagal mengunggah: ${failedNames.join(', ')}`, 'error');
      }
    } finally {
      setIsUploadingPhotos(false);
    }
  };

  // Upload downloadable media file (PDF/JPG/PNG/WebP) via existing upload contract
  const handleAttachmentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
    const isImage = file.type.startsWith('image/') || /\.(png|jpe?g|webp)$/i.test(file.name);
    if (!isPdf && !isImage) {
      showToast(
        'Untuk file selain PDF/JPG/PNG/WebP (mis. ZIP, DOCX, CDR, PSD), tempelkan link download (Drive/dll) di bawah agar dibungkus jadi tombol download.',
        'warning'
      );
      return;
    }
    try {
      setIsUploadingAttachment(true);
      showToast('Mengunggah file lampiran media ke Google Drive...', 'info');
      const uploaded = await uploadMediaFile({
        file,
        folder: isPdf ? 'sp-docs' : 'gallery',
        entityId: selectedActivity?.id || formData.title || 'media',
        fetchWithAuth,
        maxWidth: 1920,
        quality: 0.9,
      });
      const newAttachment: ActivityAttachment = {
        id: `att-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: uploaded.name || file.name,
        url: uploaded.viewUrl || uploaded.url,
        downloadUrl: uploaded.downloadUrl || uploaded.url || uploaded.viewUrl,
        fileId: uploaded.fileId,
        size: formatAttachmentSize(file.size),
        mimeType: file.type,
        label: `Download ${file.name}`,
      };
      setFormData((prev) => ({
        ...prev,
        contentType: 'ARTIKEL',
        attachments: [...prev.attachments, newAttachment],
      }));
      showToast('File media berhasil diunggah & siap didownload', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Gagal mengunggah file media', 'error');
    } finally {
      setIsUploadingAttachment(false);
    }
  };

  const handleOpenAdd = (defaultType: 'BERITA' | 'ARTIKEL' = 'BERITA') => {
    setSelectedActivity(null);
    setFormData({
      title: '',
      contentType: defaultType,
      category: defaultType === 'ARTIKEL' ? 'Artikel' : 'Kaderisasi',
      organizer: isBranchUser && targetUnitName ? targetUnitName : 'PAC IPNU IPPNU DUKUN',
      unitId: isBranchUser && targetUnitId ? targetUnitId : '',
      date: new Date().toISOString().split('T')[0],
      location: 'Dukun, Gresik',
      summary: '',
      content: '',
      imageUrl: LOCAL_FALLBACK_IMAGES.activity,
      coverFileId: '',
      coverViewUrl: '',
      photos: [],
      galleryMeta: [],
      downloadUrl: '',
      downloadLabel: '',
      attachments: [],
      fontFamily: 'font-sans',
      paragraphStyle: 'normal',
      publicationStatus: isAdmin ? 'PUBLISHED' : 'PENDING_MODERATION',
      isFeatured: false,
    });
    setIsModalOpen(true);
  };

  const handleOpenEdit = (act: Activity) => {
    // Only allow editing if Admin or own branch
    if (isBranchUser && act.unitId !== targetUnitId && (!targetUnitName || act.organizer !== targetUnitName)) {
      showToast('Anda hanya memiliki hak mengedit laporan kegiatan pangkalan sendiri', 'error');
      return;
    }
    setSelectedActivity(act);
    setFormData({
      title: act.title,
      contentType: isArticleActivity(act) ? 'ARTIKEL' : 'BERITA',
      category: act.category,
      organizer: act.organizer,
      unitId: act.unitId || '',
      date: act.date,
      location: act.location,
      summary: act.summary || '',
      content: act.content || act.summary || '',
      imageUrl: act.imageUrl || LOCAL_FALLBACK_IMAGES.activity,
      coverFileId: act.coverFileId || '',
      coverViewUrl: act.coverViewUrl || '',
      photos: act.photos || [],
      galleryMeta: Array.isArray(act.galleryMeta) ? act.galleryMeta : [],
      downloadUrl: act.downloadUrl || '',
      downloadLabel: act.downloadLabel || '',
      attachments: Array.isArray(act.attachments) ? act.attachments : [],
      fontFamily: act.fontFamily || 'font-sans',
      paragraphStyle: act.paragraphStyle || 'normal',
      publicationStatus: act.publicationStatus,
      isFeatured: !!act.isFeatured,
    });
    setIsModalOpen(true);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const finalUnitId = isBranchUser && targetUnitId ? targetUnitId : formData.unitId;
    const finalOrganizer = isBranchUser && targetUnitName ? targetUnitName : formData.organizer;
    const trimmedDownloadUrl = formData.downloadUrl.trim();
    const trimmedDownloadLabel = formData.downloadLabel.trim();

    const payload = {
      title: formData.title,
      contentType: formData.contentType,
      category: formData.category,
      organizer: finalOrganizer,
      unitId: finalUnitId,
      date: formData.date,
      location: formData.location,
      summary: formData.summary || formData.content.slice(0, 160),
      content: formData.content,
      imageUrl: formData.imageUrl,
      coverFileId: formData.coverFileId || undefined,
      coverViewUrl: formData.coverViewUrl || undefined,
      photos: formData.photos,
      galleryMeta: formData.galleryMeta,
      downloadUrl: trimmedDownloadUrl || undefined,
      downloadLabel: trimmedDownloadLabel || undefined,
      attachments: formData.attachments,
      fontFamily: formData.fontFamily,
      paragraphStyle: formData.paragraphStyle,
      isFeatured: formData.isFeatured,
    };

    if (selectedActivity) {
      updateActivity(selectedActivity.id, payload);
      showToast(
        formData.contentType === 'ARTIKEL'
          ? 'Artikel & media unduhan berhasil diperbarui'
          : 'Laporan kegiatan berhasil diperbarui',
        'success'
      );
    } else {
      addActivity({
        ...payload,
        publicationStatus: formData.publicationStatus,
      });
      showToast(
        formData.contentType === 'ARTIKEL'
          ? 'Artikel & media unduhan berhasil diterbitkan'
          : 'Kegiatan baru berhasil dicatat',
        'success'
      );
    }
    setIsModalOpen(false);
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-200">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-slate-900 tracking-tight">
              Manajemen Berita & Laporan Kegiatan
            </h2>
            {isBranchUser && (
              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                <Lock className="w-3 h-3 text-emerald-700" />
                <span>Kegiatan {targetUnitName || 'Pangkalan Anda'}</span>
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            {isBranchUser
              ? `Penginputan dan pelaporan kegiatan mandiri khusus ${targetUnitName}`
              : 'Publikasi artikel kaderisasi, kegiatan ranting, dan agenda dakwah pelajar NU se-Kecamatan'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={() => handleOpenAdd('ARTIKEL')}
            className="px-3.5 py-2 rounded-xl bg-white hover:bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs font-bold flex items-center gap-1.5 shadow-xs transition active:scale-95 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Tambah Artikel / Media</span>
          </button>
          <button
            type="button"
            onClick={() => handleOpenAdd('BERITA')}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition active:scale-95 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Input Kegiatan Baru</span>
          </button>
        </div>
      </div>

      {/* Panel Migrasi Base64 ke URL Upload (khusus Super Admin, tampil otomatis bila ada base64) */}
      {callerIsSuperAdmin && (
        <ActivitiesBase64MigrationPanel
          activities={activities}
          fetchWithAuth={fetchWithAuth}
          updateActivity={updateActivity}
          showToast={showToast}
        />
      )}

      {/* View Mode Tabs (Berita vs Artikel/Unduhan vs Dokumentasi Foto) */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-white border border-slate-200/80 shadow-xs">
        <button
          type="button"
          onClick={() => setViewMode('berita')}
          className={`px-3 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
            viewMode === 'berita'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-emerald-50 hover:text-emerald-800'
          }`}
        >
          Daftar Berita &amp; Agenda ({availableActivities.length})
        </button>
        <button
          type="button"
          onClick={() => setViewMode('artikel')}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
            viewMode === 'artikel'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-emerald-50 hover:text-emerald-800'
          }`}
        >
          <Download className="w-3.5 h-3.5" />
          <span>Artikel &amp; Unduhan ({artikelCount})</span>
        </button>
        <button
          type="button"
          onClick={() => setViewMode('foto')}
          className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
            viewMode === 'foto'
              ? 'bg-emerald-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-emerald-50 hover:text-emerald-800'
          }`}
        >
          <Camera className="w-3.5 h-3.5" />
          <span>Dokumentasi Foto</span>
        </button>
      </div>

      {/* Filter Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs flex flex-wrap items-center gap-3">
        <div className="flex-1 min-w-[240px] relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari judul berita, penyelenggara, atau lokasi..."
            className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as any)}
          className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium bg-white text-slate-700 focus:outline-hidden"
        >
          <option value="ALL">Semua Kategori</option>
          <option value="Artikel">Artikel</option>
          <option value="Template SP">Template SP</option>
          <option value="Logo & Desain">Logo &amp; Desain</option>
          <option value="Kaderisasi">Kaderisasi</option>
          <option value="Organisasi">Organisasi</option>
          <option value="Keagamaan">Keagamaan</option>
          <option value="Sosial">Sosial</option>
          <option value="Kegiatan PAC">Kegiatan PAC</option>
          <option value="Kegiatan Ranting">Kegiatan Ranting</option>
          <option value="Kegiatan PK">Kegiatan PK</option>
        </select>

        <span className="text-xs font-semibold text-slate-500 ml-auto">
          Total: <strong>{filtered.length}</strong> Agenda
        </span>
      </div>

      {/* Activities Grid or Photo Documentation Grid */}
      {viewMode === 'foto' ? (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
          {filtered.flatMap((act) => {
            const imgs = Array.from(
              new Set([act.coverImage || act.imageUrl, ...(act.photos || [])].filter(Boolean))
            ) as string[];
            return imgs.map((url, idx) => ({
              key: `${act.id}-${idx}`,
              url,
              act,
            }));
          }).length === 0 ? (
            <div className="col-span-full py-12 text-center text-slate-400 bg-white rounded-2xl border border-slate-200">
              Belum ada foto dokumentasi kegiatan.
            </div>
          ) : (
            filtered
              .flatMap((act) => {
                const imgs = Array.from(
                  new Set([act.coverImage || act.imageUrl, ...(act.photos || [])].filter(Boolean))
                ) as string[];
                return imgs.map((url, idx) => ({ key: `${act.id}-${idx}`, url, act }));
              })
              .map(({ key, url, act }) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    const meta = act.galleryMeta?.find((m) => m.url === url);
                    setLightboxImage({
                      url,
                      viewUrl: meta?.viewUrl || getSafeDriveViewUrl(url, meta?.fileId),
                      title: `${act.title} (${act.organizer})`,
                    });
                  }}
                  className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden text-left group hover:shadow-md transition cursor-pointer"
                >
                  <div className="aspect-[4/3] bg-slate-100 overflow-hidden">
                    <img
                      src={resolveImageUrl(url, LOCAL_FALLBACK_IMAGES.activity)}
                      alt={act.title}
                      loading="lazy"
                      decoding="async"
                      referrerPolicy="no-referrer"
                      onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.activity)}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                  </div>
                  <div className="p-3 space-y-0.5">
                    <p className="text-[10px] font-bold text-emerald-700 truncate">
                      {act.category} • {act.date}
                    </p>
                    <p className="text-xs font-bold text-slate-900 line-clamp-1">{act.title}</p>
                    <p className="text-[10px] text-slate-500 truncate">{act.organizer}</p>
                  </div>
                </button>
              ))
          )}
        </div>
      ) : (
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {filtered.length === 0 ? (
          <div className="col-span-full py-12 text-center text-slate-400 bg-white rounded-2xl border border-slate-200">
            Belum ada kegiatan yang cocok dengan kriteria pencarian.
          </div>
        ) : (
          filtered.map((act) => {
            const canEdit = !isBranchUser || act.unitId === targetUnitId || act.organizer === targetUnitName;
            return (
              <div
                key={act.id}
                className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden flex flex-col hover:shadow-md transition"
              >
                <button
                  type="button"
                  onClick={() => setDetailActivity(act)}
                  className="relative aspect-video bg-slate-100 overflow-hidden w-full text-left cursor-pointer group"
                  title="Lihat detail berita & kegiatan"
                >
                  <img
                    src={resolveImageUrl(act.imageUrl || act.coverImage, LOCAL_FALLBACK_IMAGES.activity)}
                    alt={act.title}
                    loading="lazy"
                    decoding="async"
                    referrerPolicy="no-referrer"
                    onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.activity)}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="absolute top-3 left-3 flex flex-wrap gap-1">
                    <span className="px-2.5 py-1 rounded-full text-[10px] font-bold bg-white/95 text-emerald-800 shadow-xs backdrop-blur-xs">
                      {act.category}
                    </span>
                    {isArticleActivity(act) && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-700 text-white flex items-center gap-1 shadow-xs">
                        <Download className="w-3 h-3" />
                        <span>Artikel</span>
                      </span>
                    )}
                    {act.isFeatured && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-400 text-slate-950 flex items-center gap-1 shadow-xs">
                        <Sparkles className="w-3 h-3" />
                        <span>Unggulan</span>
                      </span>
                    )}
                  </div>
                </button>

                <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                  <div>
                    <div className="flex items-center gap-2 text-[11px] text-slate-400 mb-1">
                      <Calendar className="w-3.5 h-3.5 text-emerald-600" />
                      <span>{act.date}</span>
                      <span>•</span>
                      <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                      <span className="line-clamp-1">{act.location}</span>
                    </div>

                    <button
                      type="button"
                      onClick={() => setDetailActivity(act)}
                      className="text-left font-bold text-slate-900 hover:text-emerald-700 text-sm line-clamp-2 leading-snug transition cursor-pointer"
                    >
                      {act.title}
                    </button>

                    <p className="text-xs text-slate-600 mt-2 line-clamp-2 leading-relaxed">
                      {act.summary || act.description || act.content}
                    </p>

                    {(() => {
                      const dlLinks = getActivityDownloadLinks(act);
                      if (dlLinks.length === 0) return null;
                      return (
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          <a
                            href={dlLinks[0].href}
                            target="_blank"
                            rel="noopener noreferrer"
                            download
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold shadow-xs transition"
                          >
                            <Download className="w-3 h-3 shrink-0" />
                            <span className="truncate max-w-[180px]">{dlLinks[0].label}</span>
                          </a>
                          {dlLinks.length > 1 && (
                            <span className="inline-flex items-center px-2 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-semibold">
                              +{dlLinks.length - 1} file
                            </span>
                          )}
                        </div>
                      );
                    })()}
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-emerald-700 line-clamp-1">
                      {act.organizer}
                    </span>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => setDetailActivity(act)}
                        className="p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 transition cursor-pointer"
                        title="Lihat Detail"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      {canEdit && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleOpenEdit(act)}
                            className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 transition cursor-pointer"
                            title="Edit Kegiatan"
                          >
                            <Edit className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTargetId(act.id)}
                            className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 transition cursor-pointer"
                            title="Hapus Kegiatan"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
      )}

      {/* Add / Edit Activity Modal with Font, Paragraph & Gallery Selection */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={selectedActivity ? 'Edit Berita & Laporan Kegiatan' : 'Input Kegiatan Baru'}
        subtitle="Lengkapi informasi, pilih gaya teks, dan unggah foto dokumentasi"
        maxWidth="4xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Judul Kegiatan / Berita *
              </label>
              <input
                type="text"
                required
                value={formData.title}
                onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                placeholder="Contoh: Masa Kesetiaan Anggota (MAKESTA) PR Dukun"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Jenis Konten *
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setFormData((prev) => ({
                      ...prev,
                      contentType: 'BERITA',
                      category:
                        prev.category === 'Artikel' ||
                        prev.category === 'Template SP' ||
                        prev.category === 'Logo & Desain'
                          ? 'Kaderisasi'
                          : prev.category,
                    }))
                  }
                  className={`px-3 py-2 rounded-xl border text-xs font-bold transition cursor-pointer ${
                    formData.contentType === 'BERITA'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-emerald-50'
                  }`}
                >
                  Berita &amp; Laporan Kegiatan
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setFormData((prev) => ({
                      ...prev,
                      contentType: 'ARTIKEL',
                      category:
                        prev.category === 'Kaderisasi' ? 'Artikel' : prev.category,
                    }))
                  }
                  className={`px-3 py-2 rounded-xl border text-xs font-bold inline-flex items-center justify-center gap-1.5 transition cursor-pointer ${
                    formData.contentType === 'ARTIKEL'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-emerald-50'
                  }`}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Artikel &amp; Upload/Download Media</span>
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Kategori *</label>
              <select
                value={formData.category}
                onChange={(e) => setFormData({ ...formData, category: e.target.value as any })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
              >
                <option value="Artikel">Artikel</option>
                <option value="Template SP">Template SP</option>
                <option value="Logo & Desain">Logo &amp; Desain</option>
                <option value="Kaderisasi">Kaderisasi</option>
                <option value="Organisasi">Organisasi</option>
                <option value="Keagamaan">Keagamaan</option>
                <option value="Sosial">Sosial</option>
                <option value="Pendidikan">Pendidikan</option>
                <option value="Pelatihan">Pelatihan</option>
                <option value="Kegiatan Ranting">Kegiatan Ranting</option>
                <option value="Kegiatan PK">Kegiatan PK</option>
                <option value="Kegiatan PAC">Kegiatan PAC</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Penyelenggara *</label>
              <input
                type="text"
                required
                disabled={isBranchUser}
                value={isBranchUser && targetUnitName ? targetUnitName : formData.organizer}
                onChange={(e) => setFormData({ ...formData, organizer: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500 disabled:bg-slate-100"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Tanggal Pelaksanaan *</label>
              <input
                type="date"
                required
                value={formData.date}
                onChange={(e) => setFormData({ ...formData, date: e.target.value })}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Lokasi Kegiatan *</label>
              <input
                type="text"
                required
                value={formData.location}
                onChange={(e) => setFormData({ ...formData, location: e.target.value })}
                placeholder="Aula / Lapangan / Komplek Madrasah"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          {/* Typography & Paragraph Formatting Toolbar */}
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-slate-800">
              <span className="flex items-center gap-1.5">
                <Type className="w-4 h-4 text-emerald-600" />
                Format Tipografi & Paragraf Konten
              </span>
              <span className="text-[11px] font-normal text-slate-500">Kustomisasi tampilan narasi berita</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Pilihan Font Tulisan:
                </label>
                <select
                  value={formData.fontFamily}
                  onChange={(e) => setFormData({ ...formData, fontFamily: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="font-sans">Plus Jakarta Sans (Modern Default)</option>
                  <option value="font-serif">Amiri / Merriweather (Nuansa Klasik Islami)</option>
                  <option value="font-mono">Monospace (Gaya Arsip Resmi)</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                  Gaya Format Paragraf:
                </label>
                <select
                  value={formData.paragraphStyle}
                  onChange={(e) => setFormData({ ...formData, paragraphStyle: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs focus:ring-2 focus:ring-emerald-500"
                >
                  <option value="normal">Paragraf Standar (Rata Kiri)</option>
                  <option value="lead">Lead Paragraf (Teks Pembuka Menonjol)</option>
                  <option value="quote">Kutipan / Blockquote Berbingkai Hijau</option>
                  <option value="numbered">Format Poin / Risalah Terstruktur</option>
                </select>
              </div>
            </div>
          </div>

          {/* Cover Photo Upload & Select from Gallery */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-bold text-slate-800">
                Foto Sampul Utama (Cover Image)
              </label>
              <button
                type="button"
                onClick={() => setIsGalleryPickerOpen(true)}
                className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-800 text-[11px] font-semibold flex items-center gap-1 hover:bg-emerald-100 transition cursor-pointer"
              >
                <ImageIcon className="w-3.5 h-3.5 text-emerald-600" />
                <span>Pilih dari Galeri Kegiatan ({settings.activityGallery?.length || 0})</span>
              </button>
            </div>

            <div className="flex items-center gap-3">
              {formData.imageUrl && (
                <img
                  src={resolveImageUrl(formData.imageUrl, LOCAL_FALLBACK_IMAGES.activity)}
                  alt="Cover"
                  referrerPolicy="no-referrer"
                  onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.activity)}
                  className="w-20 h-14 rounded-lg object-cover border border-slate-200 shrink-0"
                />
              )}
              <div className="flex-1 space-y-1.5">
                <input
                  type="file"
                  ref={fileInputRef}
                  accept="image/*"
                  onChange={handleCoverUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isUploadingCover}
                  onClick={() => fileInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs transition cursor-pointer"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isUploadingCover ? 'Mengunggah ke Drive...' : 'Upload Foto Sampul (Drive WebP)'}</span>
                </button>
                <input
                  type="url"
                  value={formData.imageUrl}
                  onChange={(e) => setFormData({ ...formData, imageUrl: e.target.value })}
                  placeholder="Atau tempel URL gambar..."
                  className="w-full px-2.5 py-1 text-xs border border-slate-300 rounded-lg focus:ring-1 focus:ring-emerald-500"
                />
              </div>
            </div>
          </div>

          {/* Multi-photo Documentation Upload Form */}
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-bold text-slate-800">
                Dokumentasi Foto Tambahan Kegiatan (Galeri Google Drive)
              </label>
              <input
                type="file"
                ref={docPhotosInputRef}
                accept="image/*"
                multiple
                onChange={handleDocPhotosUpload}
                className="hidden"
              />
              <button
                type="button"
                disabled={isUploadingPhotos}
                onClick={() => docPhotosInputRef.current?.click()}
                className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 disabled:opacity-60 text-slate-700 text-[11px] font-semibold flex items-center gap-1 transition cursor-pointer"
              >
                <Camera className="w-3.5 h-3.5 text-emerald-600" />
                <span>{isUploadingPhotos ? 'Mengunggah...' : '+ Multi-Upload (Drive WebP)'}</span>
              </button>
            </div>

            {formData.photos.length > 0 && (
              <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 pt-1">
                {formData.photos.map((p, idx) => (
                  <div key={idx} className="relative group aspect-square rounded-lg overflow-hidden border border-slate-300 bg-slate-100">
                    <img
                      src={resolveImageUrl(p, LOCAL_FALLBACK_IMAGES.activity)}
                      alt="Doc"
                      referrerPolicy="no-referrer"
                      onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.activity)}
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setFormData((prev) => ({
                          ...prev,
                          photos: prev.photos.filter((_, i) => i !== idx),
                        }))
                      }
                      className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white"
                      title="Hapus foto"
                    >
                      <X className="w-4 h-4 text-red-400" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Media Download & Lampiran File Panel (Template SP, Logo Resmi, Desain) */}
          <div className="p-3.5 bg-emerald-50/60 border border-emerald-200 rounded-xl space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <label className="block text-xs font-bold text-emerald-950 flex items-center gap-1.5">
                  <Download className="w-4 h-4 text-emerald-700" />
                  <span>Lampiran Media &amp; Tombol Download (Opsional / Artikel)</span>
                </label>
                <p className="text-[11px] text-emerald-800/80 mt-0.5">
                  Unggah Template SP, Logo Resmi, atau Logo Hari Peringatan (PDF/PNG/JPG/WebP), atau tempelkan link download untuk dibungkus menjadi tombol Download.
                </p>
              </div>
              <div>
                <input
                  type="file"
                  ref={attachmentInputRef}
                  accept=".pdf,image/png,image/jpeg,image/webp"
                  onChange={handleAttachmentUpload}
                  className="hidden"
                />
                <button
                  type="button"
                  disabled={isUploadingAttachment}
                  onClick={() => attachmentInputRef.current?.click()}
                  className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 text-white text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isUploadingAttachment ? 'Mengunggah...' : 'Upload File Media'}</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1 flex items-center gap-1">
                  <Link2 className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Link Download Eksternal (Google Drive / MediaFire / Canva)</span>
                </label>
                <input
                  type="url"
                  value={formData.downloadUrl}
                  onChange={(e) => setFormData({ ...formData, downloadUrl: e.target.value })}
                  placeholder="https://drive.google.com/file/d/..."
                  className="w-full px-3 py-2 rounded-lg border border-emerald-300 bg-white text-xs focus:ring-2 focus:ring-emerald-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Teks Tombol Download
                </label>
                <input
                  type="text"
                  value={formData.downloadLabel}
                  onChange={(e) => setFormData({ ...formData, downloadLabel: e.target.value })}
                  placeholder="Contoh: Download Template SP (DOCX)"
                  className="w-full px-3 py-2 rounded-lg border border-emerald-300 bg-white text-xs focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>

            {formData.attachments.length > 0 && (
              <div className="space-y-1.5 pt-1">
                <span className="text-[11px] font-semibold text-emerald-900">
                  File Terlampir ({formData.attachments.length}):
                </span>
                {formData.attachments.map((att) => (
                  <div
                    key={att.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white border border-emerald-200 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="w-4 h-4 text-emerald-700 shrink-0" />
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">{att.name}</p>
                        {att.size && <p className="text-[10px] text-slate-500">{att.size}</p>}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setFormData((prev) => ({
                          ...prev,
                          attachments: prev.attachments.filter((item) => item.id !== att.id),
                        }))
                      }
                      className="p-1 rounded-lg text-red-500 hover:bg-red-50 cursor-pointer shrink-0"
                      title="Hapus lampiran"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Ringkasan Singkat (Lead Berita)
            </label>
            <input
              type="text"
              value={formData.summary}
              onChange={(e) => setFormData({ ...formData, summary: e.target.value })}
              placeholder="1-2 kalimat pengantar kegiatan..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Isi Lengkap Laporan / Artikel Berita *
            </label>
            <textarea
              rows={5}
              required
              value={formData.content}
              onChange={(e) => setFormData({ ...formData, content: e.target.value })}
              placeholder="Tuliskan jalannya kegiatan, susunan materi, tautan dokumentasi/pendaftaran (https://...), dan poin penting..."
              className={`w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500 resize-none ${formData.fontFamily}`}
            />
            <p className="text-[11px] text-emerald-700 mt-1">
              Tautan web (<span className="font-mono">https://...</span> atau <span className="font-mono">www...</span>) di dalam isi/ringkasan berita otomatis berubah menjadi link yang bisa diklik.
            </p>
          </div>

          {isAdmin && (
            <div className="flex items-center justify-between p-3 bg-slate-50 rounded-xl border border-slate-200">
              <span className="text-xs font-semibold text-slate-700">Tampilkan sebagai Berita Unggulan di Halaman Utama:</span>
              <input
                type="checkbox"
                checked={formData.isFeatured}
                onChange={(e) => setFormData({ ...formData, isFeatured: e.target.checked })}
                className="w-4 h-4 accent-emerald-600 rounded-sm cursor-pointer"
              />
            </div>
          )}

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
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer"
            >
              {selectedActivity ? 'Simpan Perubahan' : 'Terbitkan Kegiatan'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Select Photo From Consolidated Activity Gallery Modal */}
      <Modal
        isOpen={isGalleryPickerOpen}
        onClose={() => setIsGalleryPickerOpen(false)}
        title="Pilih Foto dari Galeri Kegiatan Terkumpul"
        subtitle="Pilih salah satu dokumentasi untuk dijadikan sampul kegiatan"
        maxWidth="2xl"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-h-[60vh] overflow-y-auto p-1">
            {(settings.activityGallery || []).map((item) => (
              <div
                key={item.id}
                onClick={() => {
                  setFormData((prev) => ({ ...prev, imageUrl: item.imageUrl }));
                  setIsGalleryPickerOpen(false);
                  showToast(`Foto '${item.title}' dipilih sebagai sampul`, 'success');
                }}
                className="group relative aspect-video rounded-xl overflow-hidden border-2 border-slate-200 hover:border-emerald-500 cursor-pointer shadow-xs transition"
              >
                <img
                  src={resolveImageUrl(item.imageUrl, LOCAL_FALLBACK_IMAGES.activity)}
                  alt={item.title}
                  referrerPolicy="no-referrer"
                  onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.activity)}
                  className="w-full h-full object-cover group-hover:scale-105 transition"
                />
                <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition flex flex-col justify-end p-2 text-white text-[10px]">
                  <span className="font-bold line-clamp-1">{item.title}</span>
                  <span className="text-emerald-300">{item.unitName}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-end pt-2 border-t border-slate-100">
            <button
              onClick={() => setIsGalleryPickerOpen(false)}
              className="px-4 py-1.5 rounded-xl border border-slate-300 text-xs text-slate-700 hover:bg-slate-100"
            >
              Tutup
            </button>
          </div>
        </div>
      </Modal>

      {/* Detail / Preview Activity Modal */}
      {detailActivity && (
        <Modal
          isOpen={!!detailActivity}
          onClose={() => setDetailActivity(null)}
          title={detailActivity.title}
          subtitle={`${detailActivity.category} • ${detailActivity.organizer}`}
          maxWidth="2xl"
        >
          <div className="space-y-4">
            <div className="aspect-video rounded-2xl overflow-hidden bg-slate-100 border border-slate-200">
              <img
                src={resolveImageUrl(detailActivity.imageUrl || detailActivity.coverImage, LOCAL_FALLBACK_IMAGES.activity)}
                alt={detailActivity.title}
                referrerPolicy="no-referrer"
                onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.activity)}
                className="w-full h-full object-cover"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 font-semibold">
                <Calendar className="w-3.5 h-3.5" />
                {detailActivity.date || '-'}
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-medium">
                <MapPin className="w-3.5 h-3.5 text-emerald-600" />
                {detailActivity.location || '-'}
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 font-semibold">
                <Tag className="w-3.5 h-3.5" />
                {detailActivity.category}
              </span>
            </div>

            {detailActivity.summary && (
              <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 text-xs font-medium text-emerald-950 leading-relaxed break-words">
                {renderTextWithLinks(detailActivity.summary)}
              </div>
            )}

            <div
              className={`text-sm text-slate-700 whitespace-pre-line break-words leading-relaxed ${
                detailActivity.fontFamily || 'font-sans'
              } ${
                detailActivity.paragraphStyle === 'quote'
                  ? 'border-l-4 border-emerald-500 pl-4 italic bg-slate-50 py-2 rounded-r-xl'
                  : detailActivity.paragraphStyle === 'lead'
                  ? 'text-base font-medium text-slate-800'
                  : ''
              }`}
            >
              {renderTextWithLinks(
                detailActivity.content ||
                  detailActivity.description ||
                  detailActivity.summary ||
                  'Belum ada isi laporan kegiatan.'
              )}
            </div>

            {(() => {
              const dlLinks = getActivityDownloadLinks(detailActivity);
              if (dlLinks.length === 0) return null;
              return (
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 space-y-2.5">
                  <h4 className="text-xs font-bold text-emerald-950 flex items-center gap-1.5">
                    <Download className="w-4 h-4 text-emerald-700" />
                    <span>Unduhan Media &amp; Lampiran ({dlLinks.length})</span>
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {dlLinks.map((dl) => (
                      <a
                        key={dl.id}
                        href={dl.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        download
                        className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold shadow-xs transition"
                      >
                        <Download className="w-3.5 h-3.5 shrink-0" />
                        <span>{dl.label}</span>
                        {dl.size && (
                          <span className="text-[10px] font-normal text-emerald-100">
                            ({dl.size})
                          </span>
                        )}
                      </a>
                    ))}
                  </div>
                </div>
              );
            })()}

            {detailActivity.photos && detailActivity.photos.length > 0 && (
              <div className="pt-3 border-t border-slate-100 space-y-2">
                <h4 className="text-xs font-bold text-slate-800">Galeri Dokumentasi</h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {detailActivity.photos.map((photo, idx) => {
                    const meta = detailActivity.galleryMeta?.find((m) => m.url === photo);
                    const safeView = meta?.viewUrl || getSafeDriveViewUrl(photo, meta?.fileId);
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() =>
                          setLightboxImage({
                            url: photo,
                            viewUrl: safeView,
                            title: `${detailActivity.title} — Foto ${idx + 1}`,
                          })
                        }
                        className="aspect-video rounded-xl overflow-hidden bg-slate-100 border border-slate-200 hover:border-emerald-400 transition cursor-pointer"
                      >
                        <img
                          src={resolveImageUrl(photo, LOCAL_FALLBACK_IMAGES.activity)}
                          alt={`${detailActivity.title} ${idx + 1}`}
                          loading="lazy"
                          decoding="async"
                          referrerPolicy="no-referrer"
                          onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.activity)}
                          className="w-full h-full object-cover"
                        />
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              {getSafeDriveViewUrl(
                detailActivity.coverViewUrl || detailActivity.imageUrl,
                detailActivity.coverFileId
              ) && (
                <a
                  href={
                    getSafeDriveViewUrl(
                      detailActivity.coverViewUrl || detailActivity.imageUrl,
                      detailActivity.coverFileId
                    ) || '#'
                  }
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 hover:bg-emerald-100 text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Buka di Drive</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => setDetailActivity(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Tutup Detail
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Lightbox Preview Modal */}
      {lightboxImage && (
        <Modal
          isOpen={!!lightboxImage}
          onClose={() => setLightboxImage(null)}
          title={lightboxImage.title}
          subtitle="Pratinjau Dokumentasi Foto"
          maxWidth="4xl"
        >
          <div className="space-y-4">
            <div className="rounded-2xl overflow-hidden bg-slate-900 flex items-center justify-center max-h-[70vh]">
              <img
                src={resolveImageUrl(lightboxImage.url, LOCAL_FALLBACK_IMAGES.activity)}
                alt={lightboxImage.title}
                decoding="async"
                referrerPolicy="no-referrer"
                onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.activity)}
                className="max-h-[70vh] w-auto object-contain"
              />
            </div>
            <div className="flex justify-end gap-2">
              {lightboxImage.viewUrl && (
                <a
                  href={lightboxImage.viewUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold inline-flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Buka di Drive</span>
                </a>
              )}
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Confirm Delete Modal */}
      <ConfirmModal
        isOpen={!!deleteTargetId}
        onClose={() => setDeleteTargetId(null)}
        onConfirm={() => {
          if (deleteTargetId) {
            deleteActivity(deleteTargetId);
            setDeleteTargetId(null);
          }
        }}
        title="Hapus Laporan Kegiatan"
        message="Apakah Anda yakin ingin menghapus laporan berita dan dokumentasi ini? Tindakan ini tidak dapat dibatalkan."
        confirmText="Hapus Sekarang"
        type="danger"
      />
    </div>
  );
};
