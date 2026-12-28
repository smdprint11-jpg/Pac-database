import React, { useState, useRef, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { Modal } from '../common/Modal';
import { ConfirmModal } from '../common/ConfirmModal';
import { Supervisor, Alumni, HistoricalLeader, Officer } from '../../types';
import {
  Users,
  UserPlus,
  Search,
  Edit,
  Trash2,
  MapPin,
  Award,
  GraduationCap,
  Upload,
  Camera,
  X,
  MessageCircle,
  History,
  RefreshCw,
  ArrowUp,
  ArrowDown,
  ExternalLink,
  CheckCircle2,
} from 'lucide-react';
import {
  getOfficerFallbackAvatar,
  handleImageError,
  LOCAL_FALLBACK_IMAGES,
  resolveImageUrl,
} from '../../utils/rbac';
import {
  getSyncedEstafetLeaders,
  normalizeActivePeriod,
} from '../../utils/leadershipSync';
import { uploadMediaFile } from '../../lib/mediaUpload';

interface SupervisorsViewProps {
  onNavigateTab?: (tab: string) => void;
}

export const SupervisorsView: React.FC<SupervisorsViewProps> = ({ onNavigateTab }) => {
  const {
    supervisors,
    alumni,
    officers,
    settings,
    addSupervisor,
    updateSupervisor,
    deleteSupervisor,
    addAlumni,
    updateAlumni,
    deleteAlumni,
    updateOfficer,
    updateSettings,
    fetchWithAuth,
    showToast,
  } = useApp();

  const [activeTab, setActiveTab] = useState<'all' | 'supervisors' | 'alumni' | 'estafet'>('all');
  const [alumniOrgFilter, setAlumniOrgFilter] = useState<'ALL' | 'IPNU' | 'IPPNU'>('ALL');
  const [estafetOrgFilter, setEstafetOrgFilter] = useState<'ALL' | 'IPNU' | 'IPPNU'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');

  // Modals: Pelindung
  const [isSupModalOpen, setIsSupModalOpen] = useState(false);
  const [selectedSup, setSelectedSup] = useState<Supervisor | null>(null);
  const [deleteSupId, setDeleteSupId] = useState<string | null>(null);
  const [isUploadingSupPhoto, setIsUploadingSupPhoto] = useState(false);

  // Modals: Pembina / Majelis Alumni
  const [isAlmModalOpen, setIsAlmModalOpen] = useState(false);
  const [selectedAlm, setSelectedAlm] = useState<Alumni | null>(null);
  const [deleteAlmId, setDeleteAlmId] = useState<string | null>(null);
  const [isUploadingAlmPhoto, setIsUploadingAlmPhoto] = useState(false);

  // Modals: Estafet Ketua PAC (Demisioner / Lintas Masa Khidmat)
  const [isEstafetModalOpen, setIsEstafetModalOpen] = useState(false);
  const [selectedEstafet, setSelectedEstafet] = useState<HistoricalLeader | null>(null);
  const [deleteEstafetId, setDeleteEstafetId] = useState<string | null>(null);
  const [isUploadingEstafetPhoto, setIsUploadingEstafetPhoto] = useState(false);

  // Modal: Quick Edit Active Ketua (updates single source of truth in PAC Officers)
  const [editingActiveOfficer, setEditingActiveOfficer] = useState<Officer | null>(null);
  const [activeOfficerForm, setActiveOfficerForm] = useState({
    fullName: '',
    nia: '',
    phone: '',
    bio: '',
    photoUrl: '',
  });
  const [isUploadingActivePhoto, setIsUploadingActivePhoto] = useState(false);

  const supPhotoInputRef = useRef<HTMLInputElement>(null);
  const almPhotoInputRef = useRef<HTMLInputElement>(null);
  const estafetPhotoInputRef = useRef<HTMLInputElement>(null);
  const activeOfficerPhotoInputRef = useRef<HTMLInputElement>(null);

  // Supervisor Form
  const [supForm, setSupForm] = useState({
    fullName: '',
    gender: 'L' as 'L' | 'P',
    roleOrTitle: '',
    originOrganization: 'MWC NU Dukun',
    period: '',
    phone: '',
    address: '',
    notes: '',
    photo: '',
  });

  // Alumni Form
  const [almForm, setAlmForm] = useState({
    fullName: '',
    organization: 'IPNU' as 'IPNU' | 'IPPNU',
    gender: 'L' as 'L' | 'P',
    pastPosition: '',
    period: '2018 - 2020',
    phone: '',
    address: '',
    currentActivity: '',
    notes: '',
    photo: '',
  });

  // Estafet Ketua Form (Demisioner / Lintas Masa Khidmat)
  const [estafetForm, setEstafetForm] = useState({
    name: '',
    organization: 'IPNU' as 'IPNU' | 'IPPNU',
    period: '2022 - 2024',
    originUnit: 'PR IPNU Dukun',
    visionOrQuote: '',
    achievementsText: '',
    photo: '',
  });

  // Unified synced Estafet data
  const allSyncedEstafet = useMemo(
    () => getSyncedEstafetLeaders(officers, settings),
    [officers, settings]
  );

  const activeEstafetLeaders = useMemo(
    () => allSyncedEstafet.filter((l) => l.status === 'Aktif'),
    [allSyncedEstafet]
  );

  const demisionerLeaders = useMemo(
    () => allSyncedEstafet.filter((l) => l.status !== 'Aktif'),
    [allSyncedEstafet]
  );

  const activePeriodLabel =
    normalizeActivePeriod(settings.period) || activeEstafetLeaders[0]?.period || '2024 - 2026';

  const persistHistoricalLeadersWithSyncedActive = (nextDemisioner: HistoricalLeader[]) => {
    const activeSnapshots: HistoricalLeader[] = activeEstafetLeaders.map((active) => ({
      id: active.id,
      name: active.name,
      period: active.period,
      organization: active.organization,
      photo: active.photo,
      visionOrQuote: active.visionOrQuote,
      achievements: active.achievements,
      status: 'Aktif',
      originUnit: active.originUnit,
    }));
    updateSettings({
      historicalLeaders: [...activeSnapshots, ...nextDemisioner],
    });
  };

  // File Upload Handlers (Google Drive /media/upload — menghindari payload base64 ditolak 413)
  const handleSupPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      showToast('Ukuran foto terlalu besar, maksimal 2 MB', 'error');
      e.target.value = '';
      return;
    }
    try {
      setIsUploadingSupPhoto(true);
      showToast('Mengunggah pas foto Dewan Pelindung...', 'info');
      const uploaded = await uploadMediaFile({
        file,
        folder: 'avatars',
        entityId: selectedSup?.id || `sup-${Date.now()}`,
        fetchWithAuth,
      });
      setSupForm((prev) => ({ ...prev, photo: uploaded.url || uploaded.viewUrl }));
      showToast('Pas foto Dewan Pelindung berhasil diunggah', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Gagal mengunggah pas foto Dewan Pelindung.', 'error');
    } finally {
      setIsUploadingSupPhoto(false);
      e.target.value = '';
    }
  };

  const handleAlmPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      showToast('Ukuran foto terlalu besar, maksimal 2 MB', 'error');
      e.target.value = '';
      return;
    }
    try {
      setIsUploadingAlmPhoto(true);
      showToast('Mengunggah pas foto Dewan Pembina...', 'info');
      const uploaded = await uploadMediaFile({
        file,
        folder: 'avatars',
        entityId: selectedAlm?.id || `alm-${Date.now()}`,
        fetchWithAuth,
      });
      setAlmForm((prev) => ({ ...prev, photo: uploaded.url || uploaded.viewUrl }));
      showToast('Pas foto Dewan Pembina berhasil diunggah', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Gagal mengunggah pas foto Dewan Pembina.', 'error');
    } finally {
      setIsUploadingAlmPhoto(false);
      e.target.value = '';
    }
  };

  const handleEstafetPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      showToast('Ukuran foto terlalu besar, maksimal 2 MB', 'error');
      e.target.value = '';
      return;
    }
    try {
      setIsUploadingEstafetPhoto(true);
      showToast('Mengunggah pas foto Ketua PAC ke Google Drive...', 'info');
      const uploaded = await uploadMediaFile({
        file,
        folder: 'avatars',
        entityId: selectedEstafet?.id || `estafet-${Date.now()}`,
        fetchWithAuth,
      });
      setEstafetForm((prev) => ({ ...prev, photo: uploaded.url || uploaded.viewUrl }));
      showToast('Pas foto Estafet Ketua berhasil diunggah', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Gagal mengunggah pas foto.', 'error');
    } finally {
      setIsUploadingEstafetPhoto(false);
      e.target.value = '';
    }
  };

  const handleActiveOfficerPhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !editingActiveOfficer) return;
    if (file.size > 2 * 1024 * 1024) {
      showToast('Ukuran foto terlalu besar, maksimal 2 MB', 'error');
      e.target.value = '';
      return;
    }
    try {
      setIsUploadingActivePhoto(true);
      showToast('Mengunggah pas foto Ketua PAC Aktif...', 'info');
      const uploaded = await uploadMediaFile({
        file,
        folder: 'avatars',
        entityId: editingActiveOfficer.id,
        fetchWithAuth,
      });
      setActiveOfficerForm((prev) => ({ ...prev, photoUrl: uploaded.url || uploaded.viewUrl }));
      showToast('Pas foto berhasil diunggah', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Gagal mengunggah pas foto.', 'error');
    } finally {
      setIsUploadingActivePhoto(false);
      e.target.value = '';
    }
  };

  const filteredSupervisors = supervisors.filter((s) => {
    const q = searchQuery.toLowerCase();
    const roleText = (s.roleOrTitle || s.role || s.title || '').toLowerCase();
    return (
      s.fullName.toLowerCase().includes(q) ||
      roleText.includes(q) ||
      (s.originOrganization && s.originOrganization.toLowerCase().includes(q)) ||
      (s.address && s.address.toLowerCase().includes(q))
    );
  });

  const getAlumniOrg = (a: Alumni): 'IPNU' | 'IPPNU' => {
    if (a.organization === 'IPNU' || a.organization === 'IPPNU') return a.organization;
    const posLower = `${a.pastPosition || ''} ${a.formerPosition || ''}`.toLowerCase();
    return posLower.includes('ippnu') || a.gender === 'P' ? 'IPPNU' : 'IPNU';
  };

  const filteredAlumni = alumni.filter((a) => {
    const matchOrg = alumniOrgFilter === 'ALL' || getAlumniOrg(a) === alumniOrgFilter;
    const q = searchQuery.toLowerCase();
    const matchQuery =
      a.fullName.toLowerCase().includes(q) ||
      (a.pastPosition && a.pastPosition.toLowerCase().includes(q)) ||
      (a.currentActivity && a.currentActivity.toLowerCase().includes(q)) ||
      (a.address && a.address.toLowerCase().includes(q));
    return matchOrg && matchQuery;
  });

  const filteredDemisioner = demisionerLeaders.filter((l) => {
    const matchOrg = estafetOrgFilter === 'ALL' || l.organization === estafetOrgFilter;
    const q = searchQuery.toLowerCase();
    const matchQuery =
      l.name.toLowerCase().includes(q) ||
      l.period.toLowerCase().includes(q) ||
      (l.originUnit && l.originUnit.toLowerCase().includes(q)) ||
      (l.visionOrQuote && l.visionOrQuote.toLowerCase().includes(q));
    return matchOrg && matchQuery;
  });

  const handleOpenAddSup = () => {
    setSelectedSup(null);
    setSupForm({
      fullName: '',
      gender: 'L',
      roleOrTitle: 'Dewan Pelindung PAC',
      originOrganization: 'MWC NU Dukun',
      period: '',
      phone: '',
      address: '',
      notes: '',
      photo: '',
    });
    setIsSupModalOpen(true);
  };

  const handleOpenEditSup = (s: Supervisor) => {
    setSelectedSup(s);
    setSupForm({
      fullName: s.fullName,
      gender: s.gender || 'L',
      roleOrTitle: s.roleOrTitle || s.role || s.title || '',
      originOrganization: s.originOrganization || 'MWC NU Dukun',
      period: s.period || '',
      phone: s.phone || '',
      address: s.address || '',
      notes: s.notes || '',
      photo: s.photo || '',
    });
    setIsSupModalOpen(true);
  };

  const handleSaveSup = (e: React.FormEvent) => {
    e.preventDefault();
    if (isUploadingSupPhoto) return;
    const cleanPayload = {
      ...supForm,
      fullName: supForm.fullName.trim(),
      roleOrTitle: supForm.roleOrTitle.trim(),
      originOrganization: supForm.originOrganization.trim(),
      period: supForm.period.trim(),
      phone: supForm.phone.trim(),
      address: supForm.address.trim(),
      notes: supForm.notes.trim(),
      photo: supForm.photo.trim(),
    };
    if (selectedSup) {
      updateSupervisor(selectedSup.id, cleanPayload);
    } else {
      addSupervisor(cleanPayload);
    }
    setIsSupModalOpen(false);
  };

  const handleOpenAddAlm = () => {
    setSelectedAlm(null);
    setAlmForm({
      fullName: '',
      organization: alumniOrgFilter === 'IPPNU' ? 'IPPNU' : 'IPNU',
      gender: alumniOrgFilter === 'IPPNU' ? 'P' : 'L',
      pastPosition:
        alumniOrgFilter === 'IPPNU' ? 'Ketua PAC IPPNU Dukun' : 'Ketua PAC IPNU Dukun',
      period: '2020 - 2022',
      phone: '',
      address: '',
      currentActivity: 'Wirausaha / Praktisi Pendidikan',
      notes: '',
      photo: '',
    });
    setIsAlmModalOpen(true);
  };

  const handleOpenEditAlm = (a: Alumni) => {
    const org = getAlumniOrg(a);
    setSelectedAlm(a);
    setAlmForm({
      fullName: a.fullName,
      organization: org,
      gender: a.gender || (org === 'IPPNU' ? 'P' : 'L'),
      pastPosition: a.pastPosition || a.formerPosition || '',
      period: a.period || '',
      phone: a.phone || '',
      address: a.address || '',
      currentActivity: a.currentActivity || a.currentProfession || '',
      notes: a.notes || '',
      photo: a.photo || '',
    });
    setIsAlmModalOpen(true);
  };

  const handleSaveAlm = (e: React.FormEvent) => {
    e.preventDefault();
    if (isUploadingAlmPhoto) return;
    const cleanPayload = {
      ...almForm,
      fullName: almForm.fullName.trim(),
      pastPosition: almForm.pastPosition.trim(),
      period: almForm.period.trim(),
      phone: almForm.phone.trim(),
      address: almForm.address.trim(),
      currentActivity: almForm.currentActivity.trim(),
      notes: almForm.notes.trim(),
      photo: almForm.photo.trim(),
    };
    if (selectedAlm) {
      updateAlumni(selectedAlm.id, cleanPayload);
    } else {
      addAlumni(cleanPayload);
    }
    setIsAlmModalOpen(false);
  };

  // Estafet Ketua PAC (Demisioner) CRUD
  const handleOpenAddEstafet = () => {
    setSelectedEstafet(null);
    const defaultOrg: 'IPNU' | 'IPPNU' = estafetOrgFilter === 'IPPNU' ? 'IPPNU' : 'IPNU';
    setEstafetForm({
      name: '',
      organization: defaultOrg,
      period: '2020 - 2022',
      originUnit: defaultOrg === 'IPPNU' ? 'PR IPPNU Dukun' : 'PR IPNU Dukun',
      visionOrQuote: '',
      achievementsText: '',
      photo: '',
    });
    setIsEstafetModalOpen(true);
  };

  const handleOpenEditEstafet = (leader: HistoricalLeader) => {
    setSelectedEstafet(leader);
    setEstafetForm({
      name: leader.name,
      organization: leader.organization,
      period: leader.period,
      originUnit: leader.originUnit || `PR ${leader.organization} Dukun`,
      visionOrQuote: leader.visionOrQuote || '',
      achievementsText: Array.isArray(leader.achievements)
        ? leader.achievements.join('\n')
        : '',
      photo: leader.photo || '',
    });
    setIsEstafetModalOpen(true);
  };

  const handleSaveEstafet = (e: React.FormEvent) => {
    e.preventDefault();
    const achievements = estafetForm.achievementsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);

    const payload: HistoricalLeader = {
      id: selectedEstafet?.id || `hl-${Date.now()}`,
      name: estafetForm.name.trim(),
      organization: estafetForm.organization,
      period: estafetForm.period.trim(),
      status: 'Demisioner',
      originUnit: estafetForm.originUnit.trim() || `PR ${estafetForm.organization} Dukun`,
      visionOrQuote: estafetForm.visionOrQuote.trim(),
      achievements: achievements.length > 0 ? achievements : undefined,
      photo:
        estafetForm.photo.trim() ||
        getOfficerFallbackAvatar(estafetForm.organization),
    };

    const nextDemisioner = selectedEstafet
      ? demisionerLeaders.map((item) => (item.id === selectedEstafet.id ? payload : item))
      : [payload, ...demisionerLeaders];

    persistHistoricalLeadersWithSyncedActive(nextDemisioner);
    showToast(
      selectedEstafet
        ? 'Data Estafet Ketua PAC berhasil diperbarui'
        : 'Data Estafet Ketua PAC terdahulu berhasil ditambahkan',
      'success'
    );
    setIsEstafetModalOpen(false);
  };

  const handleMoveDemisioner = (id: string, direction: -1 | 1) => {
    const idx = demisionerLeaders.findIndex((item) => item.id === id);
    const targetIdx = idx + direction;
    if (idx === -1 || targetIdx < 0 || targetIdx >= demisionerLeaders.length) return;
    const reordered = [...demisionerLeaders];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, moved);
    persistHistoricalLeadersWithSyncedActive(reordered);
    showToast('Urutan Estafet Ketua berhasil diperbarui', 'success');
  };

  const handleDeleteEstafet = (id: string) => {
    const nextDemisioner = demisionerLeaders.filter((item) => item.id !== id);
    persistHistoricalLeadersWithSyncedActive(nextDemisioner);
    setDeleteEstafetId(null);
    showToast('Data Estafet Ketua terdahulu berhasil dihapus', 'info');
  };

  // Quick Edit Active Ketua directly on linked Officer (single source of truth)
  const handleOpenEditActiveOfficer = (officerId?: string) => {
    if (!officerId) {
      if (onNavigateTab) onNavigateTab('pac-officers');
      return;
    }
    const target = officers.find((o) => o.id === officerId);
    if (!target) {
      if (onNavigateTab) onNavigateTab('pac-officers');
      return;
    }
    setEditingActiveOfficer(target);
    setActiveOfficerForm({
      fullName: target.fullName,
      nia: target.nia || '',
      phone: target.phone || '',
      bio: target.bio || target.description || '',
      photoUrl: target.photoUrl || target.avatar || '',
    });
  };

  const handleSaveActiveOfficer = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingActiveOfficer) return;
    updateOfficer(editingActiveOfficer.id, {
      fullName: activeOfficerForm.fullName.trim(),
      nia: activeOfficerForm.nia.trim(),
      phone: activeOfficerForm.phone.trim(),
      bio: activeOfficerForm.bio.trim(),
      description: activeOfficerForm.bio.trim(),
      photoUrl: activeOfficerForm.photoUrl.trim(),
      avatar: activeOfficerForm.photoUrl.trim(),
      period: activePeriodLabel,
    });
    setEditingActiveOfficer(null);
  };

  const totalUnifiedCount =
    supervisors.length + alumni.length + activeEstafetLeaders.length + demisionerLeaders.length;

  return (
    <div className="space-y-5 sm:space-y-6 animate-in fade-in duration-200">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4">
        <div>
          <h2 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
            Folder Terpadu: Pelindung, Pembina &amp; Estafet Ketua PAC
          </h2>
          <p className="text-[11px] sm:text-xs text-slate-500 mt-0.5">
            Satu menu terpadu untuk Dewan Pelindung, Dewan Pembina (Majelis Alumni), dan Estafet Kepemimpinan Ketua PAC IPNU &amp; IPPNU Kecamatan Dukun
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={handleOpenAddSup}
            className="px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] sm:text-xs font-bold flex items-center gap-1.5 shadow-sm transition active:scale-95 cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>+ Dewan Pelindung</span>
          </button>
          <button
            type="button"
            onClick={handleOpenAddAlm}
            className="px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-[11px] sm:text-xs font-bold flex items-center gap-1.5 shadow-sm transition active:scale-95 cursor-pointer"
          >
            <UserPlus className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>+ Dewan Pembina</span>
          </button>
          <button
            type="button"
            onClick={handleOpenAddEstafet}
            className="px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[11px] sm:text-xs font-bold flex items-center gap-1.5 shadow-sm transition active:scale-95 cursor-pointer"
          >
            <History className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            <span>+ Estafet Ketua</span>
          </button>
        </div>
      </div>

      {/* Category Filter Tabs inside 1 Unified Folder */}
      <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('all')}
          className={`px-3 sm:px-4 py-2 sm:py-2.5 text-[11px] sm:text-xs font-bold border-b-2 transition flex items-center gap-1.5 sm:gap-2 whitespace-nowrap cursor-pointer ${
            activeTab === 'all'
              ? 'border-emerald-600 text-emerald-800'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Users className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          <span>Semua ({totalUnifiedCount})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('supervisors')}
          className={`px-3 sm:px-4 py-2 sm:py-2.5 text-[11px] sm:text-xs font-bold border-b-2 transition flex items-center gap-1.5 sm:gap-2 whitespace-nowrap cursor-pointer ${
            activeTab === 'supervisors'
              ? 'border-emerald-600 text-emerald-800'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <Award className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          <span>Dewan Pelindung ({supervisors.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('alumni')}
          className={`px-3 sm:px-4 py-2 sm:py-2.5 text-[11px] sm:text-xs font-bold border-b-2 transition flex items-center gap-1.5 sm:gap-2 whitespace-nowrap cursor-pointer ${
            activeTab === 'alumni'
              ? 'border-emerald-600 text-emerald-800'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <GraduationCap className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          <span>Dewan Pembina / Alumni ({alumni.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('estafet')}
          className={`px-3 sm:px-4 py-2 sm:py-2.5 text-[11px] sm:text-xs font-bold border-b-2 transition flex items-center gap-1.5 sm:gap-2 whitespace-nowrap cursor-pointer ${
            activeTab === 'estafet'
              ? 'border-emerald-600 text-emerald-800'
              : 'border-transparent text-slate-500 hover:text-slate-800'
          }`}
        >
          <History className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
          <span>Estafet Ketua PAC ({activeEstafetLeaders.length + demisionerLeaders.length})</span>
        </button>
      </div>

      {/* Search Bar */}
      <div className="bg-white p-3 sm:p-4 rounded-2xl border border-slate-200/80 shadow-xs flex items-center gap-3">
        <div className="flex-1 relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Cari nama tokoh Dewan Pelindung, Dewan Pembina, atau Ketua PAC lintas masa khidmat..."
            className="w-full pl-9 pr-4 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500 focus:outline-hidden"
          />
        </div>
      </div>

      {/* Estafet Kepemimpinan & Khidmat Ketua PAC IPNU & IPPNU */}
      {(activeTab === 'all' || activeTab === 'estafet') && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-900 uppercase tracking-wider">
              <History className="w-4 h-4 text-emerald-700" />
              <span>Estafet Kepemimpinan Ketua PAC IPNU &amp; IPPNU</span>
            </div>
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10.5px] font-semibold">
              <RefreshCw className="w-3 h-3 text-emerald-600" />
              <span>Periode Aktif ({activePeriodLabel}) Tersinkron Otomatis</span>
            </div>
          </div>

          {/* Active Synced Period Highlight (No double entry needed) */}
          <div className="bg-gradient-to-br from-emerald-50/90 via-white to-teal-50/50 border border-emerald-200/90 rounded-2xl p-3.5 sm:p-5 space-y-3 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <div className="flex items-center gap-1.5 text-xs sm:text-sm font-bold text-emerald-950">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Ketua PAC Periode Aktif ({activePeriodLabel}) — Sinkron Otomatis</span>
                </div>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  Diambil otomatis dari Database Pengurus PAC &amp; Masa Khidmat Website agar tidak perlu input data ganda.
                </p>
              </div>
              {onNavigateTab && (
                <button
                  type="button"
                  onClick={() => onNavigateTab('pac-officers')}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white hover:bg-emerald-50 border border-emerald-300 text-emerald-800 text-[11px] font-bold shadow-2xs transition cursor-pointer self-start sm:self-auto shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Kelola di Pengurus PAC</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {activeEstafetLeaders.map((leader) => {
                const isIpnu = leader.organization === 'IPNU';
                return (
                  <div
                    key={leader.id}
                    className="bg-white/95 rounded-2xl p-3.5 border border-emerald-200/80 shadow-2xs flex items-start gap-3"
                  >
                    <img
                      src={resolveImageUrl(leader.photo, getOfficerFallbackAvatar(leader.organization))}
                      alt={leader.name}
                      onError={(e) => handleImageError(e, getOfficerFallbackAvatar(leader.organization))}
                      className="w-12 h-16 rounded-xl object-cover border border-slate-200 shrink-0 shadow-2xs"
                    />
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase ${
                            isIpnu
                              ? 'bg-emerald-700 text-white'
                              : 'bg-amber-500 text-slate-950'
                          }`}
                        >
                          Ketua PAC {leader.organization}
                        </span>
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-100 text-emerald-800">
                          Aktif · {leader.period}
                        </span>
                        {leader.isAutoSynced && (
                          <span className="px-2 py-0.5 rounded-md text-[9.5px] font-semibold bg-sky-50 text-sky-700 border border-sky-200">
                            Sinkron Pengurus PAC
                          </span>
                        )}
                      </div>
                      <h4 className="font-bold text-slate-900 text-sm truncate">{leader.name}</h4>
                      {leader.visionOrQuote && (
                        <p className="text-[11px] text-slate-600 line-clamp-2 italic">
                          &ldquo;{leader.visionOrQuote}&rdquo;
                        </p>
                      )}
                      <div className="pt-1 flex items-center justify-between gap-2 text-[10.5px] text-slate-500">
                        <span className="truncate font-mono">
                          {leader.nia ? `NIA: ${leader.nia}` : leader.originUnit || `PAC ${leader.organization} Dukun`}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleOpenEditActiveOfficer(leader.linkedOfficerId)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-semibold transition cursor-pointer shrink-0"
                        >
                          <Edit className="w-3 h-3" />
                          <span>Edit Cepat</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
              {activeEstafetLeaders.length === 0 && (
                <div className="col-span-full p-4 rounded-xl bg-white border border-dashed border-emerald-300 text-xs text-slate-600">
                  Belum ada data Ketua PAC IPNU atau Ketua PAC IPPNU aktif di Database Pengurus PAC. Tambahkan melalui menu <strong>Pengurus PAC</strong> dengan jabatan &ldquo;Ketua PAC IPNU&rdquo; / &ldquo;Ketua PAC IPPNU&rdquo;.
                </div>
              )}
            </div>
          </div>

          {/* Demisioner / Historical Estafet List */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <span className="text-xs font-bold text-slate-700">
                Arsip Estafet Ketua PAC Terdahulu / Demisioner ({filteredDemisioner.length})
              </span>
              <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white border border-slate-200">
                {([
                  { id: 'ALL', label: `Semua (${demisionerLeaders.length})` },
                  {
                    id: 'IPNU',
                    label: `Ketua IPNU (${demisionerLeaders.filter((l) => l.organization === 'IPNU').length})`,
                  },
                  {
                    id: 'IPPNU',
                    label: `Ketua IPPNU (${demisionerLeaders.filter((l) => l.organization === 'IPPNU').length})`,
                  },
                ] as const).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setEstafetOrgFilter(tab.id)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                      estafetOrgFilter === tab.id
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : 'text-slate-600 hover:bg-emerald-50 hover:text-emerald-800'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
              {filteredDemisioner.map((leader, idx) => {
                const isIpnu = leader.organization === 'IPNU';
                return (
                  <div
                    key={leader.id}
                    className="bg-white p-4 sm:p-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col justify-between hover:shadow-md transition"
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-start gap-3">
                        <img
                          src={resolveImageUrl(leader.photo, getOfficerFallbackAvatar(leader.organization))}
                          alt={leader.name}
                          onError={(e) => handleImageError(e, getOfficerFallbackAvatar(leader.organization))}
                          className="w-12 h-14 rounded-xl object-cover border border-slate-200 shrink-0 shadow-2xs"
                        />
                        <div className="flex-1 min-w-0">
                          <h3 className="font-bold text-slate-900 text-sm line-clamp-1">{leader.name}</h3>
                          <p className="text-xs text-emerald-700 font-semibold line-clamp-1">
                            Ketua PAC {leader.organization} Dukun
                          </p>
                          <div className="flex flex-wrap items-center gap-1 mt-1">
                            <span
                              className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                                isIpnu
                                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  : 'bg-amber-50 text-amber-800 border border-amber-200'
                              }`}
                            >
                              {leader.organization} · Demisioner
                            </span>
                            <span className="inline-block px-2 py-0.5 rounded text-[10px] font-mono font-medium bg-slate-100 text-slate-700">
                              {leader.period}
                            </span>
                          </div>
                        </div>
                      </div>

                      {leader.originUnit && (
                        <div className="text-[11px] text-slate-600 flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                          <span className="truncate">{leader.originUnit}</span>
                        </div>
                      )}

                      {leader.visionOrQuote && (
                        <p className="text-xs text-slate-600 italic bg-slate-50 p-2.5 rounded-xl border border-slate-100 line-clamp-2">
                          &ldquo;{leader.visionOrQuote}&rdquo;
                        </p>
                      )}

                      {Array.isArray(leader.achievements) && leader.achievements.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {leader.achievements.slice(0, 2).map((ach, i) => (
                            <span
                              key={i}
                              className="px-2 py-0.5 rounded-md bg-emerald-50/70 text-emerald-800 border border-emerald-200/70 text-[10px] truncate max-w-full"
                            >
                              {ach}
                            </span>
                          ))}
                          {leader.achievements.length > 2 && (
                            <span className="px-1.5 py-0.5 rounded-md bg-slate-100 text-slate-600 text-[10px]">
                              +{leader.achievements.length - 2}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="pt-3 mt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleMoveDemisioner(leader.id, -1)}
                          disabled={idx === 0 || estafetOrgFilter !== 'ALL' || !!searchQuery}
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-35 transition cursor-pointer"
                          title="Geser naik"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveDemisioner(leader.id, 1)}
                          disabled={
                            idx === filteredDemisioner.length - 1 ||
                            estafetOrgFilter !== 'ALL' ||
                            !!searchQuery
                          }
                          className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 disabled:opacity-35 transition cursor-pointer"
                          title="Geser turun"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleOpenEditEstafet(leader)}
                          className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 transition cursor-pointer"
                          title="Edit Data Estafet Ketua"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteEstafetId(leader.id)}
                          className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 transition cursor-pointer"
                          title="Hapus Data Estafet Ketua"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}

              {filteredDemisioner.length === 0 && (
                <div className="col-span-full bg-white rounded-2xl border border-dashed border-slate-300 p-6 text-center text-xs text-slate-500">
                  Belum ada arsip Ketua PAC terdahulu yang cocok dengan filter. Klik <strong>+ Estafet Ketua</strong> untuk mencatat masa khidmat sebelumnya.
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Supervisors Content (Dewan Pelindung) */}
      {(activeTab === 'all' || activeTab === 'supervisors') && (
        <div className="space-y-3 pt-1">
          {activeTab === 'all' && (
            <div className="flex items-center gap-2 text-xs font-bold text-emerald-800 uppercase tracking-wider px-1">
              <Award className="w-4 h-4" />
              <span>Kategori: Dewan Pelindung ({filteredSupervisors.length})</span>
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredSupervisors.map((sup) => (
            <div
              key={sup.id}
              className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col justify-between hover:shadow-md transition"
            >
              <div className="space-y-3">
                <div className="flex items-start gap-3">
                  {sup.photo ? (
                    <img
                      src={resolveImageUrl(sup.photo, LOCAL_FALLBACK_IMAGES.avatarDefault)}
                      alt={sup.fullName}
                      referrerPolicy="no-referrer"
                      onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.avatarDefault)}
                      className="w-12 h-14 rounded-xl object-cover object-top border border-slate-200 shrink-0 shadow-2xs"
                    />
                  ) : (
                    <div className="w-12 h-14 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-800 font-bold text-sm shrink-0">
                      {sup.fullName.charAt(0)}
                    </div>
                  )}

                  <div className="flex-1 min-w-0">
                    <h3 className="font-bold text-slate-900 text-sm line-clamp-1">{sup.fullName}</h3>
                    <p className="text-xs text-emerald-700 font-semibold line-clamp-1">
                      {sup.roleOrTitle || sup.role || sup.title}
                    </p>
                    <div className="flex flex-wrap items-center gap-1 mt-1">
                      <span className="inline-block px-2 py-0.5 rounded text-[10px] font-medium bg-slate-100 text-slate-600">
                        {sup.originOrganization || 'MWC NU Dukun'}
                      </span>
                      {sup.period && (
                        <span className="inline-block px-2 py-0.5 rounded text-[10px] font-mono font-medium bg-emerald-50 text-emerald-700 border border-emerald-200/70">
                          {sup.period}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {sup.notes && (
                  <p className="text-xs text-slate-600 italic bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                    "{sup.notes}"
                  </p>
                )}

                <div className="space-y-1 text-xs text-slate-500 pt-1">
                  {sup.phone && (
                    <a
                      href={`https://wa.me/${sup.phone.replace(/[^0-9]/g, '')}`}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-1.5 text-emerald-700 hover:text-emerald-800 hover:underline"
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span className="font-mono">{sup.phone} (WhatsApp)</span>
                    </a>
                  )}
                  {sup.address && (
                    <div className="flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="line-clamp-1">{sup.address}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-4 mt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  onClick={() => handleOpenEditSup(sup)}
                  className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 transition cursor-pointer"
                  title="Edit Data Pembina"
                >
                  <Edit className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setDeleteSupId(sup.id)}
                  className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 transition cursor-pointer"
                  title="Hapus Pembina"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
          </div>
        </div>
      )}

      {/* Alumni Content (Dewan Pembina) */}
      {(activeTab === 'all' || activeTab === 'alumni') && (
        <div className="space-y-3 pt-2">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            {activeTab === 'all' ? (
              <div className="flex items-center gap-2 text-xs font-bold text-teal-800 uppercase tracking-wider">
                <GraduationCap className="w-4 h-4" />
                <span>Kategori: Dewan Pembina / Majelis Alumni ({filteredAlumni.length})</span>
              </div>
            ) : (
              <span className="text-xs font-bold text-teal-800">Filter Majelis Alumni:</span>
            )}
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white border border-slate-200">
              {([
                { id: 'ALL', label: `Semua Alumni (${alumni.length})` },
                {
                  id: 'IPNU',
                  label: `Majelis Alumni IPNU (${alumni.filter((a) => getAlumniOrg(a) === 'IPNU').length})`,
                },
                {
                  id: 'IPPNU',
                  label: `Majelis Alumni IPPNU (${alumni.filter((a) => getAlumniOrg(a) === 'IPPNU').length})`,
                },
              ] as const).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setAlumniOrgFilter(tab.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition cursor-pointer ${
                    alumniOrgFilter === tab.id
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 hover:bg-emerald-50 hover:text-emerald-800'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredAlumni.map((alm) => {
            const almOrg = getAlumniOrg(alm);
            return (
            <div
              key={alm.id}
              className="bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col justify-between hover:shadow-md transition"
            >
              <div className="space-y-3">
                <div className="flex items-start gap-3">
                  {alm.photo ? (
                    <img
                      src={resolveImageUrl(alm.photo, LOCAL_FALLBACK_IMAGES.avatarDefault)}
                      alt={alm.fullName}
                      referrerPolicy="no-referrer"
                      onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.avatarDefault)}
                      className="w-12 h-14 rounded-xl object-cover object-top border border-slate-200 shrink-0 shadow-2xs"
                    />
                  ) : (
                    <div className="w-12 h-14 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-800 font-bold text-sm shrink-0">
                      {alm.fullName.charAt(0)}
                    </div>
                  )}

                  <div className="flex-1 min-w-0">
                    <h3 className="font-bold text-slate-900 text-sm line-clamp-1">{alm.fullName}</h3>
                    <p className="text-xs text-emerald-700 font-semibold line-clamp-1">
                      {alm.pastPosition || alm.formerPosition}
                    </p>
                    <div className="flex flex-wrap items-center gap-1 mt-1">
                      <span
                        className={`inline-block px-2 py-0.5 rounded text-[10px] font-bold ${
                          almOrg === 'IPPNU'
                            ? 'bg-teal-50 text-teal-800 border border-teal-200'
                            : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        }`}
                      >
                        Majelis Alumni {almOrg}
                      </span>
                      <span className="inline-block px-2 py-0.5 rounded text-[10px] font-mono font-medium bg-slate-100 text-slate-600">
                        {alm.period}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="text-xs text-slate-700 bg-slate-50 p-2.5 rounded-xl border border-slate-100">
                  <span className="font-bold block text-[11px] text-slate-500">Aktivitas Sekarang:</span>
                  <span>{alm.currentActivity || alm.currentProfession || '-'}</span>
                </div>

                <div className="space-y-1 text-xs text-slate-500 pt-1">
                  {alm.phone && (
                    <a
                      href={`https://wa.me/${alm.phone.replace(/[^0-9]/g, '')}`}
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center gap-1.5 text-emerald-700 hover:text-emerald-800 hover:underline"
                    >
                      <MessageCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      <span className="font-mono">{alm.phone} (WhatsApp)</span>
                    </a>
                  )}
                  {alm.address && (
                    <div className="flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                      <span className="line-clamp-1">{alm.address}</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="pt-4 mt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  onClick={() => handleOpenEditAlm(alm)}
                  className="p-1.5 rounded-lg text-blue-600 hover:bg-blue-50 transition cursor-pointer"
                  title="Edit Data Alumni"
                >
                  <Edit className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setDeleteAlmId(alm.id)}
                  className="p-1.5 rounded-lg text-red-500 hover:bg-red-50 transition cursor-pointer"
                  title="Hapus Alumni"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
            );
          })}
          </div>
        </div>
      )}

      {/* Supervisor Modal */}
      <Modal
        isOpen={isSupModalOpen}
        onClose={() => setIsSupModalOpen(false)}
        title={selectedSup ? 'Edit Data Pelindung' : 'Tambah Dewan Pelindung PAC'}
        subtitle="Masukkan profil kehormatan, pas foto, dan nomor WhatsApp resmi"
        maxWidth="xl"
      >
        <form onSubmit={handleSaveSup} className="space-y-4">
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center gap-3">
            {supForm.photo ? (
              <div className="relative group w-14 h-18 rounded-lg overflow-hidden border border-slate-300 bg-white shrink-0">
                <img
                  src={resolveImageUrl(supForm.photo, LOCAL_FALLBACK_IMAGES.avatarDefault)}
                  alt="Preview"
                  referrerPolicy="no-referrer"
                  onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.avatarDefault)}
                  className="w-full h-full object-cover object-top"
                />
                <button
                  type="button"
                  onClick={() => setSupForm({ ...supForm, photo: '' })}
                  className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white"
                >
                  <X className="w-4 h-4 text-red-400" />
                </button>
              </div>
            ) : (
              <div className="w-14 h-18 rounded-lg border border-dashed border-slate-300 flex flex-col items-center justify-center text-slate-400 text-[9px] shrink-0 bg-white">
                <Camera className="w-5 h-5 mb-0.5" />
                <span>Pas Foto</span>
              </div>
            )}
            <div className="space-y-1 flex-1">
              <input
                type="file"
                ref={supPhotoInputRef}
                accept="image/*"
                onChange={handleSupPhotoUpload}
                className="hidden"
              />
              <button
                type="button"
                disabled={isUploadingSupPhoto}
                onClick={() => supPhotoInputRef.current?.click()}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{isUploadingSupPhoto ? 'Mengunggah...' : 'Upload Pas Foto Pelindung'}</span>
              </button>
              <input
                type="url"
                value={supForm.photo}
                onChange={(e) => setSupForm({ ...supForm, photo: e.target.value })}
                placeholder="Atau tempel URL foto..."
                className="w-full px-2 py-1 text-xs border border-slate-300 rounded-md focus:ring-1 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap & Gelar *</label>
              <input
                type="text"
                required
                value={supForm.fullName}
                onChange={(e) => setSupForm({ ...supForm, fullName: e.target.value })}
                placeholder="Contoh: K.H. Moh. Sholeh, M.Pd.I"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jabatan Kehormatan / Peran *</label>
              <input
                type="text"
                required
                value={supForm.roleOrTitle}
                onChange={(e) => setSupForm({ ...supForm, roleOrTitle: e.target.value })}
                placeholder="Contoh: Ketua Tanfidziyah MWC NU"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Asal Lembaga / Banom *</label>
              <input
                type="text"
                required
                value={supForm.originOrganization}
                onChange={(e) => setSupForm({ ...supForm, originOrganization: e.target.value })}
                placeholder="Contoh: MWC NU Dukun"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor WhatsApp Aktif</label>
              <input
                type="tel"
                value={supForm.phone}
                onChange={(e) => setSupForm({ ...supForm, phone: e.target.value })}
                placeholder="081234567890"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Domisili / Alamat</label>
              <input
                type="text"
                value={supForm.address}
                onChange={(e) => setSupForm({ ...supForm, address: e.target.value })}
                placeholder="Desa Dukun / Gresik"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Periode / Masa Khidmat (Opsional)
              </label>
              <input
                type="text"
                value={supForm.period}
                onChange={(e) => setSupForm({ ...supForm, period: e.target.value })}
                placeholder="Kosongkan untuk mengikuti periode aktif website, atau isi misal: 2025 - 2027"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Pesan Arahan / Catatan</label>
            <textarea
              rows={2}
              value={supForm.notes}
              onChange={(e) => setSupForm({ ...supForm, notes: e.target.value })}
              placeholder="Pesan nasihat atau bidang pengawalan organisasi..."
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500 resize-none"
            />
          </div>

          <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsSupModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isUploadingSupPhoto}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold shadow-xs cursor-pointer"
            >
              {selectedSup ? 'Simpan Perubahan' : 'Tambah Pelindung'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Alumni Modal */}
      <Modal
        isOpen={isAlmModalOpen}
        onClose={() => setIsAlmModalOpen(false)}
        title={selectedAlm ? 'Edit Data Alumni' : 'Tambah Majelis Alumni'}
        subtitle="Masukkan rekam jejak kepengurusan, pas foto, dan nomor WhatsApp alumni"
        maxWidth="xl"
      >
        <form onSubmit={handleSaveAlm} className="space-y-4">
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center gap-3">
            {almForm.photo ? (
              <div className="relative group w-14 h-18 rounded-lg overflow-hidden border border-slate-300 bg-white shrink-0">
                <img
                  src={resolveImageUrl(almForm.photo, LOCAL_FALLBACK_IMAGES.avatarDefault)}
                  alt="Preview"
                  referrerPolicy="no-referrer"
                  onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.avatarDefault)}
                  className="w-full h-full object-cover object-top"
                />
                <button
                  type="button"
                  onClick={() => setAlmForm({ ...almForm, photo: '' })}
                  className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white"
                >
                  <X className="w-4 h-4 text-red-400" />
                </button>
              </div>
            ) : (
              <div className="w-14 h-18 rounded-lg border border-dashed border-slate-300 flex flex-col items-center justify-center text-slate-400 text-[9px] shrink-0 bg-white">
                <Camera className="w-5 h-5 mb-0.5" />
                <span>Pas Foto</span>
              </div>
            )}
            <div className="space-y-1 flex-1">
              <input
                type="file"
                ref={almPhotoInputRef}
                accept="image/*"
                onChange={handleAlmPhotoUpload}
                className="hidden"
              />
              <button
                type="button"
                disabled={isUploadingAlmPhoto}
                onClick={() => almPhotoInputRef.current?.click()}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{isUploadingAlmPhoto ? 'Mengunggah...' : 'Upload Pas Foto Alumni'}</span>
              </button>
              <input
                type="url"
                value={almForm.photo}
                onChange={(e) => setAlmForm({ ...almForm, photo: e.target.value })}
                placeholder="Atau tempel URL foto..."
                className="w-full px-2 py-1 text-xs border border-slate-300 rounded-md focus:ring-1 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nama Lengkap & Gelar *</label>
              <input
                type="text"
                required
                value={almForm.fullName}
                onChange={(e) => setAlmForm({ ...almForm, fullName: e.target.value })}
                placeholder="Contoh: H. Mukhlis Ridwan, M.Si"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Majelis Alumni *
              </label>
              <select
                value={almForm.organization}
                onChange={(e) => {
                  const org = e.target.value as 'IPNU' | 'IPPNU';
                  setAlmForm({
                    ...almForm,
                    organization: org,
                    gender: org === 'IPPNU' ? 'P' : 'L',
                  });
                }}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-900 focus:ring-2 focus:ring-emerald-500"
              >
                <option value="IPNU">Majelis Alumni IPNU</option>
                <option value="IPPNU">Majelis Alumni IPPNU</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Jabatan Masa Khidmat Dahulu *</label>
              <input
                type="text"
                required
                value={almForm.pastPosition}
                onChange={(e) => setAlmForm({ ...almForm, pastPosition: e.target.value })}
                placeholder={
                  almForm.organization === 'IPPNU'
                    ? 'Contoh: Ketua PAC IPPNU Dukun'
                    : 'Contoh: Ketua PAC IPNU Dukun'
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Periode Masa Bakti *</label>
              <input
                type="text"
                required
                value={almForm.period}
                onChange={(e) => setAlmForm({ ...almForm, period: e.target.value })}
                placeholder="Contoh: 2012 - 2014"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Nomor WhatsApp Aktif</label>
              <input
                type="tel"
                value={almForm.phone}
                onChange={(e) => setAlmForm({ ...almForm, phone: e.target.value })}
                placeholder="081234567890"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Aktivitas / Profesi Sekarang</label>
              <input
                type="text"
                value={almForm.currentActivity}
                onChange={(e) => setAlmForm({ ...almForm, currentActivity: e.target.value })}
                placeholder="Contoh: Dosen / Pengusaha / Tokoh Masyarakat"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Domisili / Alamat
              </label>
              <input
                type="text"
                value={almForm.address}
                onChange={(e) => setAlmForm({ ...almForm, address: e.target.value })}
                placeholder="Contoh: Desa Dukun, Kec. Dukun, Gresik"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsAlmModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isUploadingAlmPhoto}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold shadow-xs cursor-pointer"
            >
              {selectedAlm ? 'Simpan Perubahan' : 'Tambah Alumni'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Estafet Ketua PAC (Demisioner) Modal */}
      <Modal
        isOpen={isEstafetModalOpen}
        onClose={() => setIsEstafetModalOpen(false)}
        title={
          selectedEstafet
            ? 'Edit Data Estafet Ketua PAC Terdahulu'
            : 'Tambah Estafet Ketua PAC Terdahulu'
        }
        subtitle="Untuk periode aktif saat ini sudah tersinkron otomatis dari Database Pengurus PAC"
        maxWidth="xl"
      >
        <form onSubmit={handleSaveEstafet} className="space-y-4">
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center gap-3">
            {estafetForm.photo ? (
              <div className="relative group w-14 h-18 rounded-lg overflow-hidden border border-slate-300 bg-white shrink-0">
                <img src={estafetForm.photo} alt="Preview" className="w-full h-full object-cover" />
                <button
                  type="button"
                  onClick={() => setEstafetForm({ ...estafetForm, photo: '' })}
                  className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white"
                >
                  <X className="w-4 h-4 text-red-400" />
                </button>
              </div>
            ) : (
              <div className="w-14 h-18 rounded-lg border border-dashed border-slate-300 flex flex-col items-center justify-center text-slate-400 text-[9px] shrink-0 bg-white">
                <Camera className="w-5 h-5 mb-0.5" />
                <span>Pas Foto</span>
              </div>
            )}
            <div className="space-y-1 flex-1">
              <input
                type="file"
                ref={estafetPhotoInputRef}
                accept="image/*"
                onChange={handleEstafetPhotoUpload}
                className="hidden"
              />
              <button
                type="button"
                disabled={isUploadingEstafetPhoto}
                onClick={() => estafetPhotoInputRef.current?.click()}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{isUploadingEstafetPhoto ? 'Mengunggah...' : 'Upload Pas Foto Ketua'}</span>
              </button>
              <input
                type="url"
                value={estafetForm.photo}
                onChange={(e) => setEstafetForm({ ...estafetForm, photo: e.target.value })}
                placeholder="Atau tempel URL foto..."
                className="w-full px-2 py-1 text-xs border border-slate-300 rounded-md focus:ring-1 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Lengkap &amp; Gelar *
              </label>
              <input
                type="text"
                required
                value={estafetForm.name}
                onChange={(e) => setEstafetForm({ ...estafetForm, name: e.target.value })}
                placeholder="Contoh: Ahmad Faruq, S.Kom"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Organisasi *
              </label>
              <select
                value={estafetForm.organization}
                onChange={(e) =>
                  setEstafetForm({
                    ...estafetForm,
                    organization: e.target.value as 'IPNU' | 'IPPNU',
                  })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-900 focus:ring-2 focus:ring-emerald-500"
              >
                <option value="IPNU">Ketua PAC IPNU</option>
                <option value="IPPNU">Ketua PAC IPPNU</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Periode Masa Khidmat *
              </label>
              <input
                type="text"
                required
                value={estafetForm.period}
                onChange={(e) => setEstafetForm({ ...estafetForm, period: e.target.value })}
                placeholder="Contoh: 2022 - 2024"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Asal Ranting / Komisariat
              </label>
              <input
                type="text"
                value={estafetForm.originUnit}
                onChange={(e) => setEstafetForm({ ...estafetForm, originUnit: e.target.value })}
                placeholder="Contoh: PR IPNU Tebuwung"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Kutipan / Visi Khidmat
              </label>
              <textarea
                rows={2}
                value={estafetForm.visionOrQuote}
                onChange={(e) =>
                  setEstafetForm({ ...estafetForm, visionOrQuote: e.target.value })
                }
                placeholder="Kutipan inspiratif atau visi kepemimpinan..."
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500 resize-none"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Capaian / Program Unggulan (1 baris per capaian)
              </label>
              <textarea
                rows={3}
                value={estafetForm.achievementsText}
                onChange={(e) =>
                  setEstafetForm({ ...estafetForm, achievementsText: e.target.value })
                }
                placeholder={'Contoh:\nPembentukan 4 Pimpinan Komisariat Baru\nLAKMUD Raya Zona Utara'}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500 resize-none"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsEstafetModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer"
            >
              {selectedEstafet ? 'Simpan Perubahan' : 'Simpan Estafet Ketua'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Quick Edit Active Ketua PAC (writes directly to linked PAC Officer record) */}
      <Modal
        isOpen={!!editingActiveOfficer}
        onClose={() => setEditingActiveOfficer(null)}
        title={`Edit Ketua PAC ${editingActiveOfficer?.organization || ''} Aktif (${activePeriodLabel})`}
        subtitle="Perubahan langsung tersinkron ke Database Pengurus PAC & seluruh halaman publik (tanpa data ganda)"
        maxWidth="lg"
      >
        <form onSubmit={handleSaveActiveOfficer} className="space-y-4">
          <div className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex items-center gap-3">
            {activeOfficerForm.photoUrl ? (
              <div className="relative group w-14 h-18 rounded-lg overflow-hidden border border-slate-300 bg-white shrink-0">
                <img
                  src={activeOfficerForm.photoUrl}
                  alt="Preview"
                  className="w-full h-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => setActiveOfficerForm({ ...activeOfficerForm, photoUrl: '' })}
                  className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition flex items-center justify-center text-white"
                >
                  <X className="w-4 h-4 text-red-400" />
                </button>
              </div>
            ) : (
              <div className="w-14 h-18 rounded-lg border border-dashed border-slate-300 flex flex-col items-center justify-center text-slate-400 text-[9px] shrink-0 bg-white">
                <Camera className="w-5 h-5 mb-0.5" />
                <span>Pas Foto</span>
              </div>
            )}
            <div className="space-y-1 flex-1">
              <input
                type="file"
                ref={activeOfficerPhotoInputRef}
                accept="image/*"
                onChange={handleActiveOfficerPhotoUpload}
                className="hidden"
              />
              <button
                type="button"
                disabled={isUploadingActivePhoto}
                onClick={() => activeOfficerPhotoInputRef.current?.click()}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{isUploadingActivePhoto ? 'Mengunggah...' : 'Upload Pas Foto'}</span>
              </button>
              <input
                type="url"
                value={activeOfficerForm.photoUrl}
                onChange={(e) =>
                  setActiveOfficerForm({ ...activeOfficerForm, photoUrl: e.target.value })
                }
                placeholder="Atau tempel URL foto..."
                className="w-full px-2 py-1 text-xs border border-slate-300 rounded-md focus:ring-1 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Nama Lengkap &amp; Gelar *
              </label>
              <input
                type="text"
                required
                value={activeOfficerForm.fullName}
                onChange={(e) =>
                  setActiveOfficerForm({ ...activeOfficerForm, fullName: e.target.value })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">NIA</label>
              <input
                type="text"
                value={activeOfficerForm.nia}
                onChange={(e) =>
                  setActiveOfficerForm({ ...activeOfficerForm, nia: e.target.value })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                No. WhatsApp
              </label>
              <input
                type="tel"
                value={activeOfficerForm.phone}
                onChange={(e) =>
                  setActiveOfficerForm({ ...activeOfficerForm, phone: e.target.value })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Visi / Kutipan / Bio Singkat
              </label>
              <textarea
                rows={2}
                value={activeOfficerForm.bio}
                onChange={(e) =>
                  setActiveOfficerForm({ ...activeOfficerForm, bio: e.target.value })
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500 resize-none"
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEditingActiveOfficer(null)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              Batal
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-xs cursor-pointer"
            >
              Simpan &amp; Sinkronkan
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Modals */}
      <ConfirmModal
        isOpen={!!deleteSupId}
        onClose={() => setDeleteSupId(null)}
        onConfirm={() => {
          if (deleteSupId) {
            deleteSupervisor(deleteSupId);
            setDeleteSupId(null);
          }
        }}
        title="Hapus Data Pelindung"
        message="Apakah Anda yakin ingin menghapus data Dewan Pelindung ini? Tindakan ini tidak dapat dibatalkan."
        confirmText="Hapus Sekarang"
        type="danger"
      />

      <ConfirmModal
        isOpen={!!deleteAlmId}
        onClose={() => setDeleteAlmId(null)}
        onConfirm={() => {
          if (deleteAlmId) {
            deleteAlumni(deleteAlmId);
            setDeleteAlmId(null);
          }
        }}
        title="Hapus Data Alumni"
        message="Apakah Anda yakin ingin menghapus data Alumni ini? Tindakan ini tidak dapat dibatalkan."
        confirmText="Hapus Sekarang"
        type="danger"
      />

      <ConfirmModal
        isOpen={!!deleteEstafetId}
        onClose={() => setDeleteEstafetId(null)}
        onConfirm={() => {
          if (deleteEstafetId) {
            handleDeleteEstafet(deleteEstafetId);
          }
        }}
        title="Hapus Data Estafet Ketua"
        message="Apakah Anda yakin ingin menghapus riwayat Ketua PAC terdahulu ini?"
        confirmText="Hapus Sekarang"
        type="danger"
      />
    </div>
  );
};
