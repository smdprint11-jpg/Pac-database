import React from 'react';
import { useApp } from '../../context/AppContext';
import type { PublicPageKey } from './Navbar';
import {
  MapPin,
  Phone,
  Mail,
  Instagram,
  Facebook,
  Youtube,
  ArrowUp,
  MessageCircle,
} from 'lucide-react';
import {
  handleImageError,
  LOCAL_FALLBACK_IMAGES,
  resolveImageUrl,
} from '../../utils/rbac';
import { appendVersionQuery, resolveBrandingLogo } from '../../lib/syncClient';

interface FooterProps {
  onNavigatePublic?: (page: PublicPageKey, scrollSelector?: string) => void;
}

const TikTokIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    className={className}
  >
    <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1V9.01a6.27 6.27 0 0 0-.79-.05 6.34 6.34 0 0 0-6.34 6.34 6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.33-6.34V8.69a8.18 8.18 0 0 0 4.78 1.52V6.76a4.85 4.85 0 0 1-1.01-.07Z" />
  </svg>
);

export const Footer: React.FC<FooterProps> = ({ onNavigatePublic }) => {
  const { settings, stateVersion } = useApp();

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleGoHome = () => {
    if (onNavigatePublic) {
      onNavigatePublic('home');
    }
    scrollToTop();
  };

  const handleNavClick = (url: string, label: string) => {
    const cleanUrl = String(url || '').trim().toLowerCase();
    const cleanLabel = String(label || '').trim().toLowerCase();

    if (/^https?:\/\//i.test(cleanUrl)) {
      window.open(url, '_blank', 'noopener,noreferrer');
      return;
    }

    if (!onNavigatePublic) {
      if (cleanUrl.startsWith('#')) {
        const el = document.getElementById(cleanUrl.slice(1));
        if (el) el.scrollIntoView({ behavior: 'smooth' });
        else scrollToTop();
      }
      return;
    }

    if (cleanUrl === '#beranda' || cleanUrl === '/' || cleanLabel.includes('beranda')) {
      onNavigatePublic('home');
      scrollToTop();
      return;
    }
    if (
      cleanUrl === '#profil' ||
      cleanUrl === '#profil-pac' ||
      cleanUrl === '#tentang' ||
      cleanLabel.includes('profil') ||
      cleanLabel.includes('sejarah')
    ) {
      onNavigatePublic('profil-pac');
      return;
    }
    if (cleanUrl === '#pelindung-pembina' || cleanLabel.includes('pelindung')) {
      onNavigatePublic('pelindung-pembina');
      return;
    }
    if (cleanUrl === '#pengurus' || cleanLabel.includes('pengurus')) {
      onNavigatePublic('pengurus');
      return;
    }
    if (
      cleanUrl === '#ranting-pk' ||
      cleanUrl === '#ranting' ||
      cleanLabel.includes('ranting') ||
      cleanLabel.includes('komisariat')
    ) {
      onNavigatePublic('home', '#ranting-pk');
      return;
    }
    if (
      cleanUrl === '#kegiatan' ||
      cleanUrl === '#berita' ||
      cleanLabel.includes('berita') ||
      cleanLabel.includes('kegiatan') ||
      cleanLabel.includes('agenda')
    ) {
      onNavigatePublic('berita');
      return;
    }
    if (cleanUrl === '#galeri' || cleanLabel.includes('galeri')) {
      onNavigatePublic('galeri');
      return;
    }
    if (cleanUrl === '#kontak' || cleanLabel.includes('kontak')) {
      onNavigatePublic('home', '#kontak');
      return;
    }

    if (cleanUrl.startsWith('#')) {
      onNavigatePublic('home', cleanUrl);
    } else {
      handleGoHome();
    }
  };

  const navLinks =
    settings.footerNavLinks && settings.footerNavLinks.length > 0
      ? settings.footerNavLinks
      : [
          { id: 'fn-1', label: 'Beranda Utama', url: '#beranda' },
          { id: 'fn-2', label: 'Profil & Sejarah PAC', url: '#profil' },
          { id: 'fn-3', label: 'Struktur Kepengurusan', url: '#pengurus' },
          { id: 'fn-4', label: 'Direktori Ranting & Komisariat', url: '#ranting-pk' },
          { id: 'fn-5', label: 'Berita & Agenda Kegiatan', url: '#kegiatan' },
          { id: 'fn-6', label: 'Galeri Dokumentasi', url: '#galeri' },
          { id: 'fn-7', label: 'Pusat Kontak Sekretariat', url: '#kontak' },
        ];

  const address = settings.footerAddress || settings.address || settings.contactAddress;
  const email = settings.footerEmail || settings.email || settings.contactEmail;
  const phone = settings.footerPhone || settings.phone || settings.contactPhone;
  const footerDescription = settings.footerDescription || settings.footerText;
  const copyright =
    settings.footerCopyright || '© 2026 PAC IPNU IPPNU Dukun. Hak cipta dilindungi.';
  const appLogo = resolveBrandingLogo(settings);

  const instagramUrl = settings.socialLinks?.instagram || settings.instagram;
  const facebookUrl = settings.socialLinks?.facebook || settings.facebook;
  const youtubeUrl = settings.socialLinks?.youtube || settings.youtube;
  const tiktokUrl =
    settings.socialLinks?.tiktok !== undefined
      ? settings.socialLinks.tiktok
      : settings.tiktok !== undefined
      ? settings.tiktok
      : 'https://tiktok.com/@pelajarnudukun';
  const whatsappUrl =
    settings.socialLinks?.whatsapp ||
    (settings.whatsapp ? `https://wa.me/${settings.whatsapp.replace(/[^0-9]/g, '')}` : '');

  return (
    <footer className="glass-surface border-t border-white/80 text-[#465950] pt-5 pb-4 sm:pt-12 sm:pb-8">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-3.5 sm:gap-8 pb-4 sm:pb-10 border-b border-white/65">
          {/* Identity (clickable to return home + scroll top) */}
          <div className="lg:col-span-5 space-y-2 sm:space-y-4">
            <button
              type="button"
              onClick={handleGoHome}
              className="flex items-center gap-2 sm:gap-3 text-left group cursor-pointer focus:outline-none rounded-2xl p-0.5 sm:p-1 -ml-0.5 sm:-ml-1 hover:bg-white/40 transition-colors"
              title="Kembali ke Beranda Utama"
            >
              {appLogo ? (
                <span className="w-7 h-7 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl glass-icon p-1 shrink-0 group-hover:scale-105 transition-transform">
                  <img
                    key={`${appLogo}-${stateVersion}`}
                    data-brand-logo="true"
                    src={appendVersionQuery(
                      resolveImageUrl(appLogo, LOCAL_FALLBACK_IMAGES.logo),
                      stateVersion
                    )}
                    alt={settings.siteName || 'Logo Organisasi'}
                    onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.logo)}
                    className="w-full h-full object-contain rounded-lg"
                  />
                </span>
              ) : (
                <div className="w-7 h-7 sm:w-10 sm:h-10 rounded-lg sm:rounded-xl glass-icon-emerald font-bold text-[10px] sm:text-xs shrink-0 group-hover:scale-105 transition-transform">
                  <span>NU</span>
                </div>
              )}
              <div>
                <span className="text-[11.5px] sm:text-sm font-bold text-[#12211A] group-hover:text-[#0F6B43] transition-colors block leading-tight">
                  {settings.navbarBrandTitle || settings.siteName || 'PELAJAR NU DUKUN'}
                </span>
                <span className="text-[10px] sm:text-xs text-[#0F6B43] font-medium block">
                  {settings.navbarBrandSubtitle || settings.organization || 'PAC IPNU IPPNU Dukun'}
                </span>
              </div>
            </button>

            {footerDescription && (
              <p className="text-[10.5px] sm:text-xs text-[#465950] leading-snug sm:leading-relaxed max-w-sm line-clamp-1 sm:line-clamp-none">
                {footerDescription}
              </p>
            )}

            <div className="text-[10px] sm:text-xs text-[#465950] space-y-1 sm:space-y-2">
              {address && (
                <div className="flex items-start gap-1.5 sm:gap-2">
                  <span className="w-4 h-4 sm:w-6 sm:h-6 rounded-md sm:rounded-lg glass-icon shrink-0 mt-0.5">
                    <MapPin className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                  </span>
                  <span className="leading-snug">{address}</span>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-x-3 sm:gap-x-5 gap-y-1 sm:gap-y-1.5">
                {email && (
                  <div className="flex items-center gap-1 sm:gap-1.5">
                    <span className="w-4 h-4 sm:w-6 sm:h-6 rounded-md sm:rounded-lg glass-icon shrink-0">
                      <Mail className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                    </span>
                    <span className="truncate max-w-[180px] sm:max-w-none">{email}</span>
                  </div>
                )}
                {phone && (
                  <div className="flex items-center gap-1 sm:gap-1.5">
                    <span className="w-4 h-4 sm:w-6 sm:h-6 rounded-md sm:rounded-lg glass-icon shrink-0">
                      <Phone className="w-2.5 h-2.5 sm:w-3 sm:h-3" />
                    </span>
                    <span className="tabular-nums">{phone}</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Nav Links — ultra-minimalist compact pill cluster on mobile */}
          <div className="lg:col-span-3 space-y-1.5 sm:space-y-3">
            <h4 className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-[#12211A]">
              Navigasi Halaman
            </h4>
            <ul className="flex flex-wrap gap-1.5 sm:grid sm:grid-cols-1 sm:gap-2 text-[10px] sm:text-xs">
              {navLinks.map((item) => (
                <li key={item.id}>
                  <a
                    href={item.url}
                    onClick={(e) => {
                      e.preventDefault();
                      handleNavClick(item.url, item.label);
                    }}
                    className="inline-flex items-center px-2.5 py-1 rounded-full bg-white/55 border border-white/75 sm:p-0 sm:rounded-none sm:bg-transparent sm:border-0 text-left text-[#465950] hover:text-[#0F6B43] font-medium transition-colors cursor-pointer leading-none sm:leading-snug"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Social Glass Icons */}
          <div className="lg:col-span-4 space-y-1.5 sm:space-y-3">
            <h4 className="text-[10px] sm:text-xs font-semibold uppercase tracking-wider text-[#12211A]">
              Saluran Informasi Resmi
            </h4>
            <p className="text-[11px] sm:text-xs text-[#465950] leading-relaxed hidden sm:block">
              Ikuti informasi kaderisasi, kegiatan ranting, dan pengumuman resmi organisasi.
            </p>
            <div className="flex flex-wrap items-center gap-1.5 sm:gap-2.5">
              {instagramUrl && (
                <a
                  href={instagramUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="w-7 h-7 sm:w-10 sm:h-10 rounded-full sm:rounded-xl glass-icon hover:scale-105 transition"
                  aria-label="Instagram"
                  title="Instagram Resmi"
                >
                  <Instagram className="w-3 h-3 sm:w-4 sm:h-4" />
                </a>
              )}
              {facebookUrl && (
                <a
                  href={facebookUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="w-7 h-7 sm:w-10 sm:h-10 rounded-full sm:rounded-xl glass-icon hover:scale-105 transition"
                  aria-label="Facebook"
                  title="Facebook Resmi"
                >
                  <Facebook className="w-3 h-3 sm:w-4 sm:h-4" />
                </a>
              )}
              {youtubeUrl && (
                <a
                  href={youtubeUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="w-7 h-7 sm:w-10 sm:h-10 rounded-full sm:rounded-xl glass-icon hover:scale-105 transition"
                  aria-label="YouTube"
                  title="YouTube Resmi"
                >
                  <Youtube className="w-3 h-3 sm:w-4 sm:h-4" />
                </a>
              )}
              {tiktokUrl && (
                <a
                  href={tiktokUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="w-7 h-7 sm:w-10 sm:h-10 rounded-full sm:rounded-xl glass-icon hover:scale-105 transition"
                  aria-label="TikTok"
                  title="TikTok Resmi"
                >
                  <TikTokIcon className="w-3 h-3 sm:w-4 sm:h-4" />
                </a>
              )}
              {whatsappUrl && (
                <a
                  href={whatsappUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="w-7 h-7 sm:w-10 sm:h-10 rounded-full sm:rounded-xl glass-icon hover:scale-105 transition"
                  aria-label="WhatsApp"
                  title="WhatsApp Sekretariat"
                >
                  <MessageCircle className="w-3 h-3 sm:w-4 sm:h-4" />
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Bottom bar */}
        <div className="pt-3 sm:pt-6 flex flex-row items-center justify-between gap-2 text-[10px] sm:text-xs text-[#465950]">
          <div className="min-w-0 truncate">{copyright}</div>
          <button
            type="button"
            onClick={scrollToTop}
            className="inline-flex items-center gap-1 sm:gap-1.5 px-2.5 py-1 sm:px-3.5 sm:py-2 rounded-full sm:rounded-xl glass-btn-secondary text-[10px] sm:text-xs font-medium cursor-pointer shrink-0"
          >
            <span>Ke Atas</span>
            <ArrowUp className="w-3 h-3 sm:w-3.5 sm:h-3.5 text-[#0F6B43]" />
          </button>
        </div>
      </div>
    </footer>
  );
};
