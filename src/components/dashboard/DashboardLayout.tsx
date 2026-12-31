import React, { useState, useEffect, useRef, Suspense, lazy } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'motion/react';
import { useApp } from '../../context/AppContext';
import { ScrollProgressBar, useLenisContainerScroll } from '../common/MotionPrimitives';
import {
  canAccessTab,
  getUserRoleLabel,
  hasCustomAccessRestrictions,
  isAdminRole,
  isBranchRole,
  isSuperAdmin,
  isUserReadOnly,
  LOCAL_FALLBACK_IMAGES,
  handleImageError,
  resolveImageUrl,
} from '../../utils/rbac';
import { appendVersionQuery, resolveBrandingLogo } from '../../lib/syncClient';

const AdminOverview = lazy(() =>
  import('./AdminOverview').then((m) => ({ default: m.AdminOverview }))
);
const BranchOverview = lazy(() =>
  import('./BranchOverview').then((m) => ({ default: m.BranchOverview }))
);
const PacOfficersView = lazy(() =>
  import('./PacOfficersView').then((m) => ({ default: m.PacOfficersView }))
);
const BranchesDirectoryView = lazy(() =>
  import('./BranchesDirectoryView').then((m) => ({ default: m.BranchesDirectoryView }))
);
const MembersView = lazy(() =>
  import('./MembersView').then((m) => ({ default: m.MembersView }))
);
const SpDocumentsView = lazy(() =>
  import('./SpDocumentsView').then((m) => ({ default: m.SpDocumentsView }))
);
const ScoringConfigView = lazy(() =>
  import('./ScoringConfigView').then((m) => ({ default: m.ScoringConfigView }))
);
const ActivitiesView = lazy(() =>
  import('./ActivitiesView').then((m) => ({ default: m.ActivitiesView }))
);
const SupervisorsView = lazy(() =>
  import('./SupervisorsView').then((m) => ({ default: m.SupervisorsView }))
);
const UserManagementView = lazy(() =>
  import('./UserManagementView').then((m) => ({ default: m.UserManagementView }))
);
const WebsiteSettingsView = lazy(() =>
  import('./WebsiteSettingsView').then((m) => ({ default: m.WebsiteSettingsView }))
);
const DisplayOrderView = lazy(() =>
  import('./DisplayOrderView').then((m) => ({ default: m.DisplayOrderView }))
);
const ActivityLogsView = lazy(() =>
  import('./ActivityLogsView').then((m) => ({ default: m.ActivityLogsView }))
);
const AccountSettingsModal = lazy(() =>
  import('./AccountSettingsModal').then((m) => ({ default: m.AccountSettingsModal }))
);

const TAB_PREFETCHERS: Record<string, () => Promise<unknown>> = {
  dashboard: () => Promise.all([import('./AdminOverview'), import('./BranchOverview')]),
  'pac-officers': () => import('./PacOfficersView'),
  branches: () => import('./BranchesDirectoryView'),
  members: () => import('./MembersView'),
  supervisors: () => import('./SupervisorsView'),
  sp: () => import('./SpDocumentsView'),
  activities: () => import('./ActivitiesView'),
  'scoring-config': () => import('./ScoringConfigView'),
  'user-management': () => import('./UserManagementView'),
  settings: () => import('./WebsiteSettingsView'),
  'display-order': () => import('./DisplayOrderView'),
  logs: () => import('./ActivityLogsView'),
};
import {
  LayoutDashboard,
  Users,
  Building2,
  UserCheck,
  Award,
  FileText,
  Calendar,
  BarChart3,
  ShieldCheck,
  Bell,
  Settings,
  ArrowUpDown,
  Clock,
  LogOut,
  ChevronLeft,
  ChevronRight,
  Menu,
  X,
  CheckCircle2,
  Globe,
  Trash2,
  Send,
  Plus,
  KeyRound,
  ShieldAlert,
  RefreshCw,
  AlertTriangle,
  ArrowLeft,
} from 'lucide-react';
import { ErrorBoundary } from '../common/ErrorBoundary';

const DASHBOARD_TAB_KEY = 'pac_nu_dashboard_tab';
const VALID_DASHBOARD_TABS = new Set([
  'dashboard',
  'pac-officers',
  'branches',
  'pk-units',
  'members',
  'supervisors',
  'sp',
  'activities',
  'scoring-config',
  'user-management',
  'settings',
  'display-order',
  'logs',
]);

const readDashboardTabFromUrl = (): string | null => {
  if (typeof window === 'undefined') return null;
  const hash = window.location.hash || '';
  if (hash.startsWith('#dashboard/')) {
    const raw = hash.slice('#dashboard/'.length).split(/[?#]/)[0].trim();
    if (VALID_DASHBOARD_TABS.has(raw)) return raw;
  }
  const path = (window.location.pathname || '/').replace(/\/+$/, '');
  if (path.startsWith('/dashboard/')) {
    const raw = path.slice('/dashboard/'.length).split('/')[0].trim();
    if (VALID_DASHBOARD_TABS.has(raw)) return raw;
  }
  if (hash === '#dashboard' || path === '/dashboard') return 'dashboard';
  return null;
};

const readInitialDashboardTab = (): string => {
  if (typeof window === 'undefined') return 'dashboard';
  const fromUrl = readDashboardTabFromUrl();
  if (fromUrl && fromUrl !== 'dashboard') return fromUrl;
  try {
    const fromSession = window.sessionStorage.getItem(DASHBOARD_TAB_KEY) || '';
    if (fromSession && VALID_DASHBOARD_TABS.has(fromSession)) {
      return fromSession;
    }
    const fromLocal = window.localStorage.getItem(DASHBOARD_TAB_KEY) || '';
    if (fromLocal && VALID_DASHBOARD_TABS.has(fromLocal)) {
      return fromLocal;
    }
  } catch {
    // ignore storage errors
  }
  return fromUrl || 'dashboard';
};

interface DashboardLayoutProps {
  onBackToLanding: () => void;
}

export const DashboardLayout: React.FC<DashboardLayoutProps> = ({ onBackToLanding }) => {
  const {
    currentUser,
    impersonatedBy,
    users,
    quickLogin,
    logout,
    notifications,
    addNotification,
    markNotificationAsRead,
    markAllNotificationsAsRead,
    deleteNotification,
    clearAllNotifications,
    settings,
    syncStatus,
    stateVersion,
    forceSyncFromServer,
  } = useApp();

  const [currentTab, setCurrentTab] = useState<string>(readInitialDashboardTab);
  const [hoveredTabId, setHoveredTabId] = useState<string | null>(null);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [notificationDrawerOpen, setNotificationDrawerOpen] = useState(false);
  const [notifFilter, setNotifFilter] = useState<'ALL' | 'UNREAD' | 'IMPORTANT'>('ALL');
  const [showComposeNotif, setShowComposeNotif] = useState(false);
  const [newNotifTitle, setNewNotifTitle] = useState('');
  const [newNotifMessage, setNewNotifMessage] = useState('');
  const [newNotifType, setNewNotifType] = useState<'info' | 'warning' | 'success'>('info');
  const [userSwitcherOpen, setUserSwitcherOpen] = useState(false);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [isScrollContainerReady, setIsScrollContainerReady] = useState(false);
  const [isDesktopViewport, setIsDesktopViewport] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    return window.innerWidth >= 1024;
  });

  const mainScrollRef = useRef<HTMLElement | null>(null);
  const mainContentRef = useRef<HTMLDivElement | null>(null);
  const prefersReduced = useReducedMotion();
  const lenisRef = useLenisContainerScroll(mainScrollRef, mainContentRef, isDesktopViewport);

  const sidebarSpring = prefersReduced
    ? { duration: 0 }
    : { type: 'spring' as const, stiffness: 420, damping: 34, mass: 0.85 };

  useEffect(() => {
    setIsScrollContainerReady(true);
    if (typeof window === 'undefined') return;
    const mql = window.matchMedia('(min-width: 1024px)');
    const handleViewportChange = () => setIsDesktopViewport(mql.matches);
    handleViewportChange();
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', handleViewportChange);
      return () => mql.removeEventListener('change', handleViewportChange);
    }
    mql.addListener(handleViewportChange);
    return () => mql.removeListener(handleViewportChange);
  }, []);

  const isAdmin = isAdminRole(currentUser);
  const isBranchUser = isBranchRole(currentUser);
  const canSwitchAccount = isSuperAdmin(currentUser) || !!impersonatedBy;

  // Keep sessionStorage, localStorage & URL hash synced with currentTab so page reload retains exact tab
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      window.sessionStorage.setItem(DASHBOARD_TAB_KEY, currentTab);
      window.localStorage.setItem(DASHBOARD_TAB_KEY, currentTab);
    } catch {
      // ignore storage errors
    }
    const targetHash = currentTab === 'dashboard' ? '#dashboard' : `#dashboard/${currentTab}`;
    if (
      window.location.hash !== targetHash &&
      (window.location.hash === '' || window.location.hash.startsWith('#dashboard'))
    ) {
      window.history.replaceState({ viewMode: 'dashboard', tab: currentTab }, '', targetHash);
    }
  }, [currentTab]);

  // Listen to browser Back / Forward (mobile gesture / hardware back button) inside dashboard
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleHistorySync = () => {
      const urlTab = readDashboardTabFromUrl();
      if (!urlTab) return;
      if (currentUser && !canAccessTab(currentUser, urlTab)) {
        setCurrentTab('dashboard');
        return;
      }
      setCurrentTab(urlTab);
      setMobileSidebarOpen(false);
    };
    window.addEventListener('popstate', handleHistorySync);
    window.addEventListener('hashchange', handleHistorySync);
    return () => {
      window.removeEventListener('popstate', handleHistorySync);
      window.removeEventListener('hashchange', handleHistorySync);
    };
  }, [currentUser]);

  // Enforce strict RBAC redirect if non-admin attempts to open restricted tab
  useEffect(() => {
    if (currentUser && !canAccessTab(currentUser, currentTab)) {
      setCurrentTab('dashboard');
    }
    if (!canSwitchAccount && userSwitcherOpen) {
      setUserSwitcherOpen(false);
    }
  }, [currentUser, currentTab, canSwitchAccount, userSwitcherOpen]);

  const unreadNotifs = notifications.filter((n) => !n.isRead);

  const filteredNotifications = notifications.filter((n) => {
    if (notifFilter === 'UNREAD') return !n.isRead;
    if (notifFilter === 'IMPORTANT') {
      return n.type === 'warning' || n.type === 'URGENT' || n.type === 'error' || n.actionLink === 'sp';
    }
    return true;
  });

  const handleSendNotification = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNotifTitle.trim() || !newNotifMessage.trim()) return;
    addNotification({
      title: newNotifTitle.trim(),
      message: newNotifMessage.trim(),
      type: newNotifType,
      targetRole: 'all',
      actionLink: 'sp',
    });
    setNewNotifTitle('');
    setNewNotifMessage('');
    setShowComposeNotif(false);
  };

  const menuLabels = settings.dashboardMenuLabels || {};

  const navMenuItems = [
    {
      id: 'dashboard',
      label: menuLabels.overview || 'Dashboard Utama',
      icon: <LayoutDashboard className="w-4 h-4" />,
    },
    {
      id: 'pac-officers',
      label: isBranchUser
        ? 'Pengurus Unit'
        : menuLabels.pacOfficers || 'Pengurus PAC',
      icon: <UserCheck className="w-4 h-4" />,
    },
    {
      id: 'branches',
      label: isBranchUser ? 'Profil Organisasi' : menuLabels.branches || 'Ranting & PK',
      icon: <Building2 className="w-4 h-4" />,
    },
    {
      id: 'members',
      label: menuLabels.members || 'Database Anggota',
      icon: <Users className="w-4 h-4" />,
    },
    {
      id: 'supervisors',
      label: menuLabels.supervisors || 'Pelindung, Pembina & Estafet',
      icon: <Award className="w-4 h-4" />,
    },
    {
      id: 'sp',
      label: menuLabels.spDocuments || 'Dokumen & Upload SP',
      icon: <FileText className="w-4 h-4" />,
    },
    {
      id: 'activities',
      label: menuLabels.activities || 'Berita & Kegiatan',
      icon: <Calendar className="w-4 h-4" />,
    },
    {
      id: 'scoring-config',
      label: menuLabels.scoring || 'Statistik & Penilaian',
      icon: <BarChart3 className="w-4 h-4" />,
    },
    {
      id: 'user-management',
      label: menuLabels.users || 'Manajemen User',
      icon: <ShieldCheck className="w-4 h-4" />,
    },
    {
      id: 'settings',
      label: menuLabels.websiteSettings || 'Pengaturan Website',
      icon: <Settings className="w-4 h-4" />,
    },
    {
      id: 'display-order',
      label: menuLabels.displayOrder || 'Urutan & Nama Tampil',
      icon: <ArrowUpDown className="w-4 h-4" />,
    },
    {
      id: 'logs',
      label: menuLabels.logs || 'Log Aktivitas',
      icon: <Clock className="w-4 h-4" />,
    },
  ].filter((item) => {
    if (isBranchUser && item.id === 'branches') return false;
    return canAccessTab(currentUser, item.id);
  });

  const handleSelectTab = (tabId: string) => {
    const safeNextTab = canAccessTab(currentUser, tabId) ? tabId : 'dashboard';
    setCurrentTab(safeNextTab);
    setMobileSidebarOpen(false);
    if (typeof window !== 'undefined') {
      try {
        window.sessionStorage.setItem(DASHBOARD_TAB_KEY, safeNextTab);
        window.localStorage.setItem(DASHBOARD_TAB_KEY, safeNextTab);
      } catch {
        // ignore storage errors
      }
      const nextHash = safeNextTab === 'dashboard' ? '#dashboard' : `#dashboard/${safeNextTab}`;
      if (window.location.hash !== nextHash) {
        window.history.pushState({ viewMode: 'dashboard', tab: safeNextTab }, '', nextHash);
      }
    }
    if (lenisRef.current && isDesktopViewport) {
      lenisRef.current.scrollTo(0, { immediate: Boolean(prefersReduced) });
    } else if (isDesktopViewport && mainScrollRef.current) {
      mainScrollRef.current.scrollTo({
        top: 0,
        behavior: prefersReduced ? 'auto' : 'smooth',
      });
    } else if (typeof window !== 'undefined') {
      window.scrollTo({
        top: 0,
        behavior: prefersReduced ? 'auto' : 'smooth',
      });
    }
  };

  const handleMobileBack = () => {
    if (currentTab !== 'dashboard') {
      if (typeof window !== 'undefined' && window.history.length > 1) {
        const beforeHash = window.location.hash;
        window.history.back();
        window.setTimeout(() => {
          if (window.location.hash === beforeHash) {
            handleSelectTab('dashboard');
          }
        }, 120);
      } else {
        handleSelectTab('dashboard');
      }
    }
  };

  const renderActiveView = () => {
    const safeTab = canAccessTab(currentUser, currentTab) ? currentTab : 'dashboard';
    switch (safeTab) {
      case 'dashboard':
        return isBranchUser ? (
          <BranchOverview onNavigateTab={handleSelectTab} />
        ) : (
          <AdminOverview onNavigateTab={handleSelectTab} />
        );
      case 'pac-officers':
        return <PacOfficersView />;
      case 'branches':
      case 'pk-units':
        return <BranchesDirectoryView />;
      case 'members':
        return <MembersView />;
      case 'sp':
        return <SpDocumentsView />;
      case 'activities':
        return <ActivitiesView />;
      case 'supervisors':
        return isAdmin ? (
          <SupervisorsView onNavigateTab={handleSelectTab} />
        ) : (
          <BranchOverview onNavigateTab={handleSelectTab} />
        );
      case 'scoring-config':
        return <ScoringConfigView onNavigateTab={handleSelectTab} />;
      case 'user-management':
        return isAdmin ? <UserManagementView /> : <BranchOverview onNavigateTab={handleSelectTab} />;
      case 'settings':
        return isAdmin ? <WebsiteSettingsView /> : <BranchOverview onNavigateTab={handleSelectTab} />;
      case 'display-order':
        return isAdmin ? <DisplayOrderView /> : <BranchOverview onNavigateTab={handleSelectTab} />;
      case 'logs':
        return isAdmin ? <ActivityLogsView /> : <BranchOverview onNavigateTab={handleSelectTab} />;
      default:
        return isBranchUser ? (
          <BranchOverview onNavigateTab={handleSelectTab} />
        ) : (
          <AdminOverview onNavigateTab={handleSelectTab} />
        );
    }
  };

  const activeMenuLabel =
    isBranchUser && (currentTab === 'branches' || currentTab === 'pk-units')
      ? 'Data & Sosmed Pangkalan'
      : navMenuItems.find((i) => i.id === currentTab)?.label || 'Dashboard Utama';

  return (
    <div className="min-h-dvh lg:h-dvh lg:min-h-0 lg:overflow-hidden glass-canvas flex antialiased text-[#12211A]">
      {/* Rounded Liquid-Glass Calm Emerald Desktop Sidebar with animated sliding indicators */}
      <motion.aside
        initial={false}
        animate={{ width: sidebarCollapsed ? 84 : 258 }}
        transition={
          prefersReduced
            ? { duration: 0 }
            : { type: 'spring', stiffness: 360, damping: 32, mass: 0.85 }
        }
        className="hidden lg:flex flex-col text-white shrink-0 sticky top-0 h-dvh z-20 rounded-r-3xl border-r border-white/25 shadow-[0_18px_40px_-18px_rgba(9,56,35,0.45)] overflow-hidden"
        style={{
          background:
            'linear-gradient(165deg, rgba(15, 107, 67, 0.96) 0%, rgba(18, 126, 79, 0.94) 55%, rgba(11, 79, 50, 0.98) 100%)',
        }}
      >
        {/* Brand mark & circular user avatar top */}
        <div
          className={`px-4 pt-6 pb-5 border-b border-white/15 ${
            sidebarCollapsed ? 'flex flex-col items-center px-2' : 'flex flex-col items-center text-center'
          }`}
        >
          {!sidebarCollapsed && (
            <div className="text-[11px] font-bold tracking-wider uppercase text-emerald-100/85 mb-3.5 truncate max-w-full">
              {settings.navbarBrandTitle || 'PELAJAR NU DUKUN'}
            </div>
          )}
          <div className="w-16 h-16 rounded-full bg-white/20 backdrop-blur-md border-2 border-white/75 shadow-md flex items-center justify-center font-extrabold text-xl text-white shrink-0 transition-transform duration-300 hover:scale-105">
            <span>{currentUser?.fullName.charAt(0) || 'U'}</span>
          </div>
          {!sidebarCollapsed && (
            <div className="mt-3 min-w-0 w-full">
              <div className="text-sm font-bold text-white truncate">
                {currentUser?.fullName}
              </div>
              <div className="text-[11px] text-emerald-100/80 truncate mt-0.5">
                {getUserRoleLabel(currentUser?.role)}
              </div>
            </div>
          )}
        </div>

        {/* Navigation Links with spring-sliding active pill & hover rail */}
        <nav
          data-lenis-prevent
          onMouseLeave={() => setHoveredTabId(null)}
          className={`flex-1 py-4 ${sidebarCollapsed ? 'px-2.5' : 'pl-3.5 pr-0'} space-y-1 overflow-y-auto no-scrollbar relative`}
        >
          {navMenuItems.map((item) => {
            const isActive = currentTab === item.id;
            const isHovered = hoveredTabId === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => {
                  setHoveredTabId(item.id);
                  TAB_PREFETCHERS[item.id]?.().catch(() => {});
                }}
                onFocus={() => {
                  TAB_PREFETCHERS[item.id]?.().catch(() => {});
                }}
                onClick={() => handleSelectTab(item.id)}
                className={`group relative w-full flex items-center gap-3 text-[13px] transition-colors duration-150 cursor-pointer ${
                  isActive
                    ? sidebarCollapsed
                      ? 'justify-center p-2 rounded-2xl text-[#0F6B43] font-bold'
                      : 'pl-3 pr-5 py-2.5 rounded-l-full text-[#0F6B43] font-bold'
                    : sidebarCollapsed
                    ? 'justify-center p-2 rounded-2xl text-emerald-50/90 hover:text-white font-medium'
                    : 'px-3 py-2.5 mr-3 rounded-l-full text-emerald-50/90 hover:text-white font-medium'
                }`}
                title={item.label}
              >
                {isActive && (
                  <motion.span
                    layoutId={
                      sidebarCollapsed
                        ? 'dashboard-sidebar-pill-collapsed'
                        : 'dashboard-sidebar-pill'
                    }
                    transition={sidebarSpring}
                    aria-hidden="true"
                    className={
                      sidebarCollapsed
                        ? 'absolute inset-0 rounded-2xl bg-white/95 shadow-md'
                        : 'sidebar-tab-active absolute inset-0 rounded-l-full -mr-px'
                    }
                  />
                )}
                {!isActive && isHovered && (
                  <motion.span
                    layoutId="dashboard-sidebar-hover"
                    transition={sidebarSpring}
                    aria-hidden="true"
                    className={
                      sidebarCollapsed
                        ? 'absolute inset-0 rounded-2xl bg-white/15 border border-white/20'
                        : 'absolute inset-0 rounded-l-full bg-white/14 border border-r-0 border-white/20'
                    }
                  />
                )}

                <span
                  className={`relative z-10 ${
                    isActive
                      ? 'glass-icon-emerald scale-105'
                      : 'bg-white/12 text-emerald-50 group-hover:scale-105 group-hover:bg-white/20'
                  } w-8 h-8 rounded-lg flex items-center justify-center shrink-0 transition-all duration-200`}
                >
                  {item.icon}
                </span>
                {!sidebarCollapsed && (
                  <span className="relative z-10 truncate transition-transform duration-200 group-hover:translate-x-0.5">
                    {item.label}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Bottom Actions inside sidebar */}
        <div className="p-3 border-t border-white/15 space-y-1.5">
          {isAdmin && (
            <button
              type="button"
              onClick={() => setAccountModalOpen(true)}
              className="w-full flex items-center justify-center gap-2 py-2 rounded-xl text-xs text-emerald-100/90 hover:text-white hover:bg-white/12 transition-colors cursor-pointer"
              title="Pengaturan Akun"
            >
              <span className="glass-icon-dark w-7 h-7 rounded-lg">
                <KeyRound className="w-3.5 h-3.5" />
              </span>
              {!sidebarCollapsed && <span className="text-[11px] font-medium whitespace-nowrap">Pengaturan Akun</span>}
            </button>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
            className="w-full flex items-center justify-center gap-2 py-2 rounded-xl text-xs text-emerald-100/85 hover:text-white hover:bg-white/12 transition-colors cursor-pointer"
            aria-label="Perkecil sidebar"
          >
            <span className="glass-icon-dark w-7 h-7 rounded-lg">
              {sidebarCollapsed ? (
                <ChevronRight className="w-3.5 h-3.5" />
              ) : (
                <ChevronLeft className="w-3.5 h-3.5" />
              )}
            </span>
            {!sidebarCollapsed && <span className="text-[11px] font-medium whitespace-nowrap">Perkecil Menu</span>}
          </button>
          <button
            type="button"
            onClick={() => {
              logout();
              onBackToLanding();
            }}
            className="w-full flex items-center justify-center gap-2 py-2 rounded-xl text-xs text-red-100 hover:text-white hover:bg-red-500/25 transition-colors cursor-pointer"
            title="Keluar Akun"
          >
            <span className="glass-icon-dark w-7 h-7 rounded-lg">
              <LogOut className="w-3.5 h-3.5" />
            </span>
            {!sidebarCollapsed && <span className="text-[11px] font-medium whitespace-nowrap">Keluar</span>}
          </button>
        </div>
      </motion.aside>

      {/* Main Full-Width Content Area */}
      <div className="flex-1 flex flex-col min-w-0 min-h-dvh lg:min-h-0">
        {/* Full-width Frosted Glass Header (fixed on mobile to prevent iOS Safari clipping, sticky on desktop) */}
        <header className="fixed top-0 inset-x-0 lg:sticky lg:top-0 z-40 glass-surface-strong rounded-none border-x-0 border-t-0 border-b border-white/75 px-3 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 shrink-0 w-full">
          {isScrollContainerReady && (
            <ScrollProgressBar
              containerRef={mainScrollRef}
              className="absolute bottom-0 left-0 right-0 z-20"
            />
          )}
          <div className="flex items-center gap-2 sm:gap-2.5 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              className="lg:hidden glass-icon w-8 h-8 sm:w-9 sm:h-9 rounded-xl cursor-pointer shrink-0"
              aria-label="Buka menu"
            >
              <Menu className="w-4 h-4" />
            </button>

            {currentTab !== 'dashboard' && (
              <button
                type="button"
                onClick={handleMobileBack}
                className="lg:hidden glass-icon w-8 h-8 sm:w-9 sm:h-9 rounded-xl text-[#0F6B43] cursor-pointer shrink-0"
                aria-label="Kembali"
                title="Kembali"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}

            <div className={`${currentTab !== 'dashboard' ? 'hidden sm:block' : ''} lg:hidden shrink-0`}>
              {(() => {
                const headerLogo = resolveBrandingLogo(settings);
                return headerLogo ? (
                  <div className="glass-icon w-8 h-8 sm:w-9 sm:h-9 rounded-xl p-1">
                    <img
                      key={`${headerLogo}-${stateVersion}`}
                      data-brand-logo="true"
                      src={appendVersionQuery(
                        resolveImageUrl(headerLogo, LOCAL_FALLBACK_IMAGES.logo),
                        stateVersion
                      )}
                      alt={settings.siteName || 'Logo'}
                      onError={(e) => handleImageError(e, LOCAL_FALLBACK_IMAGES.logo)}
                      className="w-full h-full object-contain relative z-10"
                    />
                  </div>
                ) : (
                  <div className="glass-icon-emerald w-8 h-8 sm:w-9 sm:h-9 rounded-xl font-bold text-xs">
                    <span>NU</span>
                  </div>
                );
              })()}
            </div>

            <div className="min-w-0 flex-1">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-[#0F6B43] hidden sm:block truncate">
                {settings.navbarBrandTitle || settings.siteTitle || 'PELAJAR NU DUKUN'}
              </div>
              <h1 className="text-[13.5px] sm:text-base font-bold text-[#12211A] truncate leading-tight">
                {activeMenuLabel}
              </h1>
            </div>
          </div>

          {/* Top Right Controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Sync Status & Manual Refresh */}
            <button
              type="button"
              onClick={() => void forceSyncFromServer()}
              disabled={syncStatus === 'syncing'}
              title={`Versi data: v${stateVersion}. Klik untuk menyinkronkan ulang dari server.`}
              className={`w-8 h-8 sm:w-auto sm:px-2.5 sm:py-1.5 rounded-xl border text-[11px] font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer disabled:opacity-70 shrink-0 ${
                syncStatus === 'synced'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800 hover:bg-emerald-100'
                  : syncStatus === 'syncing'
                  ? 'bg-sky-50 border-sky-200 text-sky-800'
                  : syncStatus === 'conflict' || syncStatus === 'stale'
                  ? 'bg-amber-50 border-amber-300 text-amber-900 hover:bg-amber-100'
                  : 'bg-red-50 border-red-200 text-red-800 hover:bg-red-100'
              }`}
            >
              {syncStatus === 'conflict' || syncStatus === 'error' ? (
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <RefreshCw
                  className={`w-3.5 h-3.5 shrink-0 ${syncStatus === 'syncing' ? 'animate-spin' : ''}`}
                />
              )}
              <span className="hidden md:inline whitespace-nowrap">
                {syncStatus === 'synced'
                  ? 'Tersinkron'
                  : syncStatus === 'syncing'
                  ? 'Menyimpan...'
                  : syncStatus === 'conflict'
                  ? 'Konflik · Refresh'
                  : syncStatus === 'stale'
                  ? 'Perlu Refresh'
                  : 'Gagal · Ulangi'}
              </span>
            </button>

            {/* Account badge: hidden on very narrow mobile to keep header clean; accessible on sm+ */}
            <div className="relative hidden sm:block">
              {canSwitchAccount ? (
                <>
                  <button
                    type="button"
                    onClick={() => setUserSwitcherOpen(!userSwitcherOpen)}
                    className="px-2 sm:px-2.5 py-1 sm:py-1.5 rounded-lg sm:rounded-xl glass-btn-secondary text-[#12211A] text-[11px] sm:text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                    title="Ganti akun (khusus super_admin)"
                  >
                    <strong className="truncate max-w-[75px] sm:max-w-[120px]">
                      {currentUser?.fullName.split(' ')[0]}
                    </strong>
                    <span className="hidden sm:inline text-[10px] px-1.5 py-0.5 rounded-md bg-[#0F6B43]/12 text-[#0F6B43] uppercase font-mono">
                      {getUserRoleLabel(currentUser?.role)}
                    </span>
                  </button>

                  {userSwitcherOpen && (
                    <div className="absolute right-0 mt-2 w-72 glass-surface-strong rounded-2xl p-3 z-50">
                      <div className="flex items-center justify-between pb-2 mb-2 border-b border-white/60">
                        <span className="text-xs font-bold text-[#12211A]">
                          Ganti Perspektif Pengguna (Super Admin):
                        </span>
                        <button
                          type="button"
                          onClick={() => setUserSwitcherOpen(false)}
                          className="glass-icon w-6 h-6 rounded-lg cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div data-lenis-prevent className="space-y-1 max-h-60 overflow-y-auto">
                        {users.map((u) => (
                          <button
                            key={u.id}
                            type="button"
                            onClick={async () => {
                              await quickLogin(u.id);
                              setUserSwitcherOpen(false);
                            }}
                            className={`w-full text-left p-2 rounded-xl text-xs transition-colors flex items-center justify-between cursor-pointer ${
                              currentUser?.id === u.id
                                ? 'glass-tint font-bold text-[#0F6B43]'
                                : 'hover:bg-white/60 text-[#12211A]'
                            }`}
                          >
                            <div className="truncate mr-2">
                              <div className="truncate">{u.fullName}</div>
                              <div className="text-[10px] text-[#465950]">
                                {getUserRoleLabel(u.role)}
                              </div>
                            </div>
                            {currentUser?.id === u.id && (
                              <CheckCircle2 className="w-4 h-4 text-[#0F6B43] shrink-0" />
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              ) : (
                <div className="px-2.5 py-1.5 rounded-xl glass-tint text-[#12211A] text-xs font-semibold flex items-center gap-1.5 select-none">
                  <strong className="truncate max-w-[85px] sm:max-w-[120px]">
                    {currentUser?.fullName.split(' ')[0]}
                  </strong>
                  <span className="hidden sm:inline text-[10px] px-1.5 py-0.5 rounded-md bg-white/60 text-[#0F6B43] uppercase font-mono">
                    {getUserRoleLabel(currentUser?.role)}
                  </span>
                </div>
              )}
            </div>

            {/* Notification Bell & Drawer */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setNotificationDrawerOpen(!notificationDrawerOpen)}
                className="glass-icon w-8 h-8 sm:w-9 sm:h-9 rounded-xl hover:scale-105 transition-transform relative cursor-pointer overflow-visible shrink-0"
                aria-label="Pusat notifikasi"
              >
                <Bell className="w-4 h-4" />
                {unreadNotifs.length > 0 && (
                  <span className="absolute -top-1 -right-1 w-4 h-4 bg-red-600 text-white rounded-full text-[9px] font-bold flex items-center justify-center z-10 shadow-sm">
                    {unreadNotifs.length}
                  </span>
                )}
              </button>

              {notificationDrawerOpen && (
                <div className="fixed sm:absolute inset-x-3 sm:inset-x-auto sm:right-0 top-16 sm:top-full sm:mt-2 sm:w-96 glass-surface-strong rounded-2xl p-4 z-50">
                  <div className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-white/60">
                    <div className="flex items-center gap-2.5">
                      <div className="glass-icon w-8 h-8 rounded-xl">
                        <Bell className="w-3.5 h-3.5" />
                      </div>
                      <div>
                        <span className="text-xs font-bold text-[#12211A] block">
                          Notifikasi
                        </span>
                        <span className="text-[10px] text-[#465950]">
                          {unreadNotifs.length} belum dibaca
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {isAdmin && (
                        <button
                          type="button"
                          onClick={() => setShowComposeNotif(!showComposeNotif)}
                          className="px-2.5 py-1 rounded-lg glass-btn-secondary text-[#0F6B43] text-[10px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>Siarkan</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setNotificationDrawerOpen(false)}
                        className="glass-icon w-7 h-7 rounded-lg cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {showComposeNotif && isAdmin && (
                    <form
                      onSubmit={handleSendNotification}
                      className="mb-3 p-3 rounded-xl glass-tint space-y-2"
                    >
                      <input
                        type="text"
                        required
                        value={newNotifTitle}
                        onChange={(e) => setNewNotifTitle(e.target.value)}
                        placeholder="Judul pemberitahuan..."
                        className="w-full px-2.5 py-1.5 rounded-lg glass-input text-xs text-[#12211A]"
                      />
                      <textarea
                        rows={2}
                        required
                        value={newNotifMessage}
                        onChange={(e) => setNewNotifMessage(e.target.value)}
                        placeholder="Isi pesan..."
                        className="w-full px-2.5 py-1.5 rounded-lg glass-input text-xs text-[#12211A] resize-none"
                      />
                      <div className="flex items-center justify-between gap-2">
                        <select
                          value={newNotifType}
                          onChange={(e) => setNewNotifType(e.target.value as 'info' | 'warning' | 'success')}
                          className="px-2 py-1 rounded-lg glass-input text-[11px] text-[#12211A]"
                        >
                          <option value="info">Info Umum</option>
                          <option value="warning">Penting / SP</option>
                          <option value="success">Selesai</option>
                        </select>
                        <button
                          type="submit"
                          className="px-3 py-1 rounded-lg glass-btn-primary text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <Send className="w-3 h-3" />
                          <span>Kirim</span>
                        </button>
                      </div>
                    </form>
                  )}

                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <div className="flex items-center gap-1 glass-tint p-0.5 rounded-xl">
                      <button
                        type="button"
                        onClick={() => setNotifFilter('ALL')}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                          notifFilter === 'ALL' ? 'bg-white/85 text-[#12211A] shadow-sm' : 'text-[#465950]'
                        }`}
                      >
                        Semua
                      </button>
                      <button
                        type="button"
                        onClick={() => setNotifFilter('UNREAD')}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                          notifFilter === 'UNREAD' ? 'bg-white/85 text-[#0F6B43] shadow-sm' : 'text-[#465950]'
                        }`}
                      >
                        Baru ({unreadNotifs.length})
                      </button>
                      <button
                        type="button"
                        onClick={() => setNotifFilter('IMPORTANT')}
                        className={`px-2 py-1 rounded-lg text-[10px] font-bold cursor-pointer ${
                          notifFilter === 'IMPORTANT' ? 'bg-white/85 text-amber-700 shadow-sm' : 'text-[#465950]'
                        }`}
                      >
                        SP
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      {unreadNotifs.length > 0 && (
                        <button
                          type="button"
                          onClick={markAllNotificationsAsRead}
                          className="text-[10px] font-semibold text-[#0F6B43] hover:underline cursor-pointer"
                        >
                          Baca semua
                        </button>
                      )}
                      {notifications.length > 0 && (
                        <button
                          type="button"
                          onClick={clearAllNotifications}
                          className="text-[10px] font-semibold text-red-600 hover:underline cursor-pointer"
                        >
                          Hapus
                        </button>
                      )}
                    </div>
                  </div>

                  <div data-lenis-prevent className="space-y-2 max-h-72 overflow-y-auto pr-1">
                    {filteredNotifications.map((notif) => (
                      <div
                        key={notif.id}
                        className={`p-2.5 rounded-xl text-xs relative group ${
                          notif.isRead
                            ? 'glass-card text-[#465950]'
                            : 'glass-tint text-[#12211A] border border-emerald-300/60'
                        }`}
                      >
                        <div
                          onClick={() => {
                            markNotificationAsRead(notif.id);
                            if (notif.actionLink) {
                              handleSelectTab(notif.actionLink);
                              setNotificationDrawerOpen(false);
                            }
                          }}
                          className="cursor-pointer pr-5"
                        >
                          <div className="flex items-center justify-between gap-2 mb-0.5">
                            <strong className="leading-snug text-xs truncate">{notif.title}</strong>
                            <span className="text-[9px] text-[#465950] font-mono shrink-0">
                              {(notif.timestamp || notif.createdAt || '').slice(11, 16) || 'Baru'}
                            </span>
                          </div>
                          <p className="text-[11px] leading-relaxed text-[#465950] line-clamp-2">
                            {notif.message}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            deleteNotification(notif.id);
                          }}
                          className="absolute top-2.5 right-2 p-1 rounded text-[#465950] hover:text-red-600 cursor-pointer"
                          title="Hapus notifikasi"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                    {filteredNotifications.length === 0 && (
                      <div className="text-center py-6 text-[#465950] text-xs">
                        Tidak ada notifikasi
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {isAdmin && (
              <button
                type="button"
                onClick={() => setAccountModalOpen(true)}
                className="hidden sm:flex glass-icon w-9 h-9 rounded-xl hover:scale-105 transition-transform cursor-pointer shrink-0"
                title="Pengaturan Akun (Username & Sandi)"
                aria-label="Pengaturan Akun"
              >
                <KeyRound className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={onBackToLanding}
              className="hidden sm:flex px-3 py-1.5 rounded-xl glass-btn-secondary text-[#0F6B43] text-xs font-semibold items-center gap-1.5 cursor-pointer shrink-0"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>{menuLabels.menuUtamaBtn || 'Beranda'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                logout();
                onBackToLanding();
              }}
              className="lg:hidden glass-icon w-8 h-8 sm:w-9 sm:h-9 rounded-xl text-red-600 cursor-pointer"
              title="Keluar Akun"
            >
              <LogOut className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </button>
          </div>
        </header>

        {/* Scrollable Workspace Body */}
        <main
          ref={mainScrollRef}
          className="flex-1 pt-[68px] sm:pt-[76px] px-2.5 pb-8 sm:px-5 sm:pb-8 lg:pt-6 lg:px-6 lg:pb-6 lg:overflow-y-auto lg:overscroll-contain"
        >
          <div ref={mainContentRef} className="max-w-7xl mx-auto">
            {hasCustomAccessRestrictions(currentUser) && (
              <div className="mb-4 p-3.5 rounded-2xl glass-tint border border-amber-300/70 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#12211A]">
                <div className="flex items-start sm:items-center gap-2.5">
                  <span className="glass-icon w-8 h-8 rounded-xl text-amber-700 shrink-0">
                    <ShieldAlert className="w-4 h-4" />
                  </span>
                  <div>
                    <div className="font-bold text-[#12211A]">
                      {isUserReadOnly(currentUser)
                        ? 'Mode Baca Saja Aktif (Dibatasi oleh Super Admin)'
                        : 'Pembatasan Akses Akun Aktif'}
                    </div>
                    <p className="text-[11px] text-[#465950] mt-0.5">
                      {currentUser?.accessNotes
                        ? currentUser.accessNotes
                        : isUserReadOnly(currentUser)
                        ? 'Anda dapat memantau dan melihat data sesuai izin, namun penambahan, edit, dan hapus data dinonaktifkan.'
                        : 'Sebagian menu atau aksi CRUD dibatasi sesuai kebijakan Super Admin.'}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5 shrink-0">
                  {currentUser?.permissions?.readOnly && (
                    <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200 font-bold text-[10px]">
                      READ-ONLY
                    </span>
                  )}
                  {!currentUser?.permissions?.readOnly && currentUser?.permissions?.canCreate === false && (
                    <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200 font-semibold text-[10px]">
                      Tanpa Tambah
                    </span>
                  )}
                  {!currentUser?.permissions?.readOnly && currentUser?.permissions?.canEdit === false && (
                    <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-200 font-semibold text-[10px]">
                      Tanpa Edit
                    </span>
                  )}
                  {!currentUser?.permissions?.readOnly && currentUser?.permissions?.canDelete === false && (
                    <span className="px-2 py-0.5 rounded-md bg-red-100 text-red-700 border border-red-200 font-semibold text-[10px]">
                      Tanpa Hapus
                    </span>
                  )}
                </div>
              </div>
            )}
            <ErrorBoundary
              key={currentTab}
              scopeLabel={activeMenuLabel}
              onRetrySync={() => void forceSyncFromServer()}
              onBackHome={onBackToLanding}
            >
              <Suspense
                fallback={
                  <div className="glass-surface rounded-3xl p-10 flex items-center justify-center">
                    <div className="w-7 h-7 border-3 border-[#0F6B43]/25 border-t-[#0F6B43] rounded-full animate-spin" />
                  </div>
                }
              >
                {prefersReduced ? (
                  renderActiveView()
                ) : (
                  <motion.div
                    key={currentTab}
                    initial={{ opacity: 0.85, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
                  >
                    {renderActiveView()}
                  </motion.div>
                )}
              </Suspense>
            </ErrorBoundary>
          </div>
        </main>
      </div>

      {/* Mobile Glass Sidebar Drawer */}
      <AnimatePresence>
        {mobileSidebarOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: prefersReduced ? 0 : 0.2 }}
              className="fixed inset-0 bg-[#0B2318]/45 backdrop-blur-md"
              onClick={() => setMobileSidebarOpen(false)}
            />
            <motion.div
              initial={{ x: prefersReduced ? 0 : '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: prefersReduced ? 0 : '-100%' }}
              transition={{ duration: prefersReduced ? 0 : 0.28, ease: [0.22, 1, 0.36, 1] }}
              className="relative w-64 sm:w-72 max-w-[80%] glass-dark text-white h-full shadow-2xl flex flex-col z-10 border-r border-white/25"
            >
              <div className="p-3 sm:p-4 border-b border-white/15 flex items-center justify-between">
                <div className="flex items-center gap-2 sm:gap-2.5 min-w-0">
                  <div className="glass-icon-dark w-8 h-8 sm:w-9 sm:h-9 rounded-xl font-bold text-xs sm:text-sm shrink-0">
                    <span>{currentUser?.fullName.charAt(0) || 'U'}</span>
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-xs text-white truncate">
                      {currentUser?.fullName}
                    </div>
                    <div className="text-[10px] text-emerald-100/80 truncate">
                      {getUserRoleLabel(currentUser?.role)}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setMobileSidebarOpen(false)}
                  className="glass-icon-dark w-7 h-7 sm:w-8 sm:h-8 rounded-xl cursor-pointer"
                >
                  <X className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                </button>
              </div>

              <nav data-lenis-prevent className="flex-1 py-2 px-2.5 sm:py-3 sm:px-3 space-y-0.5 sm:space-y-1 overflow-y-auto">
                {navMenuItems.map((item) => {
                  const isActive = currentTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleSelectTab(item.id)}
                      className={`relative w-full flex items-center gap-2.5 sm:gap-3 px-2.5 py-1.5 sm:px-3 sm:py-2 text-[11.5px] sm:text-xs rounded-full transition-colors cursor-pointer ${
                        isActive
                          ? 'text-[#0F6B43] font-bold'
                          : 'text-emerald-50/90 hover:bg-white/12 font-medium'
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="dashboard-mobile-pill"
                          transition={sidebarSpring}
                          aria-hidden="true"
                          className="absolute inset-0 rounded-full bg-white/95 shadow-sm"
                        />
                      )}
                      <span
                        className={`relative z-10 ${
                          isActive ? 'glass-icon-emerald' : 'glass-icon-dark'
                        } w-6 h-6 sm:w-7 sm:h-7 rounded-full shrink-0`}
                      >
                        {item.icon}
                      </span>
                      <span className="relative z-10 truncate">{item.label}</span>
                    </button>
                  );
                })}
              </nav>

              <div className="p-3 sm:p-4 border-t border-white/15 space-y-1.5 sm:space-y-2">
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileSidebarOpen(false);
                      setAccountModalOpen(true);
                    }}
                    className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white font-semibold text-xs cursor-pointer"
                  >
                    <KeyRound className="w-4 h-4" />
                    <span>Pengaturan Akun</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onBackToLanding}
                  className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white font-semibold text-xs cursor-pointer"
                >
                  <Globe className="w-4 h-4" />
                  <span>{menuLabels.menuUtamaBtn || 'Beranda'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    logout();
                    onBackToLanding();
                  }}
                  className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-red-500/25 border border-red-300/25 text-red-100 font-semibold text-xs cursor-pointer"
                >
                  <LogOut className="w-4 h-4" />
                  <span>Keluar Akun</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {isAdmin && accountModalOpen && (
        <Suspense fallback={null}>
          <AccountSettingsModal
            isOpen={accountModalOpen}
            onClose={() => setAccountModalOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
};
