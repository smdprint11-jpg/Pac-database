const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours

const STATE_KEYS = [
  "settings",
  "slides",
  "units",
  "officers",
  "members",
  "supervisors",
  "alumni",
  "spDocs",
  "activities",
  "users",
  "notifications",
  "weights",
];

const ADMIN_ONLY_KEYS = new Set([
  "settings",
  "slides",
  "supervisors",
  "alumni",
  "users",
  "notifications",
  "weights",
]);

const BRANCH_SCOPED_KEYS = new Set([
  "units",
  "officers",
  "members",
  "spDocs",
  "activities",
]);

const LAYOUT_PATHS = new Set([
  "/api/state/layout",
  "/api/layout",
  "/api/display-order",
  "/api/state/display-order",
]);

const META_STATE_KEY = "__meta_state_version";
const META_TOMBSTONES_KEY = "__meta_tombstones";
const MAX_COLLECTION_BYTES = 2 * 1024 * 1024; // 2 MB per koleksi (batas aman D1)
const MAX_BRANDING_DATA_URL_BYTES = 16 * 1024; // 16 KB batas maks base64 inline branding
const MAX_TOMBSTONES_PER_COLLECTION = 500;
const TOMBSTONE_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 hari

const PRESERVED_BRANDING_KEYS = [
  "logo",
  "logoUrl",
  "navLogoUrl",
  "navbarLogoUrl",
  "brandLogoUrl",
  "logoFileId",
  "logoViewUrl",
  "logoDownloadUrl",
  "siteLogo",
  "brandLogo",
  "headerLogo",
  "heroLogo",
  "favicon",
  "faviconUrl",
  "bannerUrl",
  "appLogo",
  "orgLogo",
  "logoIpnu",
  "logoIppnu",
  "logoPac",
  "siteTitle",
  "siteName",
];

const BRANDING_URL_KEYS = new Set([
  "logoUrl",
  "navLogoUrl",
  "navbarLogoUrl",
  "brandLogoUrl",
  "logoViewUrl",
  "logoDownloadUrl",
  "faviconUrl",
  "bannerUrl",
  "siteLogo",
  "brandLogo",
  "headerLogo",
  "heroLogo",
  "appLogo",
  "orgLogo",
  "logo",
  "favicon",
  "logoIpnu",
  "logoIppnu",
  "logoPac",
]);

const PRIMARY_NAV_LOGO_KEYS = [
  "navLogoUrl",
  "navbarLogoUrl",
  "logoUrl",
  "brandLogoUrl",
];

const VERIFICATION_TYPE_MAP = {
  sp: "spDocs",
  spdoc: "spDocs",
  spdocs: "spDocs",
  "sp-doc": "spDocs",
  "sp-docs": "spDocs",
  member: "members",
  members: "members",
  anggota: "members",
  officer: "officers",
  officers: "officers",
  pengurus: "officers",
  activity: "activities",
  activities: "activities",
  kegiatan: "activities",
  unit: "units",
  units: "units",
  ranting: "units",
  pk: "units",
};

const COLLECTION_ROUTE_MAP = {
  settings: "settings",
  slides: "slides",
  units: "units",
  ranting: "units",
  pk: "units",
  officers: "officers",
  pengurus: "officers",
  members: "members",
  anggota: "members",
  supervisors: "supervisors",
  alumni: "alumni",
  spdocs: "spDocs",
  "sp-docs": "spDocs",
  sp: "spDocs",
  activities: "activities",
  kegiatan: "activities",
  berita: "activities",
  news: "activities",
  users: "users",
  notifications: "notifications",
  weights: "weights",
};

function getKv(env) {
  return env?.SETTINGS_KV || env?.PAC_KV;
}

function getD1(env) {
  return env?.DB || env?.PAC_D1;
}

function normalizePathname(rawPathname) {
  const clean = String(rawPathname || "/");
  if (clean.length > 1 && clean.endsWith("/")) {
    return clean.replace(/\/+$/, "") || "/";
  }
  return clean;
}

function safeDecodeParam(raw) {
  try {
    return decodeURIComponent(String(raw || "")).trim();
  } catch {
    return String(raw || "").trim();
  }
}

function resolveCollectionKey(rawCollection) {
  const clean = safeDecodeParam(rawCollection);
  if (!clean) return null;
  if (STATE_KEYS.includes(clean)) return clean;
  const lower = clean.toLowerCase();
  return COLLECTION_ROUTE_MAP[lower] || null;
}

function computeFastHash(input) {
  const text = typeof input === "string" ? input : JSON.stringify(input || {});
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(36);
}

function normalizeCanonicalRole(role) {
  const clean = String(role || "").trim().toLowerCase();
  if (clean === "super_admin") return "super_admin";
  if (clean === "admin_pac") return "admin_pac";
  return "operator_ranting";
}

function isSuperAdmin(session) {
  return !!session && session.canonicalRole === "super_admin";
}

function isAdmin(session) {
  return !!session && (session.canonicalRole === "super_admin" || session.canonicalRole === "admin_pac");
}

function isSessionReadOnly(session) {
  if (!session || isSuperAdmin(session)) return false;
  return !!session.permissions?.readOnly;
}

function canSessionAccessTab(session, tabId) {
  if (!session) return false;
  if (isSuperAdmin(session)) return true;
  const cleanTab = String(tabId || "").trim();
  const normalizedTab = cleanTab === "pk-units" ? "branches" : cleanTab;
  const adminOnlyTabs = new Set([
    "supervisors",
    "user-management",
    "settings",
    "display-order",
    "logs",
  ]);
  if (!isAdmin(session) && adminOnlyTabs.has(normalizedTab)) return false;
  if (normalizedTab === "dashboard") return true;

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

function canSessionWriteCollection(session, collectionKey) {
  if (!session) return { ok: false, error: "Autentikasi diperlukan (401)." };
  if (isSuperAdmin(session)) return { ok: true };
  if (collectionKey === "logs" || collectionKey === "notifications") return { ok: true };
  if (isSessionReadOnly(session)) {
    return { ok: false, error: "Akses ditolak (403): Akun Anda dalam mode Baca Saja oleh Super Admin." };
  }
  const p = session.permissions;
  if (p && p.canCreate === false && p.canEdit === false) {
    return { ok: false, error: "Akses ditolak (403): Izin perubahan data dinonaktifkan oleh Super Admin." };
  }
  const keyToTabMap = {
    settings: "settings",
    slides: "settings",
    supervisors: "supervisors",
    alumni: "supervisors",
    users: "user-management",
    weights: "scoring-config",
    officers: "pac-officers",
    members: "members",
    spDocs: "sp",
    activities: "activities",
  };
  if (collectionKey === "units") {
    const hasUnitRelatedTab =
      canSessionAccessTab(session, "branches") ||
      canSessionAccessTab(session, "sp") ||
      canSessionAccessTab(session, "members") ||
      canSessionAccessTab(session, "pac-officers") ||
      canSessionAccessTab(session, "activities");
    if (!hasUnitRelatedTab) {
      return { ok: false, error: "Akses ditolak (403): Menu Ranting & PK dibatasi untuk akun Anda." };
    }
    return { ok: true };
  }
  const mappedTab = keyToTabMap[collectionKey];
  if (mappedTab && !canSessionAccessTab(session, mappedTab)) {
    return { ok: false, error: `Akses ditolak (403): Akses ke menu ${mappedTab} dibatasi oleh Super Admin.` };
  }
  return { ok: true };
}

function canSessionDeleteCollection(session, collectionKey) {
  const writeCheck = canSessionWriteCollection(session, collectionKey);
  if (!writeCheck.ok) return writeCheck;
  if (isSuperAdmin(session)) return { ok: true };
  if (session.permissions?.canDelete === false) {
    return { ok: false, error: "Akses ditolak (403): Izin penghapusan data dinonaktifkan oleh Super Admin." };
  }
  return { ok: true };
}

function validateUsersMutationBySession(incomingUsers, existingUsers, session) {
  if (isSuperAdmin(session)) return { ok: true };
  if (!isAdmin(session) || !canSessionAccessTab(session, "user-management")) {
    return { ok: false, error: "Akses ditolak (403): Anda tidak memiliki izin mengelola akun pengguna." };
  }
  if (!Array.isArray(incomingUsers)) {
    return { ok: false, error: "Format data pengguna tidak valid." };
  }
  const prevList = Array.isArray(existingUsers) ? existingUsers : [];
  const prevById = new Map();
  for (const prev of prevList) {
    if (prev && prev.id) prevById.set(String(prev.id), prev);
  }
  const incomingById = new Map();
  for (const u of incomingUsers) {
    if (!u || typeof u !== "object") continue;
    const uid = String(u.id || "").trim();
    if (uid) incomingById.set(uid, u);
    const prev = uid ? prevById.get(uid) || null : null;
    const prevRole = prev ? normalizeCanonicalRole(prev.role) : null;
    const nextRole = normalizeCanonicalRole(u.role);
    if (nextRole === "super_admin" && prevRole !== "super_admin") {
      return { ok: false, error: "Akses ditolak (403): Hanya Super Admin yang dapat menetapkan peran Super Admin." };
    }
    if (prev && prevRole === "super_admin") {
      const sameUser =
        normalizeLoginIdentifier(prev.username) === normalizeLoginIdentifier(u.username) &&
        String(prev.fullName || "") === String(u.fullName || "") &&
        nextRole === "super_admin" &&
        Boolean(prev.isActive) === Boolean(u.isActive) &&
        !(typeof u.password === "string" && u.password.trim());
      if (!sameUser) {
        return { ok: false, error: "Akses ditolak (403): Hanya Super Admin yang dapat mengubah akun Super Admin." };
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
      return { ok: false, error: "Akses ditolak (403): Hanya Super Admin yang dapat mengatur pembatasan akses per akun." };
    }
  }
  for (const prev of prevList) {
    if (normalizeCanonicalRole(prev?.role) === "super_admin" && !incomingById.has(String(prev.id))) {
      return { ok: false, error: "Akses ditolak (403): Akun Super Admin tidak dapat dihapus oleh Admin PAC." };
    }
  }
  return { ok: true };
}

function getAllowedOrigins(request, env) {
  const reqUrl = new URL(request.url);
  const set = new Set([reqUrl.origin]);
  const raw = String(env?.ALLOWED_ORIGIN || "").trim();
  if (raw) {
    for (const part of raw.split(",")) {
      const clean = part.trim();
      if (clean && clean !== "*") set.add(clean);
    }
  }
  return set;
}

function isOriginAllowedForMutation(request, env) {
  const origin = request.headers.get("Origin");
  if (!origin) return true;
  const allowed = getAllowedOrigins(request, env);
  return allowed.has(origin);
}

function buildCorsHeaders(request, env, cacheControl = "no-store") {
  const reqUrl = new URL(request.url);
  const origin = request.headers.get("Origin") || "";
  const allowed = getAllowedOrigins(request, env);
  const allowOrigin = origin && allowed.has(origin) ? origin : reqUrl.origin;
  return {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With, X-Admin-Reset-Token, If-None-Match",
    "Access-Control-Expose-Headers": "ETag, X-State-Version, X-State-Updated-At, X-Cache",
    "Access-Control-Allow-Credentials": "true",
    Vary: "Origin",
    "Cache-Control": cacheControl,
  };
}

function json(request, env, data, status = 200, extraHeaders = {}) {
  const headers = {
    ...buildCorsHeaders(request, env, extraHeaders["Cache-Control"] || "no-store"),
    ...extraHeaders,
  };
  return new Response(JSON.stringify(data), { status, headers });
}

function bytesToHex(bytes) {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function hexToBytes(hex) {
  const out = new Uint8Array(Math.floor(hex.length / 2));
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.substr(i * 2, 2), 16);
  }
  return out;
}

function normalizeLoginIdentifier(value) {
  return String(value ?? "").trim().toLowerCase();
}

function getStoredPassword(user) {
  if (!user || typeof user !== "object") return "";
  return String(user.passwordHash || user.password_hash || user.password || "");
}

function isUserAccountDisabled(user) {
  if (!user || typeof user !== "object") return true;
  if (user.isActive === false || user.isActive === 0) return true;
  if (typeof user.isActive === "string" && user.isActive.trim().toLowerCase() === "false") {
    return true;
  }
  return false;
}

function matchesUserRecord(u, identifier) {
  const clean = normalizeLoginIdentifier(identifier);
  if (!clean || !u || typeof u !== "object") return false;
  return (
    normalizeLoginIdentifier(u.username) === clean ||
    normalizeLoginIdentifier(u.email) === clean
  );
}

function timingSafeEqualStr(a, b) {
  const len = Math.max(a.length, b.length);
  let diff = a.length ^ b.length;
  for (let i = 0; i < len; i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}

async function sha256Hex(value) {
  const enc = new TextEncoder();
  const digest = await crypto.subtle.digest("SHA-256", enc.encode(value));
  return bytesToHex(new Uint8Array(digest));
}

async function hashPassword(password, saltHex, iterations = 100000) {
  const enc = new TextEncoder();
  const salt = saltHex ? hexToBytes(saltHex) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    key,
    256
  );
  return `pbkdf2$${bytesToHex(salt)}$${bytesToHex(new Uint8Array(bits))}`;
}

function needsPasswordRehash(stored) {
  if (!stored) return false;
  const s = String(stored);
  if (s.startsWith("pbkdf2$")) {
    return s.split("$").length !== 3;
  }
  return true;
}

async function verifyPassword(password, stored) {
  if (!password || !stored) return false;
  const s = String(stored);
  if (s.startsWith("pbkdf2$")) {
    const parts = s.split("$");
    if (parts.length === 3) {
      const computed = await hashPassword(password, parts[1], 100000);
      return timingSafeEqualStr(computed, s);
    }
    if (parts.length === 4) {
      const iter = Number(parts[1]);
      if (!Number.isInteger(iter) || iter < 1 || iter > 500000) return false;
      const computed = await hashPassword(password, parts[2], iter);
      return timingSafeEqualStr(computed, `pbkdf2$${parts[2]}$${parts[3]}`);
    }
    return false;
  }
  if (s.startsWith("sha256$")) {
    const expectedHex = s.slice(7).trim().toLowerCase();
    if (!/^[a-f0-9]{64}$/.test(expectedHex)) return false;
    const computedHex = await sha256Hex(password);
    return timingSafeEqualStr(computedHex, expectedHex);
  }
  if (s.startsWith("scrypt$")) {
    return false;
  }
  return timingSafeEqualStr(String(password), s);
}

function toSafeUser(user) {
  if (!user || typeof user !== "object") return null;
  const scopeId = String(user.scopeId || user.targetUnitId || "").trim();
  const { password: _pw, passwordHash: _pwh, password_hash: _pwh2, ...rest } = user;
  return {
    ...rest,
    scopeId: scopeId || undefined,
    targetUnitId: user.targetUnitId || scopeId || undefined,
  };
}

const SESSION_COOKIE_NAME = "pac_nu_session";

function parseCookieValue(cookieHeader, name) {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const eqIdx = part.indexOf("=");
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

function isHttpsRequest(request) {
  const proto = String(request.headers.get("X-Forwarded-Proto") || "").split(",")[0].trim().toLowerCase();
  if (proto === "https") return true;
  if (proto === "http") return false;
  try {
    return new URL(request.url).protocol === "https:";
  } catch {
    return true;
  }
}

function withSessionCookie(request, response, token) {
  const headers = new Headers(response.headers);
  const cookie = isHttpsRequest(request)
    ? `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${SESSION_TTL_SECONDS}; HttpOnly; Secure; SameSite=None; Partitioned`
    : `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${SESSION_TTL_SECONDS}; HttpOnly; SameSite=Lax`;
  headers.append("Set-Cookie", cookie);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function withClearSessionCookie(request, response) {
  const headers = new Headers(response.headers);
  const cookie = isHttpsRequest(request)
    ? `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
    : `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`;
  headers.append("Set-Cookie", cookie);
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function extractBearer(request) {
  const h = request.headers.get("Authorization") || "";
  if (h.startsWith("Bearer ")) {
    const token = h.slice(7).trim();
    if (token) return token;
  }
  const cookieToken = parseCookieValue(request.headers.get("Cookie"), SESSION_COOKIE_NAME);
  if (cookieToken && /^[a-f0-9]{32,128}$/i.test(cookieToken)) {
    return cookieToken;
  }
  return null;
}

function slugifyId(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function getRecordScopeId(record) {
  if (!record || typeof record !== "object") return "";
  return String(
    record.scopeId ||
      record.unitId ||
      record.targetUnitId ||
      record.ranting_id ||
      record.unit_id ||
      ""
  ).trim();
}

function scopesMatch(a, b) {
  const sa = String(a || "").trim();
  const sb = String(b || "").trim();
  if (!sa || !sb) return false;
  if (sa === sb) return true;
  const slugA = slugifyId(sa);
  const slugB = slugifyId(sb);
  return Boolean(slugA && slugB && slugA === slugB);
}

function isDataImageUrl(raw) {
  return /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,/i.test(String(raw || "").trim());
}

function isSafeHttpUrl(raw, allowDataImage = false) {
  const value = String(raw || "").trim();
  if (!value) return false;
  if (value.startsWith("/") && !value.startsWith("//")) return true;
  if (allowDataImage && isDataImageUrl(value)) {
    return true;
  }
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

function sanitizeUrl(raw, allowDataImage = false) {
  const value = String(raw || "").trim();
  if (!value) return "";
  return isSafeHttpUrl(value, allowDataImage) ? value : "";
}

function isAllowedGasUrl(raw) {
  try {
    const parsed = new URL(String(raw || "").trim());
    if (parsed.protocol !== "https:") return false;
    return (
      parsed.hostname === "script.google.com" ||
      parsed.hostname === "script.googleusercontent.com"
    );
  } catch {
    return false;
  }
}

function parseEtagMatches(headerValue, currentEtag) {
  if (!headerValue || !currentEtag) return false;
  const normalize = (tag) => String(tag || "").trim().replace(/^W\//i, "");
  const target = normalize(currentEtag);
  return String(headerValue)
    .split(",")
    .some((part) => {
      const clean = part.trim();
      return clean === "*" || normalize(clean) === target;
    });
}

function parseNumericVersion(v) {
  const clean = String(v || "").trim();
  if (!/^\d+$/.test(clean)) return 0;
  const n = Number(clean);
  return Number.isSafeInteger(n) && n >= 0 ? n : 0;
}

function normalizeSpStatus(rawStatus, fallback = "PENDING") {
  const clean = String(rawStatus || "").trim().toUpperCase();
  if (
    clean === "VERIFIED" ||
    clean === "APPROVED" ||
    clean === "APPROVE" ||
    clean === "VERIFY" ||
    clean === "AKTIF" ||
    clean === "ACTIVE" ||
    clean === "DISETUJUI"
  ) {
    return "VERIFIED";
  }
  if (
    clean === "REJECTED" ||
    clean === "REJECT" ||
    clean === "DITOLAK" ||
    clean === "TOLAK"
  ) {
    return "REJECTED";
  }
  if (
    clean === "PENDING" ||
    clean === "MENUNGGU_VERIFIKASI" ||
    clean === "MENUNGGU" ||
    clean === "REVISION" ||
    clean === "REVISE" ||
    clean === "REVISI" ||
    clean === "PERLU_REVISI" ||
    clean === "NEEDS_REVISION"
  ) {
    return "PENDING";
  }
  return fallback;
}

function parseVerificationAction(raw) {
  const clean = String(raw || "").trim().toLowerCase();
  if (["approve", "approved", "verify", "verified", "aktif", "active", "disetujui"].includes(clean)) {
    return {
      action: "approve",
      status: "VERIFIED",
      verificationStatus: "VERIFIED",
      spStatus: "AKTIF",
      needsRevision: false,
      label: "Disetujui",
    };
  }
  if (["reject", "rejected", "tolak", "ditolak"].includes(clean)) {
    return {
      action: "reject",
      status: "REJECTED",
      verificationStatus: "REJECTED",
      spStatus: "DITOLAK",
      needsRevision: false,
      label: "Ditolak",
    };
  }
  if (["revision", "revise", "revisi", "perlu_revisi", "needs_revision"].includes(clean)) {
    return {
      action: "revision",
      status: "PENDING",
      verificationStatus: "REVISION",
      spStatus: "PERLU_REVISI",
      needsRevision: true,
      label: "Perlu Revisi",
    };
  }
  if (["pending", "menunggu", "menunggu_verifikasi"].includes(clean)) {
    return {
      action: "pending",
      status: "PENDING",
      verificationStatus: "PENDING",
      spStatus: "MENUNGGU_VERIFIKASI",
      needsRevision: false,
      label: "Menunggu Verifikasi",
    };
  }
  return null;
}

function createHttpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

async function ensureD1Tables(env) {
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
      `CREATE TABLE IF NOT EXISTS app_sessions (
        token TEXT PRIMARY KEY,
        session_json TEXT NOT NULL,
        expires_at TEXT NOT NULL
      )`
    )
    .run();
}

async function readCol(env, key) {
  const d1 = getD1(env);
  if (d1) {
    try {
      const row = await d1
        .prepare("SELECT data_json FROM app_state_collections WHERE collection_key = ?")
        .bind(key)
        .first();
      if (row?.data_json) return JSON.parse(row.data_json);
    } catch {
      // fallback ke KV
    }
  }
  const kv = getKv(env);
  if (kv) {
    for (const prefix of ["col:", "pac_state:"]) {
      try {
        const raw = await kv.get(`${prefix}${key}`);
        if (raw) return JSON.parse(raw);
      } catch {
        // continue
      }
    }
  }
  return null;
}

function sanitizeTombstoneMap(rawMap) {
  const out = {};
  if (!rawMap || typeof rawMap !== "object" || Array.isArray(rawMap)) return out;
  const now = Date.now();
  for (const [colKey, bucket] of Object.entries(rawMap)) {
    if (!bucket || typeof bucket !== "object" || Array.isArray(bucket)) continue;
    const validEntries = [];
    for (const [id, deletedAt] of Object.entries(bucket)) {
      const cleanId = String(id || "").trim();
      if (!cleanId) continue;
      const ts = deletedAt ? Date.parse(String(deletedAt)) : now;
      if (Number.isFinite(ts) && now - ts > TOMBSTONE_TTL_MS) continue;
      validEntries.push([cleanId, typeof deletedAt === "string" && deletedAt ? deletedAt : new Date(now).toISOString(), Number.isFinite(ts) ? ts : now]);
    }
    validEntries.sort((a, b) => b[2] - a[2]);
    const trimmed = validEntries.slice(0, MAX_TOMBSTONES_PER_COLLECTION);
    if (trimmed.length > 0) {
      out[colKey] = {};
      for (const [cleanId, iso] of trimmed) {
        out[colKey][cleanId] = iso;
      }
    }
  }
  return out;
}

async function readTombstones(env) {
  const raw = await readCol(env, META_TOMBSTONES_KEY);
  return sanitizeTombstoneMap(raw);
}

async function addTombstones(env, additionsByCollection, options = {}) {
  const current = await readTombstones(env);
  const nowIso = new Date().toISOString();
  let changed = false;
  for (const [collectionKey, ids] of Object.entries(additionsByCollection || {})) {
    if (!Array.isArray(ids) || ids.length === 0) continue;
    if (!current[collectionKey]) current[collectionKey] = {};
    for (const rawId of ids) {
      const cleanId = String(rawId || "").trim();
      if (!cleanId) continue;
      current[collectionKey][cleanId] = nowIso;
      changed = true;
    }
  }
  if (!changed) return current;
  const sanitized = sanitizeTombstoneMap(current);
  await writeCol(env, META_TOMBSTONES_KEY, sanitized, {
    skipVersionBump: options.skipVersionBump !== false,
  });
  return sanitized;
}

function filterOutTombstonedItems(collectionKey, list, tombstones) {
  if (!Array.isArray(list)) return list;
  const bucket = tombstones?.[collectionKey];
  if (!bucket || typeof bucket !== "object") return list;
  return list.filter((item) => {
    if (!item || typeof item !== "object") return true;
    const id = String(item.id || "").trim();
    if (!id) return true;
    return !Object.prototype.hasOwnProperty.call(bucket, id);
  });
}

async function getStateMeta(env) {
  const d1 = getD1(env);
  const kv = getKv(env);

  const [d1Meta, kvVersion, kvUpdatedAt] = await Promise.all([
    d1
      ? (async () => {
          try {
            const row = await d1
              .prepare("SELECT data_json, updated_at FROM app_state_collections WHERE collection_key = ?")
              .bind(META_STATE_KEY)
              .first();
            if (!row?.data_json) return null;
            const parsed = JSON.parse(row.data_json);
            return {
              version: String(parsed?.version || "0"),
              updatedAt: String(parsed?.updatedAt || row.updated_at || ""),
            };
          } catch {
            return null;
          }
        })()
      : Promise.resolve(null),
    kv ? kv.get("state_version").catch(() => null) : Promise.resolve(null),
    kv ? kv.get("state_updated_at").catch(() => null) : Promise.resolve(null),
  ]);

  const d1VerNum = parseNumericVersion(d1Meta?.version);
  const kvVerNum = parseNumericVersion(kvVersion);

  if (d1Meta && d1VerNum >= kvVerNum) {
    return {
      version: d1Meta.version || "0",
      updatedAt: d1Meta.updatedAt || kvUpdatedAt || new Date(0).toISOString(),
    };
  }
  if (kvVersion) {
    return {
      version: String(kvVersion),
      updatedAt: kvUpdatedAt || d1Meta?.updatedAt || new Date(0).toISOString(),
    };
  }
  return {
    version: "0",
    updatedAt: new Date(0).toISOString(),
  };
}

async function bumpStateVersion(env) {
  const current = await getStateMeta(env);
  const prevNum = parseNumericVersion(current.version);
  const nextNum = Math.max(Date.now(), prevNum + 1);
  const version = String(nextNum);
  const updatedAt = new Date().toISOString();
  const metaJson = JSON.stringify({ version, updatedAt });

  const d1 = getD1(env);
  const kv = getKv(env);
  const tasks = [];

  if (d1) {
    tasks.push(
      (async () => {
        await ensureD1Tables(env);
        await d1
          .prepare(
            `INSERT INTO app_state_collections (collection_key, data_json, updated_at)
             VALUES (?, ?, ?)
             ON CONFLICT(collection_key) DO UPDATE SET
               data_json = excluded.data_json,
               updated_at = excluded.updated_at`
          )
          .bind(META_STATE_KEY, metaJson, updatedAt)
          .run();
      })()
    );
  }
  if (kv) {
    tasks.push(kv.put("state_version", version));
    tasks.push(kv.put("state_updated_at", updatedAt));
  }

  await Promise.allSettled(tasks);
  return { version, updatedAt };
}

async function writeCol(env, key, value, options = {}) {
  const serialized = JSON.stringify(value);
  const byteSize = new TextEncoder().encode(serialized).length;
  if (byteSize > MAX_COLLECTION_BYTES) {
    throw createHttpError(
      413,
      `Ukuran koleksi "${key}" melebihi batas (${Math.round(byteSize / 1024)} KB). Gunakan /api/media/upload untuk foto/logo/dokumen.`
    );
  }

  const kv = getKv(env);
  const d1 = getD1(env);
  const nowIso = new Date().toISOString();
  let wroteD1 = false;
  let wroteKv = false;
  let lastError = null;

  if (d1) {
    try {
      await ensureD1Tables(env);
      await d1
        .prepare(
          `INSERT INTO app_state_collections (collection_key, data_json, updated_at)
           VALUES (?, ?, ?)
           ON CONFLICT(collection_key) DO UPDATE SET
             data_json = excluded.data_json,
             updated_at = excluded.updated_at`
        )
        .bind(key, serialized, nowIso)
        .run();
      wroteD1 = true;
    } catch (err) {
      lastError = err;
    }
  }

  if (kv) {
    try {
      await kv.put(`col:${key}`, serialized);
      if (key === "users" || env?.PAC_KV) {
        await kv.put(`pac_state:${key}`, serialized);
      }
      wroteKv = true;
    } catch (err) {
      lastError = lastError || err;
    }
  }

  if (!wroteD1 && !wroteKv) {
    throw createHttpError(500, lastError?.message || `Gagal menyimpan koleksi "${key}" ke D1 maupun KV.`);
  }

  if (!options?.skipVersionBump) {
    return bumpStateVersion(env);
  }
  return null;
}

async function writeMultipleCols(env, entries) {
  const savedKeys = [];
  for (const [key, value] of entries) {
    await writeCol(env, key, value, { skipVersionBump: true });
    savedKeys.push(key);
  }
  if (savedKeys.length === 0) {
    const meta = await getStateMeta(env);
    return { ...meta, savedKeys };
  }
  const meta = await bumpStateVersion(env);
  return { ...meta, savedKeys };
}

function mergeSettings(existing, incoming, options = {}) {
  const prev = existing && typeof existing === "object" && !Array.isArray(existing) ? existing : {};
  const next = incoming && typeof incoming === "object" && !Array.isArray(incoming) ? incoming : {};
  const clearSet = new Set(Array.isArray(options.clearFields) ? options.clearFields.map(String) : []);

  const merged = options.replaceSettings ? {} : { ...prev };
  for (const [k, v] of Object.entries(next)) {
    if (v === undefined) continue;
    if (BRANDING_URL_KEYS.has(k)) {
      if (v === null || v === "") {
        if (options.replaceSettings || clearSet.has(k)) {
          merged[k] = "";
        } else if (prev[k]) {
          merged[k] = prev[k];
        } else {
          merged[k] = "";
        }
        continue;
      }
      const rawStr = String(v).trim();
      if (isDataImageUrl(rawStr) && rawStr.length > MAX_BRANDING_DATA_URL_BYTES) {
        throw createHttpError(
          400,
          `Logo/gambar "${k}" tidak boleh memakai base64 besar. Unggah melalui /api/media/upload terlebih dahulu.`
        );
      }
      const safe = sanitizeUrl(rawStr, true);
      if (safe) {
        merged[k] = safe;
      }
      continue;
    }
    if ((k === "siteTitle" || k === "siteName") && typeof v === "string" && !v.trim() && !options.replaceSettings && !clearSet.has(k)) {
      if (prev[k]) merged[k] = prev[k];
      continue;
    }
    merged[k] = v;
  }

  if (!options.replaceSettings) {
    for (const bk of PRESERVED_BRANDING_KEYS) {
      if (clearSet.has(bk)) continue;
      if ((merged[bk] === undefined || merged[bk] === null || merged[bk] === "") && prev[bk]) {
        merged[bk] = prev[bk];
      }
    }
  }

  // Selaraskan semua alias logo navigasi agar lintas browser/tab konsisten
  const incomingNavLogo = PRIMARY_NAV_LOGO_KEYS
    .map((k) => (typeof next[k] === "string" ? sanitizeUrl(next[k], true) : ""))
    .find(Boolean);
  const resolvedNavLogo =
    incomingNavLogo ||
    PRIMARY_NAV_LOGO_KEYS
      .map((k) => (typeof merged[k] === "string" ? sanitizeUrl(merged[k], true) : ""))
      .find(Boolean);
  if (resolvedNavLogo) {
    for (const k of PRIMARY_NAV_LOGO_KEYS) {
      if (clearSet.has(k)) continue;
      if (!merged[k] || incomingNavLogo) {
        merged[k] = resolvedNavLogo;
      }
    }
  }

  if (typeof merged.siteTitle === "string" && merged.siteTitle.trim() && !merged.siteName) {
    merged.siteName = merged.siteTitle.trim();
  } else if (typeof merged.siteName === "string" && merged.siteName.trim() && !merged.siteTitle) {
    merged.siteTitle = merged.siteName.trim();
  }

  return merged;
}

function normalizeSpDocRecord(doc, existingDoc = null, options = {}) {
  const src = doc && typeof doc === "object" ? doc : {};
  const prev = existingDoc && typeof existingDoc === "object" ? existingDoc : null;
  const nowIso = new Date().toISOString();

  const resolvedScope = String(
    options.forceScopeId ||
      getRecordScopeId(src) ||
      getRecordScopeId(prev) ||
      ""
  ).trim();

  const rawUrl = src.url || src.fileUrl || prev?.url || prev?.fileUrl || "";
  const safeUrl = sanitizeUrl(rawUrl, false);
  const rawViewUrl = src.viewUrl || prev?.viewUrl || safeUrl || "";
  const safeViewUrl = sanitizeUrl(rawViewUrl, false) || safeUrl;
  const rawDownloadUrl = src.downloadUrl || prev?.downloadUrl || "";
  const safeDownloadUrl = sanitizeUrl(rawDownloadUrl, false);

  const fileId = String(src.fileId ?? src.driveFileId ?? prev?.fileId ?? prev?.driveFileId ?? "").trim();
  const driveFileId = String(src.driveFileId ?? src.fileId ?? prev?.driveFileId ?? prev?.fileId ?? "").trim();

  const prevStatus = normalizeSpStatus(prev?.status || prev?.verificationStatus, "PENDING");
  let nextStatus = normalizeSpStatus(src.status || src.verificationStatus, prevStatus);
  if (!options.isAdmin) {
    if (!prev) {
      nextStatus = "PENDING";
    } else if (prevStatus !== "VERIFIED" && nextStatus === "VERIFIED") {
      nextStatus = prevStatus;
    }
  }

  const normalized = {
    ...(prev || {}),
    ...src,
    id: String(src.id || prev?.id || `sp-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`).trim(),
    scopeId: resolvedScope,
    unitId: resolvedScope || src.unitId || prev?.unitId || "",
    targetUnitId: resolvedScope || src.targetUnitId || prev?.targetUnitId || "",
    fileId: fileId || undefined,
    driveFileId: driveFileId || fileId || undefined,
    url: safeUrl,
    fileUrl: safeUrl,
    viewUrl: safeViewUrl,
    downloadUrl: safeDownloadUrl || undefined,
    mimeType: String(src.mimeType ?? prev?.mimeType ?? "").trim() || undefined,
    fileName: String(src.fileName ?? prev?.fileName ?? "").trim() || undefined,
    fileSize: src.fileSize ?? prev?.fileSize,
    uploadedAt: String(src.uploadedAt ?? prev?.uploadedAt ?? "").trim() || (safeUrl || fileId ? nowIso : undefined),
    status: nextStatus,
    verificationStatus: src.verificationStatus || prev?.verificationStatus || nextStatus,
    createdAt: prev?.createdAt || src.createdAt || nowIso,
    updatedAt: nowIso,
  };

  if (src.ranting_id !== undefined || prev?.ranting_id !== undefined) {
    normalized.ranting_id = resolvedScope || src.ranting_id || prev?.ranting_id;
  }
  if (src.unit_id !== undefined || prev?.unit_id !== undefined) {
    normalized.unit_id = resolvedScope || src.unit_id || prev?.unit_id;
  }

  return normalized;
}

function mergeArrayById(existingList, incomingList, normalizer) {
  const prevArr = Array.isArray(existingList) ? existingList : [];
  const nextArr = Array.isArray(incomingList) ? incomingList : [];
  const byId = new Map();
  const order = [];

  for (const item of prevArr) {
    if (!item || typeof item !== "object") continue;
    const id = String(item.id || "").trim();
    if (id) {
      byId.set(id, item);
      order.push(id);
    }
  }

  const extras = [];
  for (const item of nextArr) {
    if (!item || typeof item !== "object") continue;
    const id = String(item.id || "").trim();
    if (id) {
      const prev = byId.get(id) || null;
      const merged = normalizer ? normalizer(item, prev) : { ...(prev || {}), ...item };
      if (!byId.has(id)) order.push(id);
      byId.set(id, merged);
    } else {
      extras.push(normalizer ? normalizer(item, null) : item);
    }
  }

  return [...order.map((id) => byId.get(id)).filter(Boolean), ...extras];
}

function mergeBranchScopedCollection(key, existing, incoming, session, method, options = {}) {
  const tombstones = options.tombstones || {};
  const prevArr = filterOutTombstonedItems(key, Array.isArray(existing) ? existing : [], tombstones);
  const nextArr = filterOutTombstonedItems(key, Array.isArray(incoming) ? incoming : [], tombstones);
  const admin = isAdmin(session);
  const isPatch = method === "PATCH";
  const allowEmpty = Boolean(options.allowEmpty || options.deleteEmpty);

  if (admin) {
    if (key === "spDocs") {
      if (isPatch) {
        return mergeArrayById(prevArr, nextArr, (item, prev) =>
          normalizeSpDocRecord(item, prev, { isAdmin: true })
        );
      }
      if (nextArr.length === 0 && prevArr.length > 0 && !allowEmpty) {
        return prevArr;
      }
      const prevById = new Map();
      for (const p of prevArr) {
        if (p && p.id) prevById.set(String(p.id), p);
      }
      return nextArr
        .filter((item) => item && typeof item === "object")
        .map((item) => {
          const prev = item.id ? prevById.get(String(item.id)) || null : null;
          return normalizeSpDocRecord(item, prev, { isAdmin: true });
        });
    }

    if (isPatch) {
      return mergeArrayById(prevArr, nextArr);
    }
    if (nextArr.length === 0 && prevArr.length > 0 && !allowEmpty) {
      return prevArr;
    }
    return nextArr;
  }

  // Operator Ranting / PK: hanya boleh mengubah data milik scopeId sendiri
  const scopeId = String(session?.scopeId || "").trim();
  if (!scopeId) {
    throw createHttpError(403, "Akses ditolak (403): Akun Ranting/PK belum memiliki scopeId unit.");
  }

  const recordInScope = (r) =>
    key === "units" ? scopesMatch(r?.id, scopeId) : scopesMatch(getRecordScopeId(r), scopeId);

  const others = prevArr.filter((r) => !recordInScope(r));
  const ownExisting = prevArr.filter((r) => recordInScope(r));
  const ownExistingById = new Map();
  for (const r of ownExisting) {
    if (r && r.id) ownExistingById.set(String(r.id), r);
  }

  const ownIncoming = nextArr
    .filter((item) => item && typeof item === "object")
    .filter((item) => {
      if (key === "units") {
        const recId = String(item.id || "").trim();
        return !recId || scopesMatch(recId, scopeId);
      }
      const recScope = getRecordScopeId(item);
      return !recScope || scopesMatch(recScope, scopeId);
    })
    .map((item) => {
      const prev = item.id ? ownExistingById.get(String(item.id)) || null : null;
      if (key === "spDocs") {
        return normalizeSpDocRecord(item, prev, {
          forceScopeId: scopeId,
          isAdmin: false,
        });
      }
      if (key === "units") {
        return {
          ...(prev || {}),
          ...item,
          id: prev?.id || scopeId,
          scopeId: prev?.scopeId || scopeId,
        };
      }
      return {
        ...(prev || {}),
        ...item,
        scopeId,
        unitId: scopeId,
        targetUnitId: scopeId,
      };
    });

  if (isPatch) {
    const mergedOwn = mergeArrayById(ownExisting, ownIncoming);
    return [...others, ...mergedOwn];
  }

  if (ownIncoming.length === 0 && ownExisting.length > 0 && !allowEmpty) {
    return prevArr;
  }

  return [...others, ...ownIncoming];
}

function mergeNotificationsCollection(existing, incoming, session, method, tombstones = {}) {
  const prevArr = filterOutTombstonedItems("notifications", Array.isArray(existing) ? existing : [], tombstones);
  const nextArr = filterOutTombstonedItems("notifications", Array.isArray(incoming) ? incoming : [], tombstones);
  if (!isAdmin(session) || method === "PATCH") {
    const scopedIncoming = nextArr
      .filter((n) => n && typeof n === "object")
      .map((n) => {
        if (isAdmin(session)) return n;
        const scopeId = String(session?.scopeId || "").trim();
        return {
          ...n,
          id: n.id || `notif-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
          scopeId: n.scopeId || scopeId || undefined,
          targetUnitId: n.targetUnitId || n.unitId || scopeId || undefined,
          createdAt: n.createdAt || new Date().toISOString(),
        };
      });
    return mergeArrayById(prevArr, scopedIncoming);
  }
  return nextArr;
}

async function mergeUsersWithExisting(existingUsers, incomingUsers) {
  const prevArr = Array.isArray(existingUsers) ? existingUsers : [];
  const prevById = new Map();
  for (const prev of prevArr) {
    if (prev && prev.id) prevById.set(String(prev.id), prev);
  }
  const result = [];
  for (const u of incomingUsers) {
    if (!u || typeof u !== "object") continue;
    const prev = u.id ? prevById.get(String(u.id)) || null : null;
    const nextUser = { ...(prev || {}), ...u };
    const incomingPw = typeof u.password === "string" ? u.password.trim() : "";
    if (incomingPw) {
      nextUser.passwordHash = await hashPassword(incomingPw);
      delete nextUser.password;
      delete nextUser.password_hash;
    } else if (prev) {
      const existingHash = getStoredPassword(prev);
      if (existingHash) {
        nextUser.passwordHash = existingHash;
      }
      delete nextUser.password;
      delete nextUser.password_hash;
    }
    result.push(nextUser);
  }
  return result;
}

async function revokeUserSessions(env, userId) {
  const targetId = String(userId || "").trim();
  if (!targetId) return;
  const d1 = getD1(env);
  const kv = getKv(env);
  if (d1) {
    try {
      await ensureD1Tables(env);
      const { results } = await d1.prepare("SELECT token, session_json FROM app_sessions").all();
      for (const row of results || []) {
        try {
          const parsed = JSON.parse(row.session_json);
          if (String(parsed?.userId || "") === targetId) {
            await d1.prepare("DELETE FROM app_sessions WHERE token = ?").bind(row.token).run();
            if (kv) await kv.delete(`session:${row.token}`);
          }
        } catch {
          // ignore
        }
      }
    } catch {
      // ignore
    }
  }
}

async function createSession(env, user, impersonatedBy) {
  const token = bytesToHex(crypto.getRandomValues(new Uint8Array(32)));
  const expiresAt = new Date(Date.now() + SESSION_TTL_SECONDS * 1000).toISOString();
  const scopeId = String(user.scopeId || user.targetUnitId || "").trim();
  const canonicalRole = normalizeCanonicalRole(user.role);
  const cleanPerms =
    canonicalRole === "super_admin"
      ? undefined
      : user.permissions && typeof user.permissions === "object"
      ? {
          readOnly: Boolean(user.permissions.readOnly),
          canCreate: user.permissions.canCreate !== false,
          canEdit: user.permissions.canEdit !== false,
          canDelete: user.permissions.canDelete !== false,
        }
      : undefined;
  const session = {
    token,
    userId: String(user.id),
    username: String(user.username),
    fullName: String(user.fullName || user.username),
    role: String(user.role || "operator_ranting"),
    canonicalRole,
    scopeId,
    unitName: user.targetUnitName ? String(user.targetUnitName) : undefined,
    unitType: user.targetUnitType ? String(user.targetUnitType) : undefined,
    email: user.email ? String(user.email) : undefined,
    allowedTabs:
      canonicalRole !== "super_admin" && Array.isArray(user.allowedTabs)
        ? user.allowedTabs.map((t) => String(t).trim()).filter(Boolean)
        : undefined,
    restrictedTabs:
      canonicalRole !== "super_admin" && Array.isArray(user.restrictedTabs)
        ? user.restrictedTabs.map((t) => String(t).trim()).filter(Boolean)
        : undefined,
    permissions: cleanPerms,
    impersonatedBy: impersonatedBy || undefined,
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
        .prepare("INSERT OR REPLACE INTO app_sessions (token, session_json, expires_at) VALUES (?, ?, ?)")
        .bind(token, JSON.stringify(session), expiresAt)
        .run();
    } catch {
      // KV session remains active
    }
  }
  return session;
}

async function destroySession(token, env) {
  if (!token) return;
  const kv = getKv(env);
  if (kv) {
    try {
      await kv.delete(`session:${token}`);
    } catch {
      // ignore
    }
  }
  const d1 = getD1(env);
  if (d1) {
    try {
      await d1.prepare("DELETE FROM app_sessions WHERE token = ?").bind(token).run();
    } catch {
      // ignore
    }
  }
}

async function getSession(request, env) {
  const token = extractBearer(request);
  if (!token) return null;
  let session = null;
  const kv = getKv(env);
  if (kv) {
    try {
      const raw = await kv.get(`session:${token}`);
      if (raw) session = JSON.parse(raw);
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
          .prepare("SELECT session_json FROM app_sessions WHERE token = ?")
          .bind(token)
          .first();
        if (row?.session_json) session = JSON.parse(row.session_json);
      } catch {
        session = null;
      }
    }
  }
  if (!session) return null;
  if (!session?.expiresAt || new Date(session.expiresAt).getTime() <= Date.now()) {
    await destroySession(token, env);
    return null;
  }
  return session;
}

function filterCollection(key, data, session, tombstones = {}) {
  if (key === "users") {
    if (!isAdmin(session)) return undefined;
    const list = filterOutTombstonedItems(key, Array.isArray(data) ? data : [], tombstones);
    return list.map(toSafeUser).filter(Boolean);
  }
  if (key === "logs") {
    if (!isAdmin(session)) return undefined;
    return Array.isArray(data) ? data : [];
  }
  if (!Array.isArray(data)) return data;
  const cleanData = filterOutTombstonedItems(key, data, tombstones);
  if (!session) {
    if (key === "activities") {
      return cleanData.filter((a) => !a?.publicationStatus || a.publicationStatus === "PUBLISHED");
    }
    if (key === "members" || key === "spDocs" || key === "notifications") return [];
    return cleanData;
  }
  if (isAdmin(session)) return cleanData;

  const scopeId = String(session.scopeId || "").trim();
  if (!scopeId) return [];
  switch (key) {
    case "units":
      return cleanData.filter((u) => scopesMatch(u?.id, scopeId));
    case "officers":
    case "members":
    case "spDocs":
    case "activities":
      return cleanData.filter((r) => scopesMatch(getRecordScopeId(r), scopeId));
    case "notifications":
      return cleanData.filter((n) => {
        if (!n || typeof n !== "object") return false;
        const targetRole = String(n.targetRole || "").trim().toLowerCase();
        if (targetRole === "all") return true;
        if (targetRole && (targetRole === String(session.role || "").toLowerCase() || targetRole === session.canonicalRole)) {
          const nUnit = getRecordScopeId(n);
          if (!nUnit) return true;
          return scopesMatch(nUnit, scopeId);
        }
        const notifScope = getRecordScopeId(n);
        if (notifScope && scopesMatch(notifScope, scopeId)) return true;
        return false;
      });
    default:
      return cleanData;
  }
}

async function buildStatePayload(env, session) {
  const keysToRead = STATE_KEYS.filter((key) => {
    if (ADMIN_ONLY_KEYS.has(key) && !isAdmin(session)) return false;
    return true;
  });
  const tombstones = await readTombstones(env);
  const entries = await Promise.all(
    keysToRead.map(async (key) => {
      const raw = await readCol(env, key);
      const filtered = filterCollection(key, raw, session, tombstones);
      return [key, filtered === undefined ? [] : filtered];
    })
  );
  const state = {};
  for (const [k, v] of entries) state[k] = v;
  return state;
}

function buildSpMirrorRecord(doc) {
  if (!doc || typeof doc !== "object") return null;
  const stripData = (val) => {
    const s = String(val || "").trim();
    return s.startsWith("data:") ? "" : s;
  };
  return {
    id: String(doc.id || ""),
    unitId: String(doc.unitId || doc.scopeId || doc.targetUnitId || ""),
    unitName: String(doc.unitName || ""),
    org: String(doc.org || ""),
    docNumber: String(doc.docNumber || doc.spNumber || ""),
    periodStart: String(doc.periodStart || ""),
    periodEnd: String(doc.periodEnd || ""),
    issuedDate: String(doc.issuedDate || ""),
    leaderName: String(doc.leaderName || ""),
    secretaryName: String(doc.secretaryName || ""),
    niaRef: String(doc.niaRef || ""),
    status: String(doc.verificationStatus || doc.status || "PENDING"),
    verificationNote: String(doc.verificationNote || doc.verifierNote || doc.notes || doc.verificationNotes || ""),
    verifiedBy: String(doc.verifiedBy || ""),
    verifiedAt: String(doc.verifiedAt || ""),
    fileId: String(doc.fileId || doc.driveFileId || ""),
    fileName: String(doc.fileName || ""),
    mimeType: String(doc.mimeType || ""),
    url: stripData(doc.url || doc.fileUrl),
    viewUrl: stripData(doc.viewUrl || doc.url || doc.fileUrl),
    downloadUrl: stripData(doc.downloadUrl),
    uploadedAt: String(doc.uploadedAt || doc.createdAt || ""),
  };
}

async function mirrorToSheet(env, payload) {
  try {
    const gasUrl = String(env?.GAS_UPLOAD_URL || "").trim();
    const gasSecret = String(env?.GAS_UPLOAD_SECRET || "").trim();
    if (!gasUrl || !gasSecret || !isAllowedGasUrl(gasUrl)) return;

    await fetch(gasUrl, {
      method: "POST",
      redirect: "follow",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        secret: gasSecret,
        ...payload,
      }),
    });
  } catch {
    // Mirror ke Google Sheets bersifat best-effort, tidak memblokir respons utama Worker
  }
}

function scheduleBackgroundTask(ctx, promise) {
  if (ctx && typeof ctx.waitUntil === "function") {
    ctx.waitUntil(promise);
  }
}

async function deleteRelationalOfficerIfPresent(env, id) {
  const d1 = getD1(env);
  if (!d1 || !id) return;
  try {
    await d1.prepare("DELETE FROM pac_officers WHERE id = ?").bind(String(id)).run();
  } catch {
    // Tabel pac_officers opsional
  }
}

async function executeDeleteCollectionItems(env, session, deletionsMap) {
  const cleanedMap = {};
  for (const [rawCol, rawIds] of Object.entries(deletionsMap || {})) {
    const colKey = resolveCollectionKey(rawCol);
    if (!colKey || colKey === "settings" || colKey === "weights") {
      throw createHttpError(400, `Koleksi "${rawCol}" tidak mendukung penghapusan per item.`);
    }
    const delCheck = canSessionDeleteCollection(session, colKey);
    if (!delCheck.ok) {
      throw createHttpError(403, delCheck.error);
    }
    const idSet = new Set(
      (Array.isArray(rawIds) ? rawIds : [rawIds])
        .map((id) => String(id || "").trim())
        .filter(Boolean)
    );
    if (idSet.size > 0) {
      cleanedMap[colKey] = Array.from(idSet);
    }
  }

  const colKeys = Object.keys(cleanedMap);
  if (colKeys.length === 0) {
    throw createHttpError(400, "Minimal satu collection dan id harus diisi untuk dihapus.");
  }

  const deletedSummary = [];
  const writeEntries = [];
  const scopeId = String(session?.scopeId || "").trim();
  const admin = isAdmin(session);

  for (const colKey of colKeys) {
    const targetIds = cleanedMap[colKey];
    const targetSet = new Set(targetIds);
    const existingList = await readCol(env, colKey);
    const arr = Array.isArray(existingList) ? existingList : [];

    for (const item of arr) {
      if (!item || typeof item !== "object") continue;
      const itemId = String(item.id || "").trim();
      if (!itemId || !targetSet.has(itemId)) continue;

      if (colKey === "users") {
        if (!isSuperAdmin(session) && normalizeCanonicalRole(item.role) === "super_admin") {
          throw createHttpError(403, "Akses ditolak (403): Akun Super Admin tidak dapat dihapus.");
        }
      }

      if (BRANCH_SCOPED_KEYS.has(colKey) && !admin) {
        if (!scopeId) {
          throw createHttpError(403, "Akses ditolak (403): Akun Ranting/PK belum memiliki scopeId.");
        }
        const matchesOwner =
          colKey === "units"
            ? scopesMatch(item.id, scopeId)
            : scopesMatch(getRecordScopeId(item), scopeId);
        if (!matchesOwner) {
          throw createHttpError(403, `Akses ditolak (403): Anda tidak berhak menghapus data ${colKey} unit lain.`);
        }
      }
    }

    const filtered = arr.filter((item) => {
      if (!item || typeof item !== "object") return true;
      const itemId = String(item.id || "").trim();
      return !itemId || !targetSet.has(itemId);
    });

    writeEntries.push([colKey, filtered]);
    for (const id of targetIds) {
      deletedSummary.push({ collection: colKey, id });
      if (colKey === "officers") {
        await deleteRelationalOfficerIfPresent(env, id);
      }
    }
  }

  await addTombstones(env, cleanedMap, { skipVersionBump: true });
  const writeResult = await writeMultipleCols(env, writeEntries);
  return {
    deleted: deletedSummary,
    ...writeResult,
  };
}

async function handleVerifyEntity(request, env, ctx, session, rawType, rawId) {
  if (!session) {
    return json(request, env, { ok: false, error: "Autentikasi diperlukan (401)." }, 401);
  }
  if (!isAdmin(session)) {
    return json(request, env, { ok: false, error: "Akses ditolak (403): Hanya Admin/Super Admin yang dapat memverifikasi." }, 403);
  }
  if (isSessionReadOnly(session)) {
    return json(request, env, { ok: false, error: "Akses ditolak (403): Akun Anda dalam mode Baca Saja." }, 403);
  }

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return json(request, env, { ok: false, error: "Payload verifikasi tidak valid." }, 400);
  }

  const cleanType = String(rawType || body.type || "sp-docs").trim().toLowerCase();
  const collectionKey = VERIFICATION_TYPE_MAP[cleanType];
  if (!collectionKey) {
    return json(request, env, { ok: false, error: `Tipe verifikasi "${cleanType}" tidak dikenali.` }, 400);
  }

  const targetId = safeDecodeParam(rawId || body.id || body.docId || body.recordId);
  if (!targetId) {
    return json(request, env, { ok: false, error: "ID item verifikasi wajib diisi." }, 400);
  }

  const parsedAction = parseVerificationAction(body.action || body.status || body.decision);
  if (!parsedAction) {
    return json(
      request,
      env,
      { ok: false, error: "Aksi verifikasi tidak valid. Gunakan: approve/verified, reject/rejected, revision, atau pending." },
      400
    );
  }

  const note = String(body.note ?? body.notes ?? body.verifierNote ?? body.reason ?? "").trim();
  const nowIso = new Date().toISOString();

  const existingList = (await readCol(env, collectionKey)) || [];
  if (!Array.isArray(existingList)) {
    return json(request, env, { ok: false, error: `Koleksi "${collectionKey}" tidak valid.` }, 500);
  }

  const idx = existingList.findIndex((item) => String(item?.id || "") === targetId);
  if (idx === -1) {
    return json(request, env, { ok: false, error: `Data ${collectionKey} dengan ID "${targetId}" tidak ditemukan.` }, 404);
  }

  const currentItem = existingList[idx];
  const scopeId = getRecordScopeId(currentItem) || (collectionKey === "units" ? String(currentItem?.id || "") : "");
  const updatedItem =
    collectionKey === "spDocs"
      ? normalizeSpDocRecord(
          {
            ...currentItem,
            status: parsedAction.status,
            verificationStatus: parsedAction.verificationStatus,
            spStatus: parsedAction.spStatus,
            needsRevision: parsedAction.needsRevision,
            verifiedAt: nowIso,
            verifiedBy: session.fullName || session.username,
            verifiedById: session.userId,
            verifierNote: note || currentItem.verifierNote || "",
            verificationNote: note || currentItem.verificationNote || "",
            notes: note || currentItem.notes || "",
            verificationNotes: note || currentItem.verificationNotes || "",
            updatedAt: nowIso,
          },
          currentItem,
          { isAdmin: true }
        )
      : {
          ...currentItem,
          verificationStatus: parsedAction.verificationStatus,
          status: collectionKey === "units" || collectionKey === "activities" ? currentItem.status : parsedAction.status,
          needsRevision: parsedAction.needsRevision,
          verifiedAt: nowIso,
          verifiedBy: session.fullName || session.username,
          verifiedById: session.userId,
          verifierNote: note || currentItem.verifierNote || "",
          notes: note || currentItem.notes || "",
          updatedAt: nowIso,
        };

  const nextList = [...existingList];
  nextList[idx] = updatedItem;

  const existingNotifs = (await readCol(env, "notifications")) || [];
  const entityLabel =
    currentItem.spNumber ||
    currentItem.docNumber ||
    currentItem.fileName ||
    currentItem.fullName ||
    currentItem.title ||
    currentItem.name ||
    targetId;
  const notifTitle =
    collectionKey === "spDocs"
      ? `Status SP: ${parsedAction.label}`
      : `Verifikasi ${cleanType}: ${parsedAction.label}`;
  const notifMessage = note
    ? `${entityLabel} telah ${parsedAction.label.toLowerCase()} oleh ${session.fullName || session.username}. Catatan: ${note}`
    : `${entityLabel} telah ${parsedAction.label.toLowerCase()} oleh ${session.fullName || session.username}.`;

  const notification = {
    id: `notif-ver-${collectionKey}-${targetId}-${Date.now()}`,
    type: "verification",
    entityType: collectionKey,
    entityId: targetId,
    status: parsedAction.verificationStatus,
    title: notifTitle,
    message: notifMessage,
    note,
    targetRole: scopeId ? "operator_ranting" : "all",
    targetUnitId: scopeId || undefined,
    scopeId: scopeId || undefined,
    unitName: currentItem.unitName || currentItem.name || undefined,
    actorId: session.userId,
    actorName: session.fullName || session.username,
    read: false,
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  const nextNotifs = Array.isArray(existingNotifs)
    ? [notification, ...existingNotifs.slice(0, 199)]
    : [notification];

  const writeResult = await writeMultipleCols(env, [
    [collectionKey, nextList],
    ["notifications", nextNotifs],
  ]);

  if (collectionKey === "spDocs") {
    const mirrorRecord = buildSpMirrorRecord(updatedItem);
    if (mirrorRecord) {
      scheduleBackgroundTask(
        ctx,
        mirrorToSheet(env, {
          action: "sync_verification",
          record: mirrorRecord,
          note,
          verifiedBy: session.fullName || session.username,
          verifiedAt: nowIso,
        })
      );
    }
  }

  return json(
    request,
    env,
    {
      ok: true,
      version: writeResult.version,
      updatedAt: writeResult.updatedAt,
      savedKeys: writeResult.savedKeys,
      type: cleanType,
      collection: collectionKey,
      id: targetId,
      item: updatedItem,
      notification,
    },
    200,
    {
      "Cache-Control": "no-store",
      "X-State-Version": writeResult.version,
      "X-State-Updated-At": writeResult.updatedAt,
      ETag: `"v-${writeResult.version}"`,
    }
  );
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const pathname = normalizePathname(url.pathname);

    if (pathname.startsWith("/api/") && request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: buildCorsHeaders(request, env) });
    }

    if (
      pathname.startsWith("/api/") &&
      ["POST", "PUT", "PATCH", "DELETE"].includes(request.method) &&
      !isOriginAllowedForMutation(request, env)
    ) {
      return json(request, env, { ok: false, error: "Origin permintaan tidak diizinkan (403)." }, 403);
    }

    try {
      // 1. Auth: Login
      if (pathname === "/api/auth/login" && request.method === "POST") {
        let body;
        try {
          body = await request.json();
        } catch {
          return json(request, env, { ok: false, error: "Format permintaan tidak valid." }, 400);
        }
        const cleanUser = normalizeLoginIdentifier(body?.username || body?.email);
        const password = String(body?.password ?? "");
        if (!cleanUser || !password) {
          return json(request, env, { ok: false, error: "Username dan password wajib diisi." }, 400);
        }
        const users = await readCol(env, "users");
        if (!Array.isArray(users) || users.length === 0) {
          return json(request, env, { ok: false, error: "Data akun belum tersedia di server." }, 401);
        }
        const idx = users.findIndex((u) => matchesUserRecord(u, cleanUser));
        if (idx === -1) {
          return json(request, env, { ok: false, error: "Username atau password salah." }, 401);
        }
        const user = users[idx];
        if (isUserAccountDisabled(user)) {
          return json(request, env, { ok: false, error: "Akun sedang dinonaktifkan." }, 403);
        }
        const storedPw = getStoredPassword(user);
        if (!(await verifyPassword(password, storedPw))) {
          return json(request, env, { ok: false, error: "Username atau password salah." }, 401);
        }
        const updatedUser = {
          ...user,
          lastLogin: new Date().toISOString().replace("T", " ").substring(0, 16),
        };
        if (needsPasswordRehash(storedPw) || user.password || user.password_hash) {
          updatedUser.passwordHash = await hashPassword(password);
          delete updatedUser.password;
          delete updatedUser.password_hash;
        }
        const nextUsers = [...users];
        nextUsers[idx] = updatedUser;
        await writeCol(env, "users", nextUsers, { skipVersionBump: true });

        const session = await createSession(env, updatedUser);
        return withSessionCookie(
          request,
          json(request, env, {
            ok: true,
            token: session.token,
            expiresAt: session.expiresAt,
            user: toSafeUser(updatedUser),
            role: session.canonicalRole,
            scopeId: session.scopeId,
          }),
          session.token
        );
      }

      // 1b. Auth: Secret-protected server-side super_admin password reset
      if (pathname === "/api/auth/admin-reset-password" && request.method === "POST") {
        const configuredToken = String(env?.ADMIN_RESET_TOKEN || "").trim();
        if (!configuredToken) {
          return json(request, env, { ok: false, error: "ADMIN_RESET_TOKEN belum diatur." }, 503);
        }
        const customHeader = request.headers.get("X-Admin-Reset-Token") || "";
        const providedToken = customHeader.trim() || extractBearer(request) || "";
        if (!providedToken || !timingSafeEqualStr(providedToken, configuredToken)) {
          return json(request, env, { ok: false, error: "Token otorisasi tidak valid." }, 401);
        }
        const body = await request.json().catch(() => null);
        const newPassword = String(body?.newPassword ?? "");
        if (newPassword.length < 6) {
          return json(request, env, { ok: false, error: "Password baru minimal 6 karakter." }, 400);
        }
        const targetIdentifier = normalizeLoginIdentifier(body?.username);
        const users = await readCol(env, "users");
        if (!Array.isArray(users) || users.length === 0) {
          return json(request, env, { ok: false, error: "Data akun belum tersedia di server." }, 404);
        }
        const idx = users.findIndex((u) =>
          targetIdentifier
            ? u?.role === "super_admin" && matchesUserRecord(u, targetIdentifier)
            : u?.role === "super_admin"
        );
        if (idx === -1) {
          return json(request, env, { ok: false, error: "Akun super_admin tidak ditemukan." }, 404);
        }
        const nextUsers = [...users];
        nextUsers[idx] = { ...nextUsers[idx], passwordHash: await hashPassword(newPassword) };
        delete nextUsers[idx].password;
        delete nextUsers[idx].password_hash;
        await writeCol(env, "users", nextUsers);
        await revokeUserSessions(env, nextUsers[idx].id);
        return json(request, env, { ok: true, message: "Password super_admin berhasil direset." });
      }

      // 2. Auth: Current Session
      if ((pathname === "/api/auth/me" || pathname === "/api/me") && request.method === "GET") {
        const session = await getSession(request, env);
        if (!session) {
          return json(request, env, { ok: false, authenticated: false, error: "Sesi tidak valid." }, 401);
        }
        return json(request, env, {
          ok: true,
          authenticated: true,
          user: {
            id: session.userId,
            username: session.username,
            fullName: session.fullName,
            role: session.role,
            canonicalRole: session.canonicalRole,
            scopeId: session.scopeId || undefined,
            unitName: session.unitName,
            unitType: session.unitType,
            email: session.email,
            allowedTabs: session.allowedTabs,
            restrictedTabs: session.restrictedTabs,
            permissions: session.permissions,
          },
          role: session.canonicalRole,
          scopeId: session.scopeId,
        });
      }

      // 3. Auth: Logout
      if (pathname === "/api/auth/logout" && request.method === "POST") {
        const token = extractBearer(request);
        await destroySession(token, env);
        return withClearSessionCookie(request, json(request, env, { ok: true }));
      }

      // 3b. Media: Upload ke Google Drive via Google Apps Script
      if (pathname === "/api/media/upload" && request.method === "POST") {
        const session = await getSession(request, env);
        if (!session) {
          return json(request, env, { ok: false, error: "Autentikasi diperlukan (401)." }, 401);
        }
        const gasUrl = String(env?.GAS_UPLOAD_URL || "").trim();
        const gasSecret = String(env?.GAS_UPLOAD_SECRET || "").trim();
        if (!gasUrl || !gasSecret) {
          return json(request, env, { ok: false, error: "GAS_UPLOAD_URL atau GAS_UPLOAD_SECRET belum diatur." }, 503);
        }
        if (!isAllowedGasUrl(gasUrl)) {
          return json(request, env, { ok: false, error: "Konfigurasi GAS_UPLOAD_URL tidak valid (wajib HTTPS script.google.com)." }, 503);
        }
        let form;
        try {
          form = await request.formData();
        } catch {
          return json(request, env, { ok: false, error: "Format multipart/form-data tidak valid." }, 400);
        }
        const file = form.get("file");
        const folder = String(form.get("folder") || "gallery").trim().toLowerCase();
        const entityId = slugifyId(form.get("entityId") || "item") || "item";
        const allowedFolders = new Set(["avatars", "news", "gallery", "sp-docs"]);
        if (!allowedFolders.has(folder)) {
          return json(request, env, { ok: false, error: "Folder media tidak valid." }, 400);
        }
        if ((folder === "avatars" || folder === "news") && !isAdmin(session)) {
          return json(request, env, { ok: false, error: "Akses upload ditolak (403)." }, 403);
        }
        if (!file || typeof file.arrayBuffer !== "function") {
          return json(request, env, { ok: false, error: "File wajib dikirim (field: file)." }, 400);
        }
        const mime = String(file.type || "").toLowerCase();
        const extMap = {
          "image/webp": "webp",
          "image/jpeg": "jpg",
          "image/png": "png",
          "application/pdf": "pdf",
        };
        const ext = extMap[mime];
        const allowedExt =
          folder === "sp-docs"
            ? new Set(["pdf", "jpg", "png", "webp"])
            : new Set(["webp", "jpg", "png"]);
        if (!ext || !allowedExt.has(ext)) {
          return json(request, env, { ok: false, error: "Tipe file tidak diizinkan." }, 400);
        }
        const maxBytes = folder === "sp-docs" ? 5 * 1024 * 1024 : 2 * 1024 * 1024;
        if (file.size > maxBytes) {
          return json(request, env, { ok: false, error: "Ukuran file melebihi batas." }, 413);
        }
        const buf = new Uint8Array(await file.arrayBuffer());
        let binary = "";
        for (let i = 0; i < buf.length; i += 0x8000) {
          binary += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
        }
        const requestedScope = isAdmin(session) ? slugifyId(form.get("scopeId") || "") : "";
        const scopePart = isAdmin(session)
          ? requestedScope || "shared"
          : slugifyId(session.scopeId || "unit") || "unit";
        const filename = `${scopePart}-${entityId}-${Date.now()}.${ext}`;

        const gasRes = await fetch(gasUrl, {
          method: "POST",
          redirect: "follow",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "upload_media",
            secret: gasSecret,
            folder,
            scopePart,
            entityId,
            filename,
            mimeType: mime,
            base64: btoa(binary),
          }),
        });
        const gasData = await gasRes.json().catch(() => null);
        if (!gasRes.ok || !gasData?.ok) {
          return json(request, env, { ok: false, error: gasData?.error || "Gagal upload ke Google Drive." }, 502);
        }

        const safeUrl = sanitizeUrl(gasData.url, false);
        const safeViewUrl = sanitizeUrl(gasData.viewUrl || gasData.url, false);
        const safeDownloadUrl = sanitizeUrl(gasData.downloadUrl, false);
        return json(request, env, {
          ok: true,
          fileId: gasData.fileId,
          driveFileId: gasData.fileId,
          url: safeUrl,
          viewUrl: safeViewUrl,
          downloadUrl: safeDownloadUrl || undefined,
          name: gasData.name || file.name || filename,
          mimeType: gasData.mimeType || mime,
          size: gasData.size ?? file.size,
          folder,
          scopePart,
          visibility: gasData.visibility || (folder === "sp-docs" ? "PRIVATE" : "ANYONE_WITH_LINK"),
          uploadedAt: gasData.uploadedAt || new Date().toISOString(),
        });
      }

      // 4a. State Version (selalu JSON no-store; tidak pernah jatuh ke SPA fallback)
      if ((pathname === "/api/version" || pathname === "/api/state/version") && request.method === "GET") {
        const meta = await getStateMeta(env);
        const etag = `"v-${meta.version}"`;
        return json(
          request,
          env,
          { ok: true, version: meta.version, updatedAt: meta.updatedAt },
          200,
          {
            "Cache-Control": "no-store",
            ETag: etag,
            "X-State-Version": meta.version,
            "X-State-Updated-At": meta.updatedAt,
          }
        );
      }

      // 4b. State Layout (Urutan & Nama Tampil)
      if (LAYOUT_PATHS.has(pathname) && ["GET", "PUT", "POST", "PATCH"].includes(request.method)) {
        const session = await getSession(request, env);
        if (!session) {
          return json(request, env, { ok: false, error: "Autentikasi diperlukan (401)." }, 401);
        }
        if (request.method === "GET") {
          const [settings, slides, meta] = await Promise.all([
            readCol(env, "settings"),
            readCol(env, "slides"),
            getStateMeta(env),
          ]);
          return json(
            request,
            env,
            {
              ok: true,
              version: meta.version,
              updatedAt: meta.updatedAt,
              settings: settings || {},
              slides: slides || [],
            },
            200,
            {
              "Cache-Control": "private, no-cache",
              ETag: `"v-${meta.version}-${computeFastHash(settings)}"`,
              "X-State-Version": meta.version,
              "X-State-Updated-At": meta.updatedAt,
            }
          );
        }
        if (!isAdmin(session)) {
          return json(request, env, { ok: false, error: "Akses ditolak (403)." }, 403);
        }
        if (isSessionReadOnly(session)) {
          return json(request, env, { ok: false, error: "Akses ditolak (403): Akun Anda dalam mode Baca Saja." }, 403);
        }
        const body = await request.json().catch(() => null);
        if (!body || typeof body !== "object") {
          return json(request, env, { ok: false, error: "Payload tidak valid." }, 400);
        }
        const payload = body.state && typeof body.state === "object" ? body.state : body;
        const entries = [];
        if (payload.settings !== undefined && payload.settings && typeof payload.settings === "object") {
          const existingSettings = (await readCol(env, "settings")) || {};
          entries.push([
            "settings",
            mergeSettings(existingSettings, payload.settings, {
              replaceSettings: body.replaceSettings === true,
              clearFields: body.clearFields,
            }),
          ]);
        }
        if (payload.slides !== undefined) {
          if (!Array.isArray(payload.slides)) {
            return json(request, env, { ok: false, error: "Format slides harus berupa array." }, 400);
          }
          entries.push(["slides", payload.slides]);
        }
        const writeResult = await writeMultipleCols(env, entries);
        return json(
          request,
          env,
          {
            ok: true,
            version: writeResult.version,
            updatedAt: writeResult.updatedAt,
            savedKeys: writeResult.savedKeys,
          },
          200,
          {
            "Cache-Control": "no-store",
            ETag: `"v-${writeResult.version}"`,
            "X-State-Version": writeResult.version,
            "X-State-Updated-At": writeResult.updatedAt,
          }
        );
      }

      // 4c. Verifikasi satuan & tersinkron (Admin / Super Admin)
      const spVerifyMatch = pathname.match(/^\/api\/sp-docs\/([^/]+)\/verify$/);
      if (spVerifyMatch && ["POST", "PATCH", "PUT"].includes(request.method)) {
        const session = await getSession(request, env);
        return handleVerifyEntity(request, env, ctx, session, "sp-docs", spVerifyMatch[1]);
      }

      if (pathname === "/api/sp-docs/verify" && ["POST", "PATCH", "PUT"].includes(request.method)) {
        const session = await getSession(request, env);
        return handleVerifyEntity(request, env, ctx, session, "sp-docs", null);
      }

      const genericVerifyMatch = pathname.match(/^\/api\/verifications\/([^/]+)\/([^/]+)$/);
      if (genericVerifyMatch && ["POST", "PATCH", "PUT"].includes(request.method)) {
        const session = await getSession(request, env);
        return handleVerifyEntity(request, env, ctx, session, genericVerifyMatch[1], genericVerifyMatch[2]);
      }

      // 4d. Anti-Zombie Delete (DELETE per item + tombstone)
      const collectionDeleteMatch = pathname.match(/^\/api\/collections\/([^/]+)\/([^/]+)$/);
      if (collectionDeleteMatch && request.method === "DELETE") {
        const session = await getSession(request, env);
        if (!session) {
          return json(request, env, { ok: false, error: "Autentikasi diperlukan (401)." }, 401);
        }
        const colParam = safeDecodeParam(collectionDeleteMatch[1]);
        const idParam = safeDecodeParam(collectionDeleteMatch[2]);
        const result = await executeDeleteCollectionItems(env, session, { [colParam]: [idParam] });
        return json(
          request,
          env,
          {
            ok: true,
            version: result.version,
            updatedAt: result.updatedAt,
            deleted: result.deleted,
            savedKeys: result.savedKeys,
          },
          200,
          {
            "Cache-Control": "no-store",
            ETag: `"v-${result.version}"`,
            "X-State-Version": result.version,
            "X-State-Updated-At": result.updatedAt,
          }
        );
      }

      if (pathname === "/api/state/delete" && request.method === "POST") {
        const session = await getSession(request, env);
        if (!session) {
          return json(request, env, { ok: false, error: "Autentikasi diperlukan (401)." }, 401);
        }
        const body = await request.json().catch(() => null);
        if (!body || typeof body !== "object") {
          return json(request, env, { ok: false, error: "Payload delete tidak valid." }, 400);
        }
        const deletionsMap = {};
        if (body.deletedIds && typeof body.deletedIds === "object" && !Array.isArray(body.deletedIds)) {
          for (const [k, v] of Object.entries(body.deletedIds)) {
            deletionsMap[k] = Array.isArray(v) ? v : [v];
          }
        }
        if (Array.isArray(body.deletions)) {
          for (const entry of body.deletions) {
            if (!entry || typeof entry !== "object") continue;
            const c = String(entry.collection || "").trim();
            const id = String(entry.id || "").trim();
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
        const result = await executeDeleteCollectionItems(env, session, deletionsMap);
        return json(
          request,
          env,
          {
            ok: true,
            version: result.version,
            updatedAt: result.updatedAt,
            deleted: result.deleted,
            savedKeys: result.savedKeys,
          },
          200,
          {
            "Cache-Control": "no-store",
            ETag: `"v-${result.version}"`,
            "X-State-Version": result.version,
            "X-State-Updated-At": result.updatedAt,
          }
        );
      }

      // 4e. Edge-cached GET /api/state (ETag mencakup version, authScope, & settings hash)
      if (pathname === "/api/state" && request.method === "GET") {
        const session = await getSession(request, env);
        const [meta, rawSettings] = await Promise.all([
          getStateMeta(env),
          readCol(env, "settings"),
        ]);
        const settingsHash = computeFastHash(rawSettings || {});
        const authScope = !session
          ? "guest"
          : isAdmin(session)
          ? "admin"
          : `scope:${slugifyId(session.scopeId) || "none"}`;

        const etag = `"state-${meta.version}-${authScope}-${settingsHash}"`;
        const cacheControl = "private, no-cache";
        if (parseEtagMatches(request.headers.get("If-None-Match"), etag)) {
          return new Response(null, {
            status: 304,
            headers: {
              ...buildCorsHeaders(request, env, cacheControl),
              ETag: etag,
              "X-State-Version": meta.version,
              "X-State-Updated-At": meta.updatedAt,
            },
          });
        }

        const cache = caches.default;
        const cacheKey = new Request(
          `${url.origin}/__cache/state?v=${encodeURIComponent(meta.version)}&scope=${encodeURIComponent(authScope)}&sh=${encodeURIComponent(settingsHash)}`,
          { method: "GET" }
        );

        const cached = await cache.match(cacheKey);
        if (cached) {
          const headers = new Headers(cached.headers);
          const cors = buildCorsHeaders(request, env, cacheControl);
          for (const [k, v] of Object.entries(cors)) headers.set(k, v);
          headers.set("ETag", etag);
          headers.set("X-State-Version", meta.version);
          headers.set("X-State-Updated-At", meta.updatedAt);
          headers.set("X-Cache", "HIT");
          return new Response(cached.body, { status: 200, headers });
        }

        const state = await buildStatePayload(env, session);
        const payload = {
          ok: true,
          version: meta.version,
          updatedAt: meta.updatedAt,
          role: session ? session.canonicalRole : "public",
          scopeId: session ? session.scopeId || null : null,
          state,
        };
        const res = json(request, env, payload, 200, {
          "Cache-Control": cacheControl,
          ETag: etag,
          "X-State-Version": meta.version,
          "X-State-Updated-At": meta.updatedAt,
          "X-Cache": "MISS",
        });

        await cache.put(cacheKey, res.clone());
        return res;
      }

      // 5. PUT / POST / PATCH /api/state (Parsial & penuh, aman untuk settings, spDocs, & anti-zombie)
      if (pathname === "/api/state" && ["PUT", "POST", "PATCH"].includes(request.method)) {
        const session = await getSession(request, env);
        if (!session) {
          return json(request, env, { ok: false, error: "Autentikasi diperlukan (401)." }, 401);
        }
        const body = await request.json().catch(() => null);
        const incoming =
          body?.state && typeof body.state === "object"
            ? body.state
            : body?.collections && typeof body.collections === "object"
            ? body.collections
            : body;
        if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
          return json(request, env, { ok: false, error: "Payload state tidak valid." }, 400);
        }

        // Catat deletedIds jika dikirim bersama /api/state
        if (body?.deletedIds && typeof body.deletedIds === "object" && !Array.isArray(body.deletedIds)) {
          const validDeletions = {};
          for (const [rawCol, rawIds] of Object.entries(body.deletedIds)) {
            const colKey = resolveCollectionKey(rawCol);
            if (!colKey || colKey === "settings" || colKey === "weights") continue;
            const delCheck = canSessionDeleteCollection(session, colKey);
            if (!delCheck.ok) {
              return json(request, env, { ok: false, error: delCheck.error }, 403);
            }
            const cleanIds = (Array.isArray(rawIds) ? rawIds : [rawIds])
              .map((id) => String(id || "").trim())
              .filter(Boolean);
            if (cleanIds.length > 0) validDeletions[colKey] = cleanIds;
          }
          if (Object.keys(validDeletions).length > 0) {
            await addTombstones(env, validDeletions, { skipVersionBump: true });
          }
        }

        const tombstones = await readTombstones(env);
        const writeEntries = [];
        const changedSpDocsToMirror = [];
        const options = {
          replaceSettings: body?.replaceSettings === true,
          clearFields: body?.clearFields,
          allowEmpty: body?.allowEmpty === true || body?.deleteEmpty === true || body?.forceReplace === true,
          deleteEmpty: body?.deleteEmpty === true,
          tombstones,
        };

        for (const key of STATE_KEYS) {
          if (!Object.prototype.hasOwnProperty.call(incoming, key)) continue;
          const rawValue = incoming[key];
          if (rawValue === undefined) continue;

          const writeCheck = canSessionWriteCollection(session, key);
          if (!writeCheck.ok) {
            return json(request, env, { ok: false, error: writeCheck.error }, 403);
          }

          if (key === "settings") {
            if (!rawValue || typeof rawValue !== "object" || Array.isArray(rawValue)) {
              return json(request, env, { ok: false, error: "Format settings harus berupa objek." }, 400);
            }
            const existingSettings = (await readCol(env, "settings")) || {};
            writeEntries.push([key, mergeSettings(existingSettings, rawValue, options)]);
            continue;
          }

          if (key === "users") {
            const existingUsers = (await readCol(env, "users")) || [];
            const valid = validateUsersMutationBySession(rawValue, existingUsers, session);
            if (!valid.ok) {
              return json(request, env, { ok: false, error: valid.error }, 403);
            }
            const cleanIncoming = filterOutTombstonedItems(key, rawValue, tombstones);
            const mergedUsers = await mergeUsersWithExisting(existingUsers, cleanIncoming);
            writeEntries.push([key, mergedUsers]);
            continue;
          }

          if (key === "notifications") {
            if (!Array.isArray(rawValue)) {
              return json(request, env, { ok: false, error: "Format notifications harus berupa array." }, 400);
            }
            const existingNotifs = (await readCol(env, "notifications")) || [];
            writeEntries.push([
              key,
              mergeNotificationsCollection(existingNotifs, rawValue, session, request.method, tombstones),
            ]);
            continue;
          }

          if (BRANCH_SCOPED_KEYS.has(key)) {
            if (!Array.isArray(rawValue)) {
              return json(request, env, { ok: false, error: `Format koleksi "${key}" harus berupa array.` }, 400);
            }
            const existingCol = (await readCol(env, key)) || [];
            const mergedCol = mergeBranchScopedCollection(key, existingCol, rawValue, session, request.method, options);
            writeEntries.push([key, mergedCol]);

            if (key === "spDocs" && Array.isArray(mergedCol)) {
              const prevMap = new Map();
              for (const item of Array.isArray(existingCol) ? existingCol : []) {
                if (item && item.id) prevMap.set(String(item.id), item);
              }
              for (const doc of mergedCol) {
                if (!doc || !doc.id) continue;
                const prevDoc = prevMap.get(String(doc.id));
                const changed =
                  !prevDoc ||
                  prevDoc.fileId !== doc.fileId ||
                  prevDoc.viewUrl !== doc.viewUrl ||
                  prevDoc.docNumber !== doc.docNumber ||
                  prevDoc.status !== doc.status ||
                  prevDoc.verificationStatus !== doc.verificationStatus;
                if (changed) {
                  changedSpDocsToMirror.push(doc);
                }
              }
            }
            continue;
          }

          if (key === "weights") {
            if (!rawValue || typeof rawValue !== "object" || Array.isArray(rawValue)) {
              return json(request, env, { ok: false, error: "Format weights harus berupa objek." }, 400);
            }
            const existingWeights = (await readCol(env, "weights")) || {};
            writeEntries.push([key, request.method === "PATCH" ? { ...existingWeights, ...rawValue } : rawValue]);
            continue;
          }

          if (!Array.isArray(rawValue)) {
            return json(request, env, { ok: false, error: `Format koleksi "${key}" harus berupa array.` }, 400);
          }
          const cleanArr = filterOutTombstonedItems(key, rawValue, tombstones);
          writeEntries.push([key, cleanArr]);
        }

        const writeResult = await writeMultipleCols(env, writeEntries);

        if (changedSpDocsToMirror.length > 0) {
          for (const doc of changedSpDocsToMirror.slice(0, 10)) {
            const mirrorRecord = buildSpMirrorRecord(doc);
            if (mirrorRecord) {
              scheduleBackgroundTask(
                ctx,
                mirrorToSheet(env, {
                  action: "sync_sp_doc",
                  record: mirrorRecord,
                })
              );
            }
          }
        }

        return json(
          request,
          env,
          {
            ok: true,
            version: writeResult.version,
            updatedAt: writeResult.updatedAt,
            savedKeys: writeResult.savedKeys,
          },
          200,
          {
            "Cache-Control": "no-store",
            ETag: `"v-${writeResult.version}"`,
            "X-State-Version": writeResult.version,
            "X-State-Updated-At": writeResult.updatedAt,
          }
        );
      }

      return json(request, env, { ok: false, error: "Endpoint tidak ditemukan." }, 404);
    } catch (err) {
      const status = Number(err?.status) || 500;
      return json(request, env, { ok: false, error: err?.message || "Terjadi kesalahan server." }, status);
    }
  },
};
