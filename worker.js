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

function getKv(env) {
  return env?.SETTINGS_KV || env?.PAC_KV;
}

function getD1(env) {
  return env?.DB || env?.PAC_D1;
}

function safeDecodeParam(raw) {
  try {
    return decodeURIComponent(String(raw || "")).trim();
  } catch {
    return String(raw || "").trim();
  }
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
    const prev = uid ? prevById.get(uid) : null;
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

function buildCorsHeaders(request, env, cacheControl = "no-store") {
  const reqUrl = new URL(request.url);
  const origin = request.headers.get("Origin") || "";
  const allowedOrigin = env?.ALLOWED_ORIGIN || reqUrl.origin;
  return {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": origin && (origin === allowedOrigin || origin === reqUrl.origin) ? origin : reqUrl.origin,
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With, X-Admin-Reset-Token, If-None-Match",
    "Access-Control-Allow-Credentials": "true",
    "Vary": "Origin",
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
  return String(record.unitId || record.ranting_id || record.unit_id || record.targetUnitId || "").trim();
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

async function writeCol(env, key, value, options = {}) {
  const serialized = JSON.stringify(value);
  const kv = getKv(env);
  const d1 = getD1(env);

  if (d1) {
    try {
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
    } catch {
      // fallback ke KV
    }
  }

  if (kv) {
    await kv.put(`col:${key}`, serialized);
    if (key === "users" || env?.PAC_KV) {
      await kv.put(`pac_state:${key}`, serialized);
    }
    if (!options?.skipVersionBump) {
      await kv.put("state_version", String(Date.now()));
    }
  }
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

function filterCollection(key, data, session) {
  if (key === "users") {
    if (!isAdmin(session)) return undefined;
    return Array.isArray(data) ? data.map(toSafeUser).filter(Boolean) : [];
  }
  if (key === "logs") {
    if (!isAdmin(session)) return undefined;
    return Array.isArray(data) ? data : [];
  }
  if (!Array.isArray(data)) return data;
  if (!session) {
    if (key === "activities") {
      return data.filter((a) => !a?.publicationStatus || a.publicationStatus === "PUBLISHED");
    }
    if (key === "members" || key === "spDocs" || key === "notifications") return [];
    return data;
  }
  if (isAdmin(session)) return data;

  const scopeId = session.scopeId;
  if (!scopeId) return [];
  switch (key) {
    case "units":
      return data.filter((u) => String(u?.id || "") === scopeId);
    case "officers":
    case "members":
    case "spDocs":
    case "activities":
      return data.filter((r) => getRecordScopeId(r) === scopeId);
    case "notifications":
      return data.filter(
        (n) => n?.targetRole === "all" || n?.targetUnitId === scopeId || n?.targetRole === session.role
      );
    default:
      return data;
  }
}

async function buildStatePayload(env, session) {
  const keysToRead = STATE_KEYS.filter((key) => {
    if (ADMIN_ONLY_KEYS.has(key) && !isAdmin(session)) return false;
    return true;
  });
  const entries = await Promise.all(
    keysToRead.map(async (key) => {
      const raw = await readCol(env, key);
      const filtered = filterCollection(key, raw, session);
      return [key, filtered === undefined ? [] : filtered];
    })
  );
  const state = {};
  for (const [k, v] of entries) state[k] = v;
  return state;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const pathname = url.pathname;

    if (pathname.startsWith("/api/") && request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: buildCorsHeaders(request, env) });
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
        const allowedExt = folder === "sp-docs" ? new Set(["pdf", "jpg", "png", "webp"]) : new Set(["webp", "jpg", "png"]);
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
        const scopePart = isAdmin(session) ? "shared" : slugifyId(session.scopeId || "unit") || "unit";
        const gasRes = await fetch(gasUrl, {
          method: "POST",
          redirect: "follow",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            secret: gasSecret,
            folder,
            scopePart,
            entityId,
            filename: `${scopePart}-${entityId}-${Date.now()}.${ext}`,
            mimeType: mime,
            base64: btoa(binary),
          }),
        });
        const gasData = await gasRes.json().catch(() => null);
        if (!gasRes.ok || !gasData?.ok) {
          return json(request, env, { ok: false, error: gasData?.error || "Gagal upload ke Google Drive." }, 502);
        }
        return json(request, env, {
          ok: true,
          fileId: gasData.fileId,
          url: gasData.url,
          viewUrl: gasData.viewUrl,
          downloadUrl: gasData.downloadUrl,
          folder,
        });
      }

      // 4a. State Version (ringan untuk sync lintas browser)
      if (pathname === "/api/state/version" && request.method === "GET") {
        const kv = getKv(env);
        const version = kv ? (await kv.get("state_version")) || "0" : "0";
        return json(request, env, { ok: true, version }, 200, {
          "Cache-Control": "no-store",
          ETag: `"v-${version}"`,
        });
      }

      // 4b. State Layout (Urutan & Nama Tampil)
      if (LAYOUT_PATHS.has(pathname) && ["GET", "PUT", "POST", "PATCH"].includes(request.method)) {
        const session = await getSession(request, env);
        if (!session) {
          return json(request, env, { ok: false, error: "Autentikasi diperlukan (401)." }, 401);
        }
        if (request.method === "GET") {
          const settings = (await readCol(env, "settings")) || {};
          const slides = (await readCol(env, "slides")) || [];
          return json(request, env, { ok: true, settings, slides });
        }
        if (!isAdmin(session)) {
          return json(request, env, { ok: false, error: "Akses ditolak (403)." }, 403);
        }
        const body = await request.json().catch(() => null);
        if (!body || typeof body !== "object") {
          return json(request, env, { ok: false, error: "Payload tidak valid." }, 400);
        }
        const payload = body.state && typeof body.state === "object" ? body.state : body;
        if (payload.settings !== undefined) await writeCol(env, "settings", payload.settings);
        if (payload.slides !== undefined) await writeCol(env, "slides", payload.slides);
        const kv = getKv(env);
        const version = kv ? (await kv.get("state_version")) || String(Date.now()) : String(Date.now());
        return json(request, env, { ok: true, version });
      }

      // 4c. Edge-cached GET /api/state
      if (pathname === "/api/state" && request.method === "GET") {
        const session = await getSession(request, env);
        const kv = getKv(env);
        const version = kv ? (await kv.get("state_version")) || "0" : "0";
        const authScope = !session
          ? "guest"
          : isAdmin(session)
          ? "admin"
          : `scope:${session.scopeId || "none"}`;

        const etag = `"state-${version}-${authScope}"`;
        if (request.headers.get("If-None-Match") === etag) {
          return new Response(null, {
            status: 304,
            headers: buildCorsHeaders(request, env, session ? "private, no-cache" : "public, max-age=30, s-maxage=120"),
          });
        }

        const cache = caches.default;
        const cacheKey = new Request(
          `${url.origin}/__cache/state?v=${encodeURIComponent(version)}&scope=${encodeURIComponent(authScope)}`,
          { method: "GET" }
        );

        const cached = await cache.match(cacheKey);
        if (cached) {
          const headers = new Headers(cached.headers);
          const cors = buildCorsHeaders(request, env, session ? "private, no-cache" : "public, max-age=30, s-maxage=120");
          for (const [k, v] of Object.entries(cors)) headers.set(k, v);
          headers.set("ETag", etag);
          headers.set("X-State-Version", version);
          headers.set("X-Cache", "HIT");
          return new Response(cached.body, { status: 200, headers });
        }

        const state = await buildStatePayload(env, session);
        const payload = { ok: true, version, state };
        const cacheControl = session ? "private, no-cache" : "public, max-age=30, s-maxage=120";
        const res = json(request, env, payload, 200, {
          "Cache-Control": cacheControl,
          ETag: etag,
          "X-State-Version": version,
          "X-Cache": "MISS",
        });

        await cache.put(cacheKey, res.clone());
        return res;
      }

      // 5. PUT / POST / PATCH /api/state (Update koleksi & bump state_version)
      if (pathname === "/api/state" && ["PUT", "POST", "PATCH"].includes(request.method)) {
        const session = await getSession(request, env);
        if (!session) {
          return json(request, env, { ok: false, error: "Autentikasi diperlukan (401)." }, 401);
        }
        const body = await request.json().catch(() => null);
        const incoming = body?.state && typeof body.state === "object" ? body.state : body;
        if (!incoming || typeof incoming !== "object") {
          return json(request, env, { ok: false, error: "Payload state tidak valid." }, 400);
        }

        for (const key of STATE_KEYS) {
          if (!(key in incoming)) continue;
          const writeCheck = canSessionWriteCollection(session, key);
          if (!writeCheck.ok) {
            return json(request, env, { ok: false, error: writeCheck.error }, 403);
          }
          if (key === "users") {
            const existingUsers = (await readCol(env, "users")) || [];
            const valid = validateUsersMutationBySession(incoming.users, existingUsers, session);
            if (!valid.ok) {
              return json(request, env, { ok: false, error: valid.error }, 403);
            }
          }
          await writeCol(env, key, incoming[key]);
        }

        const kv = getKv(env);
        const version = kv ? (await kv.get("state_version")) || String(Date.now()) : String(Date.now());
        return json(request, env, { ok: true, version });
      }

      return json(request, env, { ok: false, error: "Endpoint tidak ditemukan." }, 404);
    } catch (err) {
      return json(request, env, { ok: false, error: err?.message || "Terjadi kesalahan server." }, 500);
    }
  },
};
