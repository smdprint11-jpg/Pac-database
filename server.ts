import { visibleNotifications, mergeNotificationUpdates, dismissNotifications } from './src/utils/notificationPolicy.js';
import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import zlib from 'zlib';
import { fileURLToPath } from 'url';
import * as dotenv from 'dotenv';
import { requireAuth, AuthRequest } from './src/middleware/auth.ts';
import {
  getOrCreateUser,
  getAllCollections,
  getCollectionByKey,
  upsertCollection,
  deleteCollectionByKey,
  deleteAllCollections,
  getAllOfficersFromSql,
  upsertOfficerInSql,
  deleteOfficerFromSql,
  deleteAllOfficersFromSql,
} from './src/db/repository.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

type CanonicalRole = 'super_admin' | 'admin_pac' | 'operator_ranting';

interface SessionPermissions {
  readOnly?: boolean;
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
}

interface ServerSession {
  token: string;
  userId: string;
  username: string;
  fullName: string;
  role: string;
  canonicalRole: CanonicalRole;
  scopeId: string;
  unitName?: string;
  unitType?: string;
  email?: string;
  allowedTabs?: string[];
  restrictedTabs?: string[];
  permissions?: SessionPermissions;
  impersonatedBy?: string;
  expiresAt: string;
}

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const sessionsMap = new Map<string, ServerSession>();

const PUBLIC_STATE_CACHE_TTL_MS = 60 * 1000;
let stateRevision = 1;
let stateUpdatedAt = new Date().toISOString();
let publicStateCache: {
  expiresAt: number;
  etag: string;
  json: string;
  gzipped: Buffer;
} | null = null;

function invalidatePublicStateCache(): void {
  stateRevision += 1;
  stateUpdatedAt = new Date().toISOString();
  publicStateCache = null;
}

const KNOWN_STATE_KEYS = [
  'settings',
  'slides',
  'units',
  'officers',
  'members',
  'supervisors',
  'alumni',
  'spDocs',
  'activities',
  'users',
  'logs',
  'notifications',
  'weights',
];

const PRESERVED_BRANDING_KEYS = [
  'logo',
  'logoUrl',
  'navLogoUrl',
  'navbarLogoUrl',
  'brandLogoUrl',
  'logoFileId',
  'logoViewUrl',
  'logoDownloadUrl',
  'siteLogo',
  'brandLogo',
  'faviconUrl',
  'siteTitle',
  'siteName',
];

const PRIMARY_NAV_LOGO_KEYS = ['navLogoUrl', 'navbarLogoUrl', 'logoUrl', 'brandLogoUrl'];
const META_TOMBSTONES_KEY = '__meta_tombstones';
const TOMBSTONE_TTL_MS = 1000 * 60 * 60 * 24 * 30;
const MAX_TOMBSTONES_PER_COLLECTION = 500;

const COLLECTION_ROUTE_MAP: Record<string, string> = {
  settings: 'settings',
  slides: 'slides',
  units: 'units',
  ranting: 'units',
  pk: 'units',
  officers: 'officers',
  pengurus: 'officers',
  members: 'members',
  anggota: 'members',
  supervisors: 'supervisors',
  alumni: 'alumni',
  spdocs: 'spDocs',
  'sp-docs': 'spDocs',
  sp: 'spDocs',
  activities: 'activities',
  kegiatan: 'activities',
  berita: 'activities',
  news: 'activities',
  users: 'users',
  notifications: 'notifications',
  weights: 'weights',
};

function resolveCollectionKeyServer(rawCollection: string): string | null {
  const clean = String(rawCollection || '').trim();
  if (!clean) return null;
  if (KNOWN_STATE_KEYS.includes(clean)) return clean;
  return COLLECTION_ROUTE_MAP[clean.toLowerCase()] || null;
}

const VERIFY_TYPE_MAP: Record<string, string> = {
  sp: 'spDocs',
  spdoc: 'spDocs',
  spdocs: 'spDocs',
  'sp-doc': 'spDocs',
  'sp-docs': 'spDocs',
  member: 'members',
  members: 'members',
  anggota: 'members',
  officer: 'officers',
  officers: 'officers',
  pengurus: 'officers',
  activity: 'activities',
  activities: 'activities',
  kegiatan: 'activities',
  unit: 'units',
  units: 'units',
  ranting: 'units',
  pk: 'units',
};

function parseEtagMatch(headerValue: string | undefined, currentEtag: string): boolean {
  if (!headerValue || !currentEtag) return false;
  const norm = (t: string) => t.trim().replace(/^W\//i, '');
  const target = norm(currentEtag);
  return headerValue.split(',').some((part) => {
    const clean = part.trim();
    return clean === '*' || norm(clean) === target;
  });
}

function mergeSettingsServer(existing: any, incoming: any): any {
  const prev = existing && typeof existing === 'object' && !Array.isArray(existing) ? existing : {};
  const next = incoming && typeof incoming === 'object' && !Array.isArray(incoming) ? incoming : {};
  const merged = { ...prev, ...next };
  for (const key of PRESERVED_BRANDING_KEYS) {
    if ((merged[key] === undefined || merged[key] === null || merged[key] === '') && prev[key]) {
      merged[key] = prev[key];
    }
  }
  const incomingNavLogo = PRIMARY_NAV_LOGO_KEYS
    .map((k) => (typeof next[k] === 'string' ? next[k].trim() : ''))
    .find(Boolean);
  const resolvedNavLogo =
    incomingNavLogo ||
    PRIMARY_NAV_LOGO_KEYS
      .map((k) => (typeof merged[k] === 'string' ? merged[k].trim() : ''))
      .find(Boolean);
  if (resolvedNavLogo) {
    for (const k of PRIMARY_NAV_LOGO_KEYS) {
      if (!merged[k] || incomingNavLogo) {
        merged[k] = resolvedNavLogo;
      }
    }
  }
  if (typeof merged.siteTitle === 'string' && merged.siteTitle.trim() && !merged.siteName) {
    merged.siteName = merged.siteTitle.trim();
  } else if (typeof merged.siteName === 'string' && merged.siteName.trim() && !merged.siteTitle) {
    merged.siteTitle = merged.siteName.trim();
  }
  return merged;
}

function sanitizeTombstonesServer(rawMap: unknown): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  if (!rawMap || typeof rawMap !== 'object' || Array.isArray(rawMap)) return out;
  const now = Date.now();
  for (const [colKey, bucket] of Object.entries(rawMap as Record<string, unknown>)) {
    if (!bucket || typeof bucket !== 'object' || Array.isArray(bucket)) continue;
    const entries: Array<[string, string, number]> = [];
    for (const [id, deletedAt] of Object.entries(bucket as Record<string, unknown>)) {
      const cleanId = String(id || '').trim();
      if (!cleanId) continue;
      const ts = deletedAt ? Date.parse(String(deletedAt)) : now;
      if (Number.isFinite(ts) && now - ts > TOMBSTONE_TTL_MS) continue;
      entries.push([
        cleanId,
        typeof deletedAt === 'string' && deletedAt ? deletedAt : new Date(now).toISOString(),
        Number.isFinite(ts) ? ts : now,
      ]);
    }
    entries.sort((a, b) => b[2] - a[2]);
    const trimmed = entries.slice(0, MAX_TOMBSTONES_PER_COLLECTION);
    if (trimmed.length > 0) {
      out[colKey] = {};
      for (const [cleanId, iso] of trimmed) {
        out[colKey][cleanId] = iso;
      }
    }
  }
  return out;
}

async function readTombstonesServer(): Promise<Record<string, Record<string, string>>> {
  const row = await getCollectionByKey(META_TOMBSTONES_KEY);
  if (!row?.dataJson) return {};
  try {
    return sanitizeTombstonesServer(JSON.parse(row.dataJson));
  } catch {
    return {};
  }
}

async function addTombstonesServer(additions: Record<string, string[]>) {
  const current = await readTombstonesServer();
  const nowIso = new Date().toISOString();
  let changed = false;
  for (const [colKey, ids] of Object.entries(additions)) {
    if (!Array.isArray(ids) || ids.length === 0) continue;
    if (!current[colKey]) current[colKey] = {};
    for (const rawId of ids) {
      const cleanId = String(rawId || '').trim();
      if (!cleanId) continue;
      current[colKey][cleanId] = nowIso;
      changed = true;
    }
  }
  if (!changed) return current;
  const sanitized = sanitizeTombstonesServer(current);
  await upsertCollection(META_TOMBSTONES_KEY, sanitized);
  return sanitized;
}

function filterOutTombstonesServer<T>(
  collectionKey: string,
  list: T,
  tombstones: Record<string, Record<string, string>>
): T {
  if (!Array.isArray(list)) return list;
  const bucket = tombstones[collectionKey];
  if (!bucket) return list;
  return list.filter((item: any) => {
    if (!item || typeof item !== 'object') return true;
    const id = String(item.id || '').trim();
    return !id || !Object.prototype.hasOwnProperty.call(bucket, id);
  }) as unknown as T;
}

function parseVerifyActionServer(raw: unknown) {
  const clean = String(raw || '').trim().toLowerCase();
  if (['approve', 'approved', 'verify', 'verified', 'aktif', 'active', 'disetujui'].includes(clean)) {
    return {
      status: 'VERIFIED',
      verificationStatus: 'VERIFIED',
      spStatus: 'AKTIF',
      needsRevision: false,
      label: 'Disetujui',
    };
  }
  if (['reject', 'rejected', 'tolak', 'ditolak'].includes(clean)) {
    return {
      status: 'REJECTED',
      verificationStatus: 'REJECTED',
      spStatus: 'DITOLAK',
      needsRevision: false,
      label: 'Ditolak',
    };
  }
  if (['revision', 'revise', 'revisi', 'perlu_revisi', 'needs_revision'].includes(clean)) {
    return {
      status: 'PENDING',
      verificationStatus: 'REVISION',
      spStatus: 'PERLU_REVISI',
      needsRevision: true,
      label: 'Perlu Revisi',
    };
  }
  if (['pending', 'menunggu', 'menunggu_verifikasi'].includes(clean)) {
    return {
      status: 'PENDING',
      verificationStatus: 'PENDING',
      spStatus: 'MENUNGGU_VERIFIKASI',
      needsRevision: false,
      label: 'Menunggu Verifikasi',
    };
  }
  return null;
}

function sendJsonMaybeGzip(
  req: express.Request,
  res: express.Response,
  jsonStr: string,
  preGzipped?: Buffer
): void {
  const acceptEncoding = String(req.headers['accept-encoding'] || '');
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  if (acceptEncoding.includes('gzip') && jsonStr.length > 1024) {
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Vary', 'Accept-Encoding');
    const buf = preGzipped || zlib.gzipSync(jsonStr, { level: 4 });
    res.setHeader('Content-Length', String(buf.length));
    res.end(buf);
    return;
  }
  res.end(jsonStr);
}

const ADMIN_ONLY_KEYS = new Set([
  'settings',
  'slides',
  'supervisors',
  'alumni',
  'users',
  'weights',
]);

const BRANCH_SCOPED_KEYS = new Set([
  'units',
  'officers',
  'members',
  'spDocs',
  'activities',
]);

function normalizeCanonicalRole(role?: string | null): CanonicalRole {
  const clean = String(role || '').trim().toLowerCase();
  if (clean === 'super_admin') return 'super_admin';
  if (clean === 'admin_pac') return 'admin_pac';
  return 'operator_ranting';
}

function isAdminSession(session: ServerSession | null): boolean {
  return (
    !!session &&
    (session.canonicalRole === 'super_admin' || session.canonicalRole === 'admin_pac')
  );
}

function isSuperAdminSession(session: ServerSession | null): boolean {
  return !!session && session.canonicalRole === 'super_admin';
}

function isSessionReadOnly(session: ServerSession | null): boolean {
  if (!session || isSuperAdminSession(session)) return false;
  return !!session.permissions?.readOnly;
}

function canSessionAccessTab(session: ServerSession | null, tabId: string): boolean {
  if (!session) return false;
  if (isSuperAdminSession(session)) return true;
  const cleanTab = String(tabId || '').trim();
  const normalizedTab = cleanTab === 'pk-units' ? 'branches' : cleanTab;
  const adminOnlyTabs = new Set([
    'supervisors',
    'user-management',
    'settings',
    'display-order',
    'logs',
  ]);
  if (!isAdminSession(session) && adminOnlyTabs.has(normalizedTab)) return false;
  if (normalizedTab === 'dashboard') return true;

  const restricted = Array.isArray(session.restrictedTabs) ? session.restrictedTabs : [];
  if (restricted.includes(normalizedTab) || restricted.includes(cleanTab)) return false;

  const allowed = Array.isArray(session.allowedTabs)
    ? session.allowedTabs.filter(Boolean)
    : [];
  if (allowed.length > 0) {
    return allowed.includes(normalizedTab) || allowed.includes(cleanTab);
  }
  return true;
}

function canSessionWriteCollection(
  session: ServerSession | null,
  collectionKey: string
): { ok: boolean; error?: string } {
  if (!session) return { ok: false, error: 'Autentikasi diperlukan (401).' };
  if (isSuperAdminSession(session)) return { ok: true };
  if (collectionKey === 'logs' || collectionKey === 'notifications') return { ok: true };
  if (isSessionReadOnly(session)) {
    return {
      ok: false,
      error: 'Akses ditolak (403): Akun Anda dalam mode Baca Saja oleh Super Admin.',
    };
  }
  const p = session.permissions;
  if (p && p.canCreate === false && p.canEdit === false) {
    return {
      ok: false,
      error: 'Akses ditolak (403): Izin perubahan data dinonaktifkan oleh Super Admin.',
    };
  }
  const keyToTabMap: Record<string, string> = {
    settings: 'settings',
    slides: 'settings',
    supervisors: 'supervisors',
    alumni: 'supervisors',
    users: 'user-management',
    weights: 'scoring-config',
    officers: 'pac-officers',
    members: 'members',
    spDocs: 'sp',
    activities: 'activities',
  };
  if (collectionKey === 'units') {
    const hasUnitRelatedTab =
      canSessionAccessTab(session, 'branches') ||
      canSessionAccessTab(session, 'sp') ||
      canSessionAccessTab(session, 'members') ||
      canSessionAccessTab(session, 'pac-officers') ||
      canSessionAccessTab(session, 'activities');
    if (!hasUnitRelatedTab) {
      return {
        ok: false,
        error: 'Akses ditolak (403): Menu Ranting & PK dibatasi untuk akun Anda.',
      };
    }
    return { ok: true };
  }
  const mappedTab = keyToTabMap[collectionKey];
  if (mappedTab && !canSessionAccessTab(session, mappedTab)) {
    return {
      ok: false,
      error: `Akses ditolak (403): Akses ke menu ${mappedTab} dibatasi oleh Super Admin.`,
    };
  }
  return { ok: true };
}

const VALID_USER_ROLES = new Set([
  'super_admin',
  'admin_pac',
  'operator_ranting',
  'user_ranting',
  'user_pk',
]);

function normalizeAccountUsername(value: unknown): string {
  return String(value ?? '').trim().replace(/^@+/, '').toLowerCase();
}

function isValidPbkdf2HashServer(stored: unknown): boolean {
  const s = String(stored || '').trim();
  if (!s.startsWith('pbkdf2$')) return false;
  const parts = s.split('$');
  return parts.length === 3 || parts.length === 4;
}

function deduplicateUsersServer(rawUsers: unknown): {
  users: any[];
  removedIds: string[];
  changed: boolean;
} {
  const list = Array.isArray(rawUsers) ? rawUsers : [];
  if (list.length === 0) return { users: [], removedIds: [], changed: false };
  const metaKeys = [
    'fullName', 'email', 'phone', 'avatar', 'scopeId', 'targetUnitId',
    'targetUnitName', 'targetUnitType', 'unitPenugasan', 'createdAt',
    'lastLogin', 'allowedTabs', 'restrictedTabs', 'permissions', 'accessNotes',
  ];
  const score = (u: any) => {
    let s = 0;
    if (String(u?.id || '').trim() === 'user-superadmin') s += 1000;
    if (normalizeCanonicalRole(u?.role) === 'super_admin') s += 200;
    if (u?.isActive !== false) s += 100;
    if (isValidPbkdf2HashServer(u?.passwordHash)) s += 50;
    return s;
  };
  const groups = new Map<string, any[]>();
  const orderedKeys: string[] = [];
  for (let i = 0; i < list.length; i++) {
    const raw = list[i];
    if (!raw || typeof raw !== 'object') continue;
    const uname = normalizeAccountUsername(raw.username);
    const idKey = String(raw.id || '').trim();
    const k = uname ? `u:${uname}` : idKey ? `id:${idKey}` : `idx:${i}`;
    if (!groups.has(k)) {
      groups.set(k, []);
      orderedKeys.push(k);
    }
    groups.get(k)!.push(raw);
  }
  const out: any[] = [];
  const seenIds = new Set<string>();
  const removedIds: string[] = [];
  let changed = false;
  for (const k of orderedKeys) {
    const entries = groups.get(k)!;
    if (entries.length > 1) changed = true;
    const sorted = [...entries].sort((a, b) => {
      const d = score(b) - score(a);
      if (d !== 0) return d;
      return (Date.parse(b?.updatedAt || '') || 0) - (Date.parse(a?.updatedAt || '') || 0);
    });
    const primary: any = { ...sorted[0] };
    const normU = normalizeAccountUsername(primary.username);
    if (normU && primary.username !== normU) {
      primary.username = normU;
      changed = true;
    }
    for (let j = 1; j < sorted.length; j++) {
      const dup = sorted[j];
      const dupId = String(dup?.id || '').trim();
      if (dupId && dupId !== String(primary.id || '').trim()) removedIds.push(dupId);
      for (const mk of metaKeys) {
        const curEmpty =
          primary[mk] === undefined ||
          primary[mk] === null ||
          (typeof primary[mk] === 'string' && primary[mk].trim() === '');
        const dupHas =
          dup[mk] !== undefined &&
          dup[mk] !== null &&
          (typeof dup[mk] !== 'string' || dup[mk].trim() !== '');
        if (curEmpty && dupHas) primary[mk] = dup[mk];
      }
      if (!isValidPbkdf2HashServer(primary.passwordHash) && isValidPbkdf2HashServer(dup.passwordHash)) {
        primary.passwordHash = dup.passwordHash;
      }
      if (normalizeCanonicalRole(dup.role) === 'super_admin') primary.role = 'super_admin';
    }
    if (isValidPbkdf2HashServer(primary.passwordHash)) {
      if ('password' in primary) { delete primary.password; changed = true; }
      if ('password_hash' in primary) { delete primary.password_hash; changed = true; }
    }
    const fid = String(primary.id || '').trim();
    if (fid && seenIds.has(fid)) {
      removedIds.push(fid);
      changed = true;
      continue;
    }
    if (fid) seenIds.add(fid);
    out.push(primary);
  }
  if (out.length !== list.length) changed = true;
  return { users: out, removedIds: Array.from(new Set(removedIds)), changed };
}

function parseExpectedVersionServer(req: express.Request, body: any): string {
  const fromBody = body?.expectedVersion ?? body?.baseVersion ?? body?.version ?? null;
  const fromHeader = String(req.headers['if-match'] || '');
  const raw =
    fromBody !== null && fromBody !== undefined && String(fromBody).trim() !== ''
      ? String(fromBody).trim()
      : fromHeader.trim();
  if (!raw || raw === '*') return '';
  const cleaned = raw.replace(/^W\//i, '').replace(/^"+|"+$/g, '');
  const m = cleaned.match(/^(?:ver|state)-(\d+)(?:-.*)?$/i);
  if (m) return m[1];
  return /^\d+$/.test(cleaned) ? cleaned : '';
}

function mergeUsersForGenericSyncServer(existingUsers: unknown, incomingUsers: unknown) {
  const prevList = Array.isArray(existingUsers) ? existingUsers : [];
  const nextList = Array.isArray(incomingUsers) ? incomingUsers : [];
  const prevById = new Map<string, any>();
  const prevByUname = new Map<string, any>();
  const mergedById = new Map<string, any>();
  for (const prev of prevList) {
    if (!prev || typeof prev !== 'object') continue;
    const pid = String(prev.id || '').trim();
    const pu = normalizeAccountUsername(prev.username);
    if (pid) { prevById.set(pid, prev); mergedById.set(pid, { ...prev }); }
    if (pu) prevByUname.set(pu, prev);
  }
  const skippedStaleIds: string[] = [];
  for (const inc of nextList) {
    if (!inc || typeof inc !== 'object') continue;
    const incId = String(inc.id || '').trim();
    const incUname = normalizeAccountUsername(inc.username);
    const existing = (incId && prevById.get(incId)) || (incUname && prevByUname.get(incUname)) || null;
    if (existing) {
      const existingId = String(existing.id || '').trim();
      const prevTs = Date.parse(existing.updatedAt || existing.passwordUpdatedAt || '') || 0;
      const incTs = Date.parse(inc.updatedAt || '') || 0;
      if (prevTs > 0 && (!incTs || incTs < prevTs)) {
        skippedStaleIds.push(existingId);
        continue;
      }
      const safePatch: any = { ...inc };
      delete safePatch.password;
      delete safePatch.passwordHash;
      delete safePatch.password_hash;
      delete safePatch.role;
      delete safePatch.isActive;
      delete safePatch.id;
      if (incUname) safePatch.username = incUname;
      mergedById.set(existingId, {
        ...existing,
        ...safePatch,
        id: existingId,
        role: existing.role,
        isActive: existing.isActive,
        passwordHash: existing.passwordHash,
      });
    } else if (incId) {
      const safeNew: any = { ...inc };
      delete safeNew.passwordHash;
      delete safeNew.password_hash;
      if (incUname) safeNew.username = incUname;
      mergedById.set(incId, safeNew);
    }
  }
  const deduped = deduplicateUsersServer(Array.from(mergedById.values()));
  return { users: deduped.users, removedDuplicateIds: deduped.removedIds, skippedStaleIds };
}

function isBranchUserRoleServer(role: string): boolean {
  const clean = String(role || '').trim().toLowerCase();
  return clean === 'operator_ranting' || clean === 'user_ranting' || clean === 'user_pk';
}

function resolveUnitAssignmentServer(units: unknown, input: any, role: string, existingUser: any) {
  const list = Array.isArray(units) ? units : [];
  const hasUnitField =
    Object.prototype.hasOwnProperty.call(input, 'unitPenugasan') ||
    Object.prototype.hasOwnProperty.call(input, 'targetUnitId') ||
    Object.prototype.hasOwnProperty.call(input, 'scopeId') ||
    Object.prototype.hasOwnProperty.call(input, 'targetUnitName');

  const rawUnitObj =
    input.unitPenugasan && typeof input.unitPenugasan === 'object' ? input.unitPenugasan : null;
  const rawCandidate = hasUnitField
    ? String(
        rawUnitObj?.id ??
          input.targetUnitId ??
          input.scopeId ??
          (typeof input.unitPenugasan === 'string' ? input.unitPenugasan : '') ??
          ''
      ).trim()
    : String(existingUser?.targetUnitId || existingUser?.scopeId || '').trim();

  const rawNameCandidate = hasUnitField
    ? String(rawUnitObj?.name ?? input.targetUnitName ?? '').trim()
    : String(existingUser?.targetUnitName || existingUser?.unitPenugasan || '').trim();

  const isGlobalCleared =
    hasUnitField &&
    (rawCandidate === '' || rawCandidate.toUpperCase() === 'GLOBAL') &&
    !rawNameCandidate;

  if (isGlobalCleared) {
    return {
      targetUnitId: undefined,
      targetUnitName: undefined,
      targetUnitType: undefined,
      unitPenugasan: undefined,
      scopeId: undefined,
    };
  }

  let matchedUnit: any = null;
  if (rawCandidate) {
    matchedUnit = list.find(
      (u: any) =>
        String(u?.id || '').trim() === rawCandidate ||
        String(u?.name || '').trim().toLowerCase() === rawCandidate.toLowerCase()
    );
  }
  if (!matchedUnit && rawNameCandidate) {
    matchedUnit = list.find(
      (u: any) => String(u?.name || '').trim().toLowerCase() === rawNameCandidate.toLowerCase()
    );
  }

  const finalUnitId = matchedUnit ? String(matchedUnit.id) : rawCandidate || undefined;
  const finalUnitName =
    matchedUnit?.name ||
    rawNameCandidate ||
    (typeof input.unitPenugasan === 'string' && !matchedUnit ? input.unitPenugasan.trim() : '') ||
    existingUser?.targetUnitName ||
    undefined;
  const finalUnitType =
    matchedUnit?.type || input.targetUnitType || rawUnitObj?.type || existingUser?.targetUnitType || undefined;

  return {
    targetUnitId: finalUnitId,
    targetUnitName: finalUnitName || undefined,
    targetUnitType: finalUnitType,
    unitPenugasan: finalUnitName || finalUnitId || undefined,
    scopeId: isBranchUserRoleServer(role) ? finalUnitId : undefined,
  };
}

function validateSuperAdminSafetyServer(
  users: any[],
  target: any,
  nextRole: string,
  nextIsActive: boolean,
  session: ServerSession
): { ok: boolean; status?: number; code?: string; error?: string } {
  const prevRole = normalizeCanonicalRole(target?.role);
  if (prevRole !== 'super_admin') return { ok: true };

  const targetId = String(target?.id || '').trim();
  const targetUser = normalizeAccountUsername(target?.username);
  const sessionId = String(session?.userId || '').trim();
  const sessionUser = normalizeAccountUsername(session?.username);
  const isSelf =
    (Boolean(targetId) && Boolean(sessionId) && targetId === sessionId) ||
    (Boolean(targetUser) && Boolean(sessionUser) && targetUser === sessionUser);

  const isDemoting = normalizeCanonicalRole(nextRole) !== 'super_admin';
  const wasActive = target?.isActive !== false;
  const isDeactivating = wasActive && nextIsActive === false;

  if (isDemoting && isSelf) {
    return {
      ok: false,
      status: 400,
      code: 'CANNOT_DEMOTE_SELF',
      error: 'Role akun Super Admin yang sedang aktif Anda gunakan tidak dapat diturunkan.',
    };
  }
  if (isDeactivating && isSelf) {
    return {
      ok: false,
      status: 400,
      code: 'CANNOT_DEACTIVATE_SELF',
      error: 'Akun yang sedang aktif Anda gunakan tidak dapat dinonaktifkan.',
    };
  }

  const allSuper = users.filter((u: any) => normalizeCanonicalRole(u?.role) === 'super_admin');
  const activeSuper = allSuper.filter((u: any) => u?.isActive !== false);
  if (isDemoting && ((wasActive && activeSuper.length <= 1) || allSuper.length <= 1)) {
    return {
      ok: false,
      status: 409,
      code: 'LAST_SUPER_ADMIN',
      error: 'Tidak dapat menurunkan role akun Super Admin terakhir. Minimal harus ada satu akun Super Admin aktif.',
    };
  }
  if (isDeactivating && activeSuper.length <= 1) {
    return {
      ok: false,
      status: 409,
      code: 'LAST_SUPER_ADMIN',
      error: 'Tidak dapat menonaktifkan akun Super Admin terakhir. Minimal harus ada satu akun Super Admin aktif.',
    };
  }
  return { ok: true };
}

function validateUsersMutationBySession(
  incomingUsers: unknown,
  existingUsers: unknown,
  session: ServerSession
): { ok: boolean; status?: number; code?: string; error?: string } {
  if (!Array.isArray(incomingUsers)) {
    return { ok: false, status: 400, error: 'Format data pengguna tidak valid.' };
  }
  const prevList = Array.isArray(existingUsers) ? existingUsers : [];
  const prevById = new Map<string, any>();
  for (const prev of prevList) {
    if (prev && prev.id) prevById.set(String(prev.id), prev);
  }

  const seenUsernames = new Map<string, string>();
  for (const u of incomingUsers) {
    if (!u || typeof u !== 'object') continue;
    const normU = normalizeAccountUsername((u as any).username);
    const uid = String((u as any).id || '').trim();
    if (normU) {
      const owner = seenUsernames.get(normU);
      if (owner && owner !== uid) {
        return {
          ok: false,
          status: 409,
          code: 'DUPLICATE_USERNAME',
          error: `Username "${normU}" duplikat. Gunakan username yang berbeda untuk setiap akun.`,
        };
      }
      seenUsernames.set(normU, uid);
    }
  }

  const incomingActiveSupers = incomingUsers.filter(
    (u: any) => u && normalizeCanonicalRole(u.role) === 'super_admin' && u.isActive !== false
  );
  const prevActiveSupers = prevList.filter(
    (u: any) => u && normalizeCanonicalRole(u.role) === 'super_admin' && u.isActive !== false
  );
  if (prevActiveSupers.length > 0 && incomingActiveSupers.length === 0) {
    return {
      ok: false,
      status: 409,
      code: 'LAST_SUPER_ADMIN',
      error: 'Tidak dapat menurunkan role atau menonaktifkan akun Super Admin terakhir. Minimal harus ada satu akun Super Admin aktif.',
    };
  }

  for (const u of incomingUsers) {
    if (!u || typeof u !== 'object') continue;
    const uid = String((u as any).id || '').trim();
    const prev = uid ? prevById.get(uid) : null;
    if (prev && normalizeCanonicalRole(prev.role) === 'super_admin') {
      const safety = validateSuperAdminSafetyServer(
        prevList,
        prev,
        (u as any).role ?? prev.role,
        (u as any).isActive !== undefined ? Boolean((u as any).isActive) : prev.isActive !== false,
        session
      );
      if (!safety.ok) return safety;
    }
  }

  if (isSuperAdminSession(session)) return { ok: true };
  if (!isAdminSession(session) || !canSessionAccessTab(session, 'user-management')) {
    return { ok: false, status: 403, error: 'Akses ditolak (403): Anda tidak memiliki izin mengelola akun pengguna.' };
  }
  const incomingById = new Map<string, any>();
  for (const u of incomingUsers) {
    if (!u || typeof u !== 'object') continue;
    const uid = String(u.id || '').trim();
    if (uid) incomingById.set(uid, u);
    const prev = uid ? prevById.get(uid) : null;
    const prevRole = prev ? normalizeCanonicalRole(prev.role) : null;
    const nextRole = normalizeCanonicalRole(u.role);
    if (nextRole === 'super_admin' && prevRole !== 'super_admin') {
      return {
        ok: false,
        status: 403,
        error: 'Akses ditolak (403): Hanya Super Admin yang dapat membuat atau menetapkan peran Super Admin.',
      };
    }
    if (prev && prevRole === 'super_admin') {
      const sameUser =
        normalizeAccountUsername(prev.username) === normalizeAccountUsername(u.username) &&
        String(prev.fullName || '') === String(u.fullName || '') &&
        nextRole === 'super_admin' &&
        Boolean(prev.isActive) === Boolean(u.isActive) &&
        !(typeof u.password === 'string' && u.password.trim());
      if (!sameUser) {
        return {
          ok: false,
          status: 403,
          error: 'Akses ditolak (403): Hanya Super Admin yang dapat mengubah akun Super Admin.',
        };
      }
    }
    const prevRestricted = JSON.stringify(prev?.restrictedTabs || []);
    const nextRestricted = JSON.stringify(u.restrictedTabs || []);
    const prevAllowed = JSON.stringify(prev?.allowedTabs || []);
    const nextAllowed = JSON.stringify(u.allowedTabs || []);
    const prevPerm = JSON.stringify(prev?.permissions || {});
    const nextPerm = JSON.stringify(u.permissions || {});
    const hasAccessFieldChange = prev
      ? prevRestricted !== nextRestricted || prevAllowed !== nextAllowed || prevPerm !== nextPerm
      : (Array.isArray(u.restrictedTabs) && u.restrictedTabs.length > 0) ||
        (Array.isArray(u.allowedTabs) && u.allowedTabs.length > 0) ||
        (u.permissions && Object.keys(u.permissions).length > 0);
    if (hasAccessFieldChange) {
      return {
        ok: false,
        error: 'Akses ditolak (403): Hanya Super Admin yang dapat mengatur pembatasan akses per akun.',
      };
    }
  }
  for (const prev of prevList) {
    if (normalizeCanonicalRole(prev?.role) === 'super_admin' && !incomingById.has(String(prev.id))) {
      return {
        ok: false,
        error: 'Akses ditolak (403): Akun Super Admin tidak dapat dihapus oleh Admin PAC.',
      };
    }
  }
  return { ok: true };
}

function normalizeLoginIdentifier(value: unknown): string {
  return String(value ?? '').trim().toLowerCase();
}

function getStoredPassword(user: any): string {
  if (!user || typeof user !== 'object') return '';
  return String(user.passwordHash || user.password_hash || user.password || '');
}

function isUserAccountDisabled(user: any): boolean {
  if (!user || typeof user !== 'object') return true;
  if (user.isActive === false || user.isActive === 0) return true;
  if (typeof user.isActive === 'string' && user.isActive.trim().toLowerCase() === 'false') {
    return true;
  }
  return false;
}

function matchesUserRecord(u: any, identifier: string): boolean {
  const clean = normalizeLoginIdentifier(identifier);
  if (!clean || !u || typeof u !== 'object') return false;
  return (
    normalizeLoginIdentifier(u.username) === clean ||
    normalizeLoginIdentifier(u.email) === clean ||
    normalizeLoginIdentifier(u.id) === clean
  );
}

function timingSafeEqualStr(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function hashPasswordPbkdf2Node(password: string, existingSaltHex?: string, iterations = 100000): string {
  const saltHex = existingSaltHex || crypto.randomBytes(16).toString('hex');
  const saltBuf = Buffer.from(saltHex, 'hex');
  const derived = crypto.pbkdf2Sync(password, saltBuf, iterations, 32, 'sha256').toString('hex');
  return `pbkdf2$${saltHex}$${derived}`;
}

function needsPasswordRehash(stored?: string | null): boolean {
  if (!stored) return false;
  const s = String(stored);
  if (s.startsWith('pbkdf2$')) {
    return s.split('$').length !== 3;
  }
  return true;
}

function verifyPassword(password: string, stored?: string | null): boolean {
  if (!password || !stored) return false;
  const s = String(stored).trim();
  if (s.startsWith('pbkdf2$')) {
    const parts = s.split('$');
    if (parts.length === 3) {
      const saltHex = String(parts[1] || '').trim().toLowerCase();
      const expectedHex = String(parts[2] || '').trim().toLowerCase();
      if (!saltHex || !expectedHex) return false;
      const computed = hashPasswordPbkdf2Node(password, saltHex, 100000);
      return timingSafeEqualStr(computed, `pbkdf2$${saltHex}$${expectedHex}`);
    }
    if (parts.length === 4) {
      const iter = Number(parts[1]);
      if (!Number.isInteger(iter) || iter < 1 || iter > 500000) return false;
      const saltHex = String(parts[2] || '').trim().toLowerCase();
      const expectedHex = String(parts[3] || '').trim().toLowerCase();
      if (!saltHex || !expectedHex) return false;
      const computed = hashPasswordPbkdf2Node(password, saltHex, iter);
      return timingSafeEqualStr(computed, `pbkdf2$${saltHex}$${expectedHex}`);
    }
    return false;
  }
  if (s.startsWith('scrypt$')) {
    const parts = s.split('$');
    if (parts.length !== 3) return false;
    const computed = crypto.scryptSync(password, parts[1], 64);
    const expected = Buffer.from(parts[2], 'hex');
    if (computed.length !== expected.length) return false;
    return crypto.timingSafeEqual(computed, expected);
  }
  if (s.startsWith('sha256$')) {
    const expectedHex = s.slice(7).trim().toLowerCase();
    if (!/^[a-f0-9]{64}$/.test(expectedHex)) return false;
    const computedHex = crypto.createHash('sha256').update(password, 'utf8').digest('hex');
    return timingSafeEqualStr(computedHex, expectedHex);
  }
  return timingSafeEqualStr(password, s);
}

function toSafePublicUser(user: any) {
  if (!user || typeof user !== 'object') return null;
  const scopeId = String(user.scopeId || user.targetUnitId || '').trim();
  const { password: _pw, passwordHash: _pwh, password_hash: _pwh2, ...rest } = user;
  return {
    ...rest,
    scopeId: scopeId || undefined,
    targetUnitId: user.targetUnitId || scopeId || undefined,
  };
}

function slugifyId(value?: string | null): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function getRecordScopeId(record: any): string {
  if (!record || typeof record !== 'object') return '';
  return String(
    record.unitId || record.ranting_id || record.unit_id || record.targetUnitId || ''
  ).trim();
}

function normalizeSpDocServer(doc: any): any {
  if (!doc || typeof doc !== 'object') return doc;
  const uid = getRecordScopeId(doc);
  const scopeLevel = doc.scopeLevel === 'PAC' || uid === 'pac-dukun' ? 'PAC' : 'UNIT';
  return {
    ...doc,
    scopeLevel,
    unitId: uid || (scopeLevel === 'PAC' ? 'pac-dukun' : ''),
    ranting_id: uid || (scopeLevel === 'PAC' ? 'pac-dukun' : ''),
    unit_id: uid || (scopeLevel === 'PAC' ? 'pac-dukun' : ''),
    unitName: doc.unitName || doc.unit_name || '',
    spNumber: doc.spNumber || doc.nomor_sp || '',
    validFrom: doc.validFrom || doc.issueDate || doc.tanggal_terbit || doc.legalizationDate || '',
    validUntil: doc.validUntil || doc.expiryDate || doc.berlaku_hingga || '',
    legalizationDate: doc.legalizationDate || doc.issueDate || doc.tanggal_terbit || '',
    fileUrl: doc.fileUrl || doc.file_url || '',
    fileName: doc.fileName || doc.file_name || '',
    verificationNotes: doc.verificationNotes || doc.verification_notes || doc.verifierNote || '',
  };
}

function matchesUnitServer(record: any, unit: any): boolean {
  if (!record || !unit) return false;
  const rId = getRecordScopeId(record);
  const uId = String(unit.id || '').trim();
  if (rId && uId && (rId.toLowerCase() === uId.toLowerCase() || slugifyId(rId) === slugifyId(uId))) {
    return true;
  }
  const rName = String(record.unitName || record.unit_name || record.organizer || '').trim().toLowerCase();
  const uName = String(unit.name || '').trim().toLowerCase();
  return !!rName && !!uName && (rName === uName || slugifyId(rName) === slugifyId(uName));
}

const SESSION_COOKIE_NAME = 'pac_nu_session';

function parseCookieToken(cookieHeader: string | undefined, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    if (part.slice(0, eqIdx).trim() === name) {
      const val = part.slice(eqIdx + 1).trim();
      try {
        return decodeURIComponent(val) || null;
      } catch {
        return val || null;
      }
    }
  }
  return null;
}

function isHttpsExpressReq(req: express.Request): boolean {
  const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
  if (proto === 'https') return true;
  if (proto === 'http') return false;
  return Boolean(req.secure);
}

function resolveServerCookieSameSiteAttrs(req: express.Request): string {
  const configured = String(process.env.SESSION_COOKIE_SAMESITE || '').trim().toLowerCase();
  if (configured === 'none') return 'SameSite=None; Partitioned';
  if (configured === 'lax') return 'SameSite=Lax';
  if (configured === 'strict') return 'SameSite=Strict';
  const secFetchSite = String(req.headers['sec-fetch-site'] || '').trim().toLowerCase();
  if (secFetchSite === 'cross-site') return 'SameSite=None; Partitioned';
  const origin = String(req.headers.origin || '').trim();
  if (origin) {
    try {
      const originHost = new URL(origin).hostname.toLowerCase().replace(/^www\./, '');
      const hostHeader = String(req.headers['x-forwarded-host'] || req.headers.host || '')
        .split(',')[0]
        .trim()
        .toLowerCase()
        .split(':')[0]
        .replace(/^www\./, '');
      if (originHost && hostHeader && originHost !== hostHeader) {
        return 'SameSite=None; Partitioned';
      }
    } catch {
      // fallback to Lax
    }
  }
  return 'SameSite=Lax';
}

function setSessionCookie(req: express.Request, res: express.Response, token: string): void {
  const maxAge = Math.floor(SESSION_TTL_MS / 1000);
  if (isHttpsExpressReq(req)) {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; ${resolveServerCookieSameSiteAttrs(req)}`
    );
  } else {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax`
    );
  }
}

function clearSessionCookie(req: express.Request, res: express.Response): void {
  if (isHttpsExpressReq(req)) {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; ${resolveServerCookieSameSiteAttrs(req)}`
    );
  } else {
    res.setHeader(
      'Set-Cookie',
      `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`
    );
  }
}

function extractBearer(req: express.Request): string | null {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    const token = header.slice(7).trim();
    if (token) return token;
  }
  const cookieToken = parseCookieToken(req.headers.cookie, SESSION_COOKIE_NAME);
  if (cookieToken && /^[a-f0-9]{32,128}$/i.test(cookieToken)) {
    return cookieToken;
  }
  return null;
}

function getSessionFromReq(req: express.Request): ServerSession | null {
  const token = extractBearer(req);
  if (!token) return null;
  const session = sessionsMap.get(token);
  if (!session) return null;
  if(req.headers['x-session-user'] && req.headers['x-session-user'] !== String(session.userId))return null;
  if (new Date(session.expiresAt).getTime() <= Date.now()) {
    sessionsMap.delete(token);
    return null;
  }
  return session;
}

function createSessionForUser(user: any, impersonatedBy?: string): ServerSession {
  const token = crypto.randomBytes(32).toString('hex');
  const scopeId = String(user.scopeId || user.targetUnitId || '').trim();
  const canonicalRole = normalizeCanonicalRole(user.role);
  const cleanPerms =
    canonicalRole === 'super_admin'
      ? undefined
      : user.permissions && typeof user.permissions === 'object'
      ? {
          readOnly: Boolean(user.permissions.readOnly),
          canCreate: user.permissions.canCreate !== false,
          canEdit: user.permissions.canEdit !== false,
          canDelete: user.permissions.canDelete !== false,
        }
      : undefined;
  const session: ServerSession = {
    token,
    userId: String(user.id),
    username: String(user.username),
    fullName: String(user.fullName || user.username),
    role: String(user.role || 'operator_ranting'),
    canonicalRole,
    scopeId,
    unitName: user.targetUnitName ? String(user.targetUnitName) : undefined,
    unitType: user.targetUnitType ? String(user.targetUnitType) : undefined,
    email: user.email ? String(user.email) : undefined,
    allowedTabs:
      canonicalRole !== 'super_admin' && Array.isArray(user.allowedTabs)
        ? user.allowedTabs.map((t: unknown) => String(t).trim()).filter(Boolean)
        : undefined,
    restrictedTabs:
      canonicalRole !== 'super_admin' && Array.isArray(user.restrictedTabs)
        ? user.restrictedTabs.map((t: unknown) => String(t).trim()).filter(Boolean)
        : undefined,
    permissions: cleanPerms,
    impersonatedBy,
    expiresAt: new Date(Date.now() + SESSION_TTL_MS).toISOString(),
  };
  sessionsMap.set(token, session);
  return session;
}

function filterCollectionBySession(key: string, data: any, session: ServerSession | null): any {
  if(key==='notifications') return visibleNotifications(data,session);
  if (key === 'users') {
    if (!isAdminSession(session)) return undefined;
    return Array.isArray(data) ? data.map(toSafePublicUser).filter(Boolean) : [];
  }
  if (key === 'logs') {
    if (!isAdminSession(session)) return undefined;
    return Array.isArray(data) ? data : [];
  }
  if (!Array.isArray(data)) return data;
  if (!session) {
    if (key === 'activities') {
      return data.filter((a: any) => !a?.publicationStatus || a.publicationStatus === 'PUBLISHED');
    }
    if (key === 'members' || key === 'spDocs' || key === 'notifications') return [];
    return data;
  }
  if (isAdminSession(session)) return data;

  const scopeId = session.scopeId;
  if (!scopeId) return [];
  switch (key) {
    case 'units':
      return data.filter((u: any) => String(u?.id || '') === scopeId);
    case 'officers':
    case 'members':
    case 'spDocs':
    case 'activities':
      return data.filter((r: any) => getRecordScopeId(r) === scopeId);
    case 'notifications':
      return data.filter(
        (n: any) =>
          n?.targetRole === 'all' ||
          n?.targetUnitId === scopeId ||
          n?.targetRole === session.role
      );
    default:
      return data;
  }
}

function mergeBranchScopedCollection(
  key: string,
  existing: any,
  incoming: any,
  session: ServerSession
): { ok: boolean; merged?: any[]; error?: string } {
  const scopeId = session.scopeId;
  if (!scopeId) return { ok: false, error: 'Akun operator tidak memiliki scopeId ranting.' };
  if (!Array.isArray(incoming)) return { ok: false, error: 'Payload tidak valid.' };

  for (const item of incoming) {
    const itemScope = key === 'units' ? String(item?.id || '').trim() : getRecordScopeId(item);
    if (itemScope && itemScope !== scopeId) {
      return {
        ok: false,
        error: `Akses ditolak (403): Tidak dapat mengubah data unit lain (${itemScope}).`,
      };
    }
  }

  const prevList = Array.isArray(existing) ? existing : [];
  const otherUnits = prevList.filter((item: any) => {
    const itemScope = key === 'units' ? String(item?.id || '').trim() : getRecordScopeId(item);
    return itemScope !== scopeId;
  });
  const ownUnits = incoming.map((item: any) => {
    if (key === 'units') {
      const prevUnit = prevList.find((u: any) => String(u?.id || '').trim() === scopeId);
      return {
        ...item,
        id: scopeId,
        name: prevUnit?.name || item?.name,
        activeStatus: prevUnit?.activeStatus ?? item?.activeStatus,
        statusNotes: prevUnit?.statusNotes ?? '',
      };
    }
    return {
      ...item,
      unitId: scopeId,
      ranting_id: scopeId,
      unitName: session.unitName || item?.unitName,
    };
  });
  const otherIds=new Set(otherUnits.map(x=>String(x.id)));
  if(ownUnits.some(x=>!x.id||otherIds.has(String(x.id)))) return {ok:false,error:'ID milik unit lain.'};
  const map = new Map(prevList.map((x:any)=>[String(x.id),x]));
  for(const x of ownUnits) map.set(String(x.id),{...map.get(String(x.id)),...x});
  return {ok:true,merged:[...map.values()]};
}

function hashIncomingUsers(incoming: unknown, existing: unknown): any[] {
  if (!Array.isArray(incoming)) return [];
  const prevList = Array.isArray(existing) ? existing : [];
  return incoming
    .filter((u) => u && typeof u === 'object')
    .map((u: any) => {
      const uId = String(u.id || '').trim();
      const uName = normalizeLoginIdentifier(u.username);
      const uEmail = normalizeLoginIdentifier(u.email);
      const prev = prevList.find((x: any) => {
        if (!x || typeof x !== 'object') return false;
        if (uId && String(x.id || '').trim() === uId) return true;
        if (uName && normalizeLoginIdentifier(x.username) === uName) return true;
        if (uEmail && normalizeLoginIdentifier(x.email) === uEmail) return true;
        return false;
      });
      const next: any = { ...u };
      if (u.username !== undefined) next.username = normalizeLoginIdentifier(u.username);
      if (u.email !== undefined) next.email = normalizeLoginIdentifier(u.email);
      const prevHash = prev ? getStoredPassword(prev) : '';
      if (u.password && typeof u.password === 'string' && u.password.trim()) {
        next.passwordHash = hashPasswordPbkdf2Node(u.password);
      } else if (!next.passwordHash && prevHash) {
        if (
          prevHash.startsWith('pbkdf2$') ||
          prevHash.startsWith('scrypt$') ||
          prevHash.startsWith('sha256$')
        ) {
          next.passwordHash = prevHash;
        } else {
          next.passwordHash = hashPasswordPbkdf2Node(prevHash);
        }
      }
      delete next.password;
      delete next.password_hash;
      return next;
    });
}

async function readUsersFromSql(): Promise<any[]> {
  const row = await getCollectionByKey('users');
  if (!row?.dataJson) return [];
  try {
    const parsed = JSON.parse(row.dataJson);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

async function syncOfficersArrayToRelational(data: unknown) {
  if (!Array.isArray(data)) return;
  for (const off of data) {
    if (off && off.id && off.fullName) {
      await upsertOfficerInSql({
        id: String(off.id),
        fullName: String(off.fullName),
        nia: off.nia ? String(off.nia) : undefined,
        position: String(off.position || 'Pengurus'),
        department: off.department ? String(off.department) : undefined,
        organization: String(off.organization || 'IPNU'),
        phone: off.phone ? String(off.phone) : undefined,
        email: off.email ? String(off.email) : undefined,
        photoUrl: off.photoUrl || off.avatar ? String(off.photoUrl || off.avatar) : undefined,
        period: off.period ? String(off.period) : undefined,
        status: off.status ? String(off.status) : 'Aktif',
        unitId: off.unitId || off.ranting_id ? String(off.unitId || off.ranting_id) : undefined,
        unitName: off.unitName ? String(off.unitName) : undefined,
        orderIndex: typeof off.orderIndex === 'number' ? off.orderIndex : 1,
        bio: off.bio || off.description ? String(off.bio || off.description) : undefined,
      });
    }
  }
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '15mb' }));
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/')) {
      res.setHeader('Cache-Control', 'no-store');
      // Lightweight CSRF guard for cookie-authenticated state-changing requests
      const isMutation = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
      const isAuthEntry = req.path === '/api/auth/login' || req.path === '/api/auth/admin-reset-password';
      const hasBearer = Boolean((req.headers.authorization || '').startsWith('Bearer '));
      const hasCookie = Boolean(parseCookieToken(req.headers.cookie, SESSION_COOKIE_NAME));
      if (isMutation && !isAuthEntry && !hasBearer && hasCookie) {
        const origin = String(req.headers.origin || '');
        const host = String(req.headers.host || '');
        const hasXhr = req.headers['x-requested-with'] === 'XMLHttpRequest';
        let originMatches = true;
        if (origin && host) {
          try {
            originMatches = new URL(origin).host === host;
          } catch {
            originMatches = false;
          }
        }
        if (!hasXhr && !originMatches) {
          return res.status(403).json({ error: 'Permintaan lintas situs tidak diizinkan (CSRF).' });
        }
      }
    }
    next();
  });

  // Server-side login endpoint (universal PBKDF2 + legacy scrypt/sha256/plaintext migration)
  app.post('/api/auth/login', async (req, res) => {
    try {
      const cleanUser = normalizeLoginIdentifier(
        req.body?.username || req.body?.email || req.body?.id || req.body?.identifier
      );
      const password = String(req.body?.password ?? '');
      if (!cleanUser || !password) {
        return res.status(400).json({ ok: false, error: 'Username dan password wajib diisi.' });
      }
      const users = await readUsersFromSql();
      if (users.length === 0) {
        return res.status(401).json({ ok: false, error: 'Data akun belum tersedia di server.' });
      }
      const idx = users.findIndex((u: any) => matchesUserRecord(u, cleanUser));
      if (idx === -1) {
        return res.status(401).json({ ok: false, error: 'Username atau password salah.' });
      }
      const user = users[idx];
      if (isUserAccountDisabled(user)) {
        return res.status(403).json({ ok: false, error: 'Akun sedang dinonaktifkan.' });
      }
      const storedPw = getStoredPassword(user);
      if (!verifyPassword(password, storedPw)) {
        return res.status(401).json({ ok: false, error: 'Username atau password salah.' });
      }
      const updatedUser: any = {
        ...user,
        lastLogin: new Date().toISOString().replace('T', ' ').substring(0, 16),
      };
      if (needsPasswordRehash(storedPw) || user.password || user.password_hash) {
        updatedUser.passwordHash = hashPasswordPbkdf2Node(password);
        delete updatedUser.password;
        delete updatedUser.password_hash;
      }
      const nextUsers = [...users];
      nextUsers[idx] = updatedUser;
      await upsertCollection('users', nextUsers);

      const session = createSessionForUser(updatedUser);
      setSessionCookie(req, res, session.token);
      res.json({
        ok: true,
        token: session.token,
        expiresAt: session.expiresAt,
        user: toSafePublicUser(updatedUser),
        role: session.canonicalRole,
        scopeId: session.scopeId,
      });
    } catch (error: any) {
      res.status(500).json({ ok: false, error: error?.message || 'Gagal autentikasi.' });
    }
  });

  // Secret-protected server-side super_admin password reset endpoint
  app.post('/api/auth/admin-reset-password', async (req, res) => {
    const disableFlag = String(process.env.DISABLE_ADMIN_RESET || '').trim().toLowerCase();
    if (disableFlag === 'true' || disableFlag === '1' || disableFlag === 'yes') {
      return res.status(403).json({
        ok: false,
        code: 'ADMIN_RESET_DISABLED',
        error: 'Endpoint reset password darurat sedang dinonaktifkan (DISABLE_ADMIN_RESET=true).',
      });
    }
    if (req.query && Object.prototype.hasOwnProperty.call(req.query, 'token')) {
      return res.status(400).json({
        ok: false,
        error: 'Token reset dilarang dikirim melalui query URL. Gunakan header X-Admin-Reset-Token.',
      });
    }
    const configuredToken = String(process.env.ADMIN_RESET_TOKEN || '').trim();
    if (!configuredToken) {
      return res.status(503).json({
        ok: false,
        error: 'Endpoint reset password dinonaktifkan (ADMIN_RESET_TOKEN belum diatur).',
      });
    }
    const providedToken = String(req.headers['x-admin-reset-token'] || '').trim();
    if (!providedToken || !timingSafeEqualStr(providedToken, configuredToken)) {
      return res.status(401).json({ ok: false, error: 'Token otorisasi tidak valid.' });
    }
    const newPassword = String(req.body?.newPassword ?? '');
    if (newPassword.length < 6) {
      return res.status(400).json({ ok: false, error: 'Password baru minimal 6 karakter.' });
    }
    const normalizedUsername = normalizeAccountUsername(req.body?.username);
    const hasExplicitUsername = Boolean(normalizedUsername);
    const targetUsername = normalizedUsername || 'adminsuper';
    const rawUsers = await readUsersFromSql();
    const passwordHash = hashPasswordPbkdf2Node(newPassword);
    const nowIso = new Date().toISOString();

    const matchedEntries: Array<{ idx: number; user: any }> = [];
    for (let i = 0; i < rawUsers.length; i++) {
      const u = rawUsers[i];
      if (!u || typeof u !== 'object') continue;
      const uName = normalizeAccountUsername(u.username);
      const uId = normalizeLoginIdentifier(u.id);
      const match =
        (Boolean(uName) && uName === targetUsername) ||
        (hasExplicitUsername && (uId === targetUsername || matchesUserRecord(u, targetUsername))) ||
        (!hasExplicitUsername && normalizeCanonicalRole(u.role) === 'super_admin');
      if (match) matchedEntries.push({ idx: i, user: u });
    }
    if (matchedEntries.length === 0 && !hasExplicitUsername) {
      const defIdx = rawUsers.findIndex((u: any) => String(u?.id || '').trim() === 'user-superadmin');
      if (defIdx !== -1) matchedEntries.push({ idx: defIdx, user: rawUsers[defIdx] });
    }

    if (matchedEntries.length === 0) {
      const hasDefaultId = rawUsers.some((u: any) => String(u?.id || '').trim() === 'user-superadmin');
      const createdUser: any = {
        id: hasDefaultId ? `user-superadmin-${Date.now()}` : 'user-superadmin',
        username: targetUsername,
        fullName: String(req.body?.fullName || 'Super Admin PAC').trim() || 'Super Admin PAC',
        role: 'super_admin',
        isActive: true,
        passwordHash,
        passwordUpdatedAt: nowIso,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      delete createdUser.password;
      delete createdUser.password_hash;
      await upsertCollection('users', [...rawUsers, createdUser]);
      invalidatePublicStateCache();
      for (const [tok, sess] of sessionsMap.entries()) {
        if (sess.userId === String(createdUser.id)) sessionsMap.delete(tok);
      }
      return res.json({
        ok: true,
        created: true,
        id: createdUser.id,
        username: createdUser.username,
        role: 'super_admin',
        removedDuplicateIds: [],
        updatedAt: createdUser.passwordUpdatedAt,
        message: `Akun super_admin "${createdUser.username}" berhasil dibuat dan disimpan.`,
      });
    }

    const primaryEntry =
      matchedEntries.find((m) => String(m.user?.id || '').trim() === 'user-superadmin') ||
      matchedEntries.find((m) => normalizeCanonicalRole(m.user?.role) === 'super_admin') ||
      matchedEntries[0];
    const existingPrimary = primaryEntry.user && typeof primaryEntry.user === 'object' ? primaryEntry.user : {};
    const metaKeys = [
      'fullName',
      'email',
      'phone',
      'avatar',
      'scopeId',
      'targetUnitId',
      'targetUnitName',
      'targetUnitType',
      'unitPenugasan',
      'createdAt',
      'lastLogin',
    ];
    const mergedMeta: Record<string, any> = {};
    for (const rec of [
      existingPrimary,
      ...matchedEntries.filter((m) => m !== primaryEntry).map((m) => m.user),
    ]) {
      if (!rec || typeof rec !== 'object') continue;
      for (const k of metaKeys) {
        if (
          (mergedMeta[k] === undefined || mergedMeta[k] === null || mergedMeta[k] === '') &&
          rec[k] !== undefined &&
          rec[k] !== null &&
          String(rec[k]).trim() !== ''
        ) {
          mergedMeta[k] = rec[k];
        }
      }
    }
    const resolvedId = String(existingPrimary.id || '').trim() || 'user-superadmin';
    const resolvedUsername = hasExplicitUsername
      ? targetUsername
      : normalizeAccountUsername(existingPrimary.username) || 'adminsuper';
    const removedDuplicateIds: string[] = [];
    for (const m of matchedEntries) {
      if (m === primaryEntry) continue;
      const dupId = String(m.user?.id || '').trim();
      if (dupId && dupId !== resolvedId) removedDuplicateIds.push(dupId);
    }

    const updatedUser: any = {
      ...existingPrimary,
      ...mergedMeta,
      id: resolvedId,
      username: resolvedUsername,
      fullName:
        String(req.body?.fullName || '').trim() ||
        String(mergedMeta.fullName || existingPrimary.fullName || 'Super Admin PAC').trim(),
      role: 'super_admin',
      isActive: true,
      passwordHash,
      passwordUpdatedAt: nowIso,
      updatedAt: nowIso,
    };
    delete updatedUser.password;
    delete updatedUser.password_hash;

    const matchedIndices = new Set(matchedEntries.map((m) => m.idx));
    const keptIds = new Set([resolvedId]);
    const nextUsers: any[] = [];
    for (let i = 0; i < rawUsers.length; i++) {
      const cur = rawUsers[i];
      if (i === primaryEntry.idx) {
        nextUsers.push(updatedUser);
        continue;
      }
      if (matchedIndices.has(i)) continue;
      const curId = String(cur?.id || '').trim();
      const curUser = normalizeAccountUsername(cur?.username);
      if (curUser && curUser === resolvedUsername) {
        if (curId && curId !== resolvedId) removedDuplicateIds.push(curId);
        continue;
      }
      if (curId && keptIds.has(curId)) continue;
      if (curId) keptIds.add(curId);
      nextUsers.push(cur);
    }

    await upsertCollection('users', nextUsers);
    invalidatePublicStateCache();
    const revokedIds = new Set([resolvedId, ...removedDuplicateIds]);
    for (const [tok, sess] of sessionsMap.entries()) {
      if (revokedIds.has(sess.userId)) sessionsMap.delete(tok);
    }
    res.json({
      ok: true,
      created: false,
      id: updatedUser.id,
      username: updatedUser.username,
      role: 'super_admin',
      removedDuplicateIds,
      updatedAt: updatedUser.passwordUpdatedAt,
      message:
        removedDuplicateIds.length > 0
          ? `Password admin berhasil direset, ${removedDuplicateIds.length} record duplikat digabung/dihapus, dan sesi lama telah dicabut.`
          : 'Password admin berhasil direset dan sesi lama telah dicabut.',
    });
  });

  // Public non-PII lookup returning ONLY { unitId, username } for active branch operators
  app.get('/api/auth/unit-usernames', async (_req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const users = await readUsersFromSql();
      const hints: { unitId: string; username: string }[] = [];
      const seen = new Set<string>();
      for (const u of Array.isArray(users) ? users : []) {
        if (!u || u.isActive === false) continue;
        const role = String(u.role || '').toLowerCase();
        if (role !== 'operator_ranting' && role !== 'user_ranting' && role !== 'user_pk') continue;
        const unitId = String(u.scopeId || u.targetUnitId || '').trim();
        const username = String(u.username || '').trim();
        if (!unitId || !username || seen.has(unitId)) continue;
        seen.add(unitId);
        hints.push({ unitId, username });
      }
      return res.json({ ok: true, hints });
    } catch {
      return res.json({ ok: true, hints: [] });
    }
  });

  // Update single user account (PUT / PATCH /api/users/:id)
  const handleUpdateUser = async (req: express.Request, res: express.Response) => {
    const session = getSessionFromReq(req);
    if (!session) {
      return res.status(401).json({ ok: false, error: 'Autentikasi diperlukan (401).' });
    }
    const callerIsSuper = isSuperAdminSession(session);
    if (!callerIsSuper && (!isAdminSession(session) || !canSessionAccessTab(session, 'user-management'))) {
      return res.status(403).json({
        ok: false,
        error: 'Akses ditolak (403): Anda tidak memiliki izin mengelola akun pengguna.',
      });
    }
    try {
      const targetId = decodeURIComponent(String(req.params.id || '')).trim();
      const body = req.body && typeof req.body === 'object' ? req.body : null;
      if (!body) {
        return res.status(400).json({ ok: false, error: 'Format payload JSON tidak valid.' });
      }
      const users = await readUsersFromSql();
      const idx = users.findIndex((u: any) => String(u?.id || '').trim() === targetId);
      if (idx === -1) {
        return res.status(404).json({ ok: false, error: 'Akun pengguna tidak ditemukan.' });
      }
      const existingUser = users[idx] && typeof users[idx] === 'object' ? users[idx] : {};
      const prevRoleRaw = String(existingUser.role || 'user_ranting').trim().toLowerCase();
      const prevRoleCanon = normalizeCanonicalRole(prevRoleRaw);

      if (!callerIsSuper && prevRoleCanon === 'super_admin') {
        return res.status(403).json({
          ok: false,
          error: 'Akses ditolak (403): Hanya Super Admin yang dapat mengubah akun Super Admin.',
        });
      }

      const nextRoleRaw = Object.prototype.hasOwnProperty.call(body, 'role')
        ? String(body.role || '').trim().toLowerCase()
        : prevRoleRaw;
      if (!VALID_USER_ROLES.has(nextRoleRaw)) {
        return res.status(400).json({ ok: false, error: `Role "${nextRoleRaw}" tidak valid.` });
      }
      if (!callerIsSuper && normalizeCanonicalRole(nextRoleRaw) === 'super_admin') {
        return res.status(403).json({
          ok: false,
          error: 'Akses ditolak (403): Hanya Super Admin yang dapat menetapkan peran Super Admin.',
        });
      }

      const nextIsActive =
        body.isActive !== undefined ? Boolean(body.isActive) : existingUser.isActive !== false;
      const safety = validateSuperAdminSafetyServer(users, existingUser, nextRoleRaw, nextIsActive, session);
      if (!safety.ok) {
        return res.status(safety.status || 409).json({
          ok: false,
          code: safety.code,
          error: safety.error,
        });
      }

      const nextUsername =
        body.username !== undefined
          ? normalizeAccountUsername(body.username)
          : normalizeAccountUsername(existingUser.username);
      if (!nextUsername) {
        return res.status(400).json({ ok: false, error: 'Username tidak boleh kosong.' });
      }
      const dupUser = users.find(
        (u: any, i: number) => i !== idx && normalizeAccountUsername(u?.username) === nextUsername
      );
      if (dupUser) {
        return res.status(409).json({
          ok: false,
          code: 'DUPLICATE_USERNAME',
          error: `Username "${nextUsername}" sudah digunakan oleh akun lain (${dupUser.fullName || dupUser.id}).`,
        });
      }

      const hasAccessChange =
        body.allowedTabs !== undefined ||
        body.restrictedTabs !== undefined ||
        body.permissions !== undefined ||
        body.accessNotes !== undefined;
      if (hasAccessChange && !callerIsSuper) {
        return res.status(403).json({
          ok: false,
          error: 'Akses ditolak (403): Hanya Super Admin yang dapat mengatur pembatasan akses per akun.',
        });
      }

      const unitsRow = await getCollectionByKey('units');
      const unitsList = unitsRow?.dataJson ? JSON.parse(unitsRow.dataJson) : [];
      const unitInfo = resolveUnitAssignmentServer(unitsList, body, nextRoleRaw, existingUser);
      if (isBranchUserRoleServer(nextRoleRaw) && !unitInfo.targetUnitId) {
        return res.status(400).json({
          ok: false,
          error: 'Unit Penugasan / Ranting wajib dipilih untuk role Ranting/PK.',
        });
      }

      const nowIso = new Date().toISOString();
      const updatedUser: any = {
        ...existingUser,
        username: nextUsername,
        fullName:
          body.fullName !== undefined
            ? String(body.fullName || '').trim() || existingUser.fullName || nextUsername
            : existingUser.fullName,
        role: nextRoleRaw,
        isActive: nextIsActive,
        email: body.email !== undefined ? String(body.email || '').trim() || undefined : existingUser.email,
        phone: body.phone !== undefined ? String(body.phone || '').trim() || undefined : existingUser.phone,
        scopeId: unitInfo.scopeId,
        targetUnitId: unitInfo.targetUnitId,
        targetUnitName: unitInfo.targetUnitName,
        targetUnitType: unitInfo.targetUnitType,
        unitPenugasan: unitInfo.unitPenugasan,
        updatedAt: nowIso,
      };

      if (callerIsSuper) {
        if (body.allowedTabs !== undefined) updatedUser.allowedTabs = body.allowedTabs;
        if (body.restrictedTabs !== undefined) updatedUser.restrictedTabs = body.restrictedTabs;
        if (body.permissions !== undefined) updatedUser.permissions = body.permissions;
        if (body.accessNotes !== undefined) updatedUser.accessNotes = body.accessNotes;
      }

      let passwordChanged = false;
      if (typeof body.password === 'string' && body.password.trim().length > 0) {
        const cleanPw = body.password.trim();
        if (cleanPw.length < 4) {
          return res.status(400).json({ ok: false, error: 'Kata sandi minimal 4 karakter.' });
        }
        updatedUser.passwordHash = hashPasswordPbkdf2Node(cleanPw);
        updatedUser.passwordUpdatedAt = nowIso;
        passwordChanged = true;
      }
      delete updatedUser.password;
      delete updatedUser.password_hash;

      const nextUsers = [...users];
      nextUsers[idx] = updatedUser;
      await upsertCollection('users', nextUsers);
      invalidatePublicStateCache();

      const prevUsername = normalizeAccountUsername(existingUser.username);
      const prevScope = String(existingUser.scopeId || existingUser.targetUnitId || '').trim();
      const nextScope = String(updatedUser.scopeId || updatedUser.targetUnitId || '').trim();
      const identityOrAccessChanged =
        passwordChanged ||
        !nextIsActive ||
        prevRoleRaw !== nextRoleRaw ||
        prevUsername !== nextUsername ||
        prevScope !== nextScope ||
        hasAccessChange;

      const isSelf =
        String(updatedUser.id) === String(session.userId) ||
        prevUsername === normalizeAccountUsername(session.username);
      if (!isSelf && identityOrAccessChanged) {
        for (const [tok, sess] of sessionsMap.entries()) {
          if (sess.userId === String(updatedUser.id)) sessionsMap.delete(tok);
        }
      } else if (
        isSelf &&
        (identityOrAccessChanged ||
          String(updatedUser.fullName || '') !== String(existingUser.fullName || '') ||
          String(updatedUser.email || '') !== String(existingUser.email || ''))
      ) {
        const oldTok = extractBearer(req);
        if (passwordChanged) {
          for (const [tok, sess] of sessionsMap.entries()) {
            if (sess.userId === String(updatedUser.id)) sessionsMap.delete(tok);
          }
        } else if (oldTok) {
          sessionsMap.delete(oldTok);
        }
        const refreshed = createSessionForUser(updatedUser, session.impersonatedBy);
        setSessionCookie(req, res, refreshed.token);
        return res.json({
          ok: true,
          token: refreshed.token,
          expiresAt: refreshed.expiresAt,
          user: toSafePublicUser(updatedUser),
          version: String(stateRevision),
          updatedAt: nowIso,
          message: `Akun "${updatedUser.username}" berhasil diperbarui.`,
        });
      }

      return res.json({
        ok: true,
        user: toSafePublicUser(updatedUser),
        version: String(stateRevision),
        updatedAt: nowIso,
        message: `Akun "${updatedUser.username}" berhasil diperbarui.`,
      });
    } catch (err: any) {
      return res.status(500).json({ ok: false, error: err?.message || 'Gagal memperbarui akun pengguna.' });
    }
  };
  app.put('/api/users/:id', handleUpdateUser);
  app.patch('/api/users/:id', handleUpdateUser);

  // Authenticated self-service account settings update (super_admin & admin_pac)
  app.post('/api/auth/account', async (req, res) => {
    const session = getSessionFromReq(req);
    if (!session) {
      return res.status(401).json({ ok: false, error: 'Autentikasi diperlukan (401).' });
    }
    if (!isAdminSession(session)) {
      return res.status(403).json({
        ok: false,
        error: 'Akses ditolak (403): Hanya super_admin atau admin_pac yang dapat mengubah pengaturan akun.',
      });
    }
    try {
      const currentPassword = String(req.body?.currentPassword ?? '');
      if (!currentPassword) {
        return res.status(400).json({ ok: false, error: 'Kata sandi saat ini wajib diisi untuk verifikasi.' });
      }
      const users = await readUsersFromSql();
      if (users.length === 0) {
        return res.status(404).json({ ok: false, error: 'Data akun belum tersedia di server.' });
      }
      const idx = users.findIndex((u: any) => String(u?.id || '').trim() === session.userId);
      if (idx === -1) {
        return res.status(404).json({ ok: false, error: 'Akun pengguna tidak ditemukan.' });
      }
      const target = users[idx];
      if (isUserAccountDisabled(target)) {
        return res.status(403).json({ ok: false, error: 'Akun sedang dinonaktifkan.' });
      }
      const storedPw = getStoredPassword(target);
      if (!verifyPassword(currentPassword, storedPw)) {
        return res.status(401).json({ ok: false, error: 'Kata sandi saat ini tidak sesuai.' });
      }

      const updatedUser: any = { ...target };
      let hasChanges = false;

      if (req.body?.newUsername !== undefined) {
        const cleanUsername = normalizeLoginIdentifier(req.body.newUsername);
        if (!/^[a-z0-9._-]{3,40}$/.test(cleanUsername)) {
          return res.status(400).json({
            ok: false,
            error: 'Username baru harus 3–40 karakter (huruf kecil, angka, titik, garis bawah, atau tanda hubung).',
          });
        }
        const dupUser = users.some(
          (u: any, i: number) => i !== idx && normalizeLoginIdentifier(u?.username) === cleanUsername
        );
        if (dupUser) {
          return res.status(409).json({ ok: false, error: 'Username tersebut sudah digunakan akun lain.' });
        }
        if (cleanUsername !== normalizeLoginIdentifier(target.username)) {
          hasChanges = true;
        }
        updatedUser.username = cleanUsername;
      }

      if (req.body?.newFullName !== undefined) {
        const cleanName = String(req.body.newFullName || '').trim().slice(0, 120);
        if (cleanName.length < 2) {
          return res.status(400).json({ ok: false, error: 'Nama lengkap minimal 2 karakter.' });
        }
        if (cleanName !== String(target.fullName || '').trim()) {
          updatedUser.fullName = cleanName;
          hasChanges = true;
        }
      }

      if (req.body?.newEmail !== undefined) {
        const cleanEmail = normalizeLoginIdentifier(req.body.newEmail);
        if (cleanEmail) {
          if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
            return res.status(400).json({ ok: false, error: 'Format alamat email tidak valid.' });
          }
          const dupEmail = users.some(
            (u: any, i: number) => i !== idx && normalizeLoginIdentifier(u?.email) === cleanEmail
          );
          if (dupEmail) {
            return res.status(409).json({ ok: false, error: 'Email tersebut sudah digunakan akun lain.' });
          }
        }
        if (cleanEmail !== normalizeLoginIdentifier(target.email)) {
          updatedUser.email = cleanEmail;
          hasChanges = true;
        }
      }

      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
      let passwordChanged = false;
      if (newPassword.length > 0) {
        if (newPassword.length < 6) {
          return res.status(400).json({ ok: false, error: 'Kata sandi baru minimal 6 karakter.' });
        }
        updatedUser.passwordHash = hashPasswordPbkdf2Node(newPassword);
        updatedUser.passwordUpdatedAt = new Date().toISOString();
        delete updatedUser.password;
        delete updatedUser.password_hash;
        passwordChanged = true;
        hasChanges = true;
      }

      if (!hasChanges) {
        return res.status(400).json({ ok: false, error: 'Tidak ada perubahan data akun yang disimpan.' });
      }

      const nextUsers = [...users];
      nextUsers[idx] = updatedUser;
      await upsertCollection('users', nextUsers);

      const oldToken = extractBearer(req);
      if (passwordChanged) {
        for (const [tok, sess] of sessionsMap.entries()) {
          if (sess.userId === String(target.id)) sessionsMap.delete(tok);
        }
      } else if (oldToken) {
        sessionsMap.delete(oldToken);
      }

      const nextSession = createSessionForUser(updatedUser, session.impersonatedBy);
      setSessionCookie(req, res, nextSession.token);

      res.json({
        ok: true,
        token: nextSession.token,
        expiresAt: nextSession.expiresAt,
        user: toSafePublicUser(updatedUser),
      });
    } catch (error: any) {
      res.status(500).json({ ok: false, error: error?.message || 'Gagal memperbarui pengaturan akun.' });
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    const token = extractBearer(req);
    if (token) sessionsMap.delete(token);
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', async (req, res) => {
    const session = getSessionFromReq(req);
    if (!session) {
      return res.status(401).json({ error: 'Sesi tidak valid atau telah berakhir' });
    }
    const users = await readUsersFromSql();
    const matched = users.find((u: any) => String(u?.id) === session.userId);
    if (users.length > 0 && (!matched || isUserAccountDisabled(matched))) {
      const tok = extractBearer(req);
      if (tok) sessionsMap.delete(tok);
      clearSessionCookie(req, res);
      return res.status(401).json({ error: 'Akun tidak aktif atau sesi telah berakhir' });
    }
    const liveRole = matched ? normalizeCanonicalRole(matched.role) : session.canonicalRole;
    const liveScopeId = matched
      ? String(matched.scopeId || matched.targetUnitId || '').trim()
      : session.scopeId;
    res.json({
      ok: true,
      user: matched
        ? toSafePublicUser(matched)
        : toSafePublicUser({ ...session, id: session.userId, isActive: true }),
      role: liveRole,
      scopeId: liveScopeId,
      impersonatedBy: session.impersonatedBy || null,
    });
  });

  // Switch role strictly restricted to super_admin
  app.post('/api/auth/switch-role', async (req, res) => {
    const session = getSessionFromReq(req);
    if (!session) {
      return res.status(401).json({ error: 'Autentikasi diperlukan (401)' });
    }
    if (!isSuperAdminSession(session) && !session.impersonatedBy) {
      return res.status(403).json({
        error: 'Akses ditolak (403): Hanya super_admin yang diizinkan berganti perspektif akun.',
      });
    }
    try {
      const targetUserId = String(req.body?.targetUserId || '').trim();
      const users = await readUsersFromSql();
      const target = users.find((u: any) => String(u?.id) === targetUserId);
      if (!target) {
        return res.status(404).json({ error: 'Akun tujuan tidak ditemukan' });
      }
      const rootAdminId = session.impersonatedBy || session.userId;
      const nextSession = createSessionForUser(
        target,
        String(target.id) === rootAdminId ? undefined : rootAdminId
      );
      setSessionCookie(req, res, nextSession.token);
      res.json({
        ok: true,
        token: nextSession.token,
        expiresAt: nextSession.expiresAt,
        user: toSafePublicUser(target),
        role: nextSession.canonicalRole,
        scopeId: nextSession.scopeId,
        impersonatedBy: nextSession.impersonatedBy || null,
      });
    } catch (error: any) {
      res.status(500).json({ error: error?.message || 'Gagal beralih akun' });
    }
  });

  // Authenticated Firebase user profile sync to SQL
  app.post('/api/auth/sync', requireAuth, async (req: AuthRequest, res) => {
    try {
      const uid = req.user?.uid;
      const email = req.user?.email || 'user@pelajarnu.id';
      const name = req.user?.name || req.body?.fullName;
      if (!uid) {
        return res.status(400).json({ error: 'Missing user UID' });
      }
      const dbUser = await getOrCreateUser(uid, email, name);
      res.json({ user: dbUser });
    } catch (error: any) {
      console.error('Failed to sync user:', error);
      res.status(500).json({ error: error.message || 'Failed to sync user' });
    }
  });

  const MAX_DATA_URI_LENGTH = 16 * 1024;
  const findOversizedDataUri = (value: unknown, currentPath = 'root'): string | null => {
    if (typeof value === 'string') {
      if (value.length > MAX_DATA_URI_LENGTH && value.startsWith('data:')) {
        return currentPath;
      }
      return null;
    }
    if (Array.isArray(value)) {
      for (let i = 0; i < value.length; i++) {
        const hit = findOversizedDataUri(value[i], `${currentPath}[${i}]`);
        if (hit) return hit;
      }
      return null;
    }
    if (value && typeof value === 'object') {
      for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
        const hit = findOversizedDataUri(v, `${currentPath}.${k}`);
        if (hit) return hit;
      }
    }
    return null;
  };

  const isAllowedGasUrl = (rawUrl: string): boolean => {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'https:') return false;
      return (
        parsed.hostname === 'script.google.com' ||
        parsed.hostname === 'script.googleusercontent.com'
      );
    } catch {
      return false;
    }
  };

  const isSafeHttpUrl = (val: unknown): val is string => {
    if (typeof val !== 'string' || !val.trim()) return false;
    try {
      const parsed = new URL(val);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  };

  const handleVersionRequest = (req: express.Request, res: express.Response) => {
    const session = getSessionFromReq(req);
    const version = String(stateRevision);
    const etag = `"v-${version}"`;
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('ETag', etag);
    res.setHeader('X-State-Version', version);
    res.setHeader('X-State-Updated-At', stateUpdatedAt);
    res.json({
      ok: true,
      version,
      updatedAt: stateUpdatedAt,
      role: session ? session.canonicalRole : 'public',
      scopeId: session ? session.scopeId : null,
      checkedAt: new Date().toISOString(),
    });
  };
  app.get('/api/version', handleVersionRequest);
  app.get('/api/state/version', handleVersionRequest);

  app.post('/api/media/upload', async (req, res) => {
    try {
      const session = getSessionFromReq(req);
      if (!session) {
        return res.status(401).json({ ok: false, error: 'Unauthorized' });
      }
      const gasUrl = String(process.env.GAS_UPLOAD_URL || '').trim();
      const gasSecret = String(process.env.GAS_UPLOAD_SECRET || '').trim();
      if (!gasUrl || !gasSecret) {
        return res.status(503).json({
          ok: false,
          code: 'GAS_CONFIG_INVALID',
          error: 'GAS_UPLOAD_URL atau GAS_UPLOAD_SECRET belum diatur pada environment server.',
        });
      }
      if (!isAllowedGasUrl(gasUrl)) {
        return res.status(503).json({
          ok: false,
          code: 'GAS_CONFIG_INVALID',
          error: 'Konfigurasi GAS_UPLOAD_URL tidak valid (wajib HTTPS script.google.com).',
        });
      }

      const contentType = String(req.headers['content-type'] || '');
      if (!contentType.toLowerCase().includes('multipart/form-data')) {
        return res.status(400).json({ ok: false, error: 'Format multipart/form-data diperlukan.' });
      }

      const chunks: Buffer[] = [];
      let totalBytes = 0;
      const HARD_LIMIT = 6 * 1024 * 1024;
      for await (const chunk of req) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        totalBytes += buf.length;
        if (totalBytes > HARD_LIMIT) {
          return res.status(413).json({ ok: false, error: 'Ukuran request melebihi batas (6 MB).' });
        }
        chunks.push(buf);
      }

      const rawBody = Buffer.concat(chunks);
      const parsedForm = await new Response(rawBody, {
        headers: { 'Content-Type': contentType },
      }).formData();

      const file = parsedForm.get('file');
      const folder = String(parsedForm.get('folder') || 'gallery').trim().toLowerCase();
      const entityId = slugifyId(String(parsedForm.get('entityId') || 'item')) || 'item';

      const allowedFolders = new Set(['avatars', 'news', 'gallery', 'sp-docs']);
      if (!allowedFolders.has(folder)) {
        return res.status(400).json({ ok: false, error: 'Folder media tidak valid.' });
      }
      if ((folder === 'avatars' || folder === 'news') && !isAdminSession(session)) {
        return res.status(403).json({ ok: false, error: 'Akses upload ditolak (403).' });
      }
      if (!file || typeof (file as File).arrayBuffer !== 'function') {
        return res.status(400).json({ ok: false, error: 'File wajib dikirim (field: file).' });
      }

      const uploadedFile = file as File;
      const mime = String(uploadedFile.type || '').toLowerCase();
      const extMap: Record<string, string> = {
        'image/webp': 'webp',
        'image/jpeg': 'jpg',
        'image/png': 'png',
        'application/pdf': 'pdf',
      };
      const ext = extMap[mime];
      const allowedExt =
        folder === 'sp-docs'
          ? new Set(['pdf', 'jpg', 'png', 'webp'])
          : new Set(['webp', 'jpg', 'png']);
      if (!ext || !allowedExt.has(ext)) {
        return res.status(400).json({ ok: false, error: 'Tipe file tidak diizinkan.' });
      }

      const maxBytes = folder === 'sp-docs' ? 5 * 1024 * 1024 : 2 * 1024 * 1024;
      if (uploadedFile.size > maxBytes) {
        return res.status(413).json({
          ok: false,
          error: `Ukuran file melebihi batas (${folder === 'sp-docs' ? '5 MB' : '2 MB'}).`,
        });
      }

      const scopePart = isAdminSession(session) ? 'shared' : slugifyId(session.scopeId || '');
      if (!scopePart) {
        return res.status(403).json({
          ok: false,
          error: 'Akses ditolak (403): Akun tidak memiliki scopeId unit.',
        });
      }

      const fileBuf = Buffer.from(await uploadedFile.arrayBuffer());
      const base64 = fileBuf.toString('base64');
      const safeFilename = `${scopePart}-${entityId}-${Date.now()}.${ext}`;

      let gasRes: globalThis.Response;
      try {
        gasRes = await fetch(gasUrl, {
          method: 'POST',
          redirect: 'follow',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'upload_media',
            secret: gasSecret,
            folder,
            scopePart,
            entityId,
            filename: safeFilename,
            mimeType: mime,
            base64,
          }),
        });
      } catch (fetchErr: any) {
        return res.status(502).json({
          ok: false,
          code: 'GAS_UPSTREAM_UNREACHABLE',
          error: `Gagal menghubungi upstream Google Apps Script: ${fetchErr?.message || 'network error'}`,
        });
      }

      const rawText = await gasRes.text().catch(() => '');
      let gasData: any = null;
      try {
        gasData = rawText ? JSON.parse(rawText) : null;
      } catch {
        gasData = null;
      }

      if (!gasData || typeof gasData !== 'object') {
        const preview = rawText.replace(/\s+/g, ' ').trim().slice(0, 160);
        return res.status(502).json({
          ok: false,
          code: 'GAS_UPSTREAM_INVALID_RESPONSE',
          upstreamStatus: gasRes.status,
          error: `Upstream GAS mengembalikan respons non-JSON (HTTP ${gasRes.status}). Pastikan Web App Apps Script di-deploy dengan akses publik ("Anyone") dan URL /exec benar.${preview ? ` Cuplikan: ${preview}` : ''}`,
        });
      }

      if (!gasRes.ok || !gasData.ok) {
        const upstreamErr = String(gasData.error || '').trim();
        const isGasAuthErr =
          /unauthorized|secret|401|forbidden/i.test(upstreamErr) || gasRes.status === 401 || gasRes.status === 403;
        return res.status(502).json({
          ok: false,
          code: isGasAuthErr ? 'GAS_UPSTREAM_UNAUTHORIZED' : 'GAS_UPSTREAM_ERROR',
          upstreamStatus: gasRes.status,
          error: isGasAuthErr
            ? `Upstream GAS menolak permintaan (${upstreamErr || `HTTP ${gasRes.status}`}). Periksa kecocokan secret GAS_UPLOAD_SECRET dan izin deploy Web App Apps Script.`
            : upstreamErr
            ? `Upstream GAS gagal (HTTP ${gasRes.status}): ${upstreamErr}`
            : `Upstream GAS gagal menyimpan media ke Google Drive (HTTP ${gasRes.status}).`,
        });
      }

      const fileId = String(gasData.fileId || '').trim();
      const safeUrl = isSafeHttpUrl(gasData.url)
        ? gasData.url
        : fileId
        ? `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w1280`
        : '';
      const safeViewUrl = isSafeHttpUrl(gasData.viewUrl)
        ? gasData.viewUrl
        : fileId
        ? `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/view?usp=sharing`
        : safeUrl;
      const safeDownloadUrl = isSafeHttpUrl(gasData.downloadUrl)
        ? gasData.downloadUrl
        : fileId
        ? `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`
        : '';

      return res.json({
        ok: true,
        fileId,
        driveFileId: fileId,
        url: safeUrl,
        viewUrl: safeViewUrl,
        downloadUrl: safeDownloadUrl,
        name: String(gasData.name || uploadedFile.name || safeFilename),
        mimeType: String(gasData.mimeType || mime),
        size: Number(gasData.size || uploadedFile.size),
        folder,
        scopePart,
        visibility: folder === 'sp-docs' ? 'private' : 'link_view',
        uploadedAt: String(gasData.uploadedAt || new Date().toISOString()),
      });
    } catch (error: any) {
      return res.status(500).json({ ok: false, error: error?.message || 'Gagal mengunggah media.' });
    }
  });

  const handleStateWrite = async (
    req: express.Request,
    res: express.Response,
    forceAuth: boolean
  ) => {
    try {
      const bodyObj = req.body && typeof req.body === 'object' ? req.body : {};
      const expectedVersion = parseExpectedVersionServer(req, bodyObj);
      if (expectedVersion && expectedVersion !== String(stateRevision)) {
        return res.status(409).json({
          ok: false,
          code: 'STATE_VERSION_CONFLICT',
          error: 'Konflik versi data: data di server lebih baru. Muat ulang / sinkronkan data sebelum menyimpan.',
          serverVersion: String(stateRevision),
          serverUpdatedAt: stateUpdatedAt,
        });
      }
      const { collectionKey, data, collections, state } = bodyObj;
      let batchCollections: Record<string, unknown> | null =
        collections && typeof collections === 'object'
          ? collections
          : state && typeof state === 'object'
          ? state
          : null;

      if (!batchCollections && (!collectionKey || data === undefined)) {
        const flat: Record<string, unknown> = {};
        for (const k of KNOWN_STATE_KEYS) {
          if (Object.prototype.hasOwnProperty.call(bodyObj, k) && bodyObj[k] !== undefined) {
            flat[k] = bodyObj[k];
          }
        }
        if (Object.keys(flat).length > 0) {
          batchCollections = flat;
        }
      }

      const oversizedPath = findOversizedDataUri(batchCollections || data);
      if (oversizedPath) {
        return res.status(413).json({
          error: `Media base64 besar ditolak pada ${oversizedPath}. Unggah file ke Google Drive melalui /api/media/upload terlebih dahulu.`,
        });
      }

      const session = getSessionFromReq(req);
      const existingUsers = await readUsersFromSql();
      const isInitialBootstrap = false;

      if (!session && !isInitialBootstrap) {
        return res.status(401).json({ error: 'Autentikasi diperlukan (401)' });
      }

      if (bodyObj?.deletedIds && typeof bodyObj.deletedIds === 'object' && !Array.isArray(bodyObj.deletedIds) && session) {
        const additions: Record<string, string[]> = {};
        for (const [rawCol, rawIds] of Object.entries(bodyObj.deletedIds as Record<string, unknown>)) {
          const colKey = resolveCollectionKeyServer(rawCol);
          if (!colKey || colKey === 'settings' || colKey === 'weights') continue;
          const writeCheck = canSessionWriteCollection(session, colKey);
          if (!writeCheck.ok || session.permissions?.canDelete === false) {
            return res.status(403).json({ error: writeCheck.error || 'Akses hapus ditolak (403).' });
          }
          const ids = (Array.isArray(rawIds) ? rawIds : [rawIds])
            .map((x) => String(x || '').trim())
            .filter(Boolean);
          if (ids.length > 0) additions[colKey] = ids;
        }
        if (Object.keys(additions).length > 0) {
          await addTombstonesServer(additions);
        }
      }

      const tombstones = await readTombstonesServer();

      const savePair = async (key: string, val: unknown): Promise<{ ok: boolean; status?: number; error?: string }> => {
        if (key === 'currentUser' || key === META_TOMBSTONES_KEY) return { ok: true };
        const cleanVal = Array.isArray(val) ? filterOutTombstonesServer(key, val, tombstones) : val;
        if (isInitialBootstrap) {
          const finalVal = key === 'users' ? hashIncomingUsers(cleanVal, []) : cleanVal;
          await upsertCollection(key, finalVal);
          if (key === 'officers') await syncOfficersArrayToRelational(finalVal);
          return { ok: true };
        }
        if (!session) return { ok: false, status: 401, error: 'Sesi tidak valid' };
        if (ADMIN_ONLY_KEYS.has(key) && !isAdminSession(session)) {
          return {
            ok: false,
            status: 403,
            error: `Akses ditolak (403): Hanya admin yang dapat mengubah ${key}.`,
          };
        }
        const writeCheck = canSessionWriteCollection(session, key);
        if (!writeCheck.ok) {
          return {
            ok: false,
            status: 403,
            error: writeCheck.error || 'Akses ditolak (403)',
          };
        }
        if (key === 'notifications' || key === 'logs') {
          const row=await getCollectionByKey(key);const old=row?.dataJson?JSON.parse(row.dataJson):[];
          const merged=key==='notifications'?mergeNotificationUpdates(old,cleanVal,session):[...(Array.isArray(cleanVal)?cleanVal:[]).filter(x=>!old.some((y:any)=>y.id===x.id)).map(x=>({...x,userName:session.fullName||session.username,userRole:session.role})),...old].slice(0,1000);
          await upsertCollection(key,merged);return {ok:true};
        }
        if (key === 'users') {
          if (!Array.isArray(cleanVal)) {
            return { ok: false, status: 400, error: 'Format koleksi users tidak valid.' };
          }
          const merged = mergeUsersForGenericSyncServer(existingUsers, cleanVal);
          const userCheck = validateUsersMutationBySession(merged.users, existingUsers, session);
          if (!userCheck.ok) {
            return {
              ok: false,
              status: userCheck.status || 403,
              error: userCheck.error || 'Akses ditolak (403)',
            };
          }
          const prevIds = new Set(existingUsers.map((u: any) => String(u?.id || '').trim()));
          const onlyNew = merged.users.filter((u: any) => !prevIds.has(String(u?.id || '').trim()));
          const hashedNew = onlyNew.length > 0 ? hashIncomingUsers(onlyNew, []) : [];
          const hashedNewById = new Map(hashedNew.map((u: any) => [String(u?.id || '').trim(), u]));
          const finalUsers = merged.users.map((u: any) => {
            const uid = String(u?.id || '').trim();
            const rep = hashedNewById.get(uid);
            if (rep) return rep;
            const copy = { ...u };
            delete copy.password;
            delete copy.password_hash;
            return copy;
          });
          await upsertCollection('users', finalUsers);
          return { ok: true };
        }
        if (!isAdminSession(session) && BRANCH_SCOPED_KEYS.has(key)) {
          const existingRow = await getCollectionByKey(key);
          const existingVal = existingRow?.dataJson ? filterOutTombstonesServer(key, JSON.parse(existingRow.dataJson), tombstones) : [];
          const scoped = mergeBranchScopedCollection(key, existingVal, cleanVal, session);
          if (!scoped.ok) return { ok: false, status: 403, error: scoped.error };
          await upsertCollection(key, scoped.merged);
          if (key === 'officers') await syncOfficersArrayToRelational(scoped.merged);
          return { ok: true };
        }
        if (!isAdminSession(session)) {
          return { ok: false, status: 403, error: 'Akses ditolak (403)' };
        }
        if (key === 'settings' && cleanVal && typeof cleanVal === 'object' && !Array.isArray(cleanVal)) {
          const existingRow = await getCollectionByKey('settings');
          const existingSettings = existingRow?.dataJson ? JSON.parse(existingRow.dataJson) : {};
          if (bodyObj.isSeed && existingSettings && Object.keys(existingSettings).length > 0) {
            return { ok: true };
          }
          await upsertCollection('settings', mergeSettingsServer(existingSettings, cleanVal));
          return { ok: true };
        }
        if ((key === 'officers' || key === 'members' || key === 'units') && Array.isArray(cleanVal)) {
          const existingRow = await getCollectionByKey(key);
          const existingArr: any[] = existingRow?.dataJson ? JSON.parse(existingRow.dataJson) : [];
          if (bodyObj.isSeed && Array.isArray(existingArr) && existingArr.length > 0) {
            return { ok: true };
          }
          const isPlaceholderLocal = (u: unknown) => {
            const low = String(u || '').trim().toLowerCase();
            return (
              !low ||
              low.includes('/images/avatar-ipnu.svg') ||
              low.includes('/images/avatar-ippnu.svg') ||
              low.includes('/images/avatar-default.svg') ||
              low.includes('images.unsplash.com')
            );
          };
          const prevById = new Map<string, any>();
          for (const p of Array.isArray(existingArr) ? existingArr : []) {
            if (p && p.id) prevById.set(String(p.id), p);
          }
          const mergedArr = cleanVal.map((item: any) => {
            if (!item || typeof item !== 'object') return item;
            const prev = item.id ? prevById.get(String(item.id)) : null;
            if (!prev) return item;
            if (key === 'officers') {
              const incomingPhoto = [item.photoUrl, item.foto_url, item.foto, item.avatar, item.drivePhotoUrl, item.image]
                .map((v) => String(v || '').trim())
                .find((v) => v && !isPlaceholderLocal(v));
              const prevPhoto = [prev.photoUrl, prev.foto_url, prev.foto, prev.avatar, prev.drivePhotoUrl, prev.image]
                .map((v) => String(v || '').trim())
                .find((v) => v && !isPlaceholderLocal(v));
              const copy = { ...prev, ...item };
              const explicitlyCleared = item.clearPhoto === true;
              delete copy.clearPhoto;
              if (!incomingPhoto && !explicitlyCleared && prevPhoto) {
                copy.photoUrl = prevPhoto;
                copy.avatar = prevPhoto;
                if (!copy.photoFileId && prev.photoFileId) copy.photoFileId = prev.photoFileId;
                if (!copy.photoViewUrl && prev.photoViewUrl) copy.photoViewUrl = prev.photoViewUrl;
              }
              return copy;
            }
            if (key === 'members') {
              const incomingAvatar = [item.avatar, item.photoUrl, item.foto_url, item.foto]
                .map((v) => String(v || '').trim())
                .find((v) => v && !isPlaceholderLocal(v));
              const prevAvatar = [prev.avatar, prev.photoUrl, prev.foto_url, prev.foto]
                .map((v) => String(v || '').trim())
                .find((v) => v && !isPlaceholderLocal(v));
              const copy = { ...prev, ...item };
              const explicitlyCleared = item.clearPhoto === true;
              delete copy.clearPhoto;
              if (!incomingAvatar && !explicitlyCleared && prevAvatar) {
                copy.avatar = prevAvatar;
                if (!copy.avatarFileId && prev.avatarFileId) copy.avatarFileId = prev.avatarFileId;
                if (!copy.avatarViewUrl && prev.avatarViewUrl) copy.avatarViewUrl = prev.avatarViewUrl;
              }
              return copy;
            }
            if (key === 'units') {
              const copy = { ...prev, ...item };
              const explicitlyCleared = item.clearLogo === true;
              delete copy.clearLogo;
              if (isPlaceholderLocal(item.logo) && !explicitlyCleared && !isPlaceholderLocal(prev.logo)) {
                copy.logo = prev.logo;
              }
              return copy;
            }
            return item;
          });
          const byId = new Map(existingArr.map(x=>[String(x.id),x]));
          for(const x of mergedArr) byId.set(String(x.id),x);
          const mergedFull=[...byId.values()];
          await upsertCollection(key, mergedFull);
          if (key === 'officers') await syncOfficersArrayToRelational(mergedFull);
          return { ok: true };
        }
        if(Array.isArray(cleanVal)) {
          const row=await getCollectionByKey(key); const old=row?.dataJson?JSON.parse(row.dataJson):[];
          const map=new Map((Array.isArray(old)?old:[]).map((x:any)=>[String(x.id),x]));
          for(const x of cleanVal) map.set(String(x.id),x);
          await upsertCollection(key,[...map.values()]);
        } else await upsertCollection(key,cleanVal);
        return { ok: true };
      };

      if (batchCollections) {
        const savedKeys: string[] = [];
        for (const [k, v] of Object.entries(batchCollections)) {
          const result = await savePair(k, v);
          if (!result.ok) {
            return res.status(result.status || 403).json({ error: result.error });
          }
          savedKeys.push(k);
        }
        invalidatePublicStateCache();
        const nextVersion = String(stateRevision);
        res.setHeader('X-State-Version', nextVersion);
        res.setHeader('X-State-Updated-At', stateUpdatedAt);
        res.setHeader('ETag', `"v-${nextVersion}"`);
        return res.json({ ok: true, version: nextVersion, updatedAt: stateUpdatedAt, savedKeys });
      }
      if (!collectionKey || data === undefined) {
        return res.status(400).json({ error: 'collectionKey and data are required' });
      }
      const result = await savePair(collectionKey, data);
      if (!result.ok) {
        return res.status(result.status || 403).json({ error: result.error });
      }
      invalidatePublicStateCache();
      const nextVersion = String(stateRevision);
      res.setHeader('X-State-Version', nextVersion);
      res.setHeader('X-State-Updated-At', stateUpdatedAt);
      res.setHeader('ETag', `"v-${nextVersion}"`);
      res.json({
        ok: true,
        collectionKey,
        savedKeys: [collectionKey],
        version: nextVersion,
        updatedAt: stateUpdatedAt,
      });
    } catch (error: any) {
      console.error('Failed to save state:', error);
      res.status(500).json({ error: error.message || 'Failed to save state' });
    }
  };

  app.post('/api/protected/state', (req, res) => handleStateWrite(req, res, true));
  app.post('/api/state', (req, res) => handleStateWrite(req, res, false));
  app.put('/api/state', (req, res) => handleStateWrite(req, res, true));
  app.patch('/api/state', (req, res) => handleStateWrite(req, res, true));

  const executeDeleteCollectionItemsServer = async (
    session: ServerSession,
    deletionsMap: Record<string, unknown[]>
  ) => {
    const cleanedMap: Record<string, string[]> = {};
    for (const [rawCol, rawIds] of Object.entries(deletionsMap)) {
      const colKey = resolveCollectionKeyServer(rawCol);
      if (!colKey || ['settings','weights','notifications','logs'].includes(colKey)) {
        throw Object.assign(new Error(`Koleksi "${rawCol}" tidak mendukung penghapusan per item.`), { status: 400 });
      }
      const writeCheck = canSessionWriteCollection(session, colKey);
      if (!writeCheck.ok || (!isSuperAdminSession(session) && session.permissions?.canDelete === false)) {
        throw Object.assign(new Error(writeCheck.error || 'Akses ditolak (403): Izin hapus dibatasi.'), { status: 403 });
      }
      const idList = Array.from(
        new Set(
          (Array.isArray(rawIds) ? rawIds : [rawIds])
            .map((id) => String(id || '').trim())
            .filter(Boolean)
        )
      );
      if (idList.length > 0) cleanedMap[colKey] = idList;
    }

    const colKeys = Object.keys(cleanedMap);
    if (colKeys.length === 0) {
      throw Object.assign(new Error('Minimal satu collection dan id harus diisi.'), { status: 400 });
    }

    const admin = isAdminSession(session);
    const scopeId = String(session.scopeId || '').trim();
    const deletedSummary: Array<{ collection: string; id: string }> = [];

    for (const colKey of colKeys) {
      const targetSet = new Set(cleanedMap[colKey]);
      const row = await getCollectionByKey(colKey);
      const arr = row?.dataJson ? JSON.parse(row.dataJson) : [];
      const list = Array.isArray(arr) ? arr : [];

      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const itemId = String(item.id || '').trim();
        if (!itemId || !targetSet.has(itemId)) continue;
        if (colKey === 'users' && !isSuperAdminSession(session) && normalizeCanonicalRole(item.role) === 'super_admin') {
          throw Object.assign(new Error('Akses ditolak (403): Akun Super Admin tidak dapat dihapus.'), { status: 403 });
        }
        if (BRANCH_SCOPED_KEYS.has(colKey) && !admin) {
          if (!scopeId) {
            throw Object.assign(new Error('Akses ditolak (403): Akun belum memiliki scopeId.'), { status: 403 });
          }
          const recScope = colKey === 'units' ? String(item.id || '').trim() : getRecordScopeId(item);
          if (slugifyId(recScope) !== slugifyId(scopeId)) {
            throw Object.assign(new Error(`Akses ditolak (403): Tidak berhak menghapus data ${colKey} unit lain.`), { status: 403 });
          }
        }
      }

      const nextList = list.filter((item: any) => {
        if (!item || typeof item !== 'object') return true;
        const itemId = String(item.id || '').trim();
        return !itemId || !targetSet.has(itemId);
      });
      await upsertCollection(colKey, nextList);
      for (const id of targetSet) {
        deletedSummary.push({ collection: colKey, id });
        if (colKey === 'officers') {
          await deleteOfficerFromSql(id);
        }
      }
    }

    await addTombstonesServer(cleanedMap);
    invalidatePublicStateCache();
    return { deleted: deletedSummary, savedKeys: colKeys };
  };

  app.delete('/api/collections/:collection/:id', async (req, res) => {
    const session = getSessionFromReq(req);
    if (!session) return res.status(401).json({ ok: false, error: 'Autentikasi diperlukan (401).' });
    try {
      const result = await executeDeleteCollectionItemsServer(session, {
        [req.params.collection]: [req.params.id],
      });
      const nextVersion = String(stateRevision);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('ETag', `"v-${nextVersion}"`);
      res.setHeader('X-State-Version', nextVersion);
      res.setHeader('X-State-Updated-At', stateUpdatedAt);
      res.json({
        ok: true,
        version: nextVersion,
        updatedAt: stateUpdatedAt,
        deleted: result.deleted,
        savedKeys: result.savedKeys,
      });
    } catch (error: any) {
      res.status(error?.status || 500).json({ ok: false, error: error?.message || 'Gagal menghapus data.' });
    }
  });

  app.post('/api/notifications/dismiss',async(req,res)=>{
    const session=getSessionFromReq(req);
    if(!session)return res.status(401).json({ok:false,error:'Sesi tidak valid.'});
    if(!Array.isArray(req.body?.ids))return res.status(400).json({ok:false,error:'ID tidak valid.'});
    try{
      const row=await getCollectionByKey('notifications');
      await upsertCollection('notifications',dismissNotifications(row?.dataJson?JSON.parse(row.dataJson):[],req.body.ids,session));
      invalidatePublicStateCache();return res.json({ok:true,version:String(stateRevision),updatedAt:stateUpdatedAt});
    }catch(e:any){return res.status(500).json({ok:false,error:e.message});}
  });
  app.post('/api/state/delete', async (req, res) => {
    const session = getSessionFromReq(req);
    if (!session) return res.status(401).json({ ok: false, error: 'Autentikasi diperlukan (401).' });
    try {
      const body = req.body && typeof req.body === 'object' ? req.body : {};
      const deletionsMap: Record<string, unknown[]> = {};
      if (body.deletedIds && typeof body.deletedIds === 'object' && !Array.isArray(body.deletedIds)) {
        for (const [k, v] of Object.entries(body.deletedIds)) {
          deletionsMap[k] = Array.isArray(v) ? v : [v];
        }
      }
      if (Array.isArray(body.deletions)) {
        for (const entry of body.deletions) {
          if (!entry || typeof entry !== 'object') continue;
          const c = String(entry.collection || '').trim();
          const id = String(entry.id || '').trim();
          if (!c || !id) continue;
          if (!deletionsMap[c]) deletionsMap[c] = [];
          deletionsMap[c].push(id);
        }
      }
      if (body.collection && (body.id || Array.isArray(body.ids))) {
        const c = String(body.collection).trim();
        const ids = Array.isArray(body.ids) ? body.ids : [body.id];
        deletionsMap[c] = [...(deletionsMap[c] || []), ...ids];
      }
      const result = await executeDeleteCollectionItemsServer(session, deletionsMap);
      const nextVersion = String(stateRevision);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('ETag', `"v-${nextVersion}"`);
      res.setHeader('X-State-Version', nextVersion);
      res.setHeader('X-State-Updated-At', stateUpdatedAt);
      res.json({
        ok: true,
        version: nextVersion,
        updatedAt: stateUpdatedAt,
        deleted: result.deleted,
        savedKeys: result.savedKeys,
      });
    } catch (error: any) {
      res.status(error?.status || 500).json({ ok: false, error: error?.message || 'Gagal menghapus data.' });
    }
  });

  // Admin single-item synchronized verification endpoints (mirrors worker.js)
  const handleVerifyRequest = async (
    req: express.Request,
    res: express.Response,
    rawType: string,
    rawId?: string
  ) => {
    const session = getSessionFromReq(req);
    if (!session) {
      return res.status(401).json({ ok: false, error: 'Autentikasi diperlukan (401).' });
    }
    if (!isAdminSession(session)) {
      return res.status(403).json({ ok: false, error: 'Akses ditolak (403): Hanya Admin/Super Admin yang dapat memverifikasi.' });
    }
    if (isSessionReadOnly(session)) {
      return res.status(403).json({ ok: false, error: 'Akses ditolak (403): Akun Anda dalam mode Baca Saja.' });
    }

    try {
      const cleanType = String(rawType || req.body?.type || 'sp-docs').trim().toLowerCase();
      const collectionKey = VERIFY_TYPE_MAP[cleanType];
      if (!collectionKey) {
        return res.status(400).json({ ok: false, error: `Tipe verifikasi "${cleanType}" tidak dikenali.` });
      }
      const targetId = String(rawId || req.body?.id || req.body?.docId || req.body?.recordId || '').trim();
      if (!targetId) {
        return res.status(400).json({ ok: false, error: 'ID item verifikasi wajib diisi.' });
      }
      const parsed = parseVerifyActionServer(req.body?.action || req.body?.status || req.body?.decision);
      if (!parsed) {
        return res.status(400).json({
          ok: false,
          error: 'Aksi verifikasi tidak valid. Gunakan: approve/verified, reject/rejected, revision, atau pending.',
        });
      }
      const note = String(req.body?.note ?? req.body?.notes ?? req.body?.verifierNote ?? req.body?.reason ?? '').trim();
      const nowIso = new Date().toISOString();

      const colRow = await getCollectionByKey(collectionKey);
      const list = colRow?.dataJson ? JSON.parse(colRow.dataJson) : [];
      if (!Array.isArray(list)) {
        return res.status(500).json({ ok: false, error: `Koleksi "${collectionKey}" tidak valid.` });
      }
      const idx = list.findIndex((item: any) => String(item?.id || '') === targetId);
      if (idx === -1) {
        return res.status(404).json({ ok: false, error: `Data ${collectionKey} dengan ID "${targetId}" tidak ditemukan.` });
      }

      const currentItem = list[idx];
      const scopeId = getRecordScopeId(currentItem) || (collectionKey === 'units' ? String(currentItem?.id || '') : '');
      const updatedItem =
        collectionKey === 'spDocs'
          ? normalizeSpDocServer({
              ...currentItem,
              status: parsed.status,
              verificationStatus: parsed.verificationStatus,
              spStatus: parsed.spStatus,
              needsRevision: parsed.needsRevision,
              verifiedAt: nowIso,
              verifiedBy: session.fullName || session.username,
              verifiedById: session.userId,
              verifierNote: note || currentItem.verifierNote || '',
              notes: note || currentItem.notes || '',
              verificationNotes: note || currentItem.verificationNotes || '',
              updatedAt: nowIso,
            })
          : {
              ...currentItem,
              verificationStatus: parsed.verificationStatus,
              status: collectionKey === 'units' || collectionKey === 'activities' ? currentItem.status : parsed.status,
              needsRevision: parsed.needsRevision,
              verifiedAt: nowIso,
              verifiedBy: session.fullName || session.username,
              verifiedById: session.userId,
              verifierNote: note || currentItem.verifierNote || '',
              notes: note || currentItem.notes || '',
              updatedAt: nowIso,
            };

      const nextList = [...list];
      nextList[idx] = updatedItem;
      await upsertCollection(collectionKey, nextList);

      const notifRow = await getCollectionByKey('notifications');
      const existingNotifs = notifRow?.dataJson ? JSON.parse(notifRow.dataJson) : [];
      const entityLabel =
        currentItem.spNumber ||
        currentItem.fileName ||
        currentItem.fullName ||
        currentItem.title ||
        currentItem.name ||
        targetId;
      const isPacScopedSp =
        collectionKey === 'spDocs' &&
        (updatedItem?.scopeLevel === 'PAC' || scopeId === 'pac-dukun');
      const notification = {
        id: `notif-ver-${collectionKey}-${targetId}-${Date.now()}`,
        type: 'verification',
        entityType: collectionKey,
        entityId: targetId,
        status: parsed.verificationStatus,
        title:
          collectionKey === 'spDocs'
            ? `Status SP${isPacScopedSp ? ' PAC' : ''}: ${parsed.label}`
            : `Verifikasi ${cleanType}: ${parsed.label}`,
        message: note
          ? `${entityLabel} telah ${parsed.label.toLowerCase()} oleh ${session.fullName || session.username}. Catatan: ${note}`
          : `${entityLabel} telah ${parsed.label.toLowerCase()} oleh ${session.fullName || session.username}.`,
        note,
        targetRole: isPacScopedSp || !scopeId ? 'admin_pac' : 'operator_ranting',
        targetUnitId: isPacScopedSp ? undefined : scopeId || undefined,
        scopeId: isPacScopedSp ? undefined : scopeId || undefined,
        timestamp: nowIso.replace('T', ' ').substring(0, 16),
        isRead: false,
        read: false,
        createdAt: nowIso,
        updatedAt: nowIso,
        actionLink: collectionKey === 'spDocs' ? 'sp' : undefined,
      };
      const nextNotifs = Array.isArray(existingNotifs)
        ? [notification, ...existingNotifs.slice(0, 199)]
        : [notification];
      await upsertCollection('notifications', nextNotifs);

      invalidatePublicStateCache();
      const nextVersion = String(stateRevision);
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('ETag', `"v-${nextVersion}"`);
      res.setHeader('X-State-Version', nextVersion);
      res.setHeader('X-State-Updated-At', stateUpdatedAt);
      return res.json({
        ok: true,
        version: nextVersion,
        updatedAt: stateUpdatedAt,
        savedKeys: [collectionKey, 'notifications'],
        type: cleanType,
        collection: collectionKey,
        id: targetId,
        item: updatedItem,
        notification,
      });
    } catch (error: any) {
      return res.status(500).json({ ok: false, error: error?.message || 'Gagal memverifikasi data.' });
    }
  };

  for (const m of ['post', 'patch', 'put'] as const) {
    app[m]('/api/sp-docs/:id/verify', (req, res) => handleVerifyRequest(req, res, 'sp-docs', req.params.id));
    app[m]('/api/sp-docs/verify', (req, res) => handleVerifyRequest(req, res, 'sp-docs'));
    app[m]('/api/verifications/:type/:id', (req, res) =>
      handleVerifyRequest(req, res, req.params.type, req.params.id)
    );
  }

  // Public/Session-filtered state fetch (never exposes passwords or non-admin users/logs)
  app.get('/api/state', async (req, res) => {
    try {
      const session = getSessionFromReq(req);
      const includeSqlOfficers = req.query.includeSqlOfficers === '1';
      const version = String(stateRevision);

      // Fast path: serve cached public state with ETag (always revalidated, instant 304 when unchanged)
      if (!session && !includeSqlOfficers && publicStateCache && publicStateCache.expiresAt > Date.now()) {
        res.setHeader('Cache-Control', 'no-cache');
        res.setHeader('ETag', publicStateCache.etag);
        res.setHeader('X-State-Version', version);
        if (req.headers['if-none-match'] === publicStateCache.etag) {
          res.status(304).end();
          return;
        }
        sendJsonMaybeGzip(req, res, publicStateCache.json, publicStateCache.gzipped);
        return;
      }

      const [rows, allSqlOfficers, tombstones] = await Promise.all([
        getAllCollections(),
        includeSqlOfficers ? getAllOfficersFromSql() : Promise.resolve([]),
        readTombstonesServer(),
      ]);

      const collections: Record<string, unknown> = {};
      for (const row of rows) {
        if (row.collectionKey === 'currentUser' || row.collectionKey === META_TOMBSTONES_KEY) continue;
        try {
          const parsed = JSON.parse(row.dataJson);
          const cleanParsed = filterOutTombstonesServer(row.collectionKey, parsed, tombstones);
          const filtered = filterCollectionBySession(row.collectionKey, cleanParsed, session);
          if (filtered !== undefined) {
            collections[row.collectionKey] = filtered;
          }
        } catch {
          // ignore malformed JSON
        }
      }

      const authScope = !session
        ? 'guest'
        : isAdminSession(session)
        ? 'admin'
        : `scope:${slugifyId(session.scopeId) || 'none'}`;
      const settingsHash = crypto
        .createHash('sha1')
        .update(JSON.stringify(collections.settings || {}))
        .digest('hex')
        .slice(0, 8);
      const authEtag = `"state-${version}-${authScope}-${settingsHash}"`;
      if (session && parseEtagMatch(req.headers['if-none-match'] as string | undefined, authEtag)) {
        res.setHeader('Cache-Control', 'private, no-cache');
        res.setHeader('ETag', authEtag);
        res.setHeader('X-State-Version', version);
        res.setHeader('X-State-Updated-At', stateUpdatedAt);
        res.status(304).end();
        return;
      }

      const payload: Record<string, unknown> = {
        ok: true,
        version,
        updatedAt: stateUpdatedAt,
        collections,
        state: collections,
        role: session ? session.canonicalRole : 'public',
        scopeId: session ? session.scopeId : null,
        engine: 'kv-d1-sql',
      };
      if (includeSqlOfficers) {
        payload.sqlOfficers =
          session && !isAdminSession(session)
            ? allSqlOfficers.filter((o: any) => String(o?.unitId || '') === session.scopeId)
            : allSqlOfficers;
      }

      payload.sessionUserId = session?.userId || null;
      const jsonStr = JSON.stringify(payload);
      res.setHeader('X-State-Version', version);
      res.setHeader('X-State-Updated-At', stateUpdatedAt);
      if (!session && !includeSqlOfficers) {
        const hash = crypto.createHash('sha1').update(jsonStr).digest('hex').slice(0, 12);
        const etag = `"v${stateRevision}-${hash}"`;
        const gzipped = zlib.gzipSync(jsonStr, { level: 4 });
        publicStateCache = {
          expiresAt: Date.now() + PUBLIC_STATE_CACHE_TTL_MS,
          etag,
          json: jsonStr,
          gzipped,
        };
        res.setHeader('Cache-Control', 'private, no-cache');
        res.setHeader('ETag', etag);
        if (parseEtagMatch(req.headers['if-none-match'] as string | undefined, etag)) {
          res.status(304).end();
          return;
        }
        sendJsonMaybeGzip(req, res, jsonStr, gzipped);
        return;
      }

      res.setHeader('Cache-Control', 'private, no-cache');
      res.setHeader('ETag', authEtag);
      sendJsonMaybeGzip(req, res, jsonStr);
    } catch (error: any) {
      console.error('Failed to fetch state:', error);
      res.status(500).json({ error: error.message || 'Failed to fetch state' });
    }
  });

  // Reset strictly restricted to super_admin
  app.post('/api/state/reset', async (req, res) => {
    const session = getSessionFromReq(req);
    if (!session) return res.status(401).json({ error: 'Autentikasi diperlukan (401)' });
    if (!isSuperAdminSession(session)) {
      return res.status(403).json({ error: 'Akses ditolak (403): Hanya super_admin yang dapat mereset database.' });
    }
    try {
      await deleteAllCollections();
      await deleteAllOfficersFromSql();
      sessionsMap.clear();
      invalidatePublicStateCache();
      res.json({ ok: true, resetAt: new Date().toISOString() });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to reset state' });
    }
  });

  // KV-compatible REST API endpoints with session + RBAC checks
  app.get('/api/kv/:key', async (req, res) => {
    const key = req.params.key;
    if (key === 'currentUser') return res.status(400).json({ error: 'Key tidak valid' });
    const session = getSessionFromReq(req);
    if ((key === 'users' || key === 'logs') && !isAdminSession(session)) {
      return res.status(session ? 403 : 401).json({ error: 'Akses ditolak (403)' });
    }
    try {
      const row = await getCollectionByKey(key);
      if (!row) return res.status(404).json({ key, value: null });
      const parsed = JSON.parse(row.dataJson);
      res.json({
        key: row.collectionKey,
        value: filterCollectionBySession(key, parsed, session),
        updatedAt: row.updatedAt,
      });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to read KV key' });
    }
  });

  app.put('/api/kv/:key', async (req, res) => {
    const key = req.params.key;
    const session = getSessionFromReq(req);
    if (!session) return res.status(401).json({ error: 'Autentikasi diperlukan (401)' });
    if (ADMIN_ONLY_KEYS.has(key) && !isAdminSession(session)) {
      return res.status(403).json({ error: `Akses ditolak (403): Hanya admin yang dapat mengubah ${key}.` });
    }
    const writeCheck = canSessionWriteCollection(session, key);
    if (!writeCheck.ok) {
      return res.status(403).json({ error: writeCheck.error || 'Akses ditolak (403)' });
    }
    try {
      const value = req.body?.value !== undefined ? req.body.value : req.body;
      if (!isAdminSession(session) && BRANCH_SCOPED_KEYS.has(key)) {
        const existingRow = await getCollectionByKey(key);
        const existingVal = existingRow?.dataJson ? JSON.parse(existingRow.dataJson) : [];
        const scoped = mergeBranchScopedCollection(key, existingVal, value, session);
        if (!scoped.ok) return res.status(403).json({ error: scoped.error });
        const saved = await upsertCollection(key, scoped.merged);
        if (key === 'officers') await syncOfficersArrayToRelational(scoped.merged);
        return res.json({ ok: true, key: saved.collectionKey, updatedAt: saved.updatedAt });
      }
      if (!isAdminSession(session)) return res.status(403).json({ error: 'Akses ditolak (403)' });
      if (key === 'users') {
        const existingUsers = await readUsersFromSql();
        const userCheck = validateUsersMutationBySession(value, existingUsers, session);
        if (!userCheck.ok) {
          return res.status(403).json({ error: userCheck.error || 'Akses ditolak (403)' });
        }
        const saved = await upsertCollection('users', hashIncomingUsers(value, existingUsers));
        return res.json({ ok: true, key: saved.collectionKey, updatedAt: saved.updatedAt });
      }
      const saved = await upsertCollection(key, value);
      if (key === 'officers') await syncOfficersArrayToRelational(value);
      invalidatePublicStateCache();
      res.json({ ok: true, key: saved.collectionKey, updatedAt: saved.updatedAt });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to write KV key' });
    }
  });

  app.delete('/api/kv/:key', async (req, res) => {
    const session = getSessionFromReq(req);
    if (!session) return res.status(401).json({ error: 'Autentikasi diperlukan (401)' });
    if (!isAdminSession(session)) return res.status(403).json({ error: 'Akses ditolak (403)' });
    if (isSessionReadOnly(session) || session.permissions?.canDelete === false) {
      return res.status(403).json({ error: 'Akses ditolak (403): Izin hapus dibatasi oleh Super Admin.' });
    }
    if (req.params.key === 'users' && !canSessionAccessTab(session, 'user-management')) {
      return res.status(403).json({ error: 'Akses ditolak (403)' });
    }
    try {
      await deleteCollectionByKey(req.params.key);
      invalidatePublicStateCache();
      res.json({ ok: true, key: req.params.key });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to delete KV key' });
    }
  });

  // D1-compatible Relational API endpoints with session + scopeId filtering
  app.get('/api/d1/officers', async (req, res) => {
    try {
      const session = getSessionFromReq(req);
      const officers = await getAllOfficersFromSql();
      if (session && !isAdminSession(session)) {
        return res.json({
          results: officers.filter((o: any) => String(o?.unitId || '') === session.scopeId),
        });
      }
      const filterRanting = String(req.query.ranting_id || req.query.unitId || '').trim();
      if (filterRanting) {
        return res.json({
          results: officers.filter((o: any) => String(o?.unitId || '') === filterRanting),
        });
      }
      const results = session && isAdminSession(session)
        ? officers
        : officers.filter((o: any) => !o?.unitId);
      res.json({ results });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to query D1 officers' });
    }
  });

  app.get('/api/officers/:id', async (req, res) => {
    try {
      const rawId = decodeURIComponent(req.params.id || '').trim();
      const lowerId = rawId.toLowerCase();
      const normNia = lowerId.replace(/[^a-z0-9]/g, '');
      const slug = slugifyId(rawId);
      const session = getSessionFromReq(req);

      const offColRow = await getCollectionByKey('officers');
      const colOfficers = offColRow?.dataJson ? JSON.parse(offColRow.dataJson) : [];
      const sqlOfficers = await getAllOfficersFromSql();
      const pool = Array.isArray(colOfficers) && colOfficers.length > 0 ? colOfficers : sqlOfficers;

      let matched = pool.find((o: any) => {
        const oId = String(o?.id || '').trim();
        const oName = String(o?.fullName || o?.full_name || '').trim();
        return (
          oId.toLowerCase() === lowerId ||
          (slug && slugifyId(oId) === slug) ||
          (normNia && String(o?.nia || '').toLowerCase().replace(/[^a-z0-9]/g, '') === normNia) ||
          oName.toLowerCase() === lowerId ||
          (slug && oName && slugifyId(oName) === slug)
        );
      });
      if (!matched) {
        const settingsRow = await getCollectionByKey('settings');
        const settingsObj = settingsRow?.dataJson ? JSON.parse(settingsRow.dataJson) : null;
        const slider = Array.isArray(settingsObj?.pacOfficersSlider)
          ? settingsObj.pacOfficersSlider
          : [];
        const matchedSlide = slider.find((slide: any) => {
          const rawSlideId = String(slide?.id || '').trim();
          const cleanSlideId = rawSlideId.replace(/^slide-/i, '');
          const sName = String(slide?.name || '').trim();
          return (
            rawSlideId.toLowerCase() === lowerId ||
            cleanSlideId.toLowerCase() === lowerId ||
            (slug && slugifyId(cleanSlideId) === slug) ||
            sName.toLowerCase() === lowerId ||
            (slug && sName && slugifyId(sName) === slug)
          );
        });
        if (matchedSlide) {
          matched = {
            id: String(matchedSlide.id || '').replace(/^slide-/i, ''),
            fullName: matchedSlide.name || '',
            position: matchedSlide.position || '',
            organization: matchedSlide.organization || '',
            photoUrl: matchedSlide.photo || '',
            avatar: matchedSlide.photo || '',
            bio: matchedSlide.quote || '',
            description: matchedSlide.quote || '',
            status: 'Aktif',
          };
        }
      }
      if (!matched) return res.status(404).json({ ok: false, error: 'Pengurus tidak ditemukan' });
      const unitScope = getRecordScopeId(matched);
      if (unitScope && session && !isAdminSession(session) && unitScope !== session.scopeId) {
        return res.status(403).json({ ok: false, error: 'Akses ditolak (403)' });
      }
      res.json({ ok: true, officer: matched });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Gagal memuat detail pengurus' });
    }
  });

  app.get('/api/units/:id', async (req, res) => {
    try {
      const rawId = decodeURIComponent(req.params.id || '').trim();
      const lowerId = rawId.toLowerCase();
      const slug = slugifyId(rawId);
      const session = getSessionFromReq(req);

      const unitsRow = await getCollectionByKey('units');
      const units = unitsRow?.dataJson ? JSON.parse(unitsRow.dataJson) : [];
      const unit = Array.isArray(units)
        ? units.find((u: any) => {
            const uId = String(u?.id || '').trim();
            const uName = String(u?.name || '').trim();
            const uVillage = String(u?.villageOrSchool || '').trim();
            return (
              uId.toLowerCase() === lowerId ||
              (slug && slugifyId(uId) === slug) ||
              uName.toLowerCase() === lowerId ||
              (slug && slugifyId(uName) === slug) ||
              uVillage.toLowerCase() === lowerId
            );
          })
        : null;

      if (!unit) return res.status(404).json({ error: 'Ranting/PK tidak ditemukan' });
      if (session && !isAdminSession(session)) {
        if (!session.scopeId || (String(unit.id) !== session.scopeId && slugifyId(unit.id) !== slugifyId(session.scopeId))) {
          return res.status(403).json({
            error: 'Akses ditolak (403): Operator ranting hanya dapat mengakses detail dan SP milik rantingnya sendiri.',
          });
        }
      }

      const offRow = await getCollectionByKey('officers');
      const spRow = await getCollectionByKey('spDocs');
      const actRow = await getCollectionByKey('activities');
      const officersRaw = offRow?.dataJson ? JSON.parse(offRow.dataJson) : [];
      const spRaw = spRow?.dataJson ? JSON.parse(spRow.dataJson) : [];
      const actRaw = actRow?.dataJson ? JSON.parse(actRow.dataJson) : [];

      const officers = Array.isArray(officersRaw) ? officersRaw.filter((o: any) => matchesUnitServer(o, unit)) : [];
      const spDocs = Array.isArray(spRaw) ? spRaw.filter((s: any) => matchesUnitServer(s, unit)).map(normalizeSpDocServer) : [];
      const activities = Array.isArray(actRaw)
        ? actRaw.filter((a: any) => matchesUnitServer(a, unit) && (session ? true : !a?.publicationStatus || a.publicationStatus === 'PUBLISHED'))
        : [];

      res.json({ unit, officers, spDocs, activities });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Gagal memuat detail unit' });
    }
  });

  app.get('/api/sp', async (req, res) => {
    try {
      const session = getSessionFromReq(req);
      const requestedScope = String(
        req.query.ranting_id || req.query.unit_id || req.query.unitId || ''
      ).trim();

      if (session && !isAdminSession(session)) {
        if (!session.scopeId) return res.status(403).json({ error: 'Akses ditolak (403)' });
        if (
          requestedScope &&
          requestedScope.toLowerCase() !== session.scopeId.toLowerCase() &&
          slugifyId(requestedScope) !== slugifyId(session.scopeId)
        ) {
          return res.status(403).json({
            error: 'Akses ditolak (403): Tidak diizinkan mengakses dokumen SP milik ranting lain.',
          });
        }
      }

      const spRow = await getCollectionByKey('spDocs');
      const docsRaw = spRow?.dataJson ? JSON.parse(spRow.dataJson) : [];
      const docs = Array.isArray(docsRaw) ? docsRaw.map(normalizeSpDocServer) : [];
      const targetScope = session && !isAdminSession(session) ? session.scopeId : requestedScope;
      const results = targetScope
        ? docs.filter(
            (d: any) =>
              getRecordScopeId(d).toLowerCase() === targetScope.toLowerCase() ||
              slugifyId(getRecordScopeId(d)) === slugifyId(targetScope)
          )
        : docs;
      res.json({ results });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Gagal memuat dokumen SP' });
    }
  });

  app.get('/api/activities/:id', async (req, res) => {
    try {
      const rawId = decodeURIComponent(req.params.id || '').trim();
      const lowerId = rawId.toLowerCase();
      const slug = slugifyId(rawId);
      const session = getSessionFromReq(req);

      const actRow = await getCollectionByKey('activities');
      const acts = actRow?.dataJson ? JSON.parse(actRow.dataJson) : [];
      const matched = Array.isArray(acts)
        ? acts.find((a: any) => {
            const aId = String(a?.id || '').trim();
            const aTitle = String(a?.title || '').trim();
            return (
              aId.toLowerCase() === lowerId ||
              (slug && slugifyId(aId) === slug) ||
              aTitle.toLowerCase() === lowerId ||
              (slug && slugifyId(aTitle) === slug)
            );
          })
        : null;
      if (!matched) return res.status(404).json({ error: 'Berita/kegiatan tidak ditemukan' });
      if (matched.publicationStatus === 'DRAFT') {
        const scopeId = getRecordScopeId(matched);
        if (!session || (!isAdminSession(session) && scopeId !== session.scopeId)) {
          return res.status(403).json({ error: 'Akses ditolak (403)' });
        }
      }
      res.json({ activity: matched });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Gagal memuat detail kegiatan' });
    }
  });

  // Display order & editable names/labels (GET public, POST/PUT admin only -> 403 for operator_ranting)
  const DEFAULT_DISPLAY_ORDER = ['pengurus', 'rantingPk', 'kegiatan', 'galeri'];
  const ALLOWED_DISPLAY_ORDER_SET = new Set(DEFAULT_DISPLAY_ORDER);
  const ALLOWED_NAV_LABEL_KEYS = ['beranda', 'profil', 'pengurus', 'rantingPk', 'kegiatan', 'galeri', 'kontak'];
  const ALLOWED_SECTION_TITLE_KEYS = [
    'profilTitle',
    'profilSubtitle',
    'ketuaTitle',
    'ketuaSubtitle',
    'pelindungTitle',
    'pelindungSubtitle',
    'pembinaTitle',
    'pembinaSubtitle',
    'pengurusTitle',
    'pengurusSubtitle',
    'rantingPkTitle',
    'rantingPkSubtitle',
    'kegiatanTitle',
    'kegiatanSubtitle',
    'galeriTitle',
    'galeriSubtitle',
    'kontakTitle',
    'kontakSubtitle',
  ];
  const ALLOWED_UNIT_STATUSES = new Set(['AKTIF', 'TIDAK_AKTIF', 'PERLU_PERHATIAN']);
  const ALLOWED_CARD_SIZES = new Set(['sm', 'md', 'lg']);
  const ALLOWED_CARD_ASPECTS = new Set(['3/4', '1/1', '4/3']);
  const ALLOWED_HERO_HEIGHTS = new Set(['compact', 'normal', 'tall']);
  const ALLOWED_VISIBILITY_KEYS = [
    'hero',
    'quickStats',
    'profil',
    'ketuaEstafet',
    'pelindungPembina',
    'pengurus',
    'rantingPk',
    'kegiatan',
    'galeri',
    'kontak',
  ];

  const normalizeDisplayOrderList = (order: unknown): string[] => {
    const out: string[] = [];
    if (Array.isArray(order)) {
      for (const raw of order) {
        const key = String(raw || '').trim();
        if (ALLOWED_DISPLAY_ORDER_SET.has(key) && !out.includes(key)) out.push(key);
      }
    }
    for (const key of DEFAULT_DISPLAY_ORDER) {
      if (!out.includes(key)) out.push(key);
    }
    return out;
  };

  const sortListByDisplayOrder = (items: any[]): any[] =>
    [...items]
      .map((item, idx) => ({ item, idx }))
      .sort((a, b) => {
        const oa = Number.isFinite(Number(a.item?.displayOrder ?? a.item?.orderIndex))
          ? Number(a.item?.displayOrder ?? a.item?.orderIndex)
          : 9999;
        const ob = Number.isFinite(Number(b.item?.displayOrder ?? b.item?.orderIndex))
          ? Number(b.item?.displayOrder ?? b.item?.orderIndex)
          : 9999;
        return oa !== ob ? oa - ob : a.idx - b.idx;
      })
      .map((entry) => entry.item);

  const cleanDisplayText = (val: unknown, maxLen = 180): string =>
    String(val ?? '').trim().slice(0, maxLen);

  const sanitizeLandingLayoutServer = (input: unknown, existing: Record<string, any> = {}): Record<string, any> => {
    const prev = existing && typeof existing === 'object' ? existing : {};
    if (!input || typeof input !== 'object') return prev;
    const raw = input as Record<string, any>;
    const out: Record<string, any> = { ...prev };

    if (raw.heroBadgeOverride !== undefined) out.heroBadgeOverride = cleanDisplayText(raw.heroBadgeOverride, 80);
    if (raw.heroTitleOverride !== undefined) out.heroTitleOverride = cleanDisplayText(raw.heroTitleOverride, 180);
    if (raw.heroDescriptionOverride !== undefined) out.heroDescriptionOverride = cleanDisplayText(raw.heroDescriptionOverride, 400);
    if (raw.heroOfficerSectionTitle !== undefined) out.heroOfficerSectionTitle = cleanDisplayText(raw.heroOfficerSectionTitle, 120);

    if (raw.heroHeight !== undefined && ALLOWED_HERO_HEIGHTS.has(String(raw.heroHeight))) {
      out.heroHeight = String(raw.heroHeight);
    }
    if (raw.heroTextAlign === 'left' || raw.heroTextAlign === 'center') {
      out.heroTextAlign = raw.heroTextAlign;
    }
    if (raw.heroOfficerSliderPosition === 'bottom' || raw.heroOfficerSliderPosition === 'right' || raw.heroOfficerSliderPosition === 'hidden') {
      out.heroOfficerSliderPosition = raw.heroOfficerSliderPosition;
    }
    if (raw.heroOfficerCardSize !== undefined && ALLOWED_CARD_SIZES.has(String(raw.heroOfficerCardSize))) {
      out.heroOfficerCardSize = String(raw.heroOfficerCardSize);
    }
    if (raw.heroOfficerPerSlide !== undefined) {
      const n = Number(raw.heroOfficerPerSlide);
      if (n === 1 || n === 2 || n === 3) out.heroOfficerPerSlide = n;
    }
    for (const msKey of ['heroAutoPlayMs', 'heroOfficerAutoPlayMs', 'leadershipAutoPlayMs']) {
      if (raw[msKey] !== undefined) {
        const ms = Number(raw[msKey]);
        if (Number.isFinite(ms)) {
          out[msKey] = ms <= 0 ? 0 : Math.max(2000, Math.min(15000, Math.round(ms)));
        }
      }
    }
    if (raw.aboutColumnsOrder === 'history_first' || raw.aboutColumnsOrder === 'vision_first') {
      out.aboutColumnsOrder = raw.aboutColumnsOrder;
    }
    if (raw.leadershipColumnsOrder === 'ketua_first' || raw.leadershipColumnsOrder === 'patron_first') {
      out.leadershipColumnsOrder = raw.leadershipColumnsOrder;
    }
    if (raw.ketuaCardSize !== undefined && ALLOWED_CARD_SIZES.has(String(raw.ketuaCardSize))) {
      out.ketuaCardSize = String(raw.ketuaCardSize);
    }
    if (raw.ketuaCardAspect !== undefined && ALLOWED_CARD_ASPECTS.has(String(raw.ketuaCardAspect))) {
      out.ketuaCardAspect = String(raw.ketuaCardAspect);
    }
    if (raw.ketuaPerSlide !== undefined) {
      const n = Number(raw.ketuaPerSlide);
      if (n === 1 || n === 2) out.ketuaPerSlide = n;
    }
    if (raw.patronCardSize !== undefined && ALLOWED_CARD_SIZES.has(String(raw.patronCardSize))) {
      out.patronCardSize = String(raw.patronCardSize);
    }
    if (raw.patronCardAspect !== undefined && ALLOWED_CARD_ASPECTS.has(String(raw.patronCardAspect))) {
      out.patronCardAspect = String(raw.patronCardAspect);
    }
    if (raw.patronPerSlide !== undefined) {
      const n = Number(raw.patronPerSlide);
      if (n === 1 || n === 2) out.patronPerSlide = n;
    }
    if (raw.rantingPerRow !== undefined) {
      const n = Number(raw.rantingPerRow);
      if (n === 2 || n === 3 || n === 4) out.rantingPerRow = n;
    }
    if (raw.rantingAutoPlayMs !== undefined) {
      const ms = Number(raw.rantingAutoPlayMs);
      if (Number.isFinite(ms)) {
        out.rantingAutoPlayMs = ms <= 0 ? 0 : Math.max(2000, Math.min(15000, Math.round(ms)));
      }
    }
    if (raw.rantingShowArrows !== undefined) {
      out.rantingShowArrows = Boolean(raw.rantingShowArrows);
    }
    if (raw.sectionVisibility && typeof raw.sectionVisibility === 'object') {
      const nextVis: Record<string, boolean> = { ...(prev.sectionVisibility || {}) };
      for (const vKey of ALLOWED_VISIBILITY_KEYS) {
        if (raw.sectionVisibility[vKey] !== undefined) {
          nextVis[vKey] = Boolean(raw.sectionVisibility[vKey]);
        }
      }
      out.sectionVisibility = nextVis;
    }

    return out;
  };

  app.get('/api/display-order', async (_req, res) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const settingsRow = await getCollectionByKey('settings');
      const offRow = await getCollectionByKey('officers');
      const unitsRow = await getCollectionByKey('units');
      const settings = settingsRow?.dataJson ? JSON.parse(settingsRow.dataJson) : {};
      const officersRaw = offRow?.dataJson ? JSON.parse(offRow.dataJson) : [];
      const unitsRaw = unitsRow?.dataJson ? JSON.parse(unitsRow.dataJson) : [];

      const pacOfficers = Array.isArray(officersRaw)
        ? sortListByDisplayOrder(officersRaw.filter((o: any) => !getRecordScopeId(o)))
        : [];
      const units = Array.isArray(unitsRaw) ? sortListByDisplayOrder(unitsRaw) : [];

      res.json({
        ok: true,
        sectionOrder: normalizeDisplayOrderList(settings.sectionOrder),
        navMenuLabels: settings.navMenuLabels || {},
        sectionTitles: settings.sectionTitles || {},
        landingLayout: settings.landingLayout || {},
        officers: pacOfficers,
        units,
        updatedAt: settings.displayConfigUpdatedAt || null,
        updatedBy: settings.displayConfigUpdatedBy || null,
      });
    } catch (error: any) {
      res.status(500).json({ error: error?.message || 'Gagal memuat konfigurasi urutan tampil' });
    }
  });

  const handleSaveDisplayOrderServer = async (req: express.Request, res: express.Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const session = getSessionFromReq(req);
    if (!session) {
      return res.status(401).json({ error: 'Autentikasi diperlukan (401)' });
    }
    if (!isAdminSession(session)) {
      return res.status(403).json({
        error:
          'Akses ditolak (403): Hanya super_admin atau admin_pac yang diizinkan mengubah urutan dan tata letak tampil.',
      });
    }
    if (
      !canSessionAccessTab(session, 'display-order') ||
      isSessionReadOnly(session) ||
      session.permissions?.canEdit === false
    ) {
      return res.status(403).json({
        error: 'Akses ditolak (403): Akun Anda dibatasi oleh Super Admin untuk mengubah tata letak.',
      });
    }
    try {
      const body = req.body;
      if (!body || typeof body !== 'object') {
        return res.status(400).json({ error: 'Payload JSON tidak valid' });
      }
      const updatedAt = new Date().toISOString();
      const updatedBy = session.fullName || session.username || 'Admin';

      const settingsRow = await getCollectionByKey('settings');
      const offRow = await getCollectionByKey('officers');
      const unitsRow = await getCollectionByKey('units');
      const currentSettings = settingsRow?.dataJson ? JSON.parse(settingsRow.dataJson) : {};
      let nextOfficers: any[] = offRow?.dataJson ? JSON.parse(offRow.dataJson) : [];
      const currentUnits: any[] = unitsRow?.dataJson ? JSON.parse(unitsRow.dataJson) : [];
      if (!Array.isArray(nextOfficers)) nextOfficers = [];

      const nextSettings: Record<string, any> = {
        ...currentSettings,
        sectionOrder:
          body.sectionOrder !== undefined
            ? normalizeDisplayOrderList(body.sectionOrder)
            : normalizeDisplayOrderList(currentSettings.sectionOrder),
        navMenuLabels: { ...(currentSettings.navMenuLabels || {}) },
        sectionTitles: { ...(currentSettings.sectionTitles || {}) },
        landingLayout: sanitizeLandingLayoutServer(body.landingLayout, currentSettings.landingLayout),
        displayConfigUpdatedAt: updatedAt,
        displayConfigUpdatedBy: updatedBy,
      };

      if (body.navMenuLabels && typeof body.navMenuLabels === 'object') {
        for (const key of ALLOWED_NAV_LABEL_KEYS) {
          if (body.navMenuLabels[key] !== undefined) {
            const val = cleanDisplayText(body.navMenuLabels[key], 80);
            if (val) nextSettings.navMenuLabels[key] = val;
          }
        }
      }
      if (body.sectionTitles && typeof body.sectionTitles === 'object') {
        for (const key of ALLOWED_SECTION_TITLE_KEYS) {
          if (body.sectionTitles[key] !== undefined) {
            const val = cleanDisplayText(body.sectionTitles[key], 240);
            if (val) {
              nextSettings.sectionTitles[key] = val;
            } else {
              delete nextSettings.sectionTitles[key];
            }
          }
        }
      }

      if (Array.isArray(body.officers)) {
        const patchMap = new Map<string, any>();
        body.officers.forEach((entry: any, idx: number) => {
          const id = cleanDisplayText(entry?.id, 120);
          if (!id) return;
          const n = Number(entry?.displayOrder ?? entry?.orderIndex);
          const order = Number.isFinite(n) && n >= 1 ? Math.round(n) : idx + 1;
          patchMap.set(id, { ...entry, order });
        });
        nextOfficers = nextOfficers.map((o: any) => {
          if (getRecordScopeId(o)) return o;
          const patch = patchMap.get(String(o?.id || '').trim());
          if (!patch) return o;
          return {
            ...o,
            fullName: cleanDisplayText(patch.fullName, 140) || o.fullName,
            position: cleanDisplayText(patch.position, 140) || o.position,
            nia: patch.nia !== undefined ? cleanDisplayText(patch.nia, 64) : o.nia,
            displayOrder: patch.order,
            orderIndex: patch.order,
          };
        });
      }

      const sortedPac = sortListByDisplayOrder(nextOfficers.filter((o: any) => !getRecordScopeId(o)));
      if (sortedPac.length > 0) {
        nextSettings.pacOfficersSlider = sortedPac.map((o: any) => {
          const rawOrg = String(o.organization || '').trim().toUpperCase();
          const org =
            rawOrg === 'IPPNU'
              ? 'IPPNU'
              : rawOrg === 'IPNU'
              ? 'IPNU'
              : /\bippnu\b/i.test(String(o.position || ''))
              ? 'IPPNU'
              : 'IPNU';
          return {
            id: `slide-${o.id}`,
            name: o.fullName,
            position: o.position,
            organization: org,
            photo:
              o.photoUrl ||
              o.avatar ||
              (org === 'IPPNU' ? '/images/avatar-ippnu.svg' : '/images/avatar-ipnu.svg'),
            quote: o.bio || o.description || `Pengurus Harian PAC ${org} Kecamatan Dukun`,
          };
        });
      }

      let nextUnits = Array.isArray(currentUnits) ? [...currentUnits] : [];
      const renamedUnits = new Map<string, string>();
      if (Array.isArray(body.units)) {
        const patchMap = new Map<string, any>();
        body.units.forEach((entry: any, idx: number) => {
          const id = cleanDisplayText(entry?.id, 120);
          if (!id) return;
          const n = Number(entry?.displayOrder ?? entry?.orderIndex);
          const order = Number.isFinite(n) && n >= 1 ? Math.round(n) : idx + 1;
          patchMap.set(id, { ...entry, order });
        });
        const inferUnitTypeServer = (u: any): 'RANTING' | 'KOMISARIAT' => {
          const t = String(u?.type || '').trim().toUpperCase();
          if (t === 'KOMISARIAT' || t === 'PK' || t.includes('KOMISARIAT')) return 'KOMISARIAT';
          if (t === 'RANTING' || t === 'PR' || t.includes('RANTING')) return 'RANTING';
          const idLow = String(u?.id || '').trim().toLowerCase();
          if (idLow.startsWith('pk-') || idLow.startsWith('komisariat-')) return 'KOMISARIAT';
          const nameLow = `${u?.name || ''} ${u?.villageOrSchool || ''}`.toLowerCase();
          if (
            /^pk[\s.-]/i.test(String(u?.name || '').trim()) ||
            /\b(komisariat|smk|sma|ma\s|mts|smp|sekolah|madrasah|pesantren|ponpes)\b/i.test(nameLow)
          ) {
            return 'KOMISARIAT';
          }
          return 'RANTING';
        };
        nextUnits = nextUnits.map((u: any) => {
          const uid = String(u?.id || '').trim();
          const safeType = inferUnitTypeServer(u);
          const patch = patchMap.get(uid);
          if (!patch) return { ...u, type: safeType };
          const nextName = cleanDisplayText(patch.name, 140) || u.name;
          const nextVillage =
            patch.villageOrSchool !== undefined
              ? cleanDisplayText(patch.villageOrSchool, 140) || u.villageOrSchool
              : u.villageOrSchool;
          const rawStatus = cleanDisplayText(patch.activeStatus, 32).toUpperCase();
          const nextStatus = ALLOWED_UNIT_STATUSES.has(rawStatus) ? rawStatus : u.activeStatus;
          if (nextName !== u.name) renamedUnits.set(uid, nextName);
          return {
            ...u,
            type: safeType,
            name: nextName,
            villageOrSchool: nextVillage,
            activeStatus: nextStatus,
            displayOrder: patch.order,
            orderIndex: patch.order,
            lastUpdated: updatedAt.split('T')[0],
          };
        });
      }

      const sortedUnits = sortListByDisplayOrder(nextUnits);

      if (renamedUnits.size > 0) {
        nextOfficers = nextOfficers.map((o: any) => {
          const uid = getRecordScopeId(o);
          return uid && renamedUnits.has(uid) ? { ...o, unitName: renamedUnits.get(uid) } : o;
        });
        for (const relKey of ['members', 'spDocs', 'activities']) {
          const relRow = await getCollectionByKey(relKey);
          const relData = relRow?.dataJson ? JSON.parse(relRow.dataJson) : null;
          if (Array.isArray(relData)) {
            let changed = false;
            const nextRel = relData.map((item: any) => {
              const uid = getRecordScopeId(item);
              if (uid && renamedUnits.has(uid)) {
                changed = true;
                const newUnitName = renamedUnits.get(uid);
                return relKey === 'activities'
                  ? { ...item, unitName: newUnitName, organizer: newUnitName }
                  : { ...item, unitName: newUnitName };
              }
              return item;
            });
            if (changed) await upsertCollection(relKey, nextRel);
          }
        }
      }

      await upsertCollection('settings', nextSettings);
      await upsertCollection('officers', nextOfficers);
      await upsertCollection('units', sortedUnits);
      await syncOfficersArrayToRelational(nextOfficers);
      invalidatePublicStateCache();

      res.json({
        ok: true,
        settings: nextSettings,
        officers: nextOfficers,
        units: sortedUnits,
        updatedAt,
        updatedBy,
      });
    } catch (error: any) {
      res.status(500).json({ error: error?.message || 'Gagal menyimpan konfigurasi urutan tampil' });
    }
  };

  app.post('/api/display-order', handleSaveDisplayOrderServer);
  app.put('/api/display-order', handleSaveDisplayOrderServer);

  app.post('/api/d1/officers', async (req, res) => {
    const session = getSessionFromReq(req);
    if (!session) return res.status(401).json({ error: 'Autentikasi diperlukan (401)' });
    if (
      isSessionReadOnly(session) ||
      !canSessionAccessTab(session, 'pac-officers') ||
      (session.permissions?.canCreate === false && session.permissions?.canEdit === false)
    ) {
      return res.status(403).json({
        error: 'Akses ditolak (403): Akun Anda tidak memiliki izin mengubah data pengurus.',
      });
    }
    try {
      const off = req.body;
      if (!off || !off.id || !off.fullName) {
        return res.status(400).json({ error: 'id and fullName are required' });
      }
      let unitId = off.unitId || off.ranting_id ? String(off.unitId || off.ranting_id) : undefined;
      let unitName = off.unitName ? String(off.unitName) : undefined;
      if (!isAdminSession(session)) {
        if (!session.scopeId) return res.status(403).json({ error: 'Akun tidak memiliki scopeId' });
        if (unitId && unitId !== session.scopeId) {
          return res.status(403).json({ error: 'Akses ditolak (403): Unit tidak sesuai.' });
        }
        unitId = session.scopeId;
        unitName = session.unitName || unitName;
      }
      const saved = await upsertOfficerInSql({
        id: String(off.id),
        fullName: String(off.fullName),
        nia: off.nia ? String(off.nia) : undefined,
        position: String(off.position || 'Pengurus'),
        department: off.department ? String(off.department) : undefined,
        organization: String(off.organization || 'IPNU'),
        phone: off.phone ? String(off.phone) : undefined,
        email: off.email ? String(off.email) : undefined,
        photoUrl: off.photoUrl || off.avatar ? String(off.photoUrl || off.avatar) : undefined,
        period: off.period ? String(off.period) : undefined,
        status: off.status ? String(off.status) : 'Aktif',
        unitId,
        unitName,
        orderIndex: typeof off.orderIndex === 'number' ? off.orderIndex : 1,
        bio: off.bio || off.description ? String(off.bio || off.description) : undefined,
      });
      res.json({ ok: true, officer: saved });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to upsert D1 officer' });
    }
  });

  const handleDeleteOfficer = async (req: express.Request, res: express.Response) => {
    const session = getSessionFromReq(req);
    if (!session) return res.status(401).json({ error: 'Autentikasi diperlukan (401)' });
    if (
      isSessionReadOnly(session) ||
      !canSessionAccessTab(session, 'pac-officers') ||
      session.permissions?.canDelete === false
    ) {
      return res.status(403).json({
        error: 'Akses ditolak (403): Akun Anda tidak memiliki izin menghapus pengurus.',
      });
    }
    try {
      if (!isAdminSession(session)) {
        const officers = await getAllOfficersFromSql();
        const existing = officers.find((o: any) => String(o?.id) === req.params.id);
        if (!existing || String(existing.unitId || '') !== session.scopeId) {
          return res.status(403).json({ error: 'Akses ditolak (403)' });
        }
      }
      await deleteOfficerFromSql(req.params.id);
      res.json({ ok: true });
    } catch (error: any) {
      res.status(500).json({ error: error.message || 'Failed to delete officer' });
    }
  };

  app.delete('/api/d1/officers/:id', handleDeleteOfficer);
  app.delete('/api/officers/:id', handleDeleteOfficer);

  const escapeHtmlAttr = (val: unknown): string =>
    String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

  const resolveSafeOgImage = (rawUrl: unknown, origin: string): string => {
    const s = String(rawUrl || '').trim();
    if (!s) return `${origin}/icon%20web.png`;
    if (/^https?:\/\//i.test(s)) return s;
    if (s.startsWith('/') && !s.startsWith('//')) {
      return `${origin}${s.replace(/ /g, '%20')}`;
    }
    return `${origin}/icon%20web.png`;
  };

  const renderHtmlWithOgMeta = async (baseHtml: string, req: express.Request): Promise<string> => {
    try {
      const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'pelajarnudukun.my.id')
        .split(',')[0]
        .trim();
      const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
        .split(',')[0]
        .trim();
      const origin = `${proto}://${host}`;
      const cleanPath = (req.path || '/').replace(/\/+$/, '') || '/';

      let siteTitle = 'PELAJAR NU DUKUN - Sistem Informasi dan Database Organisasi';
      let siteDesc = 'Sistem Informasi dan Database Organisasi PAC IPNU IPPNU Kecamatan Dukun, Gresik.';
      let ogImage = `${origin}/icon%20web.png`;
      let ogTitle = siteTitle;
      let ogDesc = siteDesc;
      let ogUrl = `${origin}${cleanPath === '/' ? '/' : cleanPath}`;
      let ogType = 'website';

      const settingsRow = await getCollectionByKey('settings');
      if (settingsRow?.dataJson) {
        const parsedSettings = JSON.parse(settingsRow.dataJson);
        if (parsedSettings?.siteTitle) {
          siteTitle = `${String(parsedSettings.siteTitle).trim()} - Sistem Informasi dan Database Organisasi`;
          ogTitle = siteTitle;
        }
        if (parsedSettings?.metaDescription) {
          siteDesc = String(parsedSettings.metaDescription).trim().slice(0, 160);
          ogDesc = siteDesc;
        }
        const brandLogo = parsedSettings?.logoUrl || parsedSettings?.logo;
        if (brandLogo) ogImage = resolveSafeOgImage(brandLogo, origin);
      }

      const newsMatch = cleanPath.match(/^\/(?:kegiatan|berita)\/([^/]+)$/i);
      if (newsMatch) {
        const rawKey = decodeURIComponent(newsMatch[1] || '').trim().toLowerCase();
        const keySlug = slugifyId(rawKey);
        const actsRow = await getCollectionByKey('activities');
        if (actsRow?.dataJson) {
          const acts = JSON.parse(actsRow.dataJson);
          if (Array.isArray(acts)) {
            const matched = acts.find((a: any) => {
              if (!a) return false;
              const pub = !a.publicationStatus || a.publicationStatus === 'PUBLISHED';
              if (!pub) return false;
              const aId = String(a.id || '').trim().toLowerCase();
              const aTitle = String(a.title || '').trim();
              return (
                aId === rawKey ||
                (keySlug && slugifyId(aId) === keySlug) ||
                (keySlug && aTitle && slugifyId(aTitle) === keySlug)
              );
            });
            if (matched) {
              ogTitle = `${String(matched.title || 'Berita Kegiatan').trim()} | PELAJAR NU DUKUN`;
              const rawSummary = String(matched.summary || matched.description || '')
                .replace(/\s+/g, ' ')
                .trim();
              ogDesc = rawSummary
                ? rawSummary.length > 150
                  ? `${rawSummary.slice(0, 150)}...`
                  : rawSummary
                : siteDesc;
              const thumb =
                matched.coverImage ||
                matched.imageUrl ||
                (Array.isArray(matched.photos) && matched.photos[0]) ||
                '';
              if (thumb) ogImage = resolveSafeOgImage(thumb, origin);
              ogType = 'article';
            }
          }
        }
      }

      const eTitle = escapeHtmlAttr(ogTitle);
      const eDesc = escapeHtmlAttr(ogDesc);
      const eImg = escapeHtmlAttr(ogImage);
      const eUrl = escapeHtmlAttr(ogUrl);
      const eType = escapeHtmlAttr(ogType);

      let html = baseHtml;
      html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${eTitle}</title>`);
      const replaceOrInject = (regex: RegExp, tag: string) => {
        if (regex.test(html)) {
          html = html.replace(regex, tag);
        } else {
          html = html.replace('</head>', `    ${tag}\n  </head>`);
        }
      };
      replaceOrInject(/<meta\s+name="description"[^>]*>/i, `<meta name="description" content="${eDesc}" />`);
      replaceOrInject(/<meta\s+property="og:title"[^>]*>/i, `<meta property="og:title" content="${eTitle}" />`);
      replaceOrInject(/<meta\s+property="og:description"[^>]*>/i, `<meta property="og:description" content="${eDesc}" />`);
      replaceOrInject(/<meta\s+property="og:type"[^>]*>/i, `<meta property="og:type" content="${eType}" />`);
      replaceOrInject(/<meta\s+property="og:url"[^>]*>/i, `<meta property="og:url" content="${eUrl}" />`);
      replaceOrInject(/<meta\s+property="og:image"[^>]*>/i, `<meta property="og:image" content="${eImg}" />`);
      replaceOrInject(/<meta\s+name="twitter:title"[^>]*>/i, `<meta name="twitter:title" content="${eTitle}" />`);
      replaceOrInject(/<meta\s+name="twitter:description"[^>]*>/i, `<meta name="twitter:description" content="${eDesc}" />`);
      replaceOrInject(/<meta\s+name="twitter:image"[^>]*>/i, `<meta name="twitter:image" content="${eImg}" />`);
      return html;
    } catch {
      return baseHtml;
    }
  };

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.get(/^\/(kegiatan|berita)\/[^/]+$/i, async (req, res, next) => {
      try {
        const rawHtml = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf-8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        const injected = await renderHtmlWithOgMeta(transformed, req);
        res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').send(injected);
      } catch (e) {
        next(e);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=86400');
          }
        },
      })
    );
    app.get('*', async (req, res) => {
      try {
        res.setHeader('Cache-Control', 'no-cache');
        const indexPath = path.join(distPath, 'index.html');
        const rawHtml = fs.readFileSync(indexPath, 'utf-8');
        const injected = await renderHtmlWithOgMeta(rawHtml, req);
        res.status(200).setHeader('Content-Type', 'text/html; charset=utf-8').send(injected);
      } catch {
        res.sendFile(path.join(distPath, 'index.html'));
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
    // Pre-warm public state cache in background so the first visitor loads fast
    getAllCollections()
      .then((rows) => {
        const collections: Record<string, unknown> = {};
        for (const row of rows) {
          if (row.collectionKey === 'currentUser') continue;
          try {
            const parsed = JSON.parse(row.dataJson);
            const filtered = filterCollectionBySession(row.collectionKey, parsed, null);
            if (filtered !== undefined) collections[row.collectionKey] = filtered;
          } catch {
            // ignore malformed JSON
          }
        }
        const jsonStr = JSON.stringify({
          ok: true,
          version: String(stateRevision),
          collections,
          role: 'public',
          scopeId: null,
          engine: 'kv-d1-sql',
        });
        const hash = crypto.createHash('sha1').update(jsonStr).digest('hex').slice(0, 12);
        publicStateCache = {
          expiresAt: Date.now() + PUBLIC_STATE_CACHE_TTL_MS,
          etag: `"v${stateRevision}-${hash}"`,
          json: jsonStr,
          gzipped: zlib.gzipSync(jsonStr, { level: 4 }),
        };
      })
      .catch(() => {});
  });
}

startServer();
