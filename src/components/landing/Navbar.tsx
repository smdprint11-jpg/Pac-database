import React, { useState, useEffect, useRef } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Menu, X, LogIn, ChevronRight, ChevronDown, BookOpen, ShieldCheck, Home } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import {
  handleImageError,
  LOCAL_FALLBACK_IMAGES,
  resolveImageUrl,
} from '../../utils/rbac';
import { appendVersionQuery, resolveBrandingLogo } from '../../lib/syncClient';

export type PublicPageKey =
  | 'home'
  | 'profil-pac'
  | 'pelindung-pembina'
  | 'pengurus'
  | 'berita'
  | 'galeri';

interface NavbarProps {
  onOpenLogin: () => void;
  onGoToDashboard?: () => void;
  activePublicPage?: PublicPageKey;
  onChangePublicPage?: (page: PublicPageKey, href?: string) => void;
}

export const Navbar: React.FC<NavbarProps> = ({
  onOpenLogin,
  onGoToDashboard,
  activePublicPage = 'home',
  onChangePublicPage,
}) => {
  const { settings, currentUser, stateVersion } = useApp();
  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const [activeHomeHash, setActiveHomeHash] = useState<string>('#beranda');
  const [hoveredNavHref, setHoveredNavHref] = useState<string | null>(null);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const prefersReduced = useReducedMotion();

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 12);
      if (activePublicPage !== 'home') return;
      const anchorIds = ['kontak', 'ranting-pk', 'beranda'];
      const viewportProbe = window.scrollY + 140;
      let matched = '#beranda';
      for (const id of anchorIds) {
        const el = document.getElementById(id);
        if (el) {
          const top = el.getBoundingClientRect().top + window.scrollY;
          if (viewportProbe >= top) {
            matched = `#${id}`;
            break;
          }
        }
      }
      setActiveHomeHash(matched);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [activePublicPage]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setProfileDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleNavClick = (
    e: React.MouseEvent<HTMLAnchorElement | HTMLButtonElement>,
    href: string,
    targetPage?: PublicPageKey
  ) => {
    e.preventDefault();
    setMobileMenuOpen(false);
    setProfileDropdownOpen(false);

    if (targetPage && targetPage !== 'home') {
      if (onChangePublicPage) {
        onChangePublicPage(targetPage);
      }
      return;
    }

    if (href.startsWith('#')) {
      setActiveHomeHash(href);
    }

    if (activePublicPage !== 'home' && onChangePublicPage) {
      onChangePublicPage('home', href);
      return;
    }

    if (href.startsWith('#')) {
      const targetId = href.replace('#', '');
      const targetElement = document.getElementById(targetId);
      if (targetElement) {
        const navHeight = 88;
        const elementPosition = targetElement.getBoundingClientRect().top;
        const offsetPosition = elementPosition + window.pageYOffset - navHeight;
        window.scrollTo({
          top: offsetPosition,
          behavior: 'smooth',
        });
      } else {
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
    }
  };

  const appLogo = resolveBrandingLogo(settings);
  const navLabels = settings.navMenuLabels || {};
  const allowedSectionOrder = ['pengurus', 'rantingPk', 'kegiatan', 'galeri'];
  const configuredOrder: string[] = [];
  if (Array.isArray(settings.sectionOrder)) {
    settings.sectionOrder.forEach((k) => {
      if (allowedSectionOrder.includes(k) && !configuredOrder.includes(k)) {
        configuredOrder.push(k);
      }
    });
  }
  allowedSectionOrder.forEach((k) => {
    if (!configuredOrder.includes(k)) configuredOrder.push(k);
  });

  interface NavSubItem {
    label: string;
    subDesc: string;
    href: string;
    page: 'profil-pac' | 'pelindung-pembina';
    icon: React.ReactNode;
  }

  interface NavLinkItem {
    name: string;
    href: string;
    page?: PublicPageKey;
    hasDropdown?: boolean;
    subItems?: NavSubItem[];
  }

  const sectionVis = settings.landingLayout?.sectionVisibility || {};
  const profileSubItems: NavSubItem[] = [];
  if (sectionVis.profil !== false || sectionVis.ketuaEstafet !== false) {
    profileSubItems.push({
      label: navLabels.profilSubSejarah || 'Profil & Sejarah PAC',
      subDesc: 'Sejarah, visi-misi, data ketua & pengurus harian',
      href: '#profil-pac',
      page: 'profil-pac',
      icon: <BookOpen className="w-4 h-4 text-[#0F6B43]" />,
    });
  }
  if (sectionVis.pelindungPembina !== false) {
    profileSubItems.push({
      label: navLabels.profilSubPelindungPembina || 'Dewan Pelindung & Pembina',
      subDesc: 'Direktori Dewan Pelindung & Majelis Alumni',
      href: '#pelindung-pembina',
      page: 'pelindung-pembina',
      icon: <ShieldCheck className="w-4 h-4 text-[#0F6B43]" />,
    });
  }

  const orderableNavMap: Record<string, NavLinkItem | undefined> = {
    pengurus:
      sectionVis.pengurus !== false
        ? { name: navLabels.pengurus || 'Kepengurusan', href: '#pengurus', page: 'pengurus' }
        : undefined,
    rantingPk:
      sectionVis.rantingPk !== false
        ? { name: navLabels.rantingPk || 'Ranting & PK', href: '#ranting-pk', page: 'home' }
        : undefined,
    kegiatan:
      sectionVis.kegiatan !== false
        ? { name: navLabels.kegiatan || 'Berita & Kegiatan', href: '#kegiatan', page: 'berita' }
        : undefined,
    galeri:
      sectionVis.galeri !== false
        ? { name: navLabels.galeri || 'Galeri', href: '#galeri', page: 'galeri' }
        : undefined,
  };

  const navLinks: NavLinkItem[] = [
    { name: navLabels.beranda || 'Beranda', href: '#beranda', page: 'home' },
    ...(profileSubItems.length > 0
      ? [
          {
            name: navLabels.profil || 'Profil PAC',
            href: '#profil',
            hasDropdown: true,
            subItems: profileSubItems,
          },
        ]
      : []),
    ...configuredOrder.map((key) => orderableNavMap[key]).filter(Boolean) as NavLinkItem[],
    ...(sectionVis.kontak !== false
      ? [{ name: navLabels.kontak || 'Kontak', href: '#kontak', page: 'home' as PublicPageKey }]
      : []),
  ];

  const isNavItemActive = (item: NavLinkItem): boolean => {
    if (item.hasDropdown) {
      return activePublicPage === 'profil-pac' || activePublicPage === 'pelindung-pembina';
    }
    if (item.page && item.page !== 'home') {
      return activePublicPage === item.page;
    }
    if (activePublicPage === 'home') {
      return activeHomeHash === item.href;
    }
    return false;
  };

  const pillTransition = prefersReduced
    ? { duration: 0 }
    : { type: 'spring' as const, stiffness: 440, damping: 34, mass: 0.78 };

  const brandTitle = settings.navbarBrandTitle || settings.siteName || 'PELAJAR NU DUKUN';

  return (
    <header className="fixed top-0 left-0 right-0 z-40 px-3 sm:px-6 lg:px-8 pt-2.5 sm:pt-3.5 pointer-events-none">
      <div
        className={`max-w-7xl mx-auto px-3.5 sm:px-5 rounded-full border pointer-events-auto transition-all duration-300 ${
          isScrolled
            ? 'glass-surface-strong border-white/85 shadow-[0_12px_32px_-12px_rgba(12,72,44,0.28)]'
            : 'bg-white/78 backdrop-blur-md border-white/75 shadow-[0_8px_24px_-12px_rgba(12,72,44,0.18)]'
        }`}
      >
        <div className="flex items-center justify-between h-14 sm:h-16">
          {/* Brand Lockup with Glass Icon */}
          <a
            href="#beranda"
            onClick={(e) => handleNavClick(e, '#beranda', 'home')}
            className="flex items-center gap-2.5 shrink-0 cursor-pointer"
          >
            {appLogo ? (
              <span className="w-9 h-9 rounded-full glass-icon p-1 shrink-0">
                <img
                  key={`${appLogo}-${stateVersion}`}
                  data-brand-logo="true"
                  src={appendVersionQuery(
                    resolveImageUrl(appLogo, LOCAL_FALLBACK_IMAGES.logo),
                    stateVersion
                  )}
                  alt={brandTitle}
                  onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.logo)}
                  className="w-full h-full object-contain rounded-full"
                />
              </span>
            ) : (
              <div className="w-9 h-9 rounded-full glass-icon-emerald font-bold text-xs tracking-wider shrink-0">
                <span>NU</span>
              </div>
            )}
            <span className="font-bold text-[#12211A] tracking-tight text-sm sm:text-[15px] whitespace-nowrap">
              {brandTitle}
            </span>
          </a>

          {/* Desktop Pill Navigation */}
          <nav
            onMouseLeave={() => setHoveredNavHref(null)}
            className="hidden lg:flex items-center gap-0.5 p-1 rounded-full bg-[#0F6B43]/[0.06] border border-[#0F6B43]/10 relative"
          >
            {navLinks.map((item) => {
              const isActive = isNavItemActive(item);
              const isHovered = hoveredNavHref === item.href;

              if (item.hasDropdown) {
                return (
                  <div
                    key={item.name}
                    className="relative"
                    ref={dropdownRef}
                    onMouseEnter={() => setHoveredNavHref(item.href)}
                  >
                    <button
                      type="button"
                      onClick={() => setProfileDropdownOpen(!profileDropdownOpen)}
                      className={`relative px-3.5 py-1.5 rounded-full text-[13px] flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                        isActive
                          ? 'text-white font-semibold'
                          : isHovered
                          ? 'text-[#0F6B43] font-medium'
                          : 'text-[#394D43] hover:text-[#0F6B43] font-medium'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="navbar-active-pill"
                          transition={pillTransition}
                          className="absolute inset-0 rounded-full bg-gradient-to-r from-[#0F6B43] to-[#178756] shadow-[0_6px_16px_-6px_rgba(15,107,67,0.55)]"
                        />
                      )}
                      {!isActive && isHovered && (
                        <motion.span
                          layoutId="navbar-hover-pill"
                          transition={pillTransition}
                          className="absolute inset-0 rounded-full bg-white/85 border border-white/95 shadow-xs"
                        />
                      )}
                      <span className="relative z-10">{item.name}</span>
                      <ChevronDown
                        className={`relative z-10 w-3.5 h-3.5 transition-transform duration-150 ${
                          profileDropdownOpen ? 'rotate-180' : ''
                        } ${isActive ? 'text-emerald-100' : 'text-[#465950]'}`}
                      />
                    </button>

                    {profileDropdownOpen && (
                      <div className="absolute top-full left-0 mt-3 w-72 glass-surface-strong rounded-2xl p-2 z-50">
                        {item.subItems?.map((sub) => (
                          <button
                            key={sub.label}
                            type="button"
                            onClick={(e) => handleNavClick(e, sub.href, sub.page)}
                            className={`w-full text-left flex items-start gap-2.5 px-3 py-2.5 rounded-xl transition-all cursor-pointer ${
                              activePublicPage === sub.page
                                ? 'bg-white/80 border border-white/95 text-[#0F6B43]'
                                : 'hover:bg-white/60 text-[#12211A]'
                            }`}
                          >
                            <span className="w-8 h-8 rounded-full glass-icon shrink-0 mt-0.5">
                              {sub.icon}
                            </span>
                            <div>
                              <span className="block text-xs font-semibold leading-snug text-[#12211A]">
                                {sub.label}
                              </span>
                              <span className="block text-[11px] text-[#465950] mt-0.5 leading-snug">
                                {sub.subDesc}
                              </span>
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              }

              return (
                <a
                  key={item.name}
                  href={item.href}
                  onMouseEnter={() => setHoveredNavHref(item.href)}
                  onClick={(e) => handleNavClick(e, item.href, item.page)}
                  className={`relative px-3.5 py-1.5 rounded-full text-[13px] whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    isActive
                      ? 'text-white font-semibold'
                      : isHovered
                      ? 'text-[#0F6B43] font-medium'
                      : 'text-[#394D43] hover:text-[#0F6B43] font-medium'
                  }`}
                >
                  {isActive && (
                    <motion.span
                      layoutId="navbar-active-pill"
                      transition={pillTransition}
                      className="absolute inset-0 rounded-full bg-gradient-to-r from-[#0F6B43] to-[#178756] shadow-[0_6px_16px_-6px_rgba(15,107,67,0.55)]"
                    />
                  )}
                  {!isActive && isHovered && (
                    <motion.span
                      layoutId="navbar-hover-pill"
                      transition={pillTransition}
                      className="absolute inset-0 rounded-full bg-white/85 border border-white/95 shadow-xs"
                    />
                  )}
                  <span className="relative z-10">{item.name}</span>
                </a>
              );
            })}
          </nav>

          {/* Action Pill Buttons */}
          <div className="hidden sm:flex items-center gap-2 shrink-0">
            {activePublicPage !== 'home' && (
              <button
                type="button"
                onClick={(e) => handleNavClick(e, '#beranda', 'home')}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold glass-btn-secondary whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Home className="w-3.5 h-3.5 text-[#0F6B43]" />
                <span>{settings.dashboardMenuLabels?.menuUtamaBtn || 'Beranda'}</span>
              </button>
            )}
            {currentUser ? (
              <button
                type="button"
                onClick={() => {
                  if (onGoToDashboard) onGoToDashboard();
                  else window.location.hash = '#dashboard';
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-[13px] font-semibold glass-btn-primary whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>{navLabels.openDashboardBtn || 'Buka Dashboard'}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenLogin}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-[13px] font-semibold glass-btn-primary whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>{navLabels.loginBtn || 'Login Pengurus'}</span>
              </button>
            )}
          </div>

          {/* Mobile controls */}
          <div className="flex items-center lg:hidden gap-1.5">
            <button
              type="button"
              onClick={onOpenLogin}
              className="sm:hidden w-9 h-9 rounded-full glass-icon cursor-pointer"
              title="Login Pengurus"
              aria-label="Login Pengurus"
            >
              <LogIn className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="w-9 h-9 rounded-full glass-icon text-[#12211A] cursor-pointer"
              aria-label="Buka menu navigasi"
            >
              {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>

      {/* Mobile Glass Menu Dropdown */}
      {mobileMenuOpen && (
        <div className="lg:hidden max-w-7xl mx-auto mt-2 rounded-3xl glass-surface-strong border border-white/80 shadow-[0_16px_38px_-14px_rgba(12,72,44,0.28)] px-4 pt-3 pb-4 space-y-2 pointer-events-auto">
          <nav className="flex flex-col space-y-1">
            {navLinks.map((item) => {
              const isActive = isNavItemActive(item);
              if (item.hasDropdown) {
                return (
                  <div
                    key={item.name}
                    className="space-y-1 glass-tint p-2 rounded-2xl"
                  >
                    <div className="px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-[#465950]">
                      {item.name}
                    </div>
                    {item.subItems?.map((sub) => (
                      <button
                        key={sub.label}
                        type="button"
                        onClick={(e) => handleNavClick(e, sub.href, sub.page)}
                        className={`w-full text-left flex items-center gap-2.5 px-3 py-2 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                          activePublicPage === sub.page
                            ? 'bg-[#0F6B43] text-white shadow-sm'
                            : 'text-[#12211A] hover:bg-white/65'
                        }`}
                      >
                        <span className="w-7 h-7 rounded-full glass-icon shrink-0">{sub.icon}</span>
                        <div>
                          <span className="block">{sub.label}</span>
                          <span
                            className={`block text-[11px] font-normal ${
                              activePublicPage === sub.page ? 'text-emerald-100' : 'text-[#465950]'
                            }`}
                          >
                            {sub.subDesc}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                );
              }

              return (
                <a
                  key={item.name}
                  href={item.href}
                  onClick={(e) => handleNavClick(e, item.href, item.page)}
                  className={`px-4 py-2 rounded-full text-sm transition-colors ${
                    isActive
                      ? 'bg-gradient-to-r from-[#0F6B43] to-[#178756] text-white font-semibold shadow-sm'
                      : 'font-medium text-[#12211A] hover:bg-white/65 hover:text-[#0F6B43]'
                  }`}
                >
                  {item.name}
                </a>
              );
            })}
          </nav>
          <div className="pt-2 border-t border-white/70">
            {currentUser ? (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  if (onGoToDashboard) onGoToDashboard();
                  else window.location.hash = '#dashboard';
                }}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-sm font-semibold glass-btn-primary cursor-pointer"
              >
                <span>{navLabels.openDashboardBtn || 'Buka Dashboard'}</span>
                <ChevronRight className="w-4 h-4" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenLogin();
                }}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-full text-sm font-semibold glass-btn-primary cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>{navLabels.loginBtn || 'Login Pengurus'}</span>
              </button>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
