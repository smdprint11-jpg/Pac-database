import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Phone,
  Mail,
  Calendar,
  Building2,
  IdCard,
  Award,
  MessageCircle,
  MapPin,
  Briefcase,
} from 'lucide-react';
import {
  getOfficerFallbackAvatar,
  handleImageError,
  LOCAL_FALLBACK_IMAGES,
  resolveImageUrl,
} from '../../utils/rbac';

export interface ProfileDetailData {
  id: string;
  category: 'PENGURUS' | 'KETUA_ESTAFET' | 'PELINDUNG' | 'PEMBINA';
  categoryLabel: string;
  fullName: string;
  roleTitle: string;
  organization?: 'IPNU' | 'IPPNU' | 'KEDUANYA' | string;
  status?: string;
  period?: string;
  nia?: string;
  department?: string;
  originUnit?: string;
  institution?: string;
  currentActivity?: string;
  bio?: string;
  achievements?: string[];
  photo?: string;
  phone?: string;
  email?: string;
  address?: string;
}

interface ProfileDetailModalProps {
  profile: ProfileDetailData | null;
  onClose: () => void;
}

export const ProfileDetailModal: React.FC<ProfileDetailModalProps> = ({ profile, onClose }) => {
  useEffect(() => {
    if (!profile) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [profile, onClose]);

  if (!profile || typeof document === 'undefined') return null;

  const fallbackAvatar =
    profile.organization === 'IPNU' || profile.organization === 'IPPNU'
      ? getOfficerFallbackAvatar(profile.organization)
      : LOCAL_FALLBACK_IMAGES.avatarDefault;

  const normalizedWaNumber = profile.phone
    ? profile.phone.replace(/[^0-9]/g, '').replace(/^0/, '62')
    : '';

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-[#0B2318]/50 backdrop-blur-md animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-labelledby="profile-detail-modal-title"
    >
      <div
        className="fixed inset-0"
        onClick={onClose}
        aria-hidden="true"
      />

      <div className="relative z-10 w-full max-w-xl glass-surface-strong rounded-3xl max-h-[88dvh] flex flex-col overflow-hidden">
        {/* Sticky Modal Header */}
        <div className="shrink-0 relative z-20 flex items-center justify-between gap-3 px-5 sm:px-6 py-4 bg-white/55 backdrop-blur-md border-b border-white/75">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#0F6B43] truncate">
              {profile.categoryLabel}
              {profile.organization ? ` · ${profile.organization}` : ''}
            </p>
            <h3
              id="profile-detail-modal-title"
              className="text-base sm:text-lg font-bold text-[#12211A] leading-snug truncate"
            >
              {profile.fullName}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 relative z-20 w-9 h-9 rounded-xl glass-icon text-[#12211A] hover:scale-105 transition cursor-pointer"
            aria-label="Tutup detail profil"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 p-5 sm:p-6 overflow-y-auto overscroll-contain space-y-4">
          {/* Portrait & Primary Metadata (1 col mobile / 2 col desktop) */}
          <div className="grid grid-cols-1 sm:grid-cols-[148px_1fr] gap-4 items-start p-4 rounded-2xl glass-tint">
            <div className="w-36 sm:w-full aspect-[3/4] mx-auto sm:mx-0 rounded-2xl overflow-hidden border border-white/85 bg-white/60 shadow-sm shrink-0">
              <img
                src={resolveImageUrl(profile.photo, fallbackAvatar)}
                alt={profile.fullName}
                referrerPolicy="no-referrer"
                onError={(e) => handleImageError(e, fallbackAvatar)}
                className="w-full h-full object-cover object-top"
              />
            </div>

            <div className="min-w-0 space-y-2.5 text-center sm:text-left">
              <div>
                <h4 className="text-base sm:text-lg font-bold text-[#12211A] leading-snug">
                  {profile.fullName}
                </h4>
                <p className="text-xs sm:text-sm font-semibold text-[#0F6B43] mt-0.5">
                  {profile.roleTitle}
                </p>
              </div>

              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-x-2 gap-y-1 text-xs text-[#465950]">
                {profile.status && (
                  <span className="font-semibold text-[#12211A]">{profile.status}</span>
                )}
                {profile.status && profile.period && <span aria-hidden="true">·</span>}
                {profile.period && (
                  <span>
                    {profile.period.toLowerCase().includes('masa khidmat')
                      ? profile.period
                      : `Masa Khidmat ${profile.period}`}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2 pt-1 text-left">
                {profile.nia && (
                  <div className="flex items-center gap-2 text-xs text-[#12211A]">
                    <span className="glass-icon w-7 h-7 rounded-lg shrink-0">
                      <IdCard className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0">
                      <span className="text-[10px] text-[#465950] block">NIA</span>
                      <span className="font-mono font-semibold truncate block">{profile.nia}</span>
                    </div>
                  </div>
                )}

                {profile.department && (
                  <div className="flex items-center gap-2 text-xs text-[#12211A]">
                    <span className="glass-icon w-7 h-7 rounded-lg shrink-0">
                      <Building2 className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0">
                      <span className="text-[10px] text-[#465950] block">Departemen</span>
                      <span className="font-semibold truncate block">{profile.department}</span>
                    </div>
                  </div>
                )}

                {profile.originUnit && (
                  <div className="flex items-center gap-2 text-xs text-[#12211A]">
                    <span className="glass-icon w-7 h-7 rounded-lg shrink-0">
                      <Building2 className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0">
                      <span className="text-[10px] text-[#465950] block">Asal Ranting / Unit</span>
                      <span className="font-semibold truncate block">{profile.originUnit}</span>
                    </div>
                  </div>
                )}

                {profile.institution && (
                  <div className="flex items-center gap-2 text-xs text-[#12211A]">
                    <span className="glass-icon w-7 h-7 rounded-lg shrink-0">
                      <Building2 className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0">
                      <span className="text-[10px] text-[#465950] block">Unsur / Lembaga</span>
                      <span className="font-semibold truncate block">{profile.institution}</span>
                    </div>
                  </div>
                )}

                {profile.currentActivity && (
                  <div className="flex items-center gap-2 text-xs text-[#12211A]">
                    <span className="glass-icon w-7 h-7 rounded-lg shrink-0">
                      <Briefcase className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0">
                      <span className="text-[10px] text-[#465950] block">Aktivitas / Profesi</span>
                      <span className="font-semibold block leading-snug">{profile.currentActivity}</span>
                    </div>
                  </div>
                )}

                {!profile.nia && !profile.department && !profile.originUnit && !profile.institution && !profile.currentActivity && profile.period && (
                  <div className="flex items-center gap-2 text-xs text-[#12211A]">
                    <span className="glass-icon w-7 h-7 rounded-lg shrink-0">
                      <Calendar className="w-3.5 h-3.5" />
                    </span>
                    <div className="min-w-0">
                      <span className="text-[10px] text-[#465950] block">Masa Khidmat</span>
                      <span className="font-semibold block">{profile.period}</span>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Bio / Profil / Visi */}
          <div className="space-y-1.5">
            <h5 className="text-xs font-bold text-[#12211A]">
              {profile.category === 'KETUA_ESTAFET'
                ? 'Gagasan & Visi Kepemimpinan'
                : 'Biodata & Profil Khidmat'}
            </h5>
            <p className="text-xs sm:text-[13px] text-[#465950] leading-relaxed glass-card rounded-2xl p-3.5 whitespace-pre-line">
              {profile.bio ||
                'Aktif berkontribusi dalam penguatan kaderisasi, pendidikan pelajar, dan tata kelola organisasi Pelajar NU di Kecamatan Dukun.'}
            </p>
          </div>

          {/* Achievements if available */}
          {Array.isArray(profile.achievements) && profile.achievements.length > 0 && (
            <div className="space-y-2">
              <h5 className="text-xs font-bold text-[#12211A] flex items-center gap-1.5">
                <Award className="w-3.5 h-3.5 text-[#0F6B43]" />
                <span>Program &amp; Capaian Utama</span>
              </h5>
              <ul className="space-y-1.5 glass-card rounded-2xl p-3.5">
                {profile.achievements.map((item, idx) => (
                  <li key={idx} className="text-xs text-[#465950] flex items-start gap-2">
                    <span className="text-[#0F6B43] font-bold shrink-0">{idx + 1}.</span>
                    <span className="leading-snug">{item}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Contact / Address Section */}
          {(profile.phone || profile.email || profile.address) && (
            <div className="space-y-2.5 pt-3 border-t border-white/70 text-xs">
              {profile.address && (
                <div className="flex items-start gap-2.5 text-[#465950]">
                  <span className="glass-icon w-8 h-8 rounded-lg shrink-0">
                    <MapPin className="w-3.5 h-3.5" />
                  </span>
                  <div className="min-w-0">
                    <span className="text-[10px] text-[#465950] block">Alamat</span>
                    <span className="text-[#12211A] font-medium leading-snug block">
                      {profile.address}
                    </span>
                  </div>
                </div>
              )}

              {profile.phone && (
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="glass-icon w-8 h-8 rounded-lg shrink-0">
                      <Phone className="w-3.5 h-3.5" />
                    </span>
                    <span className="font-mono text-[#12211A] truncate">{profile.phone}</span>
                  </div>
                  {normalizedWaNumber && (
                    <a
                      href={`https://wa.me/${normalizedWaNumber}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass-btn-primary text-xs font-semibold shrink-0"
                    >
                      <MessageCircle className="w-3.5 h-3.5" />
                      <span>Hubungi WA</span>
                    </a>
                  )}
                </div>
              )}

              {profile.email && (
                <a
                  href={`mailto:${profile.email}`}
                  className="flex items-center gap-2.5 text-[#12211A] hover:text-[#0F6B43] transition-colors"
                >
                  <span className="glass-icon w-8 h-8 rounded-lg shrink-0">
                    <Mail className="w-3.5 h-3.5" />
                  </span>
                  <span className="font-mono truncate">{profile.email}</span>
                </a>
              )}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div className="shrink-0 px-5 sm:px-6 py-3.5 bg-white/40 border-t border-white/70 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="w-full sm:w-auto px-5 py-2.5 rounded-xl glass-btn-secondary font-semibold text-xs cursor-pointer"
          >
            Tutup
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
};
