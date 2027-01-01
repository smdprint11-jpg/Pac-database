import React, { useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Modal } from '../common/Modal';
import {
  getActiveStatusBadge,
  computeProportionalRatios,
  countUnitSocialLinks,
  normalizeSocialUrl,
  DEFAULT_WEIGHTS,
} from '../../utils/scoring';
import { FadeUp, useGsapStaggerFadeUp } from '../common/MotionPrimitives';
import {
  Building2,
  School,
  Users,
  UserCheck,
  Calendar,
  AlertCircle,
  Upload,
  UserPlus,
  MessageCircle,
  Award,
  Share2,
  Camera,
  Edit,
  MapPin,
  Phone,
  Mail,
  Instagram,
  Facebook,
  Youtube,
  Loader2,
  Trash2,
  FileCheck2,
} from 'lucide-react';
import {
  getOfficerFallbackAvatar,
  getUserScopeId,
  handleImageError,
  LOCAL_FALLBACK_IMAGES,
  matchesUnitScope,
  normalizeDriveImageUrl,
  resolveImageUrl,
  resolveMemberPhotoUrl,
  resolveOfficerPhotoUrl,
} from '../../utils/rbac';
import { uploadMediaFile } from '../../lib/mediaUpload';
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from 'recharts';

interface BranchOverviewProps {
  onNavigateTab: (tab: string) => void;
}

export const BranchOverview: React.FC<BranchOverviewProps> = ({ onNavigateTab }) => {
  const {
    currentUser,
    units,
    members,
    officers,
    activities,
    weights,
    settings,
    updateUnit,
    fetchWithAuth,
    showToast,
  } = useApp();

  const scopeId = getUserScopeId(currentUser);
  const unit = scopeId ? units.find((u) => u.id === scopeId) : undefined;
  const kpiGridRef = useRef<HTMLDivElement | null>(null);
  useGsapStaggerFadeUp(kpiGridRef, '[data-gsap-card]', [unit?.id]);

  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [profileForm, setProfileForm] = useState({
    logo: '',
    villageOrSchool: '',
    address: '',
    phoneLeader: '',
    email: '',
    foundedYear: '',
    socialLinks: {
      instagram: '',
      facebook: '',
      youtube: '',
      tiktok: '',
    },
  });

  if (!unit) {
    return (
      <div className="glass-surface rounded-3xl p-8 text-center border border-amber-200/80">
        <div className="w-12 h-12 rounded-2xl bg-amber-50/80 text-amber-700 flex items-center justify-center mx-auto mb-3 border border-amber-200/80">
          <AlertCircle className="w-6 h-6" />
        </div>
        <h3 className="text-base font-bold text-[#12211A]">Pangkalan Belum Terhubung</h3>
        <p className="text-xs text-[#465950] mt-1 max-w-md mx-auto">
          Akun operator belum memiliki penugasan pangkalan (scopeId) yang valid. Hubungi Admin PAC
          untuk verifikasi hak akses.
        </p>
      </div>
    );
  }

  const unitMembers = members.filter((m) => matchesUnitScope(m, unit));
  const activeMembers = unitMembers.filter((m) => (m.membershipStatus || 'Aktif') === 'Aktif');
  const unitOfficers = officers.filter((o) => matchesUnitScope(o, unit));
  const unitActs = activities.filter((a) => matchesUnitScope(a, unit));

  const normalizeLeaderName = (value?: string) => (value || '').trim().toLowerCase();
  const isPrimaryKetuaPosition = (position?: string) => {
    const pos = (position || '').toLowerCase();
    return pos.includes('ketua') && !pos.includes('wakil');
  };

  const resolveLeaderPhoto = (org: 'IPNU' | 'IPPNU', leaderName?: string): string => {
    const normTarget = normalizeLeaderName(leaderName);
    const targetGender = org === 'IPNU' ? 'L' : 'P';

    const memberByName = normTarget
      ? unitMembers.find(
          (m) =>
            normalizeLeaderName(m.fullName) === normTarget &&
            Boolean(resolveMemberPhotoUrl(m, ''))
        )
      : undefined;
    if (memberByName) return resolveMemberPhotoUrl(memberByName, '');

    const officerByName = normTarget
      ? unitOfficers.find(
          (o) =>
            o.organization === org &&
            normalizeLeaderName(o.fullName) === normTarget &&
            Boolean(resolveOfficerPhotoUrl(o, ''))
        )
      : undefined;
    if (officerByName) return resolveOfficerPhotoUrl(officerByName, '');

    const memberByRole = unitMembers.find(
      (m) =>
        m.gender === targetGender &&
        isPrimaryKetuaPosition(m.position) &&
        Boolean(resolveMemberPhotoUrl(m, ''))
    );
    if (memberByRole) return resolveMemberPhotoUrl(memberByRole, '');

    const officerByRole = unitOfficers.find(
      (o) =>
        o.organization === org &&
        isPrimaryKetuaPosition(o.position) &&
        Boolean(resolveOfficerPhotoUrl(o, ''))
    );
    return officerByRole ? resolveOfficerPhotoUrl(officerByRole, '') : '';
  };

  const ketuaIpnuPhoto = resolveLeaderPhoto('IPNU', unit.leaderIpnu);
  const ketuaIppnuPhoto = resolveLeaderPhoto('IPPNU', unit.leaderIppnu);
  const membersWithPhotos = unitMembers.filter((m) => Boolean(resolveMemberPhotoUrl(m, '')));

  const ratios = computeProportionalRatios({
    leaderIpnu: unit.leaderIpnu,
    leaderIppnu: unit.leaderIppnu,
    address: unit.address,
    officersCount: Math.max(unit.officersCount, unitOfficers.length),
    membersCount: activeMembers.length,
    spIpnuStatus: unit.spIpnuStatus,
    spIppnuStatus: unit.spIppnuStatus,
    activitiesCount: Math.max(unit.activitiesCount, unitActs.length),
    hasDocumentation:
      unitActs.some((a) => (a.photos && a.photos.length > 0) || !!a.imageUrl || !!a.coverImage) ||
      unitActs.length > 0,
    documentedActivitiesCount: unitActs.filter(
      (a) => (a.photos && a.photos.length > 0) || !!a.imageUrl || !!a.coverImage
    ).length,
    socialLinks: unit.socialLinks,
  });
  const socialMediaCount = countUnitSocialLinks(unit.socialLinks);
  const socialWeight = Number(weights.socialMedia ?? DEFAULT_WEIGHTS.socialMedia ?? 10);

  const statusStyle = getActiveStatusBadge(unit.activeStatus);

  const openProfileEditor = () => {
    setProfileForm({
      logo: unit.logo || '',
      villageOrSchool: unit.villageOrSchool || '',
      address: unit.address || '',
      phoneLeader: unit.phoneLeader || '',
      email: unit.email || '',
      foundedYear: unit.foundedYear || '',
      socialLinks: {
        instagram: unit.socialLinks?.instagram || '',
        facebook: unit.socialLinks?.facebook || '',
        youtube: unit.socialLinks?.youtube || '',
        tiktok: unit.socialLinks?.tiktok || '',
      },
    });
    setIsProfileModalOpen(true);
  };

  const handleProfilePhotoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setIsUploadingPhoto(true);
    try {
      const uploaded = await uploadMediaFile({
        file,
        folder: 'gallery',
        entityId: unit.id,
        fetchWithAuth,
        maxWidth: 960,
        quality: 0.84,
      });
      setProfileForm((prev) => ({ ...prev, logo: uploaded.url || uploaded.viewUrl }));
      showToast('Foto profil ranting berhasil diunggah', 'success');
    } catch (err: any) {
      showToast(err?.message || 'Gagal mengunggah foto profil ranting', 'error');
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedSocialLinks = {
      instagram: normalizeSocialUrl('instagram', profileForm.socialLinks.instagram),
      facebook: normalizeSocialUrl('facebook', profileForm.socialLinks.facebook),
      youtube: normalizeSocialUrl('youtube', profileForm.socialLinks.youtube),
      tiktok: normalizeSocialUrl('tiktok', profileForm.socialLinks.tiktok),
    };
    updateUnit(unit.id, {
      logo: normalizeDriveImageUrl(profileForm.logo.trim()) || profileForm.logo.trim(),
      villageOrSchool: profileForm.villageOrSchool.trim() || unit.villageOrSchool,
      address: profileForm.address.trim(),
      phoneLeader: profileForm.phoneLeader.trim(),
      email: profileForm.email.trim(),
      foundedYear: profileForm.foundedYear.trim(),
      socialLinks: cleanedSocialLinks,
    });
    setIsProfileModalOpen(false);
  };

  const igUrl = normalizeSocialUrl('instagram', unit.socialLinks?.instagram);
  const fbUrl = normalizeSocialUrl('facebook', unit.socialLinks?.facebook);
  const ytUrl = normalizeSocialUrl('youtube', unit.socialLinks?.youtube);
  const ttUrl = normalizeSocialUrl('tiktok', unit.socialLinks?.tiktok);

  const checklistItems = [
    {
      title: 'Profil Organisasi',
      weight: weights.profile,
      ratio: ratios.profile,
      desc: 'Ketua IPNU/IPPNU & alamat sekretariat',
    },
    {
      title: 'Pengurus Unit',
      weight: weights.officers,
      ratio: ratios.officers,
      desc: `${Math.max(unit.officersCount, unitOfficers.length)} terdaftar (target 5)`,
    },
    {
      title: 'Surat Pengesahan (SP)',
      weight: weights.sp,
      ratio: ratios.sp,
      desc: `IPNU: ${unit.spIpnuStatus} · IPPNU: ${unit.spIppnuStatus}`,
    },
    {
      title: 'Keaktifan Kegiatan',
      weight: weights.activities,
      ratio: ratios.activities,
      desc: `${Math.max(unit.activitiesCount, unitActs.length)} kegiatan (target 3)`,
    },
    {
      title: 'Dokumentasi Foto',
      weight: weights.documentation,
      ratio: ratios.documentation,
      desc: 'Foto kegiatan terunggah',
    },
    {
      title: 'Media Sosial (IG, FB, YT, TikTok)',
      weight: Number(weights.socialMedia ?? DEFAULT_WEIGHTS.socialMedia ?? 10),
      ratio: ratios.socialMedia,
      desc: `${socialMediaCount}/4 akun terhubung`,
    },
  ];

  const donutData = [
    { name: 'Tercapai', value: Math.max(0, unit.completenessScore), color: '#0F6B43' },
    { name: 'Sisa', value: Math.max(0, 100 - unit.completenessScore), color: '#DCECE4' },
  ];

  return (
    <div className="space-y-3.5 sm:space-y-6">
      {/* Header Banner with Quick Actions */}
      <FadeUp distance={14}>
        <div className="glass-surface rounded-2xl sm:rounded-3xl p-3.5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-3 sm:gap-4">
        <div className="flex items-center gap-3 sm:gap-3.5 min-w-0">
          <div className="glass-icon-emerald w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl shrink-0 overflow-hidden">
            {unit.logo ? (
              <img
                src={resolveImageUrl(unit.logo, LOCAL_FALLBACK_IMAGES.logo)}
                alt={unit.name}
                referrerPolicy="no-referrer"
                onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.logo)}
                className="w-full h-full object-cover"
              />
            ) : unit.type === 'RANTING' ? (
              <Building2 className="w-4 h-4 sm:w-5 sm:h-5" />
            ) : (
              <School className="w-4 h-4 sm:w-5 sm:h-5" />
            )}
          </div>
          <div className="min-w-0">
            <p className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-wider text-[#0F6B43] truncate">
              {unit.type} · {unit.villageOrSchool}
            </p>
            <h2 className="text-base sm:text-2xl font-bold text-[#12211A] tracking-tight truncate">
              {unit.name}
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onNavigateTab('members')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 glass-btn-secondary glass-hover-emerald text-[#0F6B43] font-semibold rounded-full sm:rounded-xl text-[11px] sm:text-xs cursor-pointer"
          >
            <UserPlus className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            <span>Input Anggota</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('sp')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 glass-btn-secondary glass-hover-emerald text-[#12211A] font-semibold rounded-full sm:rounded-xl text-[11px] sm:text-xs cursor-pointer"
          >
            <Upload className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            <span>Upload SP</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('branches')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 glass-btn-secondary glass-hover-emerald text-[#12211A] font-semibold rounded-full sm:rounded-xl text-[11px] sm:text-xs cursor-pointer"
          >
            <Share2 className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            <span>Data &amp; Sosmed</span>
          </button>

          <a
            href={`https://wa.me/${(settings.footerPhone || settings.phone || '6281234567890')
              .replace(/[^0-9]/g, '')
              .replace(/^0/, '62')}?text=${encodeURIComponent(
              `Assalamu'alaikum Admin PAC IPNU IPPNU Dukun, kami dari *${unit.name}* mengonfirmasi telah memperbarui data pangkalan (Kelengkapan: ${unit.completenessScore}%, Anggota: ${unitMembers.length}, Pengurus: ${unitOfficers.length}). Mohon verifikasi.`
            )}`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 glass-btn-primary font-semibold rounded-full sm:rounded-xl text-[11px] sm:text-xs"
          >
            <MessageCircle className="w-3 h-3 sm:w-3.5 sm:h-3.5" />
            <span>Konfirmasi WA</span>
          </a>
        </div>
        </div>
      </FadeUp>

      {/* Catatan Pembinaan / Evaluasi dari Admin PAC (Hanya tampil jika ada) */}
      {unit.statusNotes && unit.statusNotes.trim() && (
        <div className="glass-surface rounded-2xl border border-amber-300/80 bg-amber-50/85 px-3.5 py-3 sm:px-5 sm:py-4 flex items-start gap-2.5 sm:gap-3">
          <div className="w-8 h-8 rounded-xl bg-amber-100 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0 mt-0.5">
            <AlertCircle className="w-4 h-4" />
          </div>
          <div className="min-w-0 space-y-0.5">
            <div className="text-[11px] sm:text-xs font-bold text-amber-900">
              Catatan Pembinaan / Evaluasi dari PAC
            </div>
            <p className="text-[11px] sm:text-xs text-amber-900/90 leading-relaxed whitespace-pre-line">
              {unit.statusNotes}
            </p>
          </div>
        </div>
      )}

      {/* 4 Soft-Colored KPI Tiles */}
      <div ref={kpiGridRef} className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
        <div
          data-gsap-card
          className="p-3 sm:p-5 rounded-xl sm:rounded-2xl kpi-emerald text-white flex items-center justify-between gap-2"
        >
          <div className="min-w-0">
            <p className="text-[10px] sm:text-[11px] font-medium text-emerald-50/90 truncate">Kelengkapan</p>
            <div className="text-xl sm:text-3xl font-bold tabular-nums mt-0.5">
              {unit.completenessScore}%
            </div>
            <p className="text-[10px] sm:text-[11px] text-emerald-50/85 mt-0.5 sm:mt-1">Grade {unit.completenessGrade}</p>
          </div>
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-white/25 border border-white/40 flex items-center justify-center shrink-0">
            <Award className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
          </div>
        </div>

        <button
          type="button"
          data-gsap-card
          onClick={() => onNavigateTab('members')}
          className="text-left p-3 sm:p-5 rounded-xl sm:rounded-2xl kpi-teal text-white flex items-center justify-between gap-2 hover:-translate-y-0.5 transition-all cursor-pointer"
        >
          <div className="min-w-0">
            <p className="text-[10px] sm:text-[11px] font-medium text-teal-50/90 truncate">Anggota Aktif</p>
            <div className="text-xl sm:text-3xl font-bold tabular-nums mt-0.5">
              {activeMembers.length}
            </div>
            <p className="text-[10px] sm:text-[11px] text-teal-50/85 mt-0.5 sm:mt-1">{unitMembers.length} total</p>
          </div>
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-white/25 border border-white/40 flex items-center justify-center shrink-0">
            <Users className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
          </div>
        </button>

        <button
          type="button"
          data-gsap-card
          onClick={() => onNavigateTab('pac-officers')}
          className="text-left p-3 sm:p-5 rounded-xl sm:rounded-2xl kpi-sage text-white flex items-center justify-between gap-2 hover:-translate-y-0.5 transition-all cursor-pointer"
        >
          <div className="min-w-0">
            <p className="text-[10px] sm:text-[11px] font-medium text-emerald-50/90 truncate">Pengurus Unit</p>
            <div className="text-xl sm:text-3xl font-bold tabular-nums mt-0.5">
              {unitOfficers.length}
            </div>
            <p className="text-[10px] sm:text-[11px] text-emerald-50/85 mt-0.5 sm:mt-1">Target 5 kader</p>
          </div>
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-white/25 border border-white/40 flex items-center justify-center shrink-0">
            <UserCheck className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
          </div>
        </button>

        <button
          type="button"
          data-gsap-card
          onClick={() => onNavigateTab('activities')}
          className="text-left p-3 sm:p-5 rounded-xl sm:rounded-2xl kpi-amber text-white flex items-center justify-between gap-2 hover:-translate-y-0.5 transition-all cursor-pointer"
        >
          <div className="min-w-0">
            <p className="text-[10px] sm:text-[11px] font-medium text-amber-50/95 truncate">Kegiatan</p>
            <div className="text-xl sm:text-3xl font-bold tabular-nums mt-0.5">
              {unitActs.length}
            </div>
            <p className="text-[10px] sm:text-[11px] text-amber-50/90 mt-0.5 sm:mt-1">Target 3 agenda</p>
          </div>
          <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-white/25 border border-white/40 flex items-center justify-center shrink-0">
            <Calendar className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
          </div>
        </button>
      </div>

      {/* Profil Ranting / PK Card (Foto + Data Terinput + Media Sosial) */}
      <FadeUp delay={0.03} distance={16}>
        <div className="glass-surface rounded-2xl sm:rounded-3xl p-3.5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-[#12211A]">
                Profil {unit.type === 'RANTING' ? 'Ranting' : 'Komisariat (PK)'}
              </h3>
              <p className="text-[10.5px] sm:text-xs text-[#465950]">
                Foto profil, ringkasan data yang telah diinput, dan tautan media sosial resmi
              </p>
            </div>
            <button
              type="button"
              onClick={openProfileEditor}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-full sm:rounded-xl glass-btn-primary text-[11px] sm:text-xs font-semibold cursor-pointer"
            >
              <Edit className="w-3.5 h-3.5" />
              <span>Edit Foto &amp; Sosmed</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
            {/* Foto Profil Ranting */}
            <div className="md:col-span-3 flex md:flex-col items-center md:items-stretch gap-3">
              <div className="w-24 h-24 sm:w-28 sm:h-28 md:w-full md:aspect-square md:h-auto rounded-2xl overflow-hidden border border-white/85 bg-white/65 shadow-xs shrink-0 flex items-center justify-center">
                {unit.logo ? (
                  <img
                    src={resolveImageUrl(unit.logo, LOCAL_FALLBACK_IMAGES.logo)}
                    alt={`Foto profil ${unit.name}`}
                    referrerPolicy="no-referrer"
                    onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.logo)}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center text-[#0F6B43]/60 p-2 text-center">
                    <Camera className="w-7 h-7 sm:w-8 sm:h-8 mb-1" />
                    <span className="text-[10px] font-medium">Belum ada foto</span>
                  </div>
                )}
              </div>
              <div className="flex-1 md:flex-none space-y-1.5 min-w-0">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-bold ${statusStyle.bg} ${statusStyle.text}`}
                >
                  <span className={`w-1.5 h-1.5 rounded-full ${statusStyle.dotColor}`} />
                  <span>{statusStyle.label}</span>
                </span>
                <p className="text-[10.5px] text-[#465950] leading-snug">
                  Status keaktifan ditentukan oleh Admin PAC berdasarkan statistik penilaian.
                </p>
                <button
                  type="button"
                  onClick={openProfileEditor}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg glass-btn-secondary text-[10.5px] font-semibold text-[#0F6B43] cursor-pointer"
                >
                  <Camera className="w-3 h-3" />
                  <span>{unit.logo ? 'Ganti Foto' : 'Upload Foto'}</span>
                </button>
              </div>
            </div>

            {/* Data Profil Terinput */}
            <div className="md:col-span-9 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
                <div className="p-2.5 sm:p-3 rounded-xl glass-card flex items-center gap-2.5">
                  <img
                    key={ketuaIpnuPhoto || 'fallback-ipnu'}
                    src={resolveImageUrl(ketuaIpnuPhoto, getOfficerFallbackAvatar('IPNU'))}
                    alt={unit.leaderIpnu || 'Ketua IPNU'}
                    referrerPolicy="no-referrer"
                    onError={(e) => handleImageError(e, getOfficerFallbackAvatar('IPNU'))}
                    className="w-10 h-10 rounded-xl object-cover object-top border border-white/80 bg-white/60 shrink-0"
                  />
                  <div className="min-w-0">
                    <span className="text-[10px] text-[#465950] block">Ketua IPNU (Sinkron Anggota)</span>
                    <strong className="text-[#12211A] block truncate mt-0.5">
                      {unit.leaderIpnu || 'Belum diinput di Anggota'}
                    </strong>
                  </div>
                </div>
                <div className="p-2.5 sm:p-3 rounded-xl glass-card flex items-center gap-2.5">
                  <img
                    key={ketuaIppnuPhoto || 'fallback-ippnu'}
                    src={resolveImageUrl(ketuaIppnuPhoto, getOfficerFallbackAvatar('IPPNU'))}
                    alt={unit.leaderIppnu || 'Ketua IPPNU'}
                    referrerPolicy="no-referrer"
                    onError={(e) => handleImageError(e, getOfficerFallbackAvatar('IPPNU'))}
                    className="w-10 h-10 rounded-xl object-cover object-top border border-white/80 bg-white/60 shrink-0"
                  />
                  <div className="min-w-0">
                    <span className="text-[10px] text-[#465950] block">Ketua IPPNU (Sinkron Anggota)</span>
                    <strong className="text-[#12211A] block truncate mt-0.5">
                      {unit.leaderIppnu || 'Belum diinput di Anggota'}
                    </strong>
                  </div>
                </div>
                <div className="p-2.5 sm:p-3 rounded-xl glass-card">
                  <span className="text-[10px] text-[#465950] block flex items-center gap-1">
                    <FileCheck2 className="w-3 h-3 text-[#0F6B43]" />
                    <span>Legalitas SP</span>
                  </span>
                  <strong className="text-[#12211A] block truncate mt-0.5">
                    IPNU: {unit.spIpnuStatus} · IPPNU: {unit.spIppnuStatus}
                  </strong>
                </div>
                <div className="p-2.5 sm:p-3 rounded-xl glass-card">
                  <span className="text-[10px] text-[#465950] flex items-center gap-1">
                    <MapPin className="w-3 h-3 text-[#0F6B43]" />
                    <span>Alamat Sekretariat</span>
                  </span>
                  <span className="font-medium text-[#12211A] block line-clamp-2 mt-0.5">
                    {unit.address || 'Belum diisi'}
                  </span>
                </div>
                <div className="p-2.5 sm:p-3 rounded-xl glass-card">
                  <span className="text-[10px] text-[#465950] flex items-center gap-1">
                    <Phone className="w-3 h-3 text-[#0F6B43]" />
                    <span>No. HP / WhatsApp</span>
                  </span>
                  <span className="font-medium text-[#12211A] block truncate mt-0.5">
                    {unit.phoneLeader || 'Belum diisi'}
                  </span>
                </div>
                <div className="p-2.5 sm:p-3 rounded-xl glass-card">
                  <span className="text-[10px] text-[#465950] flex items-center gap-1">
                    <Mail className="w-3 h-3 text-[#0F6B43]" />
                    <span>Email / Tahun Berdiri</span>
                  </span>
                  <span className="font-medium text-[#12211A] block truncate mt-0.5">
                    {unit.email || '-'} {unit.foundedYear ? `· ${unit.foundedYear}` : ''}
                  </span>
                </div>
              </div>

              {/* Media Sosial Resmi (Masuk Bobot Keaktifan) */}
              <div className="p-3 rounded-2xl glass-tint border border-emerald-200/70 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#0B5D3A]">
                    <Share2 className="w-3.5 h-3.5 text-[#0F6B43]" />
                    <span>Media Sosial Resmi ({socialMediaCount}/4 terhubung)</span>
                  </div>
                  <span className="text-[10.5px] font-semibold text-[#0F6B43]">
                    Bobot keaktifan: {Math.round(ratios.socialMedia * socialWeight)} / {socialWeight}%
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                  {igUrl && (
                    <a
                      href={igUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/85 border border-white text-pink-700 hover:bg-pink-50 text-[11px] font-semibold"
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
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/85 border border-white text-blue-700 hover:bg-blue-50 text-[11px] font-semibold"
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
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/85 border border-white text-red-700 hover:bg-red-50 text-[11px] font-semibold"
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
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/85 border border-white text-slate-800 hover:bg-slate-100 text-[11px] font-semibold"
                    >
                      <Share2 className="w-3.5 h-3.5" />
                      <span>TikTok</span>
                    </a>
                  )}
                  {socialMediaCount === 0 && (
                    <span className="text-[11px] text-[#465950]">
                      Belum ada akun media sosial. Tambahkan agar nilai keaktifan meningkat.
                    </span>
                  )}
                </div>
              </div>

              {/* Foto Anggota & Kader Terunggah */}
              <div className="p-3 rounded-2xl glass-card space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#12211A]">
                    <Users className="w-3.5 h-3.5 text-[#0F6B43]" />
                    <span>Foto Anggota &amp; Kader ({membersWithPhotos.length}/{unitMembers.length})</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigateTab('members')}
                    className="text-[10.5px] font-semibold text-[#0F6B43] hover:underline cursor-pointer"
                  >
                    Kelola Anggota
                  </button>
                </div>
                {unitMembers.length > 0 ? (
                  <div className="flex items-center gap-2 overflow-x-auto pb-1">
                    {(membersWithPhotos.length > 0 ? membersWithPhotos : unitMembers)
                      .slice(0, 12)
                      .map((member) => {
                        const memberOrg = member.gender === 'P' ? 'IPPNU' : 'IPNU';
                        const fallback = getOfficerFallbackAvatar(memberOrg);
                        const memberPhotoSrc = resolveMemberPhotoUrl(member, fallback);
                        return (
                          <button
                            key={member.id}
                            type="button"
                            onClick={() => onNavigateTab('members')}
                            title={`${member.fullName}${member.position ? ` — ${member.position}` : ''}`}
                            className="flex flex-col items-center gap-1 shrink-0 w-12 group cursor-pointer"
                          >
                            <img
                              key={memberPhotoSrc}
                              src={memberPhotoSrc}
                              alt={member.fullName}
                              referrerPolicy="no-referrer"
                              onError={(e) => handleImageError(e, fallback)}
                              className="w-10 h-10 rounded-xl object-cover object-top border border-white/90 bg-white/70 shadow-2xs group-hover:scale-105 transition-transform"
                            />
                            <span className="text-[9.5px] text-[#465950] truncate w-full text-center">
                              {member.fullName.split(' ')[0]}
                            </span>
                          </button>
                        );
                      })}
                    {(membersWithPhotos.length > 0 ? membersWithPhotos : unitMembers).length > 12 && (
                      <button
                        type="button"
                        onClick={() => onNavigateTab('members')}
                        className="w-10 h-10 mb-3.5 rounded-xl glass-tint border border-emerald-200/80 text-[11px] font-bold text-[#0F6B43] flex items-center justify-center shrink-0 cursor-pointer"
                      >
                        +{(membersWithPhotos.length > 0 ? membersWithPhotos : unitMembers).length - 12}
                      </button>
                    )}
                  </div>
                ) : (
                  <p className="text-[11px] text-[#465950]">
                    Belum ada anggota terdaftar. Input anggota beserta fotonya agar tampil di profil pangkalan.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      </FadeUp>

      {/* Middle Row: Proportional Progress + Elevated Donut Chart */}
      <FadeUp delay={0.05} distance={18}>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 sm:gap-5 items-stretch">
        <div className="lg:col-span-7 glass-surface rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 space-y-3 sm:space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-xs sm:text-base font-bold text-[#12211A]">
                Capaian Indikator Proporsional
              </h3>
              <p className="text-[10.5px] sm:text-[11px] text-[#465950]">
                Dihitung dari anggota aktif, SP aktif, keaktifan kegiatan, pengurus &amp; profil
              </p>
            </div>
            <span className="text-[11px] font-semibold text-[#0F6B43] shrink-0">{statusStyle.label}</span>
          </div>

          <div className="space-y-2.5 sm:space-y-3">
            {checklistItems.map((item) => {
              const pct = Math.round(item.ratio * 100);
              return (
                <div key={item.title} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px] sm:text-xs">
                    <span className="font-semibold text-[#12211A]">
                      {item.title}{' '}
                      <span className="text-[10px] font-normal text-[#465950]">
                        ({item.weight}%)
                      </span>
                    </span>
                    <span className="font-bold text-[#0F6B43] tabular-nums">{pct}%</span>
                  </div>
                  <div className="w-full h-1.5 sm:h-2 bg-white/70 rounded-full overflow-hidden">
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-[#0F6B43] to-[#209E68] transition-all duration-500"
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-5 glass-surface-strong rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 flex flex-col justify-between shadow-[0_18px_38px_-20px_rgba(12,72,44,0.28)]">
          <div>
            <h3 className="text-xs sm:text-base font-bold text-[#12211A]">Skor Total Unit</h3>
            <p className="text-[10.5px] sm:text-[11px] text-[#465950]">Evaluasi administrasi mandiri</p>
          </div>
          <div className="relative h-40 sm:h-48 w-full my-1.5 sm:my-2">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={donutData}
                  cx="50%"
                  cy="50%"
                  innerRadius={52}
                  outerRadius={72}
                  startAngle={90}
                  endAngle={-270}
                  dataKey="value"
                  stroke="none"
                >
                  {donutData.map((d, i) => (
                    <Cell key={i} fill={d.color} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-2xl sm:text-3xl font-extrabold text-[#12211A] tabular-nums leading-none">
                {unit.completenessScore}%
              </span>
              <span className="text-[10.5px] sm:text-[11px] font-semibold text-[#0F6B43] mt-1">
                Grade {unit.completenessGrade}
              </span>
            </div>
          </div>
          {unit.statusNotes && (
            <p className="text-[11px] sm:text-xs text-[#465950] glass-tint p-2.5 sm:p-3 rounded-xl leading-relaxed">
              <strong className="text-[#12211A]">Catatan PAC:</strong> {unit.statusNotes}
            </p>
          )}
        </div>
        </div>
      </FadeUp>

      {/* Bottom Summary Checklist Table */}
      <FadeUp delay={0.08} distance={18}>
        <div className="glass-surface rounded-2xl sm:rounded-3xl p-3.5 sm:p-5 space-y-2.5 sm:space-y-3">
        <h3 className="text-xs sm:text-base font-bold text-[#12211A]">
          Rincian Penilaian Administrasi
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[520px]">
            <thead>
              <tr className="border-b border-white/75 text-[11px] font-semibold text-[#465950] uppercase tracking-wider">
                <th className="py-2 pr-3">Indikator</th>
                <th className="py-2 px-3">Keterangan</th>
                <th className="py-2 px-3 text-right">Bobot</th>
                <th className="py-2 pl-3 text-right">Capaian</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/60 text-xs">
              {checklistItems.map((item) => (
                <tr key={item.title}>
                  <td className="py-3 pr-3 font-bold text-[#12211A]">{item.title}</td>
                  <td className="py-3 px-3 text-[#465950]">{item.desc}</td>
                  <td className="py-3 px-3 text-right tabular-nums text-[#465950]">{item.weight}%</td>
                  <td className="py-3 pl-3 text-right font-bold text-[#0F6B43] tabular-nums">
                    {Math.round(item.ratio * item.weight)} / {item.weight}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </div>
      </FadeUp>

      {/* Modal Edit Profil Ranting/PK (Foto, Data & Media Sosial) */}
      <Modal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
        title={`Profil & Sosmed ${unit.name}`}
        subtitle="Lengkapi foto profil, kontak sekretariat, dan media sosial resmi (masuk bobot keaktifan)"
        maxWidth="lg"
      >
        <form onSubmit={handleSaveProfile} className="space-y-4">
          <div className="flex flex-col sm:flex-row items-center gap-4 p-3.5 rounded-2xl bg-slate-50 border border-slate-200">
            <div className="w-20 h-20 rounded-2xl overflow-hidden border border-slate-200 bg-white flex items-center justify-center shrink-0">
              {profileForm.logo ? (
                <img
                  src={resolveImageUrl(profileForm.logo, LOCAL_FALLBACK_IMAGES.logo)}
                  alt="Preview foto profil"
                  referrerPolicy="no-referrer"
                  onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.logo)}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Camera className="w-6 h-6 text-slate-400" />
              )}
            </div>
            <div className="flex-1 w-full space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <label
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold cursor-pointer ${
                    isUploadingPhoto ? 'opacity-60 pointer-events-none' : ''
                  }`}
                >
                  {isUploadingPhoto ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5" />
                  )}
                  <span>{isUploadingPhoto ? 'Mengunggah...' : 'Upload Foto'}</span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={isUploadingPhoto}
                    onChange={handleProfilePhotoFile}
                    className="sr-only"
                  />
                </label>
                {profileForm.logo && (
                  <button
                    type="button"
                    onClick={() => setProfileForm((prev) => ({ ...prev, logo: '' }))}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-red-200 text-red-600 hover:bg-red-50 text-xs font-semibold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Hapus</span>
                  </button>
                )}
              </div>
              <input
                type="text"
                value={profileForm.logo}
                onChange={(e) => setProfileForm((prev) => ({ ...prev, logo: e.target.value }))}
                placeholder="Atau tempel URL foto / link Google Drive"
                className="w-full px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-[11px] focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Desa / Asal Lembaga
              </label>
              <input
                type="text"
                required
                value={profileForm.villageOrSchool}
                onChange={(e) =>
                  setProfileForm((prev) => ({ ...prev, villageOrSchool: e.target.value }))
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Tahun Berdiri
              </label>
              <input
                type="text"
                value={profileForm.foundedYear}
                onChange={(e) =>
                  setProfileForm((prev) => ({ ...prev, foundedYear: e.target.value }))
                }
                placeholder="Contoh: 2015"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Alamat Sekretariat
              </label>
              <input
                type="text"
                value={profileForm.address}
                onChange={(e) =>
                  setProfileForm((prev) => ({ ...prev, address: e.target.value }))
                }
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
                value={profileForm.phoneLeader}
                onChange={(e) =>
                  setProfileForm((prev) => ({ ...prev, phoneLeader: e.target.value }))
                }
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
                value={profileForm.email}
                onChange={(e) => setProfileForm((prev) => ({ ...prev, email: e.target.value }))}
                placeholder="ranting@email.com"
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200/80 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                <Share2 className="w-3.5 h-3.5 text-emerald-700" />
                <span>Media Sosial Resmi Ranting / PK</span>
              </div>
              <span className="text-[10px] font-semibold text-emerald-700">
                {countUnitSocialLinks(profileForm.socialLinks)}/4 terisi · Bobot keaktifan {socialWeight}%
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
                  value={profileForm.socialLinks.instagram}
                  onChange={(e) =>
                    setProfileForm((prev) => ({
                      ...prev,
                      socialLinks: { ...prev.socialLinks, instagram: e.target.value },
                    }))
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
                  value={profileForm.socialLinks.facebook}
                  onChange={(e) =>
                    setProfileForm((prev) => ({
                      ...prev,
                      socialLinks: { ...prev.socialLinks, facebook: e.target.value },
                    }))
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
                  value={profileForm.socialLinks.youtube}
                  onChange={(e) =>
                    setProfileForm((prev) => ({
                      ...prev,
                      socialLinks: { ...prev.socialLinks, youtube: e.target.value },
                    }))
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
                  value={profileForm.socialLinks.tiktok}
                  onChange={(e) =>
                    setProfileForm((prev) => ({
                      ...prev,
                      socialLinks: { ...prev.socialLinks, tiktok: e.target.value },
                    }))
                  }
                  placeholder="@akun atau https://tiktok.com/@..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-slate-200 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsProfileModalOpen(false)}
              className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isUploadingPhoto}
              className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-bold shadow-xs cursor-pointer"
            >
              Simpan Profil &amp; Sosmed
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
