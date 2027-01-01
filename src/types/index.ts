export type UserRole = 'super_admin' | 'admin_pac' | 'operator_ranting' | 'user_ranting' | 'user_pk';

export type OrganizationType = 'IPNU' | 'IPPNU' | 'KEDUANYA';

export type UnitType = 'RANTING' | 'KOMISARIAT';

export type ActiveStatus = 'AKTIF' | 'TIDAK_AKTIF' | 'PERLU_PERHATIAN';

export type SpStatus =
  | 'AKTIF'
  | 'MENUNGGU_VERIFIKASI'
  | 'KEDALUWARSA'
  | 'DITOLAK'
  | 'BELUM_PENGAJUAN'
  | 'BELUM_TERSEDIA';

export type ActivityCategory =
  | 'Kaderisasi'
  | 'Keagamaan'
  | 'Organisasi'
  | 'Sosial'
  | 'Pendidikan'
  | 'Pelatihan'
  | 'Kegiatan Ranting'
  | 'Kegiatan PK'
  | 'Kegiatan PAC'
  | 'Artikel'
  | 'Template SP'
  | 'Logo & Desain';

export interface UserAccessPermissions {
  readOnly?: boolean;
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
}

export interface UserAccount {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
  scopeId?: string; // Server-enforced ranting/PK scope ID
  targetUnitId?: string; // Backward-compatible alias for scopeId
  targetUnitName?: string;
  targetUnitType?: UnitType;
  unitPenugasan?: string;
  email?: string;
  phone?: string;
  avatar?: string;
  password?: string; // Optional input field when creating/updating accounts
  passwordHash?: string; // Never sent back to clients
  isActive: boolean;
  allowedTabs?: string[];
  restrictedTabs?: string[];
  permissions?: UserAccessPermissions;
  accessNotes?: string;
  createdAt: string;
  updatedAt?: string;
  lastLogin?: string;
}

export interface CompletenessIndicators {
  profile: boolean;      // 10%
  officers: boolean;     // 25%
  members?: boolean;     // deprecated (0%)
  sp: boolean;           // 25%
  activities: boolean;   // 20%
  documentation: boolean;// 10%
  socialMedia?: boolean; // 10%
}

export interface CompletenessWeights {
  profile: number;
  officers: number;
  members?: number;
  sp: number;
  activities: number;
  documentation: number;
  socialMedia?: number;
}

export interface UnitSocialLinks {
  instagram?: string;
  facebook?: string;
  youtube?: string;
  tiktok?: string;
}

export interface UnitOrganization {
  id: string;
  name: string; // e.g., "PR IPNU IPPNU Dukun" or "PK IPNU IPPNU MA Ma'arif Dukun"
  villageOrSchool: string; // "Desa Dukun" or "MA Ma'arif Dukun"
  type: UnitType;
  leaderIpnu: string;
  leaderIppnu: string;
  phoneLeader?: string;
  email?: string;
  address?: string;
  foundedYear?: string;
  logo?: string;
  activeStatus: ActiveStatus;
  statusNotes?: string;
  completenessScore: number; // 0 - 100
  completenessGrade: 'Sangat Baik' | 'Baik' | 'Cukup' | 'Perlu Pembinaan' | 'Belum Terdata';
  spIpnuStatus: SpStatus;
  spIppnuStatus: SpStatus;
  spIpnuNumber?: string;
  spIppnuNumber?: string;
  spValidUntil?: string;
  lastUpdated: string;
  membersCount: number;
  officersCount: number;
  activitiesCount: number;
  historySummary?: string;
  socialLinks?: UnitSocialLinks;
  loginUsername?: string;
  orderIndex?: number;
  displayOrder?: number;
}

export interface Member {
  id: string;
  fullName: string;
  nia: string; // Nomor Induk Anggota (Format: XX.XX.XX.YYYY.XXXX)
  nik?: string; // Protected
  gender: 'L' | 'P'; // L: IPNU, P: IPPNU
  birthPlace: string;
  birthDate: string;
  address: string;
  phone?: string; // WhatsApp number
  email?: string;
  unitId: string; // ID Ranting or PK
  unitName: string;
  lastKaderisasi?: 'MAKESTA' | 'LAKMUD' | 'LAKUT' | 'BELUM';
  kaderisasiYear?: string;
  occupation?: string;
  schoolOrOccupation?: string;
  educationLevel?: string; // MI, MTs/SMP, MA/SMK/SMA, D1–D3, D4/S1, S2, S3
  position?: string;
  membershipStatus?: string;
  joinYear?: number;
  avatar?: string; // Pas foto URL (Google Drive)
  avatarFileId?: string;
  avatarViewUrl?: string;
  documents?: MemberDocument[];
  unitType?: UnitType;
  createdAt?: string;
}

export type MemberDocumentCategory =
  | 'KTP / Kartu Pelajar'
  | 'Kartu Kader'
  | 'Surat Tugas'
  | 'SK / SP'
  | 'Sertifikat'
  | 'Lainnya';

export interface MemberDocument {
  id: string;
  name: string;
  category: MemberDocumentCategory;
  fileId?: string;
  url?: string;
  viewUrl: string;
  downloadUrl?: string;
  mimeType?: string;
  size?: number;
  uploadedAt: string;
  notes?: string;
}

export type SyncStatus = 'synced' | 'syncing' | 'stale' | 'conflict' | 'error';

export interface Officer {
  id: string;
  fullName: string;
  position: string; // e.g., "Ketua", "Sekretaris", "Bendahara", "Departemen Kaderisasi"
  organization: OrganizationType;
  level?: 'PAC' | 'RANTING' | 'KOMISARIAT';
  gender?: 'L' | 'P';
  unitId?: string; // empty if PAC
  unitName?: string;
  phone?: string;
  email?: string;
  period: string; // e.g., "2024 - 2026"
  avatar?: string;
  photoUrl?: string;
  photoFileId?: string;
  photoViewUrl?: string;
  nia?: string;
  displayOrder?: number;
  orderIndex?: number;
  description?: string;
  bio?: string;
  department?: string;
  educationLevel?: string; // SD/MI, SMP/MTs, SMA/SMK/MA, D1-D3, D4/S1, S2, S3
  kaderisasiLevel?: string; // Belum Mengikuti, MAKESTA, LAKMUD, LAKUT, LATIN, LATPEL
  kaderisasiYear?: string;
  originUnitId?: string; // Asal Ranting/PK pengurus PAC
  originUnitName?: string;
  kaderisasiCertUrl?: string; // Lampiran sertifikat kaderisasi (opsional)
  kaderisasiCertFileId?: string;
  kaderisasiCertName?: string;
  birthPlace?: string;
  birthDate?: string;
  cvUrl?: string; // Lampiran berkas CV (opsional)
  cvFileId?: string;
  cvName?: string;
  cvMimeType?: string;
  socialLinks?: UnitSocialLinks;
  status?: 'Aktif' | 'Demisioner' | 'Nonaktif' | string;
}

export interface Supervisor {
  id: string;
  fullName: string;
  title?: string;
  roleOrTitle?: string;
  role?: string;
  gender?: 'L' | 'P';
  originOrganization?: string;
  period?: string;
  address?: string;
  notes?: string;
  photo?: string; // Pas foto URL / base64
  phone?: string; // WhatsApp number
}

export interface Alumni {
  id: string;
  fullName: string;
  organization?: 'IPNU' | 'IPPNU';
  formerPosition?: string;
  pastPosition?: string;
  gender?: 'L' | 'P';
  period?: string;
  currentProfession?: string;
  currentActivity?: string;
  address?: string;
  phone?: string; // WhatsApp number
  photo?: string; // Pas foto URL / base64
  city?: string;
  notes?: string;
}

export interface SpDocument {
  id: string;
  unitId: string;
  ranting_id?: string;
  unit_id?: string;
  scopeLevel?: 'PAC' | 'UNIT';
  unitName: string;
  unitType: UnitType;
  organization: OrganizationType;
  spNumber: string;
  issueDate?: string;
  expiryDate?: string;
  validFrom?: string;
  validUntil?: string;
  legalizationDate?: string;
  leaderName?: string;
  secretaryName?: string;
  status: SpStatus;
  fileUrl?: string; // Link Drive / viewUrl
  url?: string;
  fileId?: string;
  driveFileId?: string;
  viewUrl?: string;
  downloadUrl?: string;
  mimeType?: string;
  fileName?: string;
  fileSize?: string;
  uploadedAt?: string;
  verificationNotes?: string;
  verificationNote?: string;
  verifiedBy?: string;
  verifiedAt?: string;
  submittedAt: string;
}

export interface Activity {
  id: string;
  title: string;
  category: ActivityCategory;
  date: string;
  location: string;
  organizer: string;
  unitId?: string; // ID Ranting / PK / PAC
  unitName?: string;
  summary?: string;
  content?: string;
  description?: string;
  participantCount?: number;
  imageUrl?: string;
  coverImage?: string;
  coverFileId?: string;
  coverViewUrl?: string;
  photos?: string[]; // Multiple documentation photos (URLs)
  galleryMeta?: Array<{
    fileId?: string;
    url: string;
    viewUrl?: string;
    downloadUrl?: string;
    name?: string;
    uploadedAt?: string;
  }>;
  fontFamily?: string; // Selected font
  paragraphStyle?: string; // Paragraph formatting
  contentType?: 'BERITA' | 'ARTIKEL';
  downloadUrl?: string;
  downloadLabel?: string;
  attachments?: ActivityAttachment[];
  isFeatured?: boolean;
  publicationStatus: 'PUBLISHED' | 'DRAFT' | 'PENDING_MODERATION' | 'Dipublikasikan' | 'Menunggu Moderasi';
  createdAt?: string;
}

export interface ActivityAttachment {
  id: string;
  name: string;
  url: string;
  downloadUrl?: string;
  fileId?: string;
  size?: string;
  mimeType?: string;
  label?: string;
}

export interface ActivityGalleryItem {
  id: string;
  title: string;
  imageUrl: string;
  unitName: string;
  category?: string;
  date?: string;
  isFeatured?: boolean;
}

export interface PacOfficerSlide {
  id: string;
  name: string;
  position: string;
  photo: string;
  organization: 'IPNU' | 'IPPNU';
  quote?: string;
}

export interface FooterNavLink {
  id: string;
  label: string;
  url: string;
}

export interface HeroSlide {
  id: string;
  title: string;
  subtitle?: string;
  tagline?: string;
  description: string;
  buttonText: string;
  buttonLink: string;
  secondaryButtonText?: string;
  secondaryButtonLink?: string;
  imageUrl: string;
  isActive?: boolean;
  orderIndex?: number;
}

export interface HistoricalLeader {
  id: string;
  name: string;
  period: string; // e.g. "2024 - 2026"
  organization: 'IPNU' | 'IPPNU';
  photo?: string;
  visionOrQuote?: string;
  achievements?: string[];
  status: 'Aktif' | 'Demisioner';
  originUnit?: string;
}

export interface WebsiteSettings {
  siteTitle?: string;
  siteName: string;
  subtitle?: string;
  tagline: string;
  organizationName?: string;
  organization: string;
  logoUrl?: string;
  navLogoUrl?: string;
  navbarLogoUrl?: string;
  headerLogo?: string;
  brandLogo?: string;
  siteLogo?: string;
  logo?: string;
  brandLogoUrl?: string;
  logoDownloadUrl?: string;
  navbarBrandTitle?: string;
  navbarBrandSubtitle?: string;
  faviconUrl?: string;
  themeColor?: string;
  shortDescription?: string;
  period?: string;
  history?: string;
  historyText?: string;
  workArea?: string;
  vision: string;
  missions: string[];
  bannerImage?: string;
  address?: string;
  contactAddress: string;
  email?: string;
  contactEmail: string;
  phone?: string;
  contactPhone: string; // WA Center
  whatsapp?: string;
  instagram?: string;
  facebook?: string;
  tiktok?: string;
  youtube?: string;
  socialLinks: {
    instagram: string;
    facebook: string;
    tiktok: string;
    youtube: string;
    whatsapp: string;
  };
  heroSlides?: HeroSlide[];
  footerText?: string;
  footerDescription?: string;
  footerAddress?: string;
  footerEmail?: string;
  footerPhone?: string;
  footerCopyright?: string;
  footerNavLinks: FooterNavLink[];
  pacOfficersSlider: PacOfficerSlide[];
  activityGallery: ActivityGalleryItem[];
  historicalLeaders?: HistoricalLeader[];
  sectionOrder?: string[];
  navMenuLabels?: {
    beranda?: string;
    profil?: string;
    profilSubSejarah?: string;
    profilSubPelindungPembina?: string;
    pengurus?: string;
    rantingPk?: string;
    kegiatan?: string;
    galeri?: string;
    kontak?: string;
    loginBtn?: string;
    openDashboardBtn?: string;
  };
  dashboardMenuLabels?: {
    menuUtamaBtn?: string;
    overview?: string;
    pacOfficers?: string;
    branches?: string;
    members?: string;
    supervisors?: string;
    spDocuments?: string;
    activities?: string;
    scoring?: string;
    users?: string;
    websiteSettings?: string;
    displayOrder?: string;
    logs?: string;
  };
  displayConfigUpdatedAt?: string;
  displayConfigUpdatedBy?: string;
  heroCtaConfig?: {
    badgeText?: string;
    primaryBtnText?: string;
    primaryBtnLink?: string;
    secondaryBtnText?: string;
    tertiaryBtnText?: string;
    tertiaryBtnLink?: string;
    highlight1?: string;
    highlight2?: string;
    highlight3?: string;
    bannerCtaTitle?: string;
    bannerCtaSubtitle?: string;
    bannerCtaButtonText?: string;
  };
  breadcrumbConfig?: {
    showBreadcrumb?: boolean;
    homeLabel?: string;
    separator?: string;
  };
  typographyConfig?: {
    fontFamily?: string;
    customFontName?: string;
    customFontDataUrl?: string;
    bodyFontSize?: string;
    lineHeight?: string;
    paragraphAlign?: 'left' | 'justify' | 'center';
  };
  customCss?: string;
  sectionTitles?: {
    profilTitle?: string;
    profilSubtitle?: string;
    ketuaTitle?: string;
    ketuaSubtitle?: string;
    pelindungTitle?: string;
    pelindungSubtitle?: string;
    pembinaTitle?: string;
    pembinaSubtitle?: string;
    pengurusTitle?: string;
    pengurusSubtitle?: string;
    rantingPkTitle?: string;
    rantingPkSubtitle?: string;
    kegiatanTitle?: string;
    kegiatanSubtitle?: string;
    galeriTitle?: string;
    galeriSubtitle?: string;
    kontakTitle?: string;
    kontakSubtitle?: string;
  };
  landingLayout?: LandingLayoutConfig;
}

export type CardSizeOption = 'sm' | 'md' | 'lg';
export type CardAspectOption = '3/4' | '1/1' | '4/3';

export interface LandingSectionVisibility {
  hero?: boolean;
  quickStats?: boolean;
  profil?: boolean;
  ketuaEstafet?: boolean;
  pelindungPembina?: boolean;
  pengurus?: boolean;
  rantingPk?: boolean;
  kegiatan?: boolean;
  galeri?: boolean;
  kontak?: boolean;
}

export interface LandingLayoutConfig {
  // Hero Text & Appearance
  heroBadgeOverride?: string;
  heroTitleOverride?: string;
  heroDescriptionOverride?: string;
  heroHeight?: 'compact' | 'normal' | 'tall';
  heroTextAlign?: 'left' | 'center';
  heroAutoPlayMs?: number;
  heroSelectedActivityIds?: string[];
  // Hero Ketua & Pengurus Slideshow
  heroOfficerSectionTitle?: string;
  heroOfficerSliderPosition?: 'bottom' | 'right' | 'hidden';
  heroOfficerCardSize?: CardSizeOption;
  heroOfficerPerSlide?: 1 | 2 | 3;
  heroOfficerAutoPlayMs?: number;
  // About & Leadership Columns Order
  aboutColumnsOrder?: 'history_first' | 'vision_first';
  leadershipColumnsOrder?: 'ketua_first' | 'patron_first';
  // Ketua Estafet Slideshow Card Config
  ketuaCardSize?: CardSizeOption;
  ketuaCardAspect?: CardAspectOption;
  ketuaPerSlide?: 1 | 2;
  // Dewan Pelindung & Pembina Slideshow Card Config
  patronCardSize?: CardSizeOption;
  patronCardAspect?: CardAspectOption;
  patronPerSlide?: 1 | 2;
  leadershipAutoPlayMs?: number;
  // Ranting & PK 2-Row Slideshow Config
  rantingPerRow?: 2 | 3 | 4;
  rantingAutoPlayMs?: number;
  rantingShowArrows?: boolean;
  // Visibility toggles per section
  sectionVisibility?: LandingSectionVisibility;
}

export interface ActivityLog {
  id: string;
  userId?: string;
  userName: string;
  userRole: UserRole;
  action: string;
  target: string;
  details?: string;
  timestamp: string;
  ipAddress?: string;
}

export interface NotificationItem {
  id: string;
  targetUserId?: string; // empty means broadcast to all
  targetRole?: UserRole | 'all';
  title: string;
  message: string;
  type: 'INFO' | 'WARNING' | 'SUCCESS' | 'URGENT' | 'warning' | 'success' | 'info' | 'error';
  createdAt?: string;
  timestamp?: string;
  isRead: boolean;
  link?: string;
  actionLink?: string;
  targetUnitId?: string;
}

export type SystemNotification = NotificationItem;

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  message: string;
}
