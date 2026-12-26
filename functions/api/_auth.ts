import { SESSION_TTL_SECONDS } from './_types';
import type { CloudflareD1Database, CloudflareKVNamespace, Env } from './_types';

export type CanonicalRole = 'super_admin' | 'admin_pac' | 'operator_ranting';

export interface SessionPermissions {
  readOnly?: boolean;
  canCreate?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
}

export interface ServerSession {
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

export function getKv(env: Env): CloudflareKVNamespace | undefined {
  return env?.SETTINGS_KV || env?.PAC_KV;
}

export function getD1(env: Env): CloudflareD1Database | undefined {
  return env?.DB || env?.PAC_D1;
}

export function safeDecodeParam(raw: unknown): string {
  try {
    return decodeURIComponent(String(raw ?? '')).trim();
  } catch {
    return String(raw ?? '').trim();
  }
}

export function buildCorsHeaders(request: Request, env?: Env): Record<string, string> {
  const origin = request.headers.get('Origin') || '';
  const reqUrl = new URL(request.url);
  const allowedSet = new Set<string>([reqUrl.origin]);
  const addHostVariants = (hostname: string) => {
    const cleanHost = String(hostname || '').trim().toLowerCase();
    if (!cleanHost || cleanHost.includes(' ')) return;
    allowedSet.add(`https://${cleanHost}`);
    if (cleanHost.startsWith('www.')) {
      allowedSet.add(`https://${cleanHost.slice(4)}`);
    } else if (cleanHost.includes('.') && cleanHost !== 'localhost') {
      allowedSet.add(`https://www.${cleanHost}`);
    }
  };
  addHostVariants(reqUrl.hostname);
  const fwdHost = String(request.headers.get('X-Forwarded-Host') || '').split(',')[0].trim();
  if (fwdHost) {
    try {
      const parsedFwd = new URL(`https://${fwdHost}`);
      allowedSet.add(parsedFwd.origin);
      addHostVariants(parsedFwd.hostname);
    } catch {
      // ignore invalid forwarded host
    }
  }
  const rawAllowed = String(env?.ALLOWED_ORIGIN || '').trim();
  if (rawAllowed) {
    for (const part of rawAllowed.split(',')) {
      const clean = part.trim().replace(/\/+$/, '');
      if (!clean || clean === '*') continue;
      allowedSet.add(clean);
      try {
        const parsed = new URL(clean);
        if (parsed.protocol === 'https:') addHostVariants(parsed.hostname);
      } catch {
        // ignore invalid origin
      }
    }
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Requested-With, X-Admin-Reset-Token, If-None-Match',
    'Access-Control-Allow-Credentials': 'true',
    'Vary': 'Origin',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': origin && allowedSet.has(origin) ? origin : reqUrl.origin,
  };
  return headers;
}

export function jsonResponse(
  request: Request,
  data: unknown,
  status = 200,
  env?: Env
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: buildCorsHeaders(request, env),
  });
}

export function normalizeCanonicalRole(role?: string | null): CanonicalRole {
  const clean = String(role || '').trim().toLowerCase();
  if (clean === 'super_admin') return 'super_admin';
  if (clean === 'admin_pac') return 'admin_pac';
  return 'operator_ranting';
}

export function getSessionCanonicalRole(session: ServerSession | null): CanonicalRole {
  if (!session || typeof session !== 'object') return 'operator_ranting';
  return normalizeCanonicalRole(session.canonicalRole || session.role);
}

export function isSuperAdminSession(session: ServerSession | null): boolean {
  return !!session && getSessionCanonicalRole(session) === 'super_admin';
}

export function isAdminSession(session: ServerSession | null): boolean {
  if (!session) return false;
  const role = getSessionCanonicalRole(session);
  return role === 'super_admin' || role === 'admin_pac';
}

export function isBranchSession(session: ServerSession | null): boolean {
  return !!session && session.canonicalRole === 'operator_ranting';
}

export function isSessionReadOnly(session: ServerSession | null): boolean {
  if (!session || isSuperAdminSession(session)) return false;
  return !!session.permissions?.readOnly;
}

export function canSessionAccessTab(session: ServerSession | null, tabId: string): boolean {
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

export function canSessionWriteCollection(
  session: ServerSession | null,
  collectionKey: string
): { ok: boolean; error?: string } {
  if (!session) {
    return { ok: false, error: 'Autentikasi diperlukan (401).' };
  }
  if (isSuperAdminSession(session)) {
    return { ok: true };
  }
  if (collectionKey === 'logs' || collectionKey === 'notifications') {
    return { ok: true };
  }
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

export function validateUsersMutationBySession(
  incomingUsers: unknown,
  existingUsers: unknown,
  session: ServerSession
): { ok: boolean; error?: string } {
  if (isSuperAdminSession(session)) {
    return { ok: true };
  }
  if (!isAdminSession(session) || !canSessionAccessTab(session, 'user-management')) {
    return {
      ok: false,
      error: 'Akses ditolak (403): Anda tidak memiliki izin mengelola akun pengguna.',
    };
  }
  if (!Array.isArray(incomingUsers)) {
    return { ok: false, error: 'Format data pengguna tidak valid.' };
  }
  const prevList = Array.isArray(existingUsers) ? existingUsers : [];
  const prevById = new Map<string, any>();
  for (const prev of prevList) {
    if (prev && prev.id) prevById.set(String(prev.id), prev);
  }

  // Ensure existing super_admin accounts are not deleted, downgraded, disabled, or tampered with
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
        error: 'Akses ditolak (403): Hanya Super Admin yang dapat membuat atau menetapkan peran Super Admin.',
      };
    }

    if (prev && prevRole === 'super_admin') {
      const sameUser =
        normalizeLoginIdentifier(prev.username) === normalizeLoginIdentifier(u.username) &&
        String(prev.fullName || '') === String(u.fullName || '') &&
        nextRole === 'super_admin' &&
        Boolean(prev.isActive) === Boolean(u.isActive) &&
        !(typeof u.password === 'string' && u.password.trim());
      if (!sameUser) {
        return {
          ok: false,
          error: 'Akses ditolak (403): Hanya Super Admin yang dapat mengubah akun Super Admin.',
        };
      }
    }

    // Prevent non-super_admin from altering access restrictions on themselves or admin_pac accounts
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

export const SESSION_COOKIE_NAME = 'pac_nu_session';

function parseAllCookieValues(cookieHeader: string | null, name: string): string[] {
  const values: string[] = [];
  if (!cookieHeader) return values;
  const seen = new Set<string>();
  const parts = cookieHeader.split(';');
  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    if (key === name) {
      const rawVal = part.slice(eqIdx + 1).trim();
      let decoded = rawVal;
      try {
        decoded = decodeURIComponent(rawVal);
      } catch {
        decoded = rawVal;
      }
      if (decoded && !seen.has(decoded)) {
        seen.add(decoded);
        values.push(decoded);
      }
    }
  }
  return values;
}

export function extractBearerCandidates(request: Request): string[] {
  const candidates: string[] = [];
  const seen = new Set<string>();
  const authHeader = request.headers.get('Authorization') || '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token.length > 0 && !seen.has(token)) {
      seen.add(token);
      candidates.push(token);
    }
  }
  const cookieTokens = parseAllCookieValues(request.headers.get('Cookie'), SESSION_COOKIE_NAME);
  for (const cookieToken of cookieTokens) {
    if (/^[a-f0-9]{32,128}$/i.test(cookieToken) && !seen.has(cookieToken)) {
      seen.add(cookieToken);
      candidates.push(cookieToken);
    }
  }
  return candidates;
}

export function extractBearerToken(request: Request): string | null {
  const candidates = extractBearerCandidates(request);
  return candidates.length > 0 ? candidates[0] : null;
}

function isHttpsRequest(request: Request): boolean {
  const proto = (request.headers.get('X-Forwarded-Proto') || '').split(',')[0].trim().toLowerCase();
  if (proto === 'https') return true;
  if (proto === 'http') return false;
  try {
    return new URL(request.url).protocol === 'https:';
  } catch {
    return true;
  }
}

function resolveCookieSameSiteAttrs(request: Request, env?: Env): string {
  const configured = String((env as any)?.SESSION_COOKIE_SAMESITE || '').trim().toLowerCase();
  if (configured === 'none') return 'SameSite=None; Partitioned';
  if (configured === 'lax') return 'SameSite=Lax';
  if (configured === 'strict') return 'SameSite=Strict';
  const secFetchSite = String(request.headers.get('Sec-Fetch-Site') || '').trim().toLowerCase();
  if (secFetchSite === 'cross-site') return 'SameSite=None; Partitioned';
  const origin = String(request.headers.get('Origin') || '').trim();
  if (origin) {
    try {
      const originHost = new URL(origin).hostname.toLowerCase().replace(/^www\./, '');
      const reqHost = String(request.headers.get('X-Forwarded-Host') || new URL(request.url).hostname)
        .split(',')[0]
        .trim()
        .toLowerCase()
        .split(':')[0]
        .replace(/^www\./, '');
      if (originHost && reqHost && originHost !== reqHost) {
        return 'SameSite=None; Partitioned';
      }
    } catch {
      // default Lax
    }
  }
  return 'SameSite=Lax';
}

export function buildSessionCookie(request: Request, token: string, env?: Env): string {
  const maxAge = SESSION_TTL_SECONDS;
  if (isHttpsRequest(request)) {
    return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; ${resolveCookieSameSiteAttrs(request, env)}`;
  }
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Lax`;
}

export function buildClearSessionCookie(request: Request, env?: Env): string {
  if (isHttpsRequest(request)) {
    return `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; ${resolveCookieSameSiteAttrs(request, env)}`;
  }
  return `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`;
}

export function withSetCookieHeader(response: Response, cookieValue: string): Response {
  const headers = new Headers(response.headers);
  headers.append('Set-Cookie', cookieValue);
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export function toSafePublicUser(user: any) {
  if (!user || typeof user !== 'object') return null;
  const scopeId = String(user.scopeId || user.targetUnitId || '').trim();
  const { password: _pw, passwordHash: _pwh, password_hash: _pwh2, ...rest } = user;
  return {
    ...rest,
    scopeId: scopeId || undefined,
    targetUnitId: user.targetUnitId || scopeId || undefined,
  };
}

export function sanitizeUsersList(users: unknown): any[] {
  if (!Array.isArray(users)) return [];
  return users.map((u) => toSafePublicUser(u)).filter(Boolean);
}

export function normalizeLoginIdentifier(value: unknown): string {
  return String(value ?? '').trim().toLowerCase();
}

export function getStoredPassword(user: any): string {
  if (!user || typeof user !== 'object') return '';
  return String(user.passwordHash || user.password_hash || user.password || '');
}

export function isUserAccountDisabled(user: any): boolean {
  if (!user || typeof user !== 'object') return true;
  if (user.isActive === false || user.isActive === 0) return true;
  if (typeof user.isActive === 'string' && user.isActive.trim().toLowerCase() === 'false') {
    return true;
  }
  return false;
}

export function matchesUserRecord(u: any, identifier: string): boolean {
  const clean = normalizeLoginIdentifier(identifier);
  const cleanUsername = normalizeAccountUsername(identifier);
  if (!clean || !u || typeof u !== 'object') return false;
  return (
    (Boolean(cleanUsername) && normalizeAccountUsername(u.username) === cleanUsername) ||
    normalizeLoginIdentifier(u.email) === clean ||
    normalizeLoginIdentifier(u.id) === clean
  );
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function hexToBytes(hex: string): Uint8Array {
  const len = Math.floor(hex.length / 2);
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    out[i] = parseInt(hex.substr(i * 2, 2), 16);
  }
  return out;
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

export async function timingSafeCompareSecret(a: string, b: string): Promise<boolean> {
  const strA = String(a ?? '');
  const strB = String(b ?? '');
  if (!strA || !strB) return false;
  const enc = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(strA)),
    crypto.subtle.digest('SHA-256', enc.encode(strB)),
  ]);
  const bytesA = new Uint8Array(hashA);
  const bytesB = new Uint8Array(hashB);
  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0 && strA.length === strB.length;
}

export function isAdminResetDisabled(env?: Env): boolean {
  const val = String((env as any)?.DISABLE_ADMIN_RESET || '').trim().toLowerCase();
  return val === 'true' || val === '1' || val === 'yes';
}

export function normalizeAccountUsername(value: unknown): string {
  return String(value ?? '').trim().replace(/^@+/, '').toLowerCase();
}

function isValidPbkdf2HashStr(stored: unknown): boolean {
  const s = String(stored || '').trim();
  if (!s.startsWith('pbkdf2$')) return false;
  const parts = s.split('$');
  return parts.length === 3 || parts.length === 4;
}

export function deduplicateUsersCollection(rawUsers: unknown): {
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
    if (isValidPbkdf2HashStr(u?.passwordHash)) s += 50;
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
      if (!isValidPbkdf2HashStr(primary.passwordHash) && isValidPbkdf2HashStr(dup.passwordHash)) {
        primary.passwordHash = dup.passwordHash;
      }
      if (normalizeCanonicalRole(dup.role) === 'super_admin') primary.role = 'super_admin';
    }
    if (isValidPbkdf2HashStr(primary.passwordHash)) {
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

export function parseExpectedVersionFromRequest(request: Request, body: any): string {
  const fromBody = body?.expectedVersion ?? body?.baseVersion ?? body?.version ?? null;
  const fromHeader = request.headers.get('If-Match') || '';
  const raw =
    fromBody !== null && fromBody !== undefined && String(fromBody).trim() !== ''
      ? String(fromBody).trim()
      : String(fromHeader).trim();
  if (!raw || raw === '*') return '';
  const cleaned = raw.replace(/^W\//i, '').replace(/^"+|"+$/g, '');
  const m = cleaned.match(/^(?:ver|state)-(\d+)(?:-.*)?$/i);
  if (m) return m[1];
  return /^\d+$/.test(cleaned) ? cleaned : '';
}

export function mergeUsersForGenericSync(existingUsers: unknown, incomingUsers: unknown) {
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
      if (prevTs > 0 && incTs > 0 && incTs < prevTs) {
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
  const deduped = deduplicateUsersCollection(Array.from(mergedById.values()));
  return { users: deduped.users, removedDuplicateIds: deduped.removedIds, skippedStaleIds };
}

export async function sha256Hex(value: string): Promise<string> {
  const enc = new TextEncoder();
  const digest = await crypto.subtle.digest('SHA-256', enc.encode(value));
  return bytesToHex(new Uint8Array(digest));
}

export async function hashPasswordPbkdf2(
  password: string,
  existingSaltHex?: string,
  iterations = 100000
): Promise<string> {
  const enc = new TextEncoder();
  const saltBytes = existingSaltHex
    ? hexToBytes(existingSaltHex)
    : crypto.getRandomValues(new Uint8Array(16));
  const saltBuffer = new ArrayBuffer(saltBytes.byteLength);
  const salt = new Uint8Array(saltBuffer);
  salt.set(saltBytes);
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  const saltHex = bytesToHex(salt);
  const hashHex = bytesToHex(new Uint8Array(bits));
  return `pbkdf2$${saltHex}$${hashHex}`;
}

export function needsPasswordRehash(stored?: string | null): boolean {
  if (!stored) return false;
  const s = String(stored);
  if (s.startsWith('pbkdf2$')) {
    const parts = s.split('$');
    return parts.length !== 3;
  }
  return true;
}

export async function verifyPassword(password: string, stored?: string | null): Promise<boolean> {
  if (!password || !stored) return false;
  const s = String(stored).trim();

  if (s.startsWith('pbkdf2$')) {
    const parts = s.split('$');
    if (parts.length === 3) {
      const saltHex = String(parts[1] || '').trim().toLowerCase();
      const expectedHex = String(parts[2] || '').trim().toLowerCase();
      if (!saltHex || !expectedHex) return false;
      const computed = await hashPasswordPbkdf2(password, saltHex, 100000);
      return timingSafeEqualStr(computed, `pbkdf2$${saltHex}$${expectedHex}`);
    }
    if (parts.length === 4) {
      const iter = Number(parts[1]);
      if (!Number.isInteger(iter) || iter < 1 || iter > 500000) return false;
      const saltHex = String(parts[2] || '').trim().toLowerCase();
      const expectedHex = String(parts[3] || '').trim().toLowerCase();
      if (!saltHex || !expectedHex) return false;
      const computed = await hashPasswordPbkdf2(password, saltHex, iter);
      const expectedCanonical = `pbkdf2$${saltHex}$${expectedHex}`;
      return timingSafeEqualStr(computed, expectedCanonical);
    }
    return false;
  }

  if (s.startsWith('sha256$')) {
    const expectedHex = s.slice(7).trim().toLowerCase();
    if (!/^[a-f0-9]{64}$/.test(expectedHex)) return false;
    const computedHex = await sha256Hex(password);
    return timingSafeEqualStr(computedHex, expectedHex);
  }

  // Web Crypto API cannot verify Node scrypt hashes directly; avoid comparing as plaintext.
  if (s.startsWith('scrypt$')) {
    return false;
  }

  // Legacy plain-value comparison strictly for first-time migration
  return timingSafeEqualStr(password, s);
}

export async function hashIncomingUsers(incoming: unknown, existing: unknown): Promise<any[]> {
  if (!Array.isArray(incoming)) return [];
  const prevList = Array.isArray(existing) ? existing : [];
  const result = [];
  for (const user of incoming) {
    if (!user || typeof user !== 'object') continue;
    const uId = String(user.id || '').trim();
    const uName = normalizeLoginIdentifier(user.username);
    const uEmail = normalizeLoginIdentifier(user.email);
    const prev = prevList.find((u: any) => {
      if (!u || typeof u !== 'object') return false;
      if (uId && String(u.id || '').trim() === uId) return true;
      if (uName && normalizeLoginIdentifier(u.username) === uName) return true;
      if (uEmail && normalizeLoginIdentifier(u.email) === uEmail) return true;
      return false;
    });
    const nextUser: any = { ...user };
    if (user.username !== undefined) {
      nextUser.username = normalizeLoginIdentifier(user.username);
    }
    if (user.email !== undefined) {
      nextUser.email = normalizeLoginIdentifier(user.email);
    }
    const prevHash = prev ? getStoredPassword(prev) : '';
    if (user.password && typeof user.password === 'string' && user.password.trim().length > 0) {
      nextUser.passwordHash = await hashPasswordPbkdf2(user.password);
    } else if (!nextUser.passwordHash && prevHash) {
      if (
        prevHash.startsWith('pbkdf2$') ||
        prevHash.startsWith('scrypt$') ||
        prevHash.startsWith('sha256$')
      ) {
        nextUser.passwordHash = prevHash;
      } else {
        nextUser.passwordHash = await hashPasswordPbkdf2(prevHash);
      }
    }
    delete nextUser.password;
    delete nextUser.password_hash;
    result.push(nextUser);
  }
  return result;
}

export function generateSessionToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return bytesToHex(bytes);
}

export async function ensureD1Tables(env: Env): Promise<void> {
  const d1 = getD1(env);
  if (!d1) return;
  await d1
    .prepare(
      `CREATE TABLE IF NOT EXISTS app_state_collections (
        collection_key TEXT PRIMARY KEY,
        data_json TEXT NOT NULL,
        updated_at TEXT DEFAULT (datetime('now'))
      )`
    )
    .run();

  await d1
    .prepare(
      `CREATE TABLE IF NOT EXISTS pac_officers (
        id TEXT PRIMARY KEY,
        full_name TEXT NOT NULL,
        nia TEXT,
        position TEXT NOT NULL,
        department TEXT,
        organization TEXT NOT NULL,
        phone TEXT,
        email TEXT,
        photo_url TEXT,
        period TEXT,
        status TEXT DEFAULT 'Aktif',
        unit_id TEXT,
        unit_name TEXT,
        order_index INTEGER DEFAULT 1,
        bio TEXT,
        updated_at TEXT DEFAULT (datetime('now'))
      )`
    )
    .run();

  await d1
    .prepare(
      `CREATE TABLE IF NOT EXISTS app_sessions (
        token TEXT PRIMARY KEY,
        session_json TEXT NOT NULL,
        expires_at TEXT NOT NULL
      )`
    )
    .run();
}

export async function readCollection(env: Env, key: string): Promise<any | null> {
  const d1 = getD1(env);
  const kv = getKv(env);

  // D1 is authoritative when present so server/CLI updates via `wrangler d1 execute` take effect immediately
  if (d1) {
    try {
      const row = await d1
        .prepare('SELECT data_json FROM app_state_collections WHERE collection_key = ?')
        .bind(key)
        .first<{ data_json: string }>();
      if (row?.data_json) {
        return JSON.parse(row.data_json);
      }
    } catch {
      // Fall through to KV
    }
  }

  if (kv) {
    for (const prefix of ['col:', 'pac_state:']) {
      try {
        const val = await kv.get(`${prefix}${key}`, { type: 'json' });
        if (val !== null && val !== undefined) return val;
      } catch {
        // Continue checking next prefix
      }
    }
  }

  return null;
}

export async function writeCollection(env: Env, key: string, value: unknown): Promise<void> {
  const serialized = JSON.stringify(value);
  const kv = getKv(env);
  const d1 = getD1(env);

  if (kv) {
    await kv.put(`col:${key}`, serialized);
    if (key === 'users' || env.PAC_KV) {
      await kv.put(`pac_state:${key}`, serialized);
    }
  }

  if (d1) {
    await ensureD1Tables(env);
    await d1
      .prepare(
        `INSERT INTO app_state_collections (collection_key, data_json, updated_at)
         VALUES (?, ?, datetime('now'))
         ON CONFLICT(collection_key) DO UPDATE SET
           data_json = excluded.data_json,
           updated_at = datetime('now')`
      )
      .bind(key, serialized)
      .run();
  }
}

export async function revokeUserSessions(env: Env, userId: string): Promise<void> {
  const targetId = String(userId || '').trim();
  if (!targetId) return;
  const d1 = getD1(env);
  const kv = getKv(env);

  if (d1) {
    try {
      await ensureD1Tables(env);
      const { results } = await d1
        .prepare('SELECT token, session_json FROM app_sessions')
        .all<{ token: string; session_json: string }>();
      for (const row of results || []) {
        try {
          const parsed = JSON.parse(row.session_json);
          if (String(parsed?.userId || '') === targetId) {
            await d1.prepare('DELETE FROM app_sessions WHERE token = ?').bind(row.token).run();
            if (kv) {
              await kv.delete(`session:${row.token}`);
            }
          }
        } catch {
          // ignore malformed session row
        }
      }
    } catch {
      // ignore if sessions table unavailable
    }
  }
}

export async function createSession(
  env: Env,
  user: any,
  impersonatedBy?: string
): Promise<ServerSession> {
  const token = generateSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString();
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
    expiresAt,
  };

  const kv = getKv(env);
  if (kv) {
    await kv.put(`session:${token}`, JSON.stringify(session), {
      expirationTtl: SESSION_TTL_SECONDS,
    });
  }

  const d1 = getD1(env);
  if (d1) {
    try {
      await ensureD1Tables(env);
      await d1
        .prepare('INSERT OR REPLACE INTO app_sessions (token, session_json, expires_at) VALUES (?, ?, ?)')
        .bind(token, JSON.stringify(session), expiresAt)
        .run();
    } catch {
      // KV session remains active
    }
  }

  return session;
}

async function readSessionByToken(token: string, env: Env): Promise<ServerSession | null> {
  if (!token) return null;

  let session: ServerSession | null = null;
  const kv = getKv(env);
  if (kv) {
    try {
      session = await kv.get(`session:${token}`, { type: 'json' });
    } catch {
      session = null;
    }
  }

  if (!session) {
    const d1 = getD1(env);
    if (d1) {
      try {
        await ensureD1Tables(env);
        const row = await d1
          .prepare('SELECT session_json, expires_at FROM app_sessions WHERE token = ?')
          .bind(token)
          .first<{ session_json: string; expires_at: string }>();
        if (row?.session_json) {
          session = JSON.parse(row.session_json);
        }
      } catch {
        session = null;
      }
    }
  }

  if (!session) return null;
  if (!session.expiresAt || new Date(session.expiresAt).getTime() <= Date.now()) {
    await destroySession(token, env);
    return null;
  }
  return session;
}

export async function getSession(request: Request, env: Env): Promise<ServerSession | null> {
  const candidates = extractBearerCandidates(request);
  if (candidates.length === 0) return null;
  for (const token of candidates) {
    const session = await readSessionByToken(token, env);
    if (session) return session;
  }
  return null;
}

export async function destroySession(token: string | null, env: Env): Promise<void> {
  if (!token) return;
  const kv = getKv(env);
  if (kv) {
    await kv.delete(`session:${token}`);
  }
  const d1 = getD1(env);
  if (d1) {
    try {
      await d1.prepare('DELETE FROM app_sessions WHERE token = ?').bind(token).run();
    } catch {
      // ignore
    }
  }
}

export function slugifyId(value?: string | null): string {
  return String(value || '')
    .trim()
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function getRecordScopeId(record: any): string {
  if (!record || typeof record !== 'object') return '';
  return String(
    record.unitId || record.ranting_id || record.unit_id || record.targetUnitId || ''
  ).trim();
}

export function normalizeSpDoc(doc: any): any {
  if (!doc || typeof doc !== 'object') return doc;
  const uid = getRecordScopeId(doc);
  return {
    ...doc,
    unitId: uid,
    ranting_id: uid,
    unit_id: uid,
    unitName: doc.unitName || doc.unit_name || '',
    spNumber: doc.spNumber || doc.nomor_sp || '',
    validFrom: doc.validFrom || doc.issueDate || doc.tanggal_terbit || doc.legalizationDate || '',
    validUntil: doc.validUntil || doc.expiryDate || doc.berlaku_hingga || '',
    legalizationDate: doc.legalizationDate || doc.issueDate || doc.tanggal_terbit || '',
    fileUrl: doc.fileUrl || doc.file_url || '',
    fileName: doc.fileName || doc.file_name || '',
    verificationNotes: doc.verificationNotes || doc.verification_notes || '',
  };
}

export function mapD1OfficerRow(row: any): any {
  if (!row || typeof row !== 'object') return row;
  const uid = String(row.unitId || row.unit_id || row.ranting_id || '').trim();
  const photo = row.photoUrl || row.photo_url || row.avatar || '';
  const bio = row.bio || row.description || '';
  const order = row.orderIndex ?? row.order_index ?? row.displayOrder ?? 1;
  return {
    ...row,
    id: String(row.id || ''),
    fullName: row.fullName || row.full_name || '',
    nia: row.nia || '',
    position: row.position || 'Pengurus',
    department: row.department || 'Pengurus Harian',
    organization: row.organization || 'IPNU',
    phone: row.phone || '',
    email: row.email || '',
    photoUrl: photo,
    avatar: photo,
    period: row.period || '',
    status: row.status || 'Aktif',
    unitId: uid || undefined,
    unitName: row.unitName || row.unit_name || undefined,
    orderIndex: Number(order) || 1,
    displayOrder: Number(order) || 1,
    bio,
    description: bio,
  };
}

export function filterCollectionBySession(
  key: string,
  data: any,
  session: ServerSession | null
): any {
  if (key === 'users') {
    if (!isAdminSession(session)) return undefined;
    return sanitizeUsersList(data);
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
    if (key === 'members' || key === 'spDocs' || key === 'notifications') {
      return [];
    }
    return data;
  }

  if (isAdminSession(session)) {
    return data;
  }

  // Branch / operator_ranting scope lock
  const scopeId = session.scopeId;
  if (!scopeId) {
    return [];
  }

  switch (key) {
    case 'units':
      return data.filter((u: any) => String(u?.id || '') === scopeId);
    case 'officers':
      return data.filter((o: any) => getRecordScopeId(o) === scopeId);
    case 'members':
      return data.filter((m: any) => getRecordScopeId(m) === scopeId);
    case 'spDocs':
      return data.filter((s: any) => getRecordScopeId(s) === scopeId);
    case 'activities':
      return data.filter((a: any) => getRecordScopeId(a) === scopeId);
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

export function mergeBranchScopedCollection(
  key: string,
  existing: any,
  incoming: any,
  session: ServerSession
): { ok: boolean; merged?: any[]; error?: string } {
  const scopeId = session.scopeId;
  if (!scopeId) {
    return { ok: false, error: 'Akun operator tidak memiliki scopeId ranting yang valid.' };
  }
  if (!Array.isArray(incoming)) {
    return { ok: false, error: `Format koleksi ${key} tidak valid.` };
  }

  const prevList = Array.isArray(existing) ? existing : [];

  // Reject any attempt to submit records belonging to a different ranting/PK
  for (const item of incoming) {
    const itemScope = key === 'units' ? String(item?.id || '').trim() : getRecordScopeId(item);
    if (itemScope && itemScope !== scopeId) {
      return {
        ok: false,
        error: `Akses ditolak (403): Anda tidak dapat mengubah data milik ranting/PK lain (${itemScope}).`,
      };
    }
  }

  // Keep other units' records untouched, replace only records within session.scopeId
  const preservedOtherUnits = prevList.filter((item: any) => {
    const itemScope = key === 'units' ? String(item?.id || '').trim() : getRecordScopeId(item);
    return itemScope !== scopeId;
  });

  const normalizedIncoming = incoming.map((item: any) => {
    if (key === 'units') {
      return { ...item, id: scopeId };
    }
    return {
      ...item,
      unitId: scopeId,
      ranting_id: scopeId,
      unitName: session.unitName || item?.unitName,
    };
  });

  return { ok: true, merged: [...preservedOtherUnits, ...normalizedIncoming] };
}
