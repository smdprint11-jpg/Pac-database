import React, { useState, useEffect, Suspense, lazy } from 'react';
import { AppProvider, useApp } from './context/AppContext';
import { ToastContainer } from './components/common/ToastContainer';
import { Navbar } from './components/landing/Navbar';
import { HeroCarousel } from './components/landing/HeroCarousel';
import { QuickStats } from './components/landing/QuickStats';
import type { PublicPageKey } from './components/landing/Navbar';

const loadAboutSection = () =>
  import('./components/landing/AboutSection').then((m) => ({ default: m.AboutSection }));
const loadLeadershipSection = () =>
  import('./components/landing/LeadershipSection').then((m) => ({ default: m.LeadershipSection }));
const loadDirectorySection = () =>
  import('./components/landing/DirectorySection').then((m) => ({ default: m.DirectorySection }));
const loadNewsSection = () =>
  import('./components/landing/NewsSection').then((m) => ({ default: m.NewsSection }));
const loadGallerySection = () =>
  import('./components/landing/GallerySection').then((m) => ({ default: m.GallerySection }));
const loadContactSection = () =>
  import('./components/landing/ContactSection').then((m) => ({ default: m.ContactSection }));
const loadFooter = () =>
  import('./components/landing/Footer').then((m) => ({ default: m.Footer }));

const AboutSection = lazy(loadAboutSection);
const LeadershipSection = lazy(loadLeadershipSection);
const DirectorySection = lazy(loadDirectorySection);
const NewsSection = lazy(loadNewsSection);
const GallerySection = lazy(loadGallerySection);
const ContactSection = lazy(loadContactSection);
const Footer = lazy(loadFooter);

const LoginModal = lazy(() =>
  import('./components/auth/LoginModal').then((m) => ({ default: m.LoginModal }))
);
const DashboardLayout = lazy(() =>
  import('./components/dashboard/DashboardLayout').then((m) => ({ default: m.DashboardLayout }))
);
const ProfilPacDedicatedPage = lazy(() =>
  import('./components/landing/DedicatedPages').then((m) => ({ default: m.ProfilPacDedicatedPage }))
);
const PelindungPembinaDedicatedPage = lazy(() =>
  import('./components/landing/DedicatedPages').then((m) => ({ default: m.PelindungPembinaDedicatedPage }))
);
const BeritaDedicatedPage = lazy(() =>
  import('./components/landing/PublicDirectoryPages').then((m) => ({ default: m.BeritaDedicatedPage }))
);
const GaleriDedicatedPage = lazy(() =>
  import('./components/landing/PublicDirectoryPages').then((m) => ({ default: m.GaleriDedicatedPage }))
);
const PengurusDedicatedPage = lazy(() =>
  import('./components/landing/PublicDirectoryPages').then((m) => ({ default: m.PengurusDedicatedPage }))
);
import { CheckCircle2 } from 'lucide-react';
import { normalizeSectionOrder } from './utils/rbac';
import { ScrollProgressBar, useLenisSmoothScroll } from './components/common/MotionPrimitives';
import { ErrorBoundary } from './components/common/ErrorBoundary';

const VIEW_MODE_KEY = 'pac_nu_view_mode';
const DASHBOARD_TAB_KEY = 'pac_nu_dashboard_tab';

const readSavedDashboardTab = (): string => {
  if (typeof window === 'undefined') return 'dashboard';
  const hash = window.location.hash || '';
  if (hash.startsWith('#dashboard/')) {
    const raw = hash.slice('#dashboard/'.length).split(/[?#]/)[0].trim();
    if (raw) return raw;
  }
  try {
    const fromSession = window.sessionStorage.getItem(DASHBOARD_TAB_KEY) || '';
    if (fromSession) return fromSession;
    const fromLocal = window.localStorage.getItem(DASHBOARD_TAB_KEY) || '';
    if (fromLocal) return fromLocal;
  } catch {
    // ignore storage errors
  }
  return 'dashboard';
};

const isDashboardLocation = (): boolean => {
  if (typeof window === 'undefined') return false;
  const h = window.location.hash || '';
  const p = (window.location.pathname || '/').replace(/\/+$/, '') || '/';
  return (
    h === '#dashboard' ||
    h.startsWith('#dashboard/') ||
    h === '#admin' ||
    h === '#settings' ||
    p === '/dashboard' ||
    p.startsWith('/dashboard/')
  );
};

const extractHashParam = (value: string, prefix: string): string | null => {
  if (!value.startsWith(prefix)) return null;
  const raw = value.slice(prefix.length).split(/[?#]/)[0].trim();
  if (!raw) return null;
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
};

const resolveInitialPublicPage = (): PublicPageKey => {
  if (typeof window === 'undefined') return 'home';
  const hash = window.location.hash || '';
  const path = (window.location.pathname || '/').replace(/\/+$/, '') || '/';
  if (hash === '#profil-pac' || path === '/profil-pac') return 'profil-pac';
  if (hash === '#pelindung-pembina' || path === '/pelindung-pembina') return 'pelindung-pembina';
  if (hash === '#galeri' || path === '/galeri') return 'galeri';
  if (
    hash === '#pengurus' ||
    hash.startsWith('#pengurus/') ||
    path === '/pengurus' ||
    path.startsWith('/pengurus/')
  ) {
    return 'pengurus';
  }
  if (
    hash === '#berita' ||
    hash.startsWith('#berita/') ||
    hash.startsWith('#kegiatan/') ||
    hash === '#kegiatan' ||
    path === '/berita' ||
    path.startsWith('/berita/') ||
    path === '/kegiatan' ||
    path.startsWith('/kegiatan/')
  ) {
    return 'berita';
  }
  return 'home';
};

const getPublicPageHash = (page: PublicPageKey): string => {
  switch (page) {
    case 'berita':
      return '#berita';
    case 'galeri':
      return '#galeri';
    case 'pengurus':
      return '#pengurus';
    case 'profil-pac':
      return '#profil-pac';
    case 'pelindung-pembina':
      return '#pelindung-pembina';
    case 'home':
    default:
      return '#beranda';
  }
};

const MainApp: React.FC = () => {
  const { currentUser, isAuthChecking, authCheckStatus, retryAuthCheck, forceSyncFromServer, settings } = useApp();
  const isDashboardDeepLink = isDashboardLocation();
  const [viewMode, setViewMode] = useState<'landing' | 'dashboard'>(() => {
    if (typeof window === 'undefined') return 'landing';
    if (isDashboardLocation()) return 'dashboard';
    const hash = window.location.hash || '';
    const path = (window.location.pathname || '/').replace(/\/+$/, '') || '/';
    const hasExplicitPublicRoute =
      hash === '#profil-pac' ||
      hash === '#pelindung-pembina' ||
      hash === '#galeri' ||
      hash === '#pengurus' ||
      hash.startsWith('#pengurus/') ||
      hash === '#berita' ||
      hash.startsWith('#berita/') ||
      hash === '#kegiatan' ||
      hash.startsWith('#kegiatan/') ||
      hash.startsWith('#ranting/') ||
      hash.startsWith('#komisariat/') ||
      hash === '#beranda' ||
      path !== '/';
    if (hasExplicitPublicRoute) return 'landing';
    try {
      return window.sessionStorage.getItem(VIEW_MODE_KEY) === 'dashboard' ? 'dashboard' : 'landing';
    } catch {
      return 'landing';
    }
  });
  const [publicPage, setPublicPage] = useState<PublicPageKey>(resolveInitialPublicPage);
  const [isPageTransitioning, setIsPageTransitioning] = useState(false);
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [isLoginTransitioning, setIsLoginTransitioning] = useState(false);
  const [initialOfficerDetailId, setInitialOfficerDetailId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const h = window.location.hash || '';
    const p = (window.location.pathname || '/').replace(/\/+$/, '') || '/';
    return extractHashParam(h, '#pengurus/') || extractHashParam(p, '/pengurus/');
  });
  const [initialUnitDetailId, setInitialUnitDetailId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const h = window.location.hash || '';
    const p = (window.location.pathname || '/').replace(/\/+$/, '') || '/';
    return (
      extractHashParam(h, '#ranting/') ||
      extractHashParam(p, '/ranting/') ||
      extractHashParam(h, '#komisariat/') ||
      extractHashParam(p, '/komisariat/')
    );
  });
  const [initialNewsDetailId, setInitialNewsDetailId] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    const h = window.location.hash || '';
    const p = (window.location.pathname || '/').replace(/\/+$/, '') || '/';
    return (
      extractHashParam(h, '#kegiatan/') ||
      extractHashParam(p, '/kegiatan/') ||
      extractHashParam(h, '#berita/') ||
      extractHashParam(p, '/berita/')
    );
  });

  // Smooth scrolling (Lenis + GSAP ScrollTrigger) active on public landing pages
  useLenisSmoothScroll(viewMode === 'landing');

  // Prefetch below-the-fold landing chunks after initial paint so scrolling feels instant
  useEffect(() => {
    if (viewMode !== 'landing' || typeof window === 'undefined') return;
    const prefetch = () => {
      void loadLeadershipSection();
      void loadAboutSection();
      void loadDirectorySection();
      void loadNewsSection();
      void loadGallerySection();
      void loadContactSection();
      void loadFooter();
    };
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof win.requestIdleCallback === 'function') {
      const id = win.requestIdleCallback(prefetch, { timeout: 1200 });
      return () => win.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(prefetch, 250);
    return () => window.clearTimeout(timer);
  }, [viewMode]);

  const handleSmoothPageChange = (
    targetPage: PublicPageKey,
    scrollSelector?: string,
    skipHistoryPush?: boolean
  ) => {
    if (targetPage === publicPage && !scrollSelector) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    setIsPageTransitioning(true);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(() => {
      setPublicPage(targetPage);
      if (targetPage !== 'pengurus') setInitialOfficerDetailId(null);
      if (targetPage !== 'berita') setInitialNewsDetailId(null);
      if (targetPage !== 'home') setInitialUnitDetailId(null);
      if (typeof window !== 'undefined' && !skipHistoryPush) {
        const nextHash =
          targetPage === 'home' && scrollSelector && scrollSelector.startsWith('#')
            ? scrollSelector
            : getPublicPageHash(targetPage);
        if (window.location.hash !== nextHash) {
          window.history.pushState({ viewMode: 'landing', publicPage: targetPage }, '', nextHash);
        }
      }
      setTimeout(() => {
        setIsPageTransitioning(false);
        if (scrollSelector && scrollSelector.startsWith('#')) {
          const targetId = scrollSelector.replace('#', '');
          const el = document.getElementById(targetId);
          if (el) {
            const offset = el.getBoundingClientRect().top + window.pageYOffset - 88;
            window.scrollTo({ top: offset, behavior: 'smooth' });
          }
        }
      }, 60);
    }, 180);
  };

  // Support both pathname (/pengurus/:id, /ranting/:id, /kegiatan/:id, /profil-pac, /pelindung-pembina, /dashboard/:tab)
  // and hash (#pengurus/:id, #ranting/:id, #kegiatan/:id, #profil-pac, #pelindung-pembina, #login, #dashboard/:tab)
  // plus clean browser Back / Forward support on mobile & desktop.
  useEffect(() => {
    const parseDeepLink = () => {
      const hash = window.location.hash || '';
      const path = (window.location.pathname || '/').replace(/\/+$/, '') || '/';

      const officerId =
        extractHashParam(hash, '#pengurus/') || extractHashParam(path, '/pengurus/');
      const unitId =
        extractHashParam(hash, '#ranting/') ||
        extractHashParam(path, '/ranting/') ||
        extractHashParam(hash, '#komisariat/') ||
        extractHashParam(path, '/komisariat/');
      const newsId =
        extractHashParam(hash, '#kegiatan/') ||
        extractHashParam(path, '/kegiatan/') ||
        extractHashParam(hash, '#berita/') ||
        extractHashParam(path, '/berita/');
      const isDash =
        hash === '#dashboard' ||
        hash.startsWith('#dashboard/') ||
        hash === '#admin' ||
        hash === '#settings' ||
        path === '/dashboard' ||
        path.startsWith('/dashboard/');

      if (hash === '#login' || path === '/login') {
        if (!isAuthChecking && !currentUser) {
          setIsLoginModalOpen(true);
        } else if (currentUser) {
          setIsLoginModalOpen(false);
          setViewMode('dashboard');
        }
      } else if (isDash) {
        if (currentUser) {
          setIsLoginModalOpen(false);
          setViewMode('dashboard');
        } else if (isAuthChecking || authCheckStatus === 'transient_error') {
          // Wait for /api/auth/me (or allow retry on transient 502/network error) without redirecting to /
          setViewMode('dashboard');
        } else if (authCheckStatus === 'unauthenticated') {
          setViewMode('landing');
          setIsLoginModalOpen(true);
        }
      } else if (hash === '#profil-pac' || path === '/profil-pac') {
        setIsLoginModalOpen(false);
        setViewMode('landing');
        setPublicPage('profil-pac');
        setInitialOfficerDetailId(null);
        setInitialNewsDetailId(null);
        setInitialUnitDetailId(null);
      } else if (hash === '#pelindung-pembina' || path === '/pelindung-pembina') {
        setIsLoginModalOpen(false);
        setViewMode('landing');
        setPublicPage('pelindung-pembina');
        setInitialOfficerDetailId(null);
        setInitialNewsDetailId(null);
        setInitialUnitDetailId(null);
      } else if (hash === '#galeri' || path === '/galeri') {
        setIsLoginModalOpen(false);
        setViewMode('landing');
        setPublicPage('galeri');
        setInitialOfficerDetailId(null);
        setInitialNewsDetailId(null);
        setInitialUnitDetailId(null);
      } else if (officerId) {
        setIsLoginModalOpen(false);
        setViewMode('landing');
        setPublicPage('pengurus');
        setInitialOfficerDetailId(officerId);
      } else if (hash === '#pengurus' || path === '/pengurus') {
        setIsLoginModalOpen(false);
        setViewMode('landing');
        setPublicPage('pengurus');
        setInitialOfficerDetailId(null);
      } else if (unitId) {
        setIsLoginModalOpen(false);
        setViewMode('landing');
        setPublicPage('home');
        setInitialUnitDetailId(unitId);
      } else if (newsId) {
        setIsLoginModalOpen(false);
        setViewMode('landing');
        setPublicPage('berita');
        setInitialNewsDetailId(newsId);
      } else if (hash === '#berita' || hash === '#kegiatan' || path === '/berita' || path === '/kegiatan') {
        setIsLoginModalOpen(false);
        setViewMode('landing');
        setPublicPage('berita');
        setInitialNewsDetailId(null);
      } else if (
        hash === '' ||
        hash === '#beranda' ||
        hash === '#ranting-pk' ||
        hash === '#kontak' ||
        hash === '#profil'
      ) {
        // Navigating back to Home / section anchor closes modal/subpage cleanly
        setIsLoginModalOpen(false);
        setViewMode('landing');
        setPublicPage('home');
        setInitialOfficerDetailId(null);
        setInitialUnitDetailId(null);
        setInitialNewsDetailId(null);
      }
    };

    window.addEventListener('hashchange', parseDeepLink);
    window.addEventListener('popstate', parseDeepLink);
    return () => {
      window.removeEventListener('hashchange', parseDeepLink);
      window.removeEventListener('popstate', parseDeepLink);
    };
  }, [currentUser, isAuthChecking, authCheckStatus]);

  // Persist non-sensitive UI viewMode preference & hash so reload stays on current dashboard/page
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      if (currentUser && viewMode === 'dashboard') {
        window.sessionStorage.setItem(VIEW_MODE_KEY, 'dashboard');
        const currentHash = window.location.hash || '';
        if (currentHash !== '#dashboard' && !currentHash.startsWith('#dashboard/')) {
          const savedTab = readSavedDashboardTab();
          const nextDashHash = savedTab && savedTab !== 'dashboard' ? `#dashboard/${savedTab}` : '#dashboard';
          window.history.replaceState({ viewMode: 'dashboard', tab: savedTab }, '', nextDashHash);
        }
      } else if (!isAuthChecking && authCheckStatus === 'unauthenticated' && !currentUser) {
        window.sessionStorage.removeItem(VIEW_MODE_KEY);
      } else if (currentUser && viewMode === 'landing') {
        window.sessionStorage.setItem(VIEW_MODE_KEY, 'landing');
      }
    } catch {
      // ignore storage errors
    }
  }, [currentUser, viewMode, isAuthChecking, authCheckStatus]);

  // Only redirect to landing on explicit unauthenticated (HTTP 401), never while checking or on 502/network errors
  useEffect(() => {
    if (!isAuthChecking && authCheckStatus === 'unauthenticated' && !currentUser && viewMode === 'dashboard') {
      setViewMode('landing');
    }
  }, [currentUser, isAuthChecking, authCheckStatus, viewMode]);

  const handleSmoothLoginSuccess = () => {
    setIsLoginTransitioning(true);
    setTimeout(() => {
      setViewMode('dashboard');
      if (typeof window !== 'undefined') {
        const savedTab = readSavedDashboardTab();
        const nextHash = savedTab && savedTab !== 'dashboard' ? `#dashboard/${savedTab}` : '#dashboard';
        if (window.location.hash !== nextHash) {
          window.history.pushState({ viewMode: 'dashboard', tab: savedTab }, '', nextHash);
        }
      }
      setTimeout(() => {
        setIsLoginTransitioning(false);
      }, 280);
    }, 450);
  };

  // Global Typography, Uploaded Font & Custom CSS injection
  const typo = settings.typographyConfig || {};
  const activeFontFamily =
    typo.customFontDataUrl && typo.customFontName
      ? `'${typo.customFontName}', sans-serif`
      : typo.fontFamily || 'Inter, system-ui, sans-serif';

  const dynamicStyleContent = `
    ${
      typo.customFontDataUrl && typo.customFontName
        ? `@font-face {
            font-family: '${typo.customFontName}';
            src: url('${typo.customFontDataUrl}');
            font-weight: normal;
            font-style: normal;
            font-display: swap;
          }`
        : ''
    }
    body, .app-typography-root {
      font-family: ${activeFontFamily};
      ${typo.bodyFontSize ? `font-size: ${typo.bodyFontSize};` : ''}
      ${typo.lineHeight ? `line-height: ${typo.lineHeight};` : ''}
    }
    ${
      typo.paragraphAlign
        ? `.app-typography-root p.cms-paragraph { text-align: ${typo.paragraphAlign}; }`
        : ''
    }
    ${settings.customCss || ''}
  `;

  return (
    <div className="app-typography-root min-h-screen glass-canvas text-[#12211A] antialiased selection:bg-[#0F6B43] selection:text-white">
      <style>{dynamicStyleContent}</style>

      {/* Smooth Glass Login Welcome Overlay */}
      {isLoginTransitioning && (
        <div className="fixed inset-0 z-[100] bg-[#0B2318]/45 backdrop-blur-md flex items-center justify-center animate-in fade-in duration-200">
          <div className="glass-surface-strong rounded-3xl p-6 sm:p-8 max-w-sm w-full mx-4 text-center">
            <div className="w-14 h-14 rounded-2xl glass-icon-emerald mx-auto mb-3.5">
              <CheckCircle2 className="w-7 h-7" />
            </div>
            <h3 className="text-base font-bold text-[#12211A]">Otentikasi Berhasil</h3>
            <p className="text-xs text-[#465950] mt-1">
              Menyiapkan ruang kerja{' '}
              <span className="font-semibold text-[#0F6B43]">{currentUser?.fullName}</span>...
            </p>
            <div className="mt-4 w-full bg-white/60 border border-white/80 h-2 rounded-full overflow-hidden">
              <div className="bg-[#0F6B43] h-full w-full animate-pulse rounded-full" />
            </div>
          </div>
        </div>
      )}

      {isAuthChecking && (viewMode === 'dashboard' || isDashboardDeepLink) ? (
        <div className="min-h-screen flex items-center justify-center p-6">
          <div className="glass-surface-strong rounded-3xl px-8 py-6 text-center space-y-2">
            <div className="w-8 h-8 border-3 border-[#0F6B43]/30 border-t-[#0F6B43] rounded-full animate-spin mx-auto" />
            <p className="text-xs font-semibold text-[#12211A]">Memulihkan sesi akun...</p>
          </div>
        </div>
      ) : authCheckStatus === 'transient_error' && !currentUser && (viewMode === 'dashboard' || isDashboardDeepLink) ? (
        <div className="min-h-screen flex items-center justify-center p-6">
          <div className="glass-surface-strong rounded-3xl px-7 py-6 max-w-sm w-full text-center space-y-3">
            <h3 className="text-sm font-bold text-[#12211A]">
              Koneksi Verifikasi Sesi Terganggu
            </h3>
            <p className="text-xs text-[#465950] leading-relaxed">
              Server belum merespons pemeriksaan sesi sementara (jaringan atau 502). Sesi akun Anda tidak dihapus.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => void retryAuthCheck()}
                className="px-4 py-2 rounded-xl bg-[#0F6B43] hover:bg-[#0B5233] text-white text-xs font-bold cursor-pointer transition"
              >
                Coba Lagi
              </button>
              <button
                type="button"
                onClick={() => {
                  setViewMode('landing');
                  handleSmoothPageChange('home');
                }}
                className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer transition"
              >
                Ke Beranda
              </button>
            </div>
          </div>
        </div>
      ) : viewMode === 'dashboard' && currentUser ? (
        <ErrorBoundary
          scopeLabel="Dashboard"
          onRetrySync={() => void forceSyncFromServer()}
          onBackHome={() => {
            setViewMode('landing');
            handleSmoothPageChange('home');
          }}
        >
          <Suspense
            fallback={
              <div className="min-h-screen flex items-center justify-center p-6">
                <div className="glass-surface-strong rounded-3xl px-8 py-6 text-center space-y-2">
                  <div className="w-8 h-8 border-3 border-[#0F6B43]/30 border-t-[#0F6B43] rounded-full animate-spin mx-auto" />
                  <p className="text-xs font-semibold text-[#12211A]">Memuat dashboard...</p>
                </div>
              </div>
            }
          >
            <DashboardLayout
              onBackToLanding={() => {
                setViewMode('landing');
                handleSmoothPageChange('home');
              }}
            />
          </Suspense>
        </ErrorBoundary>
      ) : (
        <div className="flex flex-col min-h-screen">
          <ScrollProgressBar className="fixed top-0 left-0 right-0 z-[60]" />
          <Navbar
            onOpenLogin={() => {
              setIsLoginModalOpen(true);
            }}
            onGoToDashboard={() => {
              setViewMode('dashboard');
              if (typeof window !== 'undefined') {
                const savedTab = readSavedDashboardTab();
                const nextHash = savedTab && savedTab !== 'dashboard' ? `#dashboard/${savedTab}` : '#dashboard';
                if (window.location.hash !== nextHash) {
                  window.history.pushState({ viewMode: 'dashboard', tab: savedTab }, '', nextHash);
                }
              }
            }}
            activePublicPage={publicPage}
            onChangePublicPage={(page, href) => handleSmoothPageChange(page, href)}
          />
          <main
            className={`flex-1 transition-all duration-300 ease-out ${
              isPageTransitioning
                ? 'opacity-0 translate-y-2 scale-[0.995]'
                : 'opacity-100 translate-y-0 scale-100'
            }`}
          >
            {publicPage === 'profil-pac' ? (
              <Suspense
                fallback={
                  <div className="min-h-[55vh] flex items-center justify-center">
                    <div className="w-8 h-8 border-3 border-[#0F6B43]/25 border-t-[#0F6B43] rounded-full animate-spin" />
                  </div>
                }
              >
                <ProfilPacDedicatedPage
                  onBackHome={() => handleSmoothPageChange('home')}
                  onSwitchPage={(page) => handleSmoothPageChange(page)}
                />
              </Suspense>
            ) : publicPage === 'pelindung-pembina' ? (
              <Suspense
                fallback={
                  <div className="min-h-[55vh] flex items-center justify-center">
                    <div className="w-8 h-8 border-3 border-[#0F6B43]/25 border-t-[#0F6B43] rounded-full animate-spin" />
                  </div>
                }
              >
                <PelindungPembinaDedicatedPage
                  onBackHome={() => handleSmoothPageChange('home')}
                  onSwitchPage={(page) => handleSmoothPageChange(page)}
                />
              </Suspense>
            ) : publicPage === 'pengurus' ? (
              <Suspense
                fallback={
                  <div className="min-h-[55vh] flex items-center justify-center">
                    <div className="w-8 h-8 border-3 border-[#0F6B43]/25 border-t-[#0F6B43] rounded-full animate-spin" />
                  </div>
                }
              >
                <PengurusDedicatedPage
                  onBackHome={() => handleSmoothPageChange('home')}
                  initialDetailId={initialOfficerDetailId}
                  onClearDetailId={() => setInitialOfficerDetailId(null)}
                />
              </Suspense>
            ) : publicPage === 'berita' ? (
              <Suspense
                fallback={
                  <div className="min-h-[55vh] flex items-center justify-center">
                    <div className="w-8 h-8 border-3 border-[#0F6B43]/25 border-t-[#0F6B43] rounded-full animate-spin" />
                  </div>
                }
              >
                <BeritaDedicatedPage
                  onBackHome={() => handleSmoothPageChange('home')}
                  initialDetailId={initialNewsDetailId}
                  onClearDetailId={() => setInitialNewsDetailId(null)}
                />
              </Suspense>
            ) : publicPage === 'galeri' ? (
              <Suspense
                fallback={
                  <div className="min-h-[55vh] flex items-center justify-center">
                    <div className="w-8 h-8 border-3 border-[#0F6B43]/25 border-t-[#0F6B43] rounded-full animate-spin" />
                  </div>
                }
              >
                <GaleriDedicatedPage
                  onBackHome={() => handleSmoothPageChange('home')}
                />
              </Suspense>
            ) : (
              <>
                {(() => {
                  const vis = settings.landingLayout?.sectionVisibility || {};
                  const showProfilBlock =
                    vis.profil !== false ||
                    vis.ketuaEstafet !== false ||
                    vis.pelindungPembina !== false;

                  return (
                    <>
                      {vis.hero !== false && (
                        <HeroCarousel onOpenLogin={() => setIsLoginModalOpen(true)} />
                      )}
                      {vis.quickStats !== false && (
                        <QuickStats onSelectUnit={(unitId) => setInitialUnitDetailId(unitId)} />
                      )}
                      {vis.pengurus !== false && (
                        <Suspense fallback={<div className="min-h-[260px]" aria-hidden="true" />}>
                          <LeadershipSection
                            initialDetailId={initialOfficerDetailId}
                            onClearDetailId={() => setInitialOfficerDetailId(null)}
                            onViewAll={() => handleSmoothPageChange('pengurus')}
                          />
                        </Suspense>
                      )}
                      {showProfilBlock && (
                        <Suspense fallback={<div className="min-h-[260px]" aria-hidden="true" />}>
                          <AboutSection
                            onOpenDedicatedPage={(page) => handleSmoothPageChange(page)}
                          />
                        </Suspense>
                      )}
                      {normalizeSectionOrder(settings.sectionOrder).map((sectionKey) => {
                        switch (sectionKey) {
                          case 'pengurus':
                            // Already rendered in the primary showcase band right below QuickStats
                            return null;
                          case 'rantingPk':
                            if (vis.rantingPk === false) return null;
                            return (
                              <Suspense
                                key="rantingPk"
                                fallback={<div className="min-h-[260px]" aria-hidden="true" />}
                              >
                                <DirectorySection
                                  initialDetailId={initialUnitDetailId}
                                  onClearDetailId={() => setInitialUnitDetailId(null)}
                                />
                              </Suspense>
                            );
                          case 'kegiatan':
                            if (vis.kegiatan === false) return null;
                            return (
                              <Suspense
                                key="kegiatan"
                                fallback={<div className="min-h-[240px]" aria-hidden="true" />}
                              >
                                <NewsSection
                                  initialDetailId={initialNewsDetailId}
                                  onClearDetailId={() => setInitialNewsDetailId(null)}
                                  onViewAll={() => handleSmoothPageChange('berita')}
                                />
                              </Suspense>
                            );
                          case 'galeri':
                            if (vis.galeri === false) return null;
                            return (
                              <Suspense
                                key="galeri"
                                fallback={<div className="min-h-[220px]" aria-hidden="true" />}
                              >
                                <GallerySection
                                  onViewAll={() => handleSmoothPageChange('galeri')}
                                />
                              </Suspense>
                            );
                          default:
                            return null;
                        }
                      })}
                      {vis.kontak !== false && (
                        <Suspense fallback={null}>
                          <ContactSection />
                        </Suspense>
                      )}
                    </>
                  );
                })()}
              </>
            )}
          </main>
          <Suspense fallback={null}>
            <Footer onNavigatePublic={handleSmoothPageChange} />
          </Suspense>
        </div>
      )}

      {/* Global Modals & Toasts */}
      {isLoginModalOpen && (
        <Suspense fallback={null}>
          <LoginModal
            isOpen={isLoginModalOpen}
            onClose={() => setIsLoginModalOpen(false)}
            onSuccess={handleSmoothLoginSuccess}
          />
        </Suspense>
      )}
      <ToastContainer />
    </div>
  );
};

export default function App() {
  return (
    <AppProvider>
      <MainApp />
    </AppProvider>
  );
}
