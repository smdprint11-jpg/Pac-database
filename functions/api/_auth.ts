import { SESSION_TTL_SECONDS } from './_types';
import type { CloudflareD1Database, CloudflareKVNamespace, Env } from './_types';

export type CanonicalRole = 'super_admin' | 'admin_pac' | 'operator_ranting';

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
  const allowedOrigin = env?.ALLOWED_ORIGIN || reqUrl.origin;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Credentials': 'true',
    'Vary': 'Origin',
    'Cache-Control': 'no-store',
  };

  if (origin && (origin === allowedOrigin || origin === reqUrl.origin)) {
    headers['Access-Control-Allow-Origin'] = origin;
  } else {
    headers['Access-Control-Allow-Origin'] = reqUrl.origin;
  }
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
  if (role === 'super_admin') return 'super_admin';
  if (role === 'admin_pac') return 'admin_pac';
  return 'operator_ranting';
}

export function isSuperAdminSession(session: ServerSession | null): boolean {
  return !!session && session.canonicalRole === 'super_admin';
}

export function isAdminSession(session: ServerSession | null): boolean {
  return (
    !!session &&
    (session.canonicalRole === 'super_admin' || session.canonicalRole === 'admin_pac')
  );
}

export function isBranchSession(session: ServerSession | null): boolean {
  return !!session && session.canonicalRole === 'operator_ranting';
}

export function extractBearerToken(request: Request): string | null {
  const authHeader = request.headers.get('Authorization') || '';
  if (authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    return token.length > 0 ? token : null;
  }
  return null;
}

export function toSafePublicUser(user: any) {
  if (!user || typeof user !== 'object') return null;
  const scopeId = String(user.scopeId || user.targetUnitId || '').trim();
  const { password: _pw, passwordHash: _pwh, ...rest } = user;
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

function timingSafeEqualStr(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function hashPasswordPbkdf2(password: string, existingSaltHex?: string): Promise<string> {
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
    { name: 'PBKDF2', salt, iterations: 100000, hash: 'SHA-256' },
    keyMaterial,
    256
  );
  const saltHex = bytesToHex(salt);
  const hashHex = bytesToHex(new Uint8Array(bits));
  return `pbkdf2$${saltHex}$${hashHex}`;
}

export async function verifyPassword(password: string, stored?: string | null): Promise<boolean> {
  if (!password || !stored) return false;
  if (stored.startsWith('pbkdf2$')) {
    const parts = stored.split('$');
    if (parts.length !== 3) return false;
    const computed = await hashPasswordPbkdf2(password, parts[1]);
    return timingSafeEqualStr(computed, stored);
  }
  // Legacy plain-value comparison strictly for first-time migration
  return timingSafeEqualStr(password, stored);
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
    for (const prefix of ['pac_state:', 'col:']) {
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
    const prefix = env.PAC_KV ? 'pac_state:' : 'col:';
    await kv.put(`${prefix}${key}`, serialized);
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

export async function createSession(
  env: Env,
  user: any,
  impersonatedBy?: string
): Promise<ServerSession> {
  const token = generateSessionToken();
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString();
  const scopeId = String(user.scopeId || user.targetUnitId || '').trim();
  const session: ServerSession = {
    token,
    userId: String(user.id),
    username: String(user.username),
    fullName: String(user.fullName || user.username),
    role: String(user.role || 'operator_ranting'),
    canonicalRole: normalizeCanonicalRole(user.role),
    scopeId,
    unitName: user.targetUnitName ? String(user.targetUnitName) : undefined,
    unitType: user.targetUnitType ? String(user.targetUnitType) : undefined,
    email: user.email ? String(user.email) : undefined,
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

export async function getSession(request: Request, env: Env): Promise<ServerSession | null> {
  const token = extractBearerToken(request);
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
  if (new Date(session.expiresAt).getTime() <= Date.now()) {
    await destroySession(token, env);
    return null;
  }
  return session;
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
