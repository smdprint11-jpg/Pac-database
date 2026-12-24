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
  "logs",
  "notifications",
  "weights",
];

const ADMIN_ONLY_KEYS = new Set([
  "settings",
  "slides",
  "supervisors",
  "alumni",
  "users",
  "logs",
  "weights",
  "notifications",
]);

const BRANCH_SCOPED_KEYS = new Set([
  "units",
  "officers",
  "members",
  "spDocs",
  "activities",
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

function buildCorsHeaders(request, env) {
  const reqUrl = new URL(request.url);
  const origin = request.headers.get("Origin") || "";
  const allowedOrigin = env?.ALLOWED_ORIGIN || reqUrl.origin;
  return {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": origin && (origin === allowedOrigin || origin === reqUrl.origin) ? origin : reqUrl.origin,
    "Access-Control-Allow-Methods": "GET, POST, PUT, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With",
    "Access-Control-Allow-Credentials": "true",
    "Vary": "Origin",
    "Cache-Control": "no-store",
  };
}

function json(request, env, data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: buildCorsHeaders(request, env),
  });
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
  // Web Crypto API cannot verify Node scrypt hashes directly; avoid comparing as plaintext.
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

function normalizeSpDoc(doc) {
  if (!doc || typeof doc !== "object") return doc;
  const uid = getRecordScopeId(doc);
  return {
    ...doc,
    unitId: uid,
    ranting_id: uid,
    unit_id: uid,
    unitName: doc.unitName || doc.unit_name || "",
    spNumber: doc.spNumber || doc.nomor_sp || "",
    validFrom: doc.validFrom || doc.issueDate || doc.tanggal_terbit || doc.legalizationDate || "",
    validUntil: doc.validUntil || doc.expiryDate || doc.berlaku_hingga || "",
    legalizationDate: doc.legalizationDate || doc.issueDate || doc.tanggal_terbit || "",
    fileUrl: doc.fileUrl || doc.file_url || "",
    fileName: doc.fileName || doc.file_name || "",
    verificationNotes: doc.verificationNotes || doc.verification_notes || "",
  };
}

function mapD1OfficerRow(row) {
  if (!row || typeof row !== "object") return row;
  const uid = String(row.unitId || row.unit_id || row.ranting_id || "").trim();
  const photo = row.photoUrl || row.photo_url || row.avatar || "";
  const bio = row.bio || row.description || "";
  const order = row.orderIndex ?? row.order_index ?? row.displayOrder ?? 1;
  return {
    ...row,
    id: String(row.id || ""),
    fullName: row.fullName || row.full_name || "",
    nia: row.nia || "",
    position: row.position || "Pengurus",
    department: row.department || "Pengurus Harian",
    organization: row.organization || "IPNU",
    phone: row.phone || "",
    email: row.email || "",
    photoUrl: photo,
    avatar: photo,
    period: row.period || "",
    status: row.status || "Aktif",
    unitId: uid || undefined,
    unitName: row.unitName || row.unit_name || undefined,
    orderIndex: Number(order) || 1,
    displayOrder: Number(order) || 1,
    bio,
    description: bio,
  };
}

function matchesUnit(record, unit) {
  if (!record || !unit) return false;
  const rId = getRecordScopeId(record);
  const uId = String(unit.id || "").trim();
  if (rId && uId && (rId.toLowerCase() === uId.toLowerCase() || slugifyId(rId) === slugifyId(uId))) {
    return true;
  }
  const rName = String(record.unitName || record.unit_name || record.organizer || "").trim().toLowerCase();
  const uName = String(unit.name || "").trim().toLowerCase();
  return !!rName && !!uName && (rName === uName || slugifyId(rName) === slugifyId(uName));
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

async function readCol(env, key) {
  // D1 is authoritative when present so server/CLI updates via `wrangler d1 execute` take effect immediately
  const d1 = getD1(env);
  if (d1) {
    try {
      const row = await d1
        .prepare("SELECT data_json FROM app_state_collections WHERE collection_key = ?")
        .bind(key)
        .first();
      if (row?.data_json) return JSON.parse(row.data_json);
    } catch {
      // ignore if table absent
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

async function writeCol(env, key, value) {
  const serialized = JSON.stringify(value);
  const kv = getKv(env);
  const kv = getKv(env);
  if (kv) {
    await kv.put(`col:${key}`, serialized);
    if (key === "users" || env?.PAC_KV) {
      await kv.put(`pac_state:${key}`, serialized);
    }
    await kv.put("state_version", String(Date.now()));
  }
  const d1 = getD1(env);
  if (d1) {
    try {
      await d1
        .prepare("INSERT OR REPLACE INTO records (id, payload) VALUES (?, ?)")
        .bind(key, serialized)
        .run();
    } catch {
      // optional backup table
    }
    try {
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
          `INSERT INTO app_state_collections (collection_key, data_json, updated_at)
           VALUES (?, ?, datetime('now'))
           ON CONFLICT(collection_key) DO UPDATE SET
             data_json = excluded.data_json,
             updated_at = datetime('now')`
        )
        .bind(key, serialized)
        .run();
    } catch {
      // KV already saved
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
          // ignore malformed row
        }
      }
    } catch {
      // ignore if sessions table unavailable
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

function mergeBranchScoped(key, existing, incoming, session) {
  const scopeId = session.scopeId;
  if (!scopeId) return { ok: false, error: "Akun tidak memiliki scopeId ranting yang valid." };
  if (!Array.isArray(incoming)) return { ok: false, error: "Payload tidak valid." };
  for (const item of incoming) {
    const itemScope = key === "units" ? String(item?.id || "").trim() : getRecordScopeId(item);
    if (itemScope && itemScope !== scopeId) {
      return { ok: false, error: `Akses ditolak (403): Dilarang mengubah data unit lain (${itemScope}).` };
    }
  }
  const prevList = Array.isArray(existing) ? existing : [];
  const otherUnits = prevList.filter((item) => {
    const itemScope = key === "units" ? String(item?.id || "").trim() : getRecordScopeId(item);
    return itemScope !== scopeId;
  });
  const ownUnits = incoming.map((item) =>
    key === "units"
      ? { ...item, id: scopeId }
      : { ...item, unitId: scopeId, ranting_id: scopeId, unitName: session.unitName || item?.unitName }
  );
  return { ok: true, merged: [...otherUnits, ...ownUnits] };
}

async function hashIncomingUsers(incoming, existing) {
  if (!Array.isArray(incoming)) return [];
  const prevList = Array.isArray(existing) ? existing : [];
  const out = [];
  for (const u of incoming) {
    if (!u || typeof u !== "object") continue;
    const uId = String(u.id || "").trim();
    const uName = normalizeLoginIdentifier(u.username);
    const uEmail = normalizeLoginIdentifier(u.email);
    const prev = prevList.find((x) => {
      if (!x || typeof x !== "object") return false;
      if (uId && String(x.id || "").trim() === uId) return true;
      if (uName && normalizeLoginIdentifier(x.username) === uName) return true;
      if (uEmail && normalizeLoginIdentifier(x.email) === uEmail) return true;
      return false;
    });
    const next = { ...u };
    if (u.username !== undefined) next.username = normalizeLoginIdentifier(u.username);
    if (u.email !== undefined) next.email = normalizeLoginIdentifier(u.email);
    const prevHash = prev ? getStoredPassword(prev) : "";
    if (u.password && typeof u.password === "string" && u.password.trim()) {
      next.passwordHash = await hashPassword(u.password);
    } else if (!next.passwordHash && prevHash) {
      if (prevHash.startsWith("pbkdf2$") || prevHash.startsWith("scrypt$") || prevHash.startsWith("sha256$")) {
        next.passwordHash = prevHash;
      } else {
        next.passwordHash = await hashPassword(prevHash);
      }
    }
    delete next.password;
    delete next.password_hash;
    out.push(next);
  }
  return out;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const pathname = url.pathname;
}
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
      try {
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
        await writeCol(env, "users", nextUsers);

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
      } catch (err) {
        return json(request, env, { ok: false, error: err?.message || "Gagal login." }, 500);
      }
    }

    // 1b. Auth: Secret-protected server-side super_admin password reset
    if (pathname === "/api/auth/admin-reset-password" && request.method === "POST") {
      const configuredToken = String(env?.ADMIN_RESET_TOKEN || "").trim();
      if (!configuredToken) {
        return json(
          request,
          env,
          { ok: false, error: "Endpoint reset password dinonaktifkan (ADMIN_RESET_TOKEN belum diatur)." },
          503
        );
      }
      const customHeader = request.headers.get("X-Admin-Reset-Token") || "";
      const providedToken = customHeader.trim() || extractBearer(request) || "";
      if (!providedToken || !timingSafeEqualStr(providedToken, configuredToken)) {
        return json(request, env, { ok: false, error: "Token otorisasi tidak valid." }, 401);
      }
      let body;
      try {
        body = await request.json();
      } catch {
        return json(request, env, { ok: false, error: "Format permintaan tidak valid." }, 400);
      }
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
      const target = users[idx];
      const updatedUser = {
        ...target,
        username: normalizeLoginIdentifier(target.username),
        passwordHash: await hashPassword(newPassword),
        isActive: true,
        passwordUpdatedAt: new Date().toISOString(),
      };
      delete updatedUser.password;
      delete updatedUser.password_hash;
      const nextUsers = [...users];
      nextUsers[idx] = updatedUser;
      await writeCol(env, "users", nextUsers);
      await revokeUserSessions(env, String(target.id));
      return json(request, env, {
        ok: true,
        username: updatedUser.username,
        role: "super_admin",
        updatedAt: updatedUser.passwordUpdatedAt,
      });
    }

    // 1c. Auth: Authenticated self-service account settings update (super_admin & admin_pac)
    if (pathname === "/api/auth/account" && request.method === "POST") {
      const session = await getSession(request, env);
      if (!session) {
        return json(request, env, { ok: false, error: "Autentikasi diperlukan (401)." }, 401);
      }
      if (!isAdmin(session)) {
        return json(
          request,
          env,
          {
            ok: false,
            error: "Akses ditolak (403): Hanya super_admin atau admin_pac yang dapat mengubah pengaturan akun.",
          },
          403
        );
      }
      let body;
      try {
        body = await request.json();
      } catch {
        return json(request, env, { ok: false, error: "Format permintaan tidak valid." }, 400);
      }
      try {
        const currentPassword = String(body?.currentPassword ?? "");
        if (!currentPassword) {
          return json(request, env, { ok: false, error: "Kata sandi saat ini wajib diisi untuk verifikasi." }, 400);
        }
        const users = await readCol(env, "users");
        if (!Array.isArray(users) || users.length === 0) {
          return json(request, env, { ok: false, error: "Data akun belum tersedia di server." }, 404);
        }
        const idx = users.findIndex((u) => String(u?.id || "").trim() === session.userId);
        if (idx === -1) {
          return json(request, env, { ok: false, error: "Akun pengguna tidak ditemukan." }, 404);
        }
        const target = users[idx];
        if (isUserAccountDisabled(target)) {
          return json(request, env, { ok: false, error: "Akun sedang dinonaktifkan." }, 403);
        }
        const storedPw = getStoredPassword(target);
        if (!(await verifyPassword(currentPassword, storedPw))) {
          return json(request, env, { ok: false, error: "Kata sandi saat ini tidak sesuai." }, 401);
        }

        const updatedUser = { ...target };
        let hasChanges = false;

        if (body?.newUsername !== undefined) {
          const cleanUsername = normalizeLoginIdentifier(body.newUsername);
          if (!/^[a-z0-9._-]{3,40}$/.test(cleanUsername)) {
            return json(
              request,
              env,
              {
                ok: false,
                error: "Username baru harus 3–40 karakter (huruf kecil, angka, titik, garis bawah, atau tanda hubung).",
              },
              400
            );
          }
          const dupUser = users.some(
            (u, i) => i !== idx && normalizeLoginIdentifier(u?.username) === cleanUsername
          );
          if (dupUser) {
            return json(request, env, { ok: false, error: "Username tersebut sudah digunakan akun lain." }, 409);
          }
          if (cleanUsername !== normalizeLoginIdentifier(target.username)) {
            hasChanges = true;
          }
          updatedUser.username = cleanUsername;
        }

        if (body?.newFullName !== undefined) {
          const cleanName = String(body.newFullName || "").trim().slice(0, 120);
          if (cleanName.length < 2) {
            return json(request, env, { ok: false, error: "Nama lengkap minimal 2 karakter." }, 400);
          }
          if (cleanName !== String(target.fullName || "").trim()) {
            updatedUser.fullName = cleanName;
            hasChanges = true;
          }
        }

        if (body?.newEmail !== undefined) {
          const cleanEmail = normalizeLoginIdentifier(body.newEmail);
          if (cleanEmail) {
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
              return json(request, env, { ok: false, error: "Format alamat email tidak valid." }, 400);
            }
            const dupEmail = users.some(
              (u, i) => i !== idx && normalizeLoginIdentifier(u?.email) === cleanEmail
            );
            if (dupEmail) {
              return json(request, env, { ok: false, error: "Email tersebut sudah digunakan akun lain." }, 409);
            }
          }
          if (cleanEmail !== normalizeLoginIdentifier(target.email)) {
            updatedUser.email = cleanEmail;
            hasChanges = true;
          }
        }

        const newPassword = typeof body?.newPassword === "string" ? body.newPassword : "";
        let passwordChanged = false;
        if (newPassword.length > 0) {
          if (newPassword.length < 6) {
            return json(request, env, { ok: false, error: "Kata sandi baru minimal 6 karakter." }, 400);
          }
          updatedUser.passwordHash = await hashPassword(newPassword);
          updatedUser.passwordUpdatedAt = new Date().toISOString();
          delete updatedUser.password;
          delete updatedUser.password_hash;
          passwordChanged = true;
          hasChanges = true;
        }

        if (!hasChanges) {
          return json(request, env, { ok: false, error: "Tidak ada perubahan data akun yang disimpan." }, 400);
        }

        const nextUsers = [...users];
        nextUsers[idx] = updatedUser;
        await writeCol(env, "users", nextUsers);

        const oldToken = extractBearer(request);
        if (passwordChanged) {
          await revokeUserSessions(env, String(target.id));
        } else if (oldToken) {
          await destroySession(oldToken, env);
        }
        const nextSession = await createSession(env, updatedUser, session.impersonatedBy);

        return withSessionCookie(
          request,
          json(request, env, {
            ok: true,
            token: nextSession.token,
            expiresAt: nextSession.expiresAt,
            user: toSafeUser(updatedUser),
          }),
          nextSession.token
        );
      } catch (err) {
        return json(request, env, { ok: false, error: err?.message || "Gagal memperbarui akun." }, 500);
      }
    }

    // 2. Auth: Logout
    if (pathname === "/api/auth/logout" && request.method === "POST") {
      const token = extractBearer(request);
      await destroySession(token, env);
      return withClearSessionCookie(request, json(request, env, { ok: true }));
    }

    // 3. Auth: Me
    if (pathname === "/api/auth/me" && request.method === "GET") {
      const session = await getSession(request, env);
      if (!session) {
        return json(request, env, { error: "Sesi tidak valid" }, 401);
      }
      const users = await readCol(env, "users");
      const matched = Array.isArray(users) ? users.find((u) => String(u?.id) === session.userId) : null;
      return json(request, env, {
        ok: true,
        user: matched ? toSafeUser(matched) : toSafeUser({ ...session, id: session.userId, isActive: true }),
        role: session.canonicalRole,
        scopeId: session.scopeId,
        impersonatedBy: session.impersonatedBy || null,
      });
    }

    // 4. Auth: Switch Role (super_admin ONLY, 403 for everyone else)
    if (pathname === "/api/auth/switch-role" && request.method === "POST") {
      const session = await getSession(request, env);
      if (!session) {
        return json(request, env, { error: "Autentikasi diperlukan (401)" }, 401);
      }
      if (!isSuperAdmin(session) && !session.impersonatedBy) {
        return json(request, env, { error: "Akses ditolak (403): Hanya super_admin yang boleh berganti peran." }, 403);
      }
      try {
        const body = await request.json();
        const targetUserId = String(body?.targetUserId || "").trim();
        const users = await readCol(env, "users");
        const target = Array.isArray(users) ? users.find((u) => String(u?.id) === targetUserId) : null;
        if (!target) return json(request, env, { error: "Akun tujuan tidak ditemukan" }, 404);
        const rootAdminId = session.impersonatedBy || session.userId;
        const nextSession = await createSession(env, target, String(target.id) === rootAdminId ? undefined : rootAdminId);
        return withSessionCookie(
          request,
          json(request, env, {
            ok: true,
            token: nextSession.token,
            expiresAt: nextSession.expiresAt,
            user: toSafeUser(target),
            role: nextSession.canonicalRole,
            scopeId: nextSession.scopeId,
            impersonatedBy: nextSession.impersonatedBy || null,
          }),
          nextSession.token
        );
      } catch (err) {
        return json(request, env, { error: err?.message || "Gagal berganti akun" }, 500);
      }
    }

    // 5. Reject unverified legacy sync endpoint
    if (pathname === "/api/auth/sync" && request.method === "POST") {
      const session = await getSession(request, env);
      if (!session) {
        return json(request, env, { error: "Autentikasi diperlukan (401)" }, 401);
      }
      return json(request, env, { success: true, user: toSafeUser({ ...session, id: session.userId }) });
    }

    // 6. Officer detail lookup by ID, NIA, or slug (with D1 fallback)
    if (pathname.startsWith("/api/officers/") && request.method === "GET") {
      const rawId = safeDecodeParam(pathname.replace("/api/officers/", ""));
      if (!rawId) return json(request, env, { error: "ID/NIA tidak valid" }, 400);
      const lowerId = rawId.toLowerCase();
      const normNia = lowerId.replace(/[^a-z0-9]/g, "");
      const slug = slugifyId(rawId);
      const session = await getSession(request, env);
      const officers = await readCol(env, "officers");
      let matched = Array.isArray(officers)
        ? officers.find((o) => {
            const oId = String(o?.id || "").trim();
            const oName = String(o?.fullName || o?.full_name || "").trim();
            return (
              oId.toLowerCase() === lowerId ||
              (slug && slugifyId(oId) === slug) ||
              (normNia && String(o?.nia || "").toLowerCase().replace(/[^a-z0-9]/g, "") === normNia) ||
              oName.toLowerCase() === lowerId ||
              (slug && oName && slugifyId(oName) === slug)
            );
          })
        : null;
      if (!matched) {
        const d1 = getD1(env);
        if (d1) {
          try {
            await ensureD1Tables(env);
            const rows = await d1.prepare("SELECT * FROM pac_officers").all();
            matched = (rows?.results || []).find((row) => {
              const mapped = mapD1OfficerRow(row);
              return (
                mapped.id.toLowerCase() === lowerId ||
                (slug && slugifyId(mapped.id) === slug) ||
                (normNia && String(mapped.nia || "").toLowerCase().replace(/[^a-z0-9]/g, "") === normNia) ||
                (mapped.fullName && mapped.fullName.toLowerCase() === lowerId) ||
                (slug && mapped.fullName && slugifyId(mapped.fullName) === slug)
              );
            });
          } catch {
            matched = null;
          }
        }
      }
      if (!matched) return json(request, env, { error: "Pengurus tidak ditemukan" }, 404);
      const normalized = mapD1OfficerRow(matched);
      const unitScope = getRecordScopeId(normalized);
      if (
        unitScope &&
        session &&
        !isAdmin(session) &&
        unitScope.toLowerCase() !== String(session.scopeId || "").toLowerCase() &&
        slugifyId(unitScope) !== slugifyId(session.scopeId)
      ) {
        return json(request, env, { error: "Akses ditolak (403)" }, 403);
      }
      return json(request, env, { officer: normalized });
    }

    // 6b. Unit detail (with synced officers, SP docs, and activities)
    if (pathname.startsWith("/api/units/") && request.method === "GET") {
      const rawId = safeDecodeParam(pathname.replace("/api/units/", ""));
      if (!rawId) return json(request, env, { error: "ID unit tidak valid" }, 400);
      const lowerId = rawId.toLowerCase();
      const slug = slugifyId(rawId);
      const session = await getSession(request, env);
      const units = await readCol(env, "units");
      const unit = Array.isArray(units)
        ? units.find((u) => {
            const uId = String(u?.id || "").trim();
            const uName = String(u?.name || "").trim();
            const uVillage = String(u?.villageOrSchool || "").trim();
            return (
              uId.toLowerCase() === lowerId ||
              (slug && slugifyId(uId) === slug) ||
              uName.toLowerCase() === lowerId ||
              (slug && slugifyId(uName) === slug) ||
              uVillage.toLowerCase() === lowerId
            );
          })
        : null;
      if (!unit) return json(request, env, { error: "Ranting/PK tidak ditemukan" }, 404);
      if (session && !isAdmin(session)) {
        if (!session.scopeId || (String(unit.id) !== session.scopeId && slugifyId(unit.id) !== slugifyId(session.scopeId))) {
          return json(request, env, { error: "Akses ditolak (403): Hanya dapat melihat detail & SP milik ranting sendiri." }, 403);
        }
      }
      const officersRaw = await readCol(env, "officers");
      const spRaw = await readCol(env, "spDocs");
      const actsRaw = await readCol(env, "activities");
      const officers = Array.isArray(officersRaw)
        ? officersRaw.filter((o) => matchesUnit(o, unit)).map(mapD1OfficerRow)
        : [];
      const spDocs = Array.isArray(spRaw) ? spRaw.filter((s) => matchesUnit(s, unit)).map(normalizeSpDoc) : [];
      const activities = Array.isArray(actsRaw)
        ? actsRaw.filter((a) => matchesUnit(a, unit) && (session ? true : !a?.publicationStatus || a.publicationStatus === "PUBLISHED"))
        : [];
      return json(request, env, { unit, officers, spDocs, activities });
    }

    // 6c. SP documents list (normalized ranting_id/unit_id/unitId + 403 cross-ranting guard)
    if (pathname === "/api/sp" && request.method === "GET") {
      const session = await getSession(request, env);
      const requestedScope = String(
        url.searchParams.get("ranting_id") || url.searchParams.get("unit_id") || url.searchParams.get("unitId") || ""
      ).trim();
      if (session && !isAdmin(session)) {
        if (!session.scopeId) return json(request, env, { error: "Akses ditolak (403)" }, 403);
        if (requestedScope && requestedScope.toLowerCase() !== session.scopeId.toLowerCase() && slugifyId(requestedScope) !== slugifyId(session.scopeId)) {
          return json(request, env, { error: "Akses ditolak (403): Tidak diizinkan mengakses SP ranting lain." }, 403);
        }
      }
      const rawDocs = await readCol(env, "spDocs");
      const docs = Array.isArray(rawDocs) ? rawDocs.map(normalizeSpDoc) : [];
      const targetScope = session && !isAdmin(session) ? session.scopeId : requestedScope;
      const results = targetScope
        ? docs.filter((d) => getRecordScopeId(d).toLowerCase() === targetScope.toLowerCase() || slugifyId(getRecordScopeId(d)) === slugifyId(targetScope))
        : docs;
      return json(request, env, { results });
    }

    // 6d. Activity / News detail lookup by ID or slug
    if (pathname.startsWith("/api/activities/") && request.method === "GET") {
      const rawId = safeDecodeParam(pathname.replace("/api/activities/", ""));
      if (!rawId) return json(request, env, { error: "ID kegiatan/berita tidak valid" }, 400);
      const lowerId = rawId.toLowerCase();
      const slug = slugifyId(rawId);
      const session = await getSession(request, env);
      const acts = await readCol(env, "activities");
      const matched = Array.isArray(acts)
        ? acts.find((a) => {
            const aId = String(a?.id || "").trim();
            const aTitle = String(a?.title || "").trim();
            return (
              aId.toLowerCase() === lowerId ||
              (slug && slugifyId(aId) === slug) ||
              aTitle.toLowerCase() === lowerId ||
              (slug && slugifyId(aTitle) === slug)
            );
          })
        : null;
      if (!matched) return json(request, env, { error: "Berita/kegiatan tidak ditemukan" }, 404);
      if (matched.publicationStatus === "DRAFT") {
        const scopeId = getRecordScopeId(matched);
        if (!session || (!isAdmin(session) && scopeId !== session.scopeId)) {
          return json(request, env, { error: "Akses ditolak (403)" }, 403);
        }
      }
      return json(request, env, { activity: matched });
    }

    // 6e. Display order & editable names/labels (GET public, POST/PUT admin ONLY -> 403 for operator_ranting)
    if (pathname === "/api/display-order") {
      const DEFAULT_ORDER = ["pengurus", "rantingPk", "kegiatan", "galeri"];
      const ALLOWED_ORDER_SET = new Set(DEFAULT_ORDER);
      const ALLOWED_NAV_KEYS = ["beranda", "profil", "pengurus", "rantingPk", "kegiatan", "galeri", "kontak"];
      const ALLOWED_TITLE_KEYS = [
        "profilTitle",
        "profilSubtitle",
        "ketuaTitle",
        "ketuaSubtitle",
        "pelindungTitle",
        "pelindungSubtitle",
        "pembinaTitle",
        "pembinaSubtitle",
        "pengurusTitle",
        "pengurusSubtitle",
        "rantingPkTitle",
        "rantingPkSubtitle",
        "kegiatanTitle",
        "kegiatanSubtitle",
        "galeriTitle",
        "galeriSubtitle",
        "kontakTitle",
        "kontakSubtitle",
      ];
      const ALLOWED_UNIT_STATUS = new Set(["AKTIF", "TIDAK_AKTIF", "PERLU_PERHATIAN"]);
      const ALLOWED_CARD_SIZES = new Set(["sm", "md", "lg"]);
      const ALLOWED_CARD_ASPECTS = new Set(["3/4", "1/1", "4/3"]);
      const ALLOWED_HERO_HEIGHTS = new Set(["compact", "normal", "tall"]);
      const ALLOWED_VISIBILITY_KEYS = [
        "hero",
        "quickStats",
        "profil",
        "ketuaEstafet",
        "pelindungPembina",
        "pengurus",
        "rantingPk",
        "kegiatan",
        "galeri",
        "kontak",
      ];
      const normalizeOrder = (order) => {
        const res = [];
        if (Array.isArray(order)) {
          for (const raw of order) {
            const k = String(raw || "").trim();
            if (ALLOWED_ORDER_SET.has(k) && !res.includes(k)) res.push(k);
          }
        }
        for (const k of DEFAULT_ORDER) {
          if (!res.includes(k)) res.push(k);
        }
        return res;
      };
      const sortByOrder = (items) =>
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
          .map((e) => e.item);
      const cleanStr = (v, max = 180) => String(v ?? "").trim().slice(0, max);
      const sanitizeLandingLayout = (input, existing = {}) => {
        const prev = existing && typeof existing === "object" ? existing : {};
        if (!input || typeof input !== "object") return prev;
        const out = { ...prev };
        if (input.heroBadgeOverride !== undefined) out.heroBadgeOverride = cleanStr(input.heroBadgeOverride, 80);
        if (input.heroTitleOverride !== undefined) out.heroTitleOverride = cleanStr(input.heroTitleOverride, 180);
        if (input.heroDescriptionOverride !== undefined) out.heroDescriptionOverride = cleanStr(input.heroDescriptionOverride, 400);
        if (input.heroOfficerSectionTitle !== undefined) out.heroOfficerSectionTitle = cleanStr(input.heroOfficerSectionTitle, 120);
        if (input.heroHeight !== undefined && ALLOWED_HERO_HEIGHTS.has(String(input.heroHeight))) out.heroHeight = String(input.heroHeight);
        if (input.heroTextAlign === "left" || input.heroTextAlign === "center") out.heroTextAlign = input.heroTextAlign;
        if (input.heroOfficerSliderPosition === "bottom" || input.heroOfficerSliderPosition === "right" || input.heroOfficerSliderPosition === "hidden") {
          out.heroOfficerSliderPosition = input.heroOfficerSliderPosition;
        }
        if (input.heroOfficerCardSize !== undefined && ALLOWED_CARD_SIZES.has(String(input.heroOfficerCardSize))) out.heroOfficerCardSize = String(input.heroOfficerCardSize);
        if (input.heroOfficerPerSlide !== undefined) {
          const n = Number(input.heroOfficerPerSlide);
          if (n === 1 || n === 2 || n === 3) out.heroOfficerPerSlide = n;
        }
        for (const msKey of ["heroAutoPlayMs", "heroOfficerAutoPlayMs", "leadershipAutoPlayMs"]) {
          if (input[msKey] !== undefined) {
            const ms = Number(input[msKey]);
            if (Number.isFinite(ms)) out[msKey] = ms <= 0 ? 0 : Math.max(2000, Math.min(15000, Math.round(ms)));
          }
        }
        if (input.aboutColumnsOrder === "history_first" || input.aboutColumnsOrder === "vision_first") out.aboutColumnsOrder = input.aboutColumnsOrder;
        if (input.leadershipColumnsOrder === "ketua_first" || input.leadershipColumnsOrder === "patron_first") out.leadershipColumnsOrder = input.leadershipColumnsOrder;
        if (input.ketuaCardSize !== undefined && ALLOWED_CARD_SIZES.has(String(input.ketuaCardSize))) out.ketuaCardSize = String(input.ketuaCardSize);
        if (input.ketuaCardAspect !== undefined && ALLOWED_CARD_ASPECTS.has(String(input.ketuaCardAspect))) out.ketuaCardAspect = String(input.ketuaCardAspect);
        if (input.ketuaPerSlide !== undefined) {
          const n = Number(input.ketuaPerSlide);
          if (n === 1 || n === 2) out.ketuaPerSlide = n;
        }
        if (input.patronCardSize !== undefined && ALLOWED_CARD_SIZES.has(String(input.patronCardSize))) out.patronCardSize = String(input.patronCardSize);
        if (input.patronCardAspect !== undefined && ALLOWED_CARD_ASPECTS.has(String(input.patronCardAspect))) out.patronCardAspect = String(input.patronCardAspect);
        if (input.patronPerSlide !== undefined) {
          const n = Number(input.patronPerSlide);
          if (n === 1 || n === 2) out.patronPerSlide = n;
        }
        if (input.rantingPerRow !== undefined) {
          const n = Number(input.rantingPerRow);
          if (n === 2 || n === 3 || n === 4) out.rantingPerRow = n;
        }
        if (input.rantingAutoPlayMs !== undefined) {
          const ms = Number(input.rantingAutoPlayMs);
          if (Number.isFinite(ms)) {
            out.rantingAutoPlayMs = ms <= 0 ? 0 : Math.max(2000, Math.min(15000, Math.round(ms)));
          }
        }
        if (input.rantingShowArrows !== undefined) {
          out.rantingShowArrows = Boolean(input.rantingShowArrows);
        }
        if (input.sectionVisibility && typeof input.sectionVisibility === "object") {
          const nextVis = { ...(prev.sectionVisibility || {}) };
          for (const vKey of ALLOWED_VISIBILITY_KEYS) {
            if (input.sectionVisibility[vKey] !== undefined) nextVis[vKey] = Boolean(input.sectionVisibility[vKey]);
          }
          out.sectionVisibility = nextVis;
        }
        return out;
      };

      if (request.method === "GET") {
        const settings = (await readCol(env, "settings")) || {};
        const officersRaw = await readCol(env, "officers");
        const unitsRaw = await readCol(env, "units");
        const pacOfficers = Array.isArray(officersRaw)
          ? sortByOrder(officersRaw.filter((o) => !getRecordScopeId(o)).map(mapD1OfficerRow))
          : [];
        const units = Array.isArray(unitsRaw) ? sortByOrder(unitsRaw) : [];
        return json(request, env, {
          ok: true,
          sectionOrder: normalizeOrder(settings.sectionOrder),
          navMenuLabels: settings.navMenuLabels || {},
          sectionTitles: settings.sectionTitles || {},
          landingLayout: settings.landingLayout || {},
          officers: pacOfficers,
          units,
          updatedAt: settings.displayConfigUpdatedAt || null,
          updatedBy: settings.displayConfigUpdatedBy || null,
        });
      }

      if (request.method === "POST" || request.method === "PUT") {
        const session = await getSession(request, env);
        if (!session) return json(request, env, { error: "Autentikasi diperlukan (401)" }, 401);
        if (!isAdmin(session)) {
          return json(
            request,
            env,
            {
              error:
                "Akses ditolak (403): Hanya super_admin atau admin_pac yang diizinkan mengubah urutan dan tata letak tampil.",
            },
            403
          );
        }
        if (
          !canSessionAccessTab(session, "display-order") ||
          isSessionReadOnly(session) ||
          session.permissions?.canEdit === false
        ) {
          return json(
            request,
            env,
            { error: "Akses ditolak (403): Akun Anda dibatasi oleh Super Admin untuk mengubah tata letak." },
            403
          );
        }
        const body = await request.json().catch(() => null);
        if (!body || typeof body !== "object") {
          return json(request, env, { error: "Payload JSON tidak valid" }, 400);
        }

        const updatedAt = new Date().toISOString();
        const updatedBy = session.fullName || session.username || "Admin";
        const currentSettings = (await readCol(env, "settings")) || {};
        const currentOfficersRaw = await readCol(env, "officers");
        const currentUnitsRaw = await readCol(env, "units");
        let nextOfficers = Array.isArray(currentOfficersRaw) ? [...currentOfficersRaw] : [];
        const currentUnits = Array.isArray(currentUnitsRaw) ? [...currentUnitsRaw] : [];

        const nextSettings = {
          ...currentSettings,
          sectionOrder:
            body.sectionOrder !== undefined
              ? normalizeOrder(body.sectionOrder)
              : normalizeOrder(currentSettings.sectionOrder),
          navMenuLabels: { ...(currentSettings.navMenuLabels || {}) },
          sectionTitles: { ...(currentSettings.sectionTitles || {}) },
          landingLayout: sanitizeLandingLayout(body.landingLayout, currentSettings.landingLayout),
          displayConfigUpdatedAt: updatedAt,
          displayConfigUpdatedBy: updatedBy,
        };

        if (body.navMenuLabels && typeof body.navMenuLabels === "object") {
          for (const key of ALLOWED_NAV_KEYS) {
            if (body.navMenuLabels[key] !== undefined) {
              const val = cleanStr(body.navMenuLabels[key], 80);
              if (val) nextSettings.navMenuLabels[key] = val;
            }
          }
        }
        if (body.sectionTitles && typeof body.sectionTitles === "object") {
          for (const key of ALLOWED_TITLE_KEYS) {
            if (body.sectionTitles[key] !== undefined) {
              const val = cleanStr(body.sectionTitles[key], 240);
              if (val) {
                nextSettings.sectionTitles[key] = val;
              } else {
                delete nextSettings.sectionTitles[key];
              }
            }
          }
        }

        const updatedD1Officers = [];
        if (Array.isArray(body.officers)) {
          const map = new Map();
          body.officers.forEach((entry, idx) => {
            const id = cleanStr(entry?.id, 120);
            if (!id) return;
            const n = Number(entry?.displayOrder ?? entry?.orderIndex);
            const order = Number.isFinite(n) && n >= 1 ? Math.round(n) : idx + 1;
            map.set(id, { ...entry, order });
          });
          nextOfficers = nextOfficers.map((o) => {
            if (getRecordScopeId(o)) return o;
            const patch = map.get(String(o?.id || "").trim());
            if (!patch) return o;
            const updatedOff = {
              ...o,
              fullName: cleanStr(patch.fullName, 140) || o.fullName,
              position: cleanStr(patch.position, 140) || o.position,
              nia: patch.nia !== undefined ? cleanStr(patch.nia, 64) : o.nia,
              displayOrder: patch.order,
              orderIndex: patch.order,
            };
            updatedD1Officers.push(updatedOff);
            return updatedOff;
          });
        }

        const sortedPac = sortByOrder(nextOfficers.filter((o) => !getRecordScopeId(o)));
        if (sortedPac.length > 0) {
          nextSettings.pacOfficersSlider = sortedPac.map((o) => ({
            id: `slide-${o.id}`,
            name: o.fullName,
            position: o.position,
            organization: o.organization === "IPPNU" ? "IPPNU" : "IPNU",
            photo: o.photoUrl || o.avatar || "/images/avatar-default.svg",
            quote: o.bio || o.description || `Pengurus Harian PAC ${o.organization} Kecamatan Dukun`,
          }));
        }

        let nextUnits = currentUnits;
        const renamedUnits = new Map();
        if (Array.isArray(body.units)) {
          const map = new Map();
          body.units.forEach((entry, idx) => {
            const id = cleanStr(entry?.id, 120);
            if (!id) return;
            const n = Number(entry?.displayOrder ?? entry?.orderIndex);
            const order = Number.isFinite(n) && n >= 1 ? Math.round(n) : idx + 1;
            map.set(id, { ...entry, order });
          });
          nextUnits = currentUnits.map((u) => {
            const uid = String(u?.id || "").trim();
            const patch = map.get(uid);
            if (!patch) return u;
            const nextName = cleanStr(patch.name, 140) || u.name;
            const nextVillage =
              patch.villageOrSchool !== undefined
                ? cleanStr(patch.villageOrSchool, 140) || u.villageOrSchool
                : u.villageOrSchool;
            const rawStatus = cleanStr(patch.activeStatus, 32).toUpperCase();
            const nextStatus = ALLOWED_UNIT_STATUS.has(rawStatus) ? rawStatus : u.activeStatus;
            if (nextName !== u.name) renamedUnits.set(uid, nextName);
            return {
              ...u,
              name: nextName,
              villageOrSchool: nextVillage,
              activeStatus: nextStatus,
              displayOrder: patch.order,
              orderIndex: patch.order,
              lastUpdated: updatedAt.split("T")[0],
            };
          });
        }

        const sortedUnits = sortByOrder(nextUnits);

        if (renamedUnits.size > 0) {
          nextOfficers = nextOfficers.map((o) => {
            const uid = getRecordScopeId(o);
            return uid && renamedUnits.has(uid) ? { ...o, unitName: renamedUnits.get(uid) } : o;
          });
          for (const relKey of ["members", "spDocs", "activities"]) {
            const relData = await readCol(env, relKey);
            if (Array.isArray(relData)) {
              let changed = false;
              const nextRel = relData.map((item) => {
                const uid = getRecordScopeId(item);
                if (uid && renamedUnits.has(uid)) {
                  changed = true;
                  const newUnitName = renamedUnits.get(uid);
                  return relKey === "activities"
                    ? { ...item, unitName: newUnitName, organizer: newUnitName }
                    : { ...item, unitName: newUnitName };
                }
                return item;
              });
              if (changed) await writeCol(env, relKey, nextRel);
            }
          }
        }

        await writeCol(env, "settings", nextSettings);
        await writeCol(env, "officers", nextOfficers);
        await writeCol(env, "units", sortedUnits);

        const d1 = getD1(env);
        if (d1 && updatedD1Officers.length > 0) {
          try {
            await ensureD1Tables(env);
            for (const off of updatedD1Officers) {
              await d1
                .prepare(
                  `UPDATE pac_officers
                   SET full_name = ?, position = ?, nia = ?, order_index = ?, updated_at = datetime('now')
                   WHERE id = ?`
                )
                .bind(
                  String(off.fullName || ""),
                  String(off.position || ""),
                  String(off.nia || ""),
                  Number(off.orderIndex || 1),
                  String(off.id)
                )
                .run();
            }
          } catch {
            // KV + D1 collection state already updated
          }
        }

        return json(request, env, {
          ok: true,
          settings: nextSettings,
          officers: nextOfficers,
          units: sortedUnits,
          updatedAt,
          updatedBy,
        });
      }

      return json(request, env, { error: "Method tidak didukung" }, 405);
    }

    // 7. Reset state (super_admin ONLY)
    if (pathname === "/api/state/reset" && request.method === "POST") {
      const session = await getSession(request, env);
      if (!session) return json(request, env, { error: "Autentikasi diperlukan (401)" }, 401);
      if (!isSuperAdmin(session)) {
        return json(request, env, { error: "Akses ditolak (403): Hanya super_admin yang dapat mereset database." }, 403);
      }
      const kv = getKv(env);
      if (kv) {
        for (const key of STATE_KEYS) {
          await kv.delete(`col:${key}`);
          await kv.delete(`pac_state:${key}`);
        }
      }
      return json(request, env, { ok: true, resetAt: new Date().toISOString() });
    }

    // 8. Main State Endpoint (/api/state & /api/protected/state)
    if (pathname === "/api/state" || pathname === "/api/protected/state") {
      const session = await getSession(request, env);
      if (pathname === "/api/protected/state" && !session) {
        return json(request, env, { error: "Autentikasi diperlukan (401)" }, 401);
      }

      if (request.method === "GET") {
        try {
          const collections = {};
          for (const colName of STATE_KEYS) {
            const val = await readCol(env, colName);
            if (val !== null && val !== undefined) {
              const filtered = filterCollection(colName, val, session);
              if (filtered !== undefined) {
                collections[colName] = filtered;
              }
            }
          }
          return json(request, env, {
            collections,
            role: session ? session.canonicalRole : "public",
            scopeId: session ? session.scopeId : null,
          });
        } catch (err) {
          return json(request, env, { error: err?.message || "Gagal memuat data" }, 500);
        }
      }

      if (request.method === "POST") {
        try {
          const body = await request.json();
          const existingUsers = await readCol(env, "users");
          const isInitialBootstrap = !existingUsers && body?.collections && typeof body.collections === "object" && !session;
          if (!session && !isInitialBootstrap) {
            return json(request, env, { error: "Autentikasi diperlukan (401)" }, 401);
          }

          const saveOne = async (key, val) => {
            if (key === "currentUser") return { ok: true };
            if (isInitialBootstrap) {
              const finalVal = key === "users" ? await hashIncomingUsers(val, []) : val;
              await writeCol(env, key, finalVal);
              return { ok: true };
            }
            if (ADMIN_ONLY_KEYS.has(key) && !isAdmin(session)) {
              return { ok: false, status: 403, error: `Akses ditolak (403): Hanya admin yang dapat mengubah ${key}.` };
            }
            const writeCheck = canSessionWriteCollection(session, key);
            if (!writeCheck.ok) {
              return { ok: false, status: 403, error: writeCheck.error || "Akses ditolak (403)" };
            }
            if (key === "users") {
              const userCheck = validateUsersMutationBySession(val, existingUsers, session);
              if (!userCheck.ok) {
                return { ok: false, status: 403, error: userCheck.error || "Akses ditolak (403)" };
              }
              await writeCol(env, "users", await hashIncomingUsers(val, existingUsers));
              return { ok: true };
            }
            if (!isAdmin(session) && BRANCH_SCOPED_KEYS.has(key)) {
              const existingCol = await readCol(env, key);
              const merged = mergeBranchScoped(key, existingCol, val, session);
              if (!merged.ok) return { ok: false, status: 403, error: merged.error };
              await writeCol(env, key, merged.merged);
              return { ok: true };
            }
            if (!isAdmin(session)) {
              return { ok: false, status: 403, error: "Akses ditolak (403)" };
            }
            await writeCol(env, key, val);
            return { ok: true };
          };

          if (body?.collections && typeof body.collections === "object") {
            for (const [k, v] of Object.entries(body.collections)) {
              const r = await saveOne(k, v);
              if (!r.ok) return json(request, env, { error: r.error }, r.status || 403);
            }
            return json(request, env, { success: true, ok: true });
          }

          if (body?.collectionKey && body.data !== undefined) {
            const r = await saveOne(body.collectionKey, body.data);
            if (!r.ok) return json(request, env, { error: r.error }, r.status || 403);
            return json(request, env, { success: true, ok: true, collectionKey: body.collectionKey });
          }

          return json(request, env, { error: "Format payload tidak sesuai" }, 400);
        } catch (err) {
          return json(request, env, { error: err?.message || "Gagal menyimpan data" }, 500);
        }
      }
    }

    // 9. Block unknown API endpoints from falling through to HTML
    if (pathname.startsWith("/api/")) {
      return json(request, env, { error: "Endpoint API tidak ditemukan" }, 404);
    }

    // 10. Serve static assets & safe SPA fallback
    if (!env?.ASSETS || typeof env.ASSETS.fetch !== "function") {
      return json(request, env, { error: "Binding ASSETS belum terkonfigurasi" }, 500);
    }
    const assetRes = await env.ASSETS.fetch(request);
    if (assetRes.status === 404 && request.method === "GET" && !pathname.includes(".")) {
      return env.ASSETS.fetch(new Request(new URL("/index.html", url.origin), request));
    }
    return assetRes;
    } catch (err) {
      if (pathname.startsWith("/api/")) {
        return json(request, env, { error: err?.message || "Internal server error" }, 500);
      }
      return new Response("Internal Server Error", { status: 500 });
    }
  },
};
