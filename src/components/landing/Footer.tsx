import React from 'react';
import { useApp } from '../../context/AppContext';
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

export const Footer: React.FC = () => {
  const { settings } = useApp();

  const scrollToTop = () => {
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navLinks =
    settings.footerNavLinks && settings.footerNavLinks.length > 0
      ? settings.footerNavLinks
      : [
          { id: 'fn-1', label: 'Beranda', url: '#beranda' },
          { id: 'fn-2', label: 'Profil & Sejarah PAC', url: '#profil' },
          { id: 'fn-3', label: 'Kepengurusan', url: '#pengurus' },
          { id: 'fn-4', label: 'Ranting & Komisariat', url: '#ranting-pk' },
          { id: 'fn-5', label: 'Berita & Kegiatan', url: '#kegiatan' },
          { id: 'fn-6', label: 'Galeri', url: '#galeri' },
          { id: 'fn-7', label: 'Kontak', url: '#kontak' },
        ];

  const address = settings.footerAddress || settings.address || settings.contactAddress;
  const email = settings.footerEmail || settings.email || settings.contactEmail;
  const phone = settings.footerPhone || settings.phone || settings.contactPhone;
  const footerDescription = settings.footerDescription || settings.footerText;
  const copyright =
    settings.footerCopyright || '© 2026 PAC IPNU IPPNU Dukun. Hak cipta dilindungi.';
  const appLogo = settings.navbarLogoUrl || settings.logoUrl;

  return (
    <footer className="glass-surface border-t border-white/80 text-[#465950] pt-12 pb-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-8 pb-10 border-b border-white/65">
          {/* Identity */}
          <div className="lg:col-span-5 space-y-4">
            <div className="flex items-center gap-3">
              {appLogo ? (
                <span className="w-10 h-10 rounded-xl glass-icon p-1 shrink-0">
                  <img
                    src={resolveImageUrl(appLogo, LOCAL_FALLBACK_IMAGES.logo)}
                    alt={settings.siteName || 'Logo Organisasi'}
                    onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.logo)}
                    className="w-full h-full object-contain rounded-lg"
                  />
                </span>
              ) : (
                <div className="w-10 h-10 rounded-xl glass-icon-emerald font-bold text-xs shrink-0">
                  <span>NU</span>
                </div>
              )}
              <div>
                <span className="text-sm font-bold text-[#12211A] block leading-tight">
                  {settings.navbarBrandTitle || settings.siteName || 'PELAJAR NU DUKUN'}
                </span>
                <span className="text-xs text-[#0F6B43] font-medium block">
                  {settings.navbarBrandSubtitle || settings.organization || 'PAC IPNU IPPNU Dukun'}
                </span>
              </div>
            </div>

            {footerDescription && (
              <p className="text-xs text-[#465950] leading-relaxed max-w-sm">
                {footerDescription}
              </p>
            )}

            <div className="text-xs text-[#465950] space-y-2">
              {address && (
                <div className="flex items-start gap-2">
                  <span className="w-6 h-6 rounded-lg glass-icon shrink-0 mt-0.5">
                    <MapPin className="w-3 h-3" />
                  </span>
                  <span className="pt-0.5">{address}</span>
                </div>
              )}
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5">
                {email && (
                  <div className="flex items-center gap-1.5">
                    <span className="w-6 h-6 rounded-lg glass-icon shrink-0">
                      <Mail className="w-3 h-3" />
                    </span>
                    <span>{email}</span>
                  </div>
                )}
                {phone && (
                  <div className="flex items-center gap-1.5">
                    <span className="w-6 h-6 rounded-lg glass-icon shrink-0">
                      <Phone className="w-3 h-3" />
                    </span>
                    <span className="tabular-nums">{phone}</span>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Nav Links */}
          <div className="lg:col-span-3 space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#12211A]">
              Navigasi
            </h4>
            <ul className="grid grid-cols-2 sm:grid-cols-1 gap-2 text-xs">
              {navLinks.map((item) => (
                <li key={item.id}>
                  <a
                    href={item.url}
                    className="text-[#465950] hover:text-[#0F6B43] transition-colors"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>

          {/* Social Glass Icons */}
          <div className="lg:col-span-4 space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-[#12211A]">
              Saluran Resmi
            </h4>
            <p className="text-xs text-[#465950] leading-relaxed">
              Ikuti informasi kaderisasi, kegiatan ranting, dan pengumuman resmi organisasi.
            </p>
            <div className="flex items-center gap-2.5">
              {settings.socialLinks?.instagram && (
                <a
                  href={settings.socialLinks.instagram}
                  target="_blank"
                  rel="noreferrer"
                  className="w-10 h-10 rounded-xl glass-icon hover:scale-105 transition"
                  aria-label="Instagram"
                >
                  <Instagram className="w-4 h-4" />
                </a>
              )}
              {settings.socialLinks?.facebook && (
                <a
                  href={settings.socialLinks.facebook}
                  target="_blank"
                  rel="noreferrer"
                  className="w-10 h-10 rounded-xl glass-icon hover:scale-105 transition"
                  aria-label="Facebook"
                >
                  <Facebook className="w-4 h-4" />
                </a>
              )}
              {settings.socialLinks?.youtube && (
                <a
                  href={settings.socialLinks.youtube}
                  target="_blank"
                  rel="noreferrer"
                  className="w-10 h-10 rounded-xl glass-icon hover:scale-105 transition"
                  aria-label="YouTube"
                >
                  <Youtube className="w-4 h-4" />
                </a>
              )}
              {settings.socialLinks?.whatsapp && (
                <a
                  href={settings.socialLinks.whatsapp}
                  target="_blank"
                  rel="noreferrer"
                  className="w-10 h-10 rounded-xl glass-icon hover:scale-105 transition"
                  aria-label="WhatsApp"
                >
                  <MessageCircle className="w-4 h-4" />
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Bottom bar */}
        <div className="pt-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs text-[#465950]">
          <div>{copyright}</div>
          <button
            type="button"
            onClick={scrollToTop}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl glass-btn-secondary text-xs font-medium cursor-pointer"
          >
            <span>Ke Atas</span>
            <ArrowUp className="w-3.5 h-3.5 text-[#0F6B43]" />
          </button>
        </div>
      </div>
    </footer>
  );
};
