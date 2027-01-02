import { visibleNotifications, mergeNotificationUpdates, dismissNotifications, canReceiveNotification } from "./src/utils/notificationPolicy.js";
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
]);

const META_STATE_KEY = "__meta_state_version";
const TOMBSTONE_KEY = "__meta_deleted_ids";
const MAX_TOMBSTONES = 500;
const MAX_COLLECTION_BYTES = 2 * 1024 * 1024; // 2 MB per koleksi (batas aman D1)

const PRESERVED_BRANDING_KEYS = [
  "logo",
  "logoUrl",
  "navLogoUrl",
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
];

const BRANDING_URL_KEYS = new Set([
  "logoUrl",
  "navLogoUrl",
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

function normalizeCanonicalRole(role) {
  const clean = String(role || "").trim().toLowerCase();
  if (clean === "super_admin") return "super_admin";
  if (clean === "admin_pac") return "admin_pac";
  return "operator_ranting";
}

function getSessionCanonicalRole(session) {
  if (!session || typeof session !== "object") return "operator_ranting";
  return normalizeCanonicalRole(session.canonicalRole || session.role);
}

function isSuperAdmin(session) {
  return !!session && getSessionCanonicalRole(session) === "super_admin";
}

function isAdmin(session) {
  if (!session) return false;
  const role = getSessionCanonicalRole(session);
  return role === "super_admin" || role === "admin_pac";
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

const VALID_USER_ROLES = new Set([
  "super_admin",
  "admin_pac",
  "operator_ranting",
  "user_ranting",
  "user_pk",
]);

function normalizeAccountUsername(value) {
  return String(value ?? "").trim().replace(/^@+/, "").toLowerCase();
}

function isValidPbkdf2Hash(stored) {
  const s = String(stored || "").trim();
  if (!s.startsWith("pbkdf2$")) return false;
  const parts = s.split("$");
  return parts.length === 3 || parts.length === 4;
}

function deduplicateUsersCollection(rawUsers) {
  const list = Array.isArray(rawUsers) ? rawUsers : [];
  if (list.length === 0) return { users: [], removedIds: [], changed: false };

  const metaKeys = [
    "fullName",
    "email",
    "phone",
    "avatar",
    "scopeId",
    "targetUnitId",
    "targetUnitName",
    "targetUnitType",
    "unitPenugasan",
    "createdAt",
    "lastLogin",
    "allowedTabs",
    "restrictedTabs",
    "permissions",
    "accessNotes",
  ];

  const pickScore = (u) => {
    let score = 0;
    if (String(u?.id || "").trim() === "user-superadmin") score += 1000;
    if (normalizeCanonicalRole(u?.role) === "super_admin") score += 200;
    if (u?.isActive !== false) score += 100;
    if (isValidPbkdf2Hash(u?.passwordHash)) score += 50;
    return score;
  };

  const groups = new Map();
  const orderedKeys = [];
  for (let i = 0; i < list.length; i++) {
    const raw = list[i];
    if (!raw || typeof raw !== "object") continue;
    const normUname = normalizeAccountUsername(raw.username);
    const idKey = String(raw.id || "").trim();
    const key = normUname ? `u:${normUname}` : idKey ? `id:${idKey}` : `idx:${i}`;
    if (!groups.has(key)) {
      groups.set(key, []);
      orderedKeys.push(key);
    }
    groups.get(key).push({ raw, index: i });
  }

  const out = [];
  const seenIds = new Set();
  const removedIds = [];
  let changed = false;

  for (const key of orderedKeys) {
    const entries = groups.get(key);
    if (entries.length > 1) changed = true;
    const sorted = [...entries].sort((a, b) => {
      const diff = pickScore(b.raw) - pickScore(a.raw);
      if (diff !== 0) return diff;
      const tA = Date.parse(a.raw?.updatedAt || a.raw?.passwordUpdatedAt || "") || 0;
      const tB = Date.parse(b.raw?.updatedAt || b.raw?.passwordUpdatedAt || "") || 0;
      return tB - tA;
    });

    const primary = { ...sorted[0].raw };
    const normUname = normalizeAccountUsername(primary.username);
    if (normUname && primary.username !== normUname) {
      primary.username = normUname;
      changed = true;
    }

    for (let j = 1; j < sorted.length; j++) {
      const dup = sorted[j].raw;
      const dupId = String(dup?.id || "").trim();
      if (dupId && dupId !== String(primary.id || "").trim()) {
        removedIds.push(dupId);
      }
      for (const mk of metaKeys) {
        const curEmpty =
          primary[mk] === undefined ||
          primary[mk] === null ||
          (typeof primary[mk] === "string" && primary[mk].trim() === "");
        const dupHas =
          dup[mk] !== undefined &&
          dup[mk] !== null &&
          (typeof dup[mk] !== "string" || dup[mk].trim() !== "");
        if (curEmpty && dupHas) primary[mk] = dup[mk];
      }
      if (!isValidPbkdf2Hash(primary.passwordHash) && isValidPbkdf2Hash(dup.passwordHash)) {
        primary.passwordHash = dup.passwordHash;
      }
      if (normalizeCanonicalRole(dup.role) === "super_admin") {
        primary.role = "super_admin";
      }
    }

    if (isValidPbkdf2Hash(primary.passwordHash)) {
      if ("password" in primary) {
        delete primary.password;
        changed = true;
      }
      if ("password_hash" in primary) {
        delete primary.password_hash;
        changed = true;
      }
    }

    const finalId = String(primary.id || "").trim();
    if (finalId && seenIds.has(finalId)) {
      removedIds.push(finalId);
      changed = true;
      continue;
    }
    if (finalId) seenIds.add(finalId);
    out.push(primary);
  }

  if (out.length !== list.length) changed = true;
  return { users: out, removedIds: Array.from(new Set(removedIds)), changed };
}

function parseExpectedVersionFromRequest(request, body) {
  const fromBody =
    body?.expectedVersion ?? body?.baseVersion ?? body?.version ?? null;
  const fromHeader = request.headers.get("If-Match") || "";
  const raw = fromBody !== null && fromBody !== undefined && String(fromBody).trim() !== ""
    ? String(fromBody).trim()
    : String(fromHeader).trim();
  if (!raw || raw === "*") return "";
  const cleaned = raw.replace(/^W\//i, "").replace(/^"+|"+$/g, "");
  const m = cleaned.match(/^(?:ver|state)-(\d+)(?:-.*)?$/i);
  if (m) return m[1];
  return /^\d+$/.test(cleaned) ? cleaned : "";
}

function mergeUsersForGenericSync(existingUsers, incomingUsers) {
  const prevList = Array.isArray(existingUsers) ? existingUsers : [];
  const nextList = Array.isArray(incomingUsers) ? incomingUsers : [];
  const prevById = new Map();
  const prevByUname = new Map();
  for (const prev of prevList) {
    if (!prev || typeof prev !== "object") continue;
    const pid = String(prev.id || "").trim();
    const pu = normalizeAccountUsername(prev.username);
    if (pid) prevById.set(pid, prev);
    if (pu) prevByUname.set(pu, prev);
  }

  const mergedById = new Map();
  const skippedStaleIds = [];
  for (const prev of prevList) {
    if (!prev || typeof prev !== "object") continue;
    const pid = String(prev.id || "").trim();
    if (pid) mergedById.set(pid, { ...prev });
  }

  for (const inc of nextList) {
    if (!inc || typeof inc !== "object") continue;
    const incId = String(inc.id || "").trim();
    const incUname = normalizeAccountUsername(inc.username);
    const existing = (incId && prevById.get(incId)) || (incUname && prevByUname.get(incUname)) || null;

    if (existing) {
      const existingId = String(existing.id || "").trim();
      const prevTs = Date.parse(existing.updatedAt || existing.passwordUpdatedAt || "") || 0;
      const incTs = Date.parse(inc.updatedAt || "") || 0;
      if (prevTs > 0 && (!incTs || incTs < prevTs)) {
        skippedStaleIds.push(existingId);
        continue;
      }
      // Jangan pernah menimpa field sensitif (passwordHash, role, isActive) lewat sync umum
      const safePatch = { ...inc };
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
      // Akun baru: hapus field passwordHash mentah dari client agar tidak injeksi hash
      const safeNew = { ...inc };
      delete safeNew.passwordHash;
      delete safeNew.password_hash;
      if (incUname) safeNew.username = incUname;
      mergedById.set(incId, safeNew);
    }
  }

  const deduped = deduplicateUsersCollection(Array.from(mergedById.values()));
  return { users: deduped.users, removedDuplicateIds: deduped.removedIds, skippedStaleIds };
}

function isBranchUserRole(role) {
  const clean = String(role || "").trim().toLowerCase();
  return clean === "operator_ranting" || clean === "user_ranting" || clean === "user_pk";
}

function resolveUnitAssignment(units, input, role, existingUser) {
  const list = Array.isArray(units) ? units : [];
  const hasUnitField =
    Object.prototype.hasOwnProperty.call(input, "unitPenugasan") ||
    Object.prototype.hasOwnProperty.call(input, "targetUnitId") ||
    Object.prototype.hasOwnProperty.call(input, "scopeId") ||
    Object.prototype.hasOwnProperty.call(input, "targetUnitName");

  const rawUnitObj =
    input.unitPenugasan && typeof input.unitPenugasan === "object" ? input.unitPenugasan : null;
  const rawCandidate = hasUnitField
    ? String(
        rawUnitObj?.id ??
          input.targetUnitId ??
          input.scopeId ??
          (typeof input.unitPenugasan === "string" ? input.unitPenugasan : "") ??
          ""
      ).trim()
    : String(existingUser?.targetUnitId || existingUser?.scopeId || "").trim();

  const rawNameCandidate = hasUnitField
    ? String(rawUnitObj?.name ?? input.targetUnitName ?? "").trim()
    : String(existingUser?.targetUnitName || existingUser?.unitPenugasan || "").trim();

  const isGlobalCleared =
    hasUnitField &&
    (rawCandidate === "" || rawCandidate.toUpperCase() === "GLOBAL") &&
    !rawNameCandidate;

  if (isGlobalCleared) {
    return {
      cleared: true,
      targetUnitId: undefined,
      targetUnitName: undefined,
      targetUnitType: undefined,
      unitPenugasan: undefined,
      scopeId: undefined,
    };
  }

  let matchedUnit = null;
  if (rawCandidate) {
    matchedUnit = list.find(
      (u) =>
        String(u?.id || "").trim() === rawCandidate ||
        String(u?.name || "").trim().toLowerCase() === rawCandidate.toLowerCase()
    );
  }
  if (!matchedUnit && rawNameCandidate) {
    matchedUnit = list.find(
      (u) => String(u?.name || "").trim().toLowerCase() === rawNameCandidate.toLowerCase()
    );
  }

  const finalUnitId = matchedUnit ? String(matchedUnit.id) : rawCandidate || undefined;
  const finalUnitName =
    matchedUnit?.name ||
    rawNameCandidate ||
    (typeof input.unitPenugasan === "string" && !matchedUnit ? input.unitPenugasan.trim() : "") ||
    existingUser?.targetUnitName ||
    undefined;
  const finalUnitType = matchedUnit?.type || input.targetUnitType || rawUnitObj?.type || existingUser?.targetUnitType || undefined;

  return {
    cleared: false,
    targetUnitId: finalUnitId,
    targetUnitName: finalUnitName || undefined,
    targetUnitType: finalUnitType,
    unitPenugasan: finalUnitName || finalUnitId || undefined,
    scopeId: isBranchUserRole(role) ? finalUnitId : undefined,
  };
}

function validateSuperAdminSafety(users, target, nextRole, nextIsActive, session) {
  const prevRole = normalizeCanonicalRole(target?.role);
  if (prevRole !== "super_admin") return { ok: true };

  const targetId = String(target?.id || "").trim();
  const targetUser = normalizeAccountUsername(target?.username);
  const sessionId = String(session?.userId || "").trim();
  const sessionUser = normalizeAccountUsername(session?.username);
  const isSelf =
    (Boolean(targetId) && Boolean(sessionId) && targetId === sessionId) ||
    (Boolean(targetUser) && Boolean(sessionUser) && targetUser === sessionUser);

  const nextCanon = normalizeCanonicalRole(nextRole);
  const isDemoting = nextCanon !== "super_admin";
  const wasActive = target?.isActive !== false;
  const isDeactivating = wasActive && nextIsActive === false;

  if (isDemoting && isSelf) {
    return {
      ok: false,
      status: 400,
      code: "CANNOT_DEMOTE_SELF",
      error: "Role akun Super Admin yang sedang aktif Anda gunakan tidak dapat diturunkan.",
    };
  }
  if (isDeactivating && isSelf) {
    return {
      ok: false,
      status: 400,
      code: "CANNOT_DEACTIVATE_SELF",
      error: "Akun yang sedang aktif Anda gunakan tidak dapat dinonaktifkan.",
    };
  }

  const allSuper = users.filter((u) => normalizeCanonicalRole(u?.role) === "super_admin");
  const activeSuper = allSuper.filter((u) => u?.isActive !== false);

  if (isDemoting && (activeSuper.length <= 1 || allSuper.length <= 1) && wasActive) {
    return {
      ok: false,
      status: 409,
      code: "LAST_SUPER_ADMIN",
      error: "Tidak dapat menurunkan role akun Super Admin terakhir. Minimal harus ada satu akun Super Admin aktif.",
    };
  }
  if (isDemoting && allSuper.length <= 1) {
    return {
      ok: false,
      status: 409,
      code: "LAST_SUPER_ADMIN",
      error: "Tidak dapat menurunkan role akun Super Admin terakhir. Minimal harus ada satu akun Super Admin.",
    };
  }
  if (isDeactivating && activeSuper.length <= 1) {
    return {
      ok: false,
      status: 409,
      code: "LAST_SUPER_ADMIN",
      error: "Tidak dapat menonaktifkan akun Super Admin terakhir. Minimal harus ada satu akun Super Admin aktif.",
    };
  }
  return { ok: true };
}

function validateUsersMutationBySession(incomingUsers, existingUsers, session) {
  if (!Array.isArray(incomingUsers)) {
    return { ok: false, status: 400, error: "Format data pengguna tidak valid." };
  }

  const prevList = Array.isArray(existingUsers) ? existingUsers : [];
  const prevById = new Map();
  for (const prev of prevList) {
    if (prev && prev.id) prevById.set(String(prev.id), prev);
  }

  // Integritas global (berlaku untuk semua role termasuk super_admin)
  const seenUsernames = new Map();
  for (const u of incomingUsers) {
    if (!u || typeof u !== "object") continue;
    const normU = normalizeAccountUsername(u.username);
    const uid = String(u.id || "").trim();
    if (normU) {
      const existingOwner = seenUsernames.get(normU);
      if (existingOwner && existingOwner !== uid) {
        return {
          ok: false,
          status: 409,
          code: "DUPLICATE_USERNAME",
          error: `Username "${normU}" duplikat. Gunakan username yang berbeda untuk setiap akun.`,
        };
      }
      seenUsernames.set(normU, uid);
    }
  }

  const incomingActiveSupers = incomingUsers.filter(
    (u) => u && normalizeCanonicalRole(u.role) === "super_admin" && u.isActive !== false
  );
  const prevActiveSupers = prevList.filter(
    (u) => u && normalizeCanonicalRole(u.role) === "super_admin" && u.isActive !== false
  );
  if (prevActiveSupers.length > 0 && incomingActiveSupers.length === 0) {
    return {
      ok: false,
      status: 409,
      code: "LAST_SUPER_ADMIN",
      error: "Tidak dapat menurunkan role atau menonaktifkan akun Super Admin terakhir. Minimal harus ada satu akun Super Admin aktif.",
    };
  }

  for (const u of incomingUsers) {
    if (!u || typeof u !== "object") continue;
    const uid = String(u.id || "").trim();
    const prev = uid ? prevById.get(uid) : null;
    if (prev && normalizeCanonicalRole(prev.role) === "super_admin") {
      const safety = validateSuperAdminSafety(
        prevList,
        prev,
        u.role ?? prev.role,
        u.isActive !== undefined ? Boolean(u.isActive) : prev.isActive !== false,
        session
      );
      if (!safety.ok) return safety;
    }
  }

  if (isSuperAdmin(session)) return { ok: true };
  if (!isAdmin(session) || !canSessionAccessTab(session, "user-management")) {
    return { ok: false, status: 403, error: "Akses ditolak (403): Anda tidak memiliki izin mengelola akun pengguna." };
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
      return { ok: false, status: 403, error: "Akses ditolak (403): Hanya Super Admin yang dapat menetapkan peran Super Admin." };
    }
    if (prev && prevRole === "super_admin") {
      const sameUser =
        normalizeAccountUsername(prev.username) === normalizeAccountUsername(u.username) &&
        String(prev.fullName || "") === String(u.fullName || "") &&
        nextRole === "super_admin" &&
        Boolean(prev.isActive) === Boolean(u.isActive) &&
        !(typeof u.password === "string" && u.password.trim());
      if (!sameUser) {
        return { ok: false, status: 403, error: "Akses ditolak (403): Hanya Super Admin yang dapat mengubah akun Super Admin." };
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
      return { ok: false, status: 403, error: "Akses ditolak (403): Hanya Super Admin yang dapat mengatur pembatasan akses per akun." };
    }
  }
  for (const prev of prevList) {
    if (normalizeCanonicalRole(prev?.role) === "super_admin" && !incomingById.has(String(prev.id))) {
      return { ok: false, status: 403, error: "Akses ditolak (403): Akun Super Admin tidak dapat dihapus oleh Admin PAC." };
    }
  }
  return { ok: true };
}

function getAllowedOrigins(request, env) {
  const reqUrl = new URL(request.url);
  const set = new Set([reqUrl.origin]);
  const addHostVariants = (hostname) => {
    const cleanHost = String(hostname || "").trim().toLowerCase();
    if (!cleanHost || cleanHost.includes(" ")) return;
    set.add(`https://${cleanHost}`);
    if (cleanHost.startsWith("www.")) {
      set.add(`https://${cleanHost.slice(4)}`);
    } else if (cleanHost.includes(".") && cleanHost !== "localhost") {
      set.add(`https://www.${cleanHost}`);
    }
  };
  addHostVariants(reqUrl.hostname);
  const fwdHost = String(request.headers.get("X-Forwarded-Host") || "").split(",")[0].trim();
  if (fwdHost) {
    try {
      const parsedFwd = new URL(`https://${fwdHost}`);
      set.add(parsedFwd.origin);
      addHostVariants(parsedFwd.hostname);
    } catch {
      // ignore invalid forwarded host
    }
  }
  const raw = String(env?.ALLOWED_ORIGIN || "").trim();
  if (raw) {
    for (const part of raw.split(",")) {
      const clean = part.trim().replace(/\/+$/, "");
      if (!clean || clean === "*") continue;
      set.add(clean);
      try {
        const parsed = new URL(clean);
        if (parsed.protocol === "https:") {
          addHostVariants(parsed.hostname);
        }
      } catch {
        // ignore invalid origin entry
      }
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
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Requested-With, X-Session-User, X-Admin-Reset-Token, If-None-Match, If-Match",
    "Access-Control-Expose-Headers": "ETag, X-State-Version, X-State-Updated-At, X-Cache",
    "Access-Control-Allow-Credentials": "true",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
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
  const cleanUsername = normalizeAccountUsername(identifier);
  if (!clean || !u || typeof u !== "object") return false;
  return (
    (Boolean(cleanUsername) && normalizeAccountUsername(u.username) === cleanUsername) ||
    normalizeLoginIdentifier(u.email) === clean ||
    normalizeLoginIdentifier(u.id) === clean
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

async function timingSafeCompareSecret(a, b) {
  const strA = String(a ?? "");
  const strB = String(b ?? "");
  if (!strA || !strB) return false;
  const enc = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest("SHA-256", enc.encode(strA)),
    crypto.subtle.digest("SHA-256", enc.encode(strB)),
  ]);
  const bytesA = new Uint8Array(hashA);
  const bytesB = new Uint8Array(hashB);
  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0 && strA.length === strB.length;
}

function isAdminResetDisabled(env) {
  const val = String(env?.DISABLE_ADMIN_RESET || "").trim().toLowerCase();
  return val === "true" || val === "1" || val === "yes";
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

function isDevAuthDebugEnabled(env) {
  return String(env?.DEV_AUTH_DEBUG || "").trim() === "1";
}

function detectPasswordHashFormat(stored) {
  const s = String(stored || "").trim();
  if (!s) return "missing";
  if (s.startsWith("pbkdf2$")) {
    const parts = s.split("$");
    return parts.length === 3 ? "pbkdf2_3" : parts.length === 4 ? "pbkdf2_4" : "pbkdf2_invalid";
  }
  if (s.startsWith("sha256$")) return "sha256";
  if (s.startsWith("scrypt$")) return "scrypt_unsupported_in_worker";
  return "plaintext_or_legacy";
}

async function maybeBootstrapAdminFromEnv(env) {
  const bootUser = normalizeAccountUsername(env?.BOOTSTRAP_ADMIN_USER);
  const bootPass = String(env?.BOOTSTRAP_ADMIN_PASS || "");
  if (!bootUser || bootPass.length < 6) return null;
  const nowIso = new Date().toISOString();
  const adminUser = {
    id: "user-superadmin",
    username: bootUser,
    fullName: "Super Admin PAC",
    role: "super_admin",
    isActive: true,
    passwordHash: await hashPassword(bootPass),
    passwordUpdatedAt: nowIso,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  await writeCol(env, "users", [adminUser]);
  return [adminUser];
}

async function verifyPassword(password, stored) {
  if (!password || !stored) return false;
  const s = String(stored).trim();
  if (s.startsWith("pbkdf2$")) {
    const parts = s.split("$");
    if (parts.length === 3) {
      const saltHex = String(parts[1] || "").trim().toLowerCase();
      const expectedHex = String(parts[2] || "").trim().toLowerCase();
      if (!saltHex || !expectedHex) return false;
      const computed = await hashPassword(password, saltHex, 100000);
      return timingSafeEqualStr(computed, `pbkdf2$${saltHex}$${expectedHex}`);
    }
    if (parts.length === 4) {
      const iter = Number(parts[1]);
      if (!Number.isInteger(iter) || iter < 1 || iter > 500000) return false;
      const saltHex = String(parts[2] || "").trim().toLowerCase();
      const expectedHex = String(parts[3] || "").trim().toLowerCase();
      if (!saltHex || !expectedHex) return false;
      const computed = await hashPassword(password, saltHex, iter);
      return timingSafeEqualStr(computed, `pbkdf2$${saltHex}$${expectedHex}`);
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

function parseAllCookieValues(cookieHeader, name) {
  const values = [];
  if (!cookieHeader) return values;
  const seen = new Set();
  const parts = String(cookieHeader).split(";");
  for (const part of parts) {
    const eqIdx = part.indexOf("=");
    if (eqIdx === -1) continue;
    if (part.slice(0, eqIdx).trim() === name) {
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

function parseCookieValue(cookieHeader, name) {
  const all = parseAllCookieValues(cookieHeader, name);
  return all.length > 0 ? all[0] : null;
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

function resolveCookieSameSiteAttrs(request, env) {
  const configured = String(env?.SESSION_COOKIE_SAMESITE || "").trim().toLowerCase();
  if (configured === "none") return "SameSite=None; Partitioned";
  if (configured === "lax") return "SameSite=Lax";
  if (configured === "strict") return "SameSite=Strict";
  const secFetchSite = String(request.headers.get("Sec-Fetch-Site") || "").trim().toLowerCase();
  if (secFetchSite === "cross-site") return "SameSite=None; Partitioned";
  const origin = String(request.headers.get("Origin") || "").trim();
  if (origin) {
    try {
      const originHost = new URL(origin).hostname.toLowerCase().replace(/^www\./, "");
      const reqHost = String(request.headers.get("X-Forwarded-Host") || new URL(request.url).hostname)
        .split(",")[0]
        .trim()
        .toLowerCase()
        .split(":")[0]
        .replace(/^www\./, "");
      if (originHost && reqHost && originHost !== reqHost) {
        return "SameSite=None; Partitioned";
      }
    } catch {
      // default to Lax on malformed origin
    }
  }
  return "SameSite=Lax";
}

function withSessionCookie(request, response, token, env) {
  const headers = new Headers(response.headers);
  if (isHttpsRequest(request)) {
    const activeAttrs = resolveCookieSameSiteAttrs(request, env);
    const activeLower = activeAttrs.toLowerCase();
    // Hapus varian cookie lama pada jar terpisah (Partitioned vs unpartitioned) agar tidak terjadi duplikat
    if (activeLower.includes("samesite=none")) {
      headers.append(
        "Set-Cookie",
        `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`
      );
    } else {
      headers.append(
        "Set-Cookie",
        `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
      );
    }
    headers.append(
      "Set-Cookie",
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${SESSION_TTL_SECONDS}; HttpOnly; Secure; ${activeAttrs}`
    );
  } else {
    headers.append(
      "Set-Cookie",
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${SESSION_TTL_SECONDS}; HttpOnly; SameSite=Lax`
    );
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function withClearSessionCookie(request, response, env, options = {}) {
  const headers = new Headers(response.headers);
  if (isHttpsRequest(request)) {
    const activeAttrs = resolveCookieSameSiteAttrs(request, env);
    const variants = new Set([
      "SameSite=None; Partitioned",
      "SameSite=Lax",
      activeAttrs,
    ]);
    for (const attrs of variants) {
      headers.append(
        "Set-Cookie",
        `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; ${attrs}`
      );
    }
  } else {
    headers.append(
      "Set-Cookie",
      `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`
    );
  }
  if (options?.includeClearSiteData) {
    headers.set("Clear-Site-Data", "\"cookies\"");
  }
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function extractBearerCandidates(request) {
  const candidates = [];
  const seen = new Set();
  const h = request.headers.get("Authorization") || "";
  if (h.startsWith("Bearer ")) {
    const token = h.slice(7).trim();
    if (token && !seen.has(token)) {
      seen.add(token);
      candidates.push(token);
    }
    return candidates; // an explicit bearer must never fall back to another account cookie
  }
  const cookieTokens = parseAllCookieValues(request.headers.get("Cookie"), SESSION_COOKIE_NAME);
  for (const cookieToken of cookieTokens) {
    if (/^[a-f0-9]{32,128}$/i.test(cookieToken) && !seen.has(cookieToken)) {
      seen.add(cookieToken);
      candidates.push(cookieToken);
    }
  }
  return candidates;
}

function extractBearer(request) {
  const candidates = extractBearerCandidates(request);
  return candidates.length > 0 ? candidates[0] : null;
}

// Token reset HANYA diterima dari header X-Admin-Reset-Token (tidak dari query URL atau Bearer).
function extractAdminResetToken(request) {
  return String(request.headers.get("X-Admin-Reset-Token") || "").trim();
}

function renderAdminResetPage() {
  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Recovery Password Admin - Pelajar NU Dukun</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
      font-family: system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
      background: linear-gradient(135deg, #ecf7f1 0%, #f8fbf9 55%, #e3f2ea 100%);
      color: #12211a;
    }
    .card {
      width: 100%;
      max-width: 420px;
      background: rgba(255, 255, 255, 0.92);
      border: 1px solid #d1e5da;
      border-radius: 20px;
      padding: 28px 24px;
      box-shadow: 0 18px 42px -18px rgba(12, 72, 44, 0.25);
    }
    h1 { margin: 0 0 6px; font-size: 20px; color: #0b4a2e; }
    p.sub { margin: 0 0 20px; font-size: 13px; color: #465950; line-height: 1.5; }
    label { display: block; font-size: 12px; font-weight: 600; margin: 12px 0 6px; color: #20372d; }
    input {
      width: 100%;
      padding: 10px 12px;
      border-radius: 12px;
      border: 1px solid #bfd6ca;
      font-size: 14px;
      outline: none;
    }
    input:focus { border-color: #0f6b43; box-shadow: 0 0 0 3px rgba(15, 107, 67, 0.14); }
    button {
      width: 100%;
      margin-top: 18px;
      padding: 12px 16px;
      border: 0;
      border-radius: 12px;
      background: #0f6b43;
      color: #fff;
      font-size: 14px;
      font-weight: 700;
      cursor: pointer;
    }
    button:disabled { opacity: 0.65; cursor: not-allowed; }
    .msg {
      margin-top: 14px;
      padding: 10px 12px;
      border-radius: 12px;
      font-size: 13px;
      line-height: 1.45;
      display: none;
    }
    .msg.ok { display: block; background: #e6f7ee; color: #0b4a2e; border: 1px solid #9ad9b8; }
    .msg.err { display: block; background: #fef2f2; color: #991b1b; border: 1px solid #fecaca; }
    .note { margin-top: 14px; font-size: 11px; color: #5c7066; line-height: 1.45; }
  </style>
</head>
<body>
  <main class="card">
    <h1>Reset Password Admin</h1>
    <p class="sub">Formulir pemulihan akun <strong>super_admin</strong> tanpa perlu curl atau PowerShell.</p>
    <form id="resetForm" autocomplete="off">
      <label for="resetToken">Token Reset Darurat (X-Admin-Reset-Token)</label>
      <input id="resetToken" name="resetToken" type="password" required autocomplete="off" placeholder="Tempel ADMIN_RESET_TOKEN" />
      <label for="username">Username</label>
      <input id="username" name="username" type="text" value="adminsuper" placeholder="adminsuper" />
      <label for="newPassword">Password Baru (minimal 6 karakter)</label>
      <input id="newPassword" name="newPassword" type="password" minlength="6" required />
      <label for="confirmPassword">Konfirmasi Password Baru</label>
      <input id="confirmPassword" name="confirmPassword" type="password" minlength="6" required />
      <button id="submitBtn" type="submit">Reset Password Sekarang</button>
    </form>
    <div id="statusMsg" class="msg" role="status" aria-live="polite"></div>
    <p class="note">Token hanya dikirim lewat header X-Admin-Reset-Token (bukan URL). Jika akun duplikat ditemukan, record otomatis digabung dan sesi lama dicabut.</p>
  </main>
  <script>
    (function () {
      const form = document.getElementById("resetForm");
      const btn = document.getElementById("submitBtn");
      const msg = document.getElementById("statusMsg");
      function showMessage(text, isOk) {
        msg.textContent = text;
        msg.className = "msg " + (isOk ? "ok" : "err");
      }
      form.addEventListener("submit", async function (event) {
        event.preventDefault();
        const resetToken = (document.getElementById("resetToken").value || "").trim();
        if (!resetToken) {
          showMessage("Token X-Admin-Reset-Token wajib diisi.", false);
          return;
        }
        const username = (document.getElementById("username").value || "").trim() || "adminsuper";
        const newPassword = document.getElementById("newPassword").value || "";
        const confirmPassword = document.getElementById("confirmPassword").value || "";
        if (newPassword.length < 6) {
          showMessage("Password baru minimal 6 karakter.", false);
          return;
        }
        if (newPassword !== confirmPassword) {
          showMessage("Konfirmasi password tidak cocok.", false);
          return;
        }
        btn.disabled = true;
        btn.textContent = "Memproses...";
        try {
          const res = await fetch("/api/auth/admin-reset-password", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Admin-Reset-Token": resetToken,
            },
            body: JSON.stringify({ username: username, newPassword: newPassword }),
          });
          const data = await res.json().catch(function () { return null; });
          if (res.ok && data && data.ok) {
            showMessage((data.message || "Password berhasil direset.") + " Silakan login kembali.", true);
            form.reset();
            document.getElementById("username").value = username;
          } else {
            showMessage((data && data.error) || "Gagal mereset password.", false);
          }
        } catch (_err) {
          showMessage("Gagal terhubung ke server. Coba lagi.", false);
        } finally {
          btn.disabled = false;
          btn.textContent = "Reset Password Sekarang";
        }
      });
    })();
  </script>
</body>
</html>`;
  return new Response(html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": buildAdminResetCspHeader(),
    },
  });
}

function buildCspConnectSources(request, env) {
  const sources = new Set([
    "'self'",
    "https://pelajarnudukun.my.id",
    "https://www.pelajarnudukun.my.id",
    "https://drive.google.com",
    "https://docs.google.com",
    "https://lh3.googleusercontent.com",
    "https://script.google.com",
    "https://script.googleusercontent.com",
    "https://fonts.googleapis.com",
    "https://fonts.gstatic.com",
  ]);
  if (request && env) {
    for (const origin of getAllowedOrigins(request, env)) {
      if (origin && origin !== "*" && !origin.startsWith("http://localhost")) {
        sources.add(origin);
      }
    }
  }
  return Array.from(sources).join(" ");
}

function buildAdminResetCspHeader() {
  return [
    "default-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "script-src 'self' 'unsafe-inline'",
    "img-src 'self' data: https:",
    "connect-src 'self' https://pelajarnudukun.my.id https://www.pelajarnudukun.my.id",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}

function buildAppCspHeader(request, env) {
  return [
    "default-src 'self'",
    "base-uri 'self'",
    "form-action 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "img-src 'self' data: blob: https:",
    `connect-src ${buildCspConnectSources(request, env)}`,
    "frame-src 'self' https://drive.google.com https://docs.google.com https://www.youtube.com https://youtube.com",
    "object-src 'none'",
  ].join("; ");
}

function withPhasedAppSecurityHeaders(request, env, response) {
  const headers = new Headers(response.headers);
  const contentType = (headers.get("Content-Type") || "").toLowerCase();
  if (!headers.has("X-Content-Type-Options")) {
    headers.set("X-Content-Type-Options", "nosniff");
  }
  if (!headers.has("Referrer-Policy")) {
    headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  }
  // Mode aman bertahap: pakai Report-Only pada HTML agar aset/endpoint pihak ketiga tidak terblokir mendadak
  if (contentType.includes("text/html") && !headers.has("Content-Security-Policy-Report-Only")) {
    headers.set("Content-Security-Policy-Report-Only", buildAppCspHeader(request, env));
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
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
  return sa.toLowerCase() === sb.toLowerCase();
}

function isSafeHttpUrl(raw, allowDataImage = false) {
  const value = String(raw || "").trim();
  if (!value) return false;
  if (value.startsWith("/") && !value.startsWith("//")) return true;
  if (allowDataImage && /^data:image\/(png|jpeg|jpg|webp|gif|svg\+xml);base64,/i.test(value)) {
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

const tableInitByDb = new WeakMap();
async function ensureD1Tables(env) {
  const d1 = getD1(env);
  if (!d1) return;
  if(tableInitByDb.has(d1))return tableInitByDb.get(d1);
  const init=(async()=>{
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
  })();
  tableInitByDb.set(d1,init);
  try {await init;}catch(e){tableInitByDb.delete(d1);throw e;}
}

async function readCol(env, key) {
  const d1 = getD1(env);
  if (d1) {
    try {
      await ensureD1Tables(env);
      const row = await d1
        .prepare("SELECT data_json FROM app_state_collections WHERE collection_key = ?")
        .bind(key)
        .first();
      if (row?.data_json) return JSON.parse(row.data_json);
    } catch {
      throw createHttpError(503,"Database utama tidak tersedia. Coba lagi.");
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

async function getStateMeta(env) {
  const d1 = getD1(env);
  const kv = getKv(env);

  const [d1Meta, kvVersion, kvUpdatedAt] = await Promise.all([
    d1
      ? (async () => {
          try {
            await ensureD1Tables(env);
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
            throw createHttpError(503,"Metadata database utama tidak tersedia.");
          }
        })()
      : Promise.resolve(null),
    kv ? kv.get("state_version").catch(() => null) : Promise.resolve(null),
    kv ? kv.get("state_updated_at").catch(() => null) : Promise.resolve(null),
  ]);

  const d1VerNum = parseNumericVersion(d1Meta?.version);
  const kvVerNum = parseNumericVersion(kvVersion);

  if (d1Meta) {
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

  const results = await Promise.allSettled(tasks);
  if (results.length === 0 || results[0].status !== "fulfilled") throw createHttpError(503,"Gagal menyimpan versi database utama.");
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

  if (d1 && !wroteD1) throw createHttpError(503,"Gagal menyimpan ke database utama D1.");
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

async function writeMultipleCols(env, entries, expectedVersion) {
  const savedKeys = entries.map(([key])=>key);
  if (!savedKeys.length) return {...await getStateMeta(env),savedKeys};
  const serialized = entries.map(([key,value])=>{
    const data = JSON.stringify(value);
    if (new TextEncoder().encode(data).length > MAX_COLLECTION_BYTES) throw createHttpError(413,"Ukuran koleksi melebihi batas.");
    return [key,data];
  });
  const d1 = getD1(env), kv = getKv(env);
  if (d1) {
    await ensureD1Tables(env);
    const current = await getStateMeta(env);
    const expected = String(expectedVersion ?? current.version);
    if (String(current.version) !== expected) throw createHttpError(409,"Konflik versi database.");
    const version = String(Math.max(Date.now(),parseNumericVersion(expected)+1));
    const updatedAt = new Date().toISOString();
    const guard = "(NOT EXISTS(SELECT 1 FROM app_state_collections WHERE collection_key = ?) OR EXISTS(SELECT 1 FROM app_state_collections WHERE collection_key = ? AND CAST(json_extract(data_json,'$.version') AS TEXT) = ?))";
    const sql = `INSERT INTO app_state_collections(collection_key,data_json,updated_at) SELECT ?,?,? WHERE ${guard} ON CONFLICT(collection_key) DO UPDATE SET data_json=excluded.data_json, updated_at=excluded.updated_at`;
    const rows = [...serialized,[META_STATE_KEY,JSON.stringify({version,updatedAt})]];
    const result = await d1.batch(rows.map(([key,data])=>d1.prepare(sql).bind(key,data,updatedAt,META_STATE_KEY,META_STATE_KEY,expected)));
    if (!result.at(-1)?.meta?.changes) throw createHttpError(409,"Konflik versi database.");
    if (kv) await Promise.allSettled([...serialized.map(([key,data])=>kv.put(`col:${key}`,data)),kv.put("state_version",version),kv.put("state_updated_at",updatedAt)]);
    return {version,updatedAt,savedKeys};
  }
  for (const [key,value] of entries) await writeCol(env,key,value,{skipVersionBump:true});
  return {...await bumpStateVersion(env),savedKeys};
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
      const safe = sanitizeUrl(v, true);
      if (safe) {
        merged[k] = safe;
      }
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
    fileId: String(src.fileId ?? prev?.fileId ?? "").trim() || undefined,
    url: safeUrl,
    fileUrl: safeUrl,
    viewUrl: safeViewUrl,
    downloadUrl: safeDownloadUrl || undefined,
    mimeType: String(src.mimeType ?? prev?.mimeType ?? "").trim() || undefined,
    fileName: String(src.fileName ?? prev?.fileName ?? "").trim() || undefined,
    fileSize: src.fileSize ?? prev?.fileSize,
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
      if (!order.includes(id)) order.push(id);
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

function isPlaceholderPhotoUrl(url) {
  const low = String(url || "").trim().toLowerCase();
  if (!low) return true;
  return (
    low.includes("/images/avatar-ipnu.svg") ||
    low.includes("/images/avatar-ippnu.svg") ||
    low.includes("/images/avatar-default.svg") ||
    low.includes("images.unsplash.com")
  );
}

function extractGoogleDriveFileId(urlOrId) {
  const trimmed = String(urlOrId || "").trim();
  if (!trimmed) return null;
  if (!/[/:.?\s]/.test(trimmed) && /^[a-zA-Z0-9_-]{18,}$/.test(trimmed)) {
    return trimmed;
  }
  const isDriveHost =
    /(?:^|\/\/)(?:drive|docs)\.google\.com\//i.test(trimmed) ||
    /(?:^|\/\/)drive\.usercontent\.google\.com\//i.test(trimmed) ||
    /(?:^|\/\/)lh\d+\.googleusercontent\.com\//i.test(trimmed);
  if (!isDriveHost) return null;
  const patterns = [
    /\/file\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_-]{10,})/,
    /\/d\/([a-zA-Z0-9_-]{10,})(?:[/?#=]|$)/,
    /[?&]id=([a-zA-Z0-9_-]{10,})/,
  ];
  for (const pat of patterns) {
    const m = trimmed.match(pat);
    if (m && m[1]) return m[1];
  }
  return null;
}

function normalizeDriveImageUrl(urlOrId) {
  const trimmed = String(urlOrId || "").trim();
  if (!trimmed) return "";
  if (/^(?:javascript|vbscript):/i.test(trimmed)) return "";
  if (trimmed.startsWith("data:image/") || (trimmed.startsWith("/") && !trimmed.startsWith("//"))) {
    return trimmed;
  }
  const fileId = extractGoogleDriveFileId(trimmed);
  if (fileId) {
    return `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}`;
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return "";
}

function resolvePhotoAlias(record, isMember = false) {
  if (!record || typeof record !== "object") return "";
  const urlKeys = isMember
    ? [
        "avatar",
        "avatarViewUrl",
        "photoUrl",
        "foto_url",
        "foto",
        "drivePhotoUrl",
        "image",
        "photo_url",
        "photoViewUrl",
        "photo_view_url",
      ]
    : [
        "photoUrl",
        "foto_url",
        "foto",
        "avatar",
        "drivePhotoUrl",
        "image",
        "photoViewUrl",
        "photo_url",
        "photo_view_url",
        "avatarViewUrl",
      ];
  for (const k of urlKeys) {
    const raw = String(record[k] || "").trim();
    if (!raw || isPlaceholderPhotoUrl(raw)) continue;
    const normalized = normalizeDriveImageUrl(raw);
    if (normalized && !isPlaceholderPhotoUrl(normalized)) return normalized;
  }
  const idKeys = isMember
    ? ["avatarFileId", "avatar_file_id", "photoFileId", "photo_file_id", "driveFileId", "drive_file_id"]
    : ["photoFileId", "photo_file_id", "avatarFileId", "avatar_file_id", "driveFileId", "drive_file_id"];
  for (const k of idKeys) {
    const rawId = String(record[k] || "").trim();
    if (!rawId) continue;
    const normalized = normalizeDriveImageUrl(rawId);
    if (normalized) return normalized;
  }
  return "";
}

function resolveUnitLogoAlias(record) {
  if (!record || typeof record !== "object") return "";
  const keys = ["logo", "logoUrl", "foto_url", "foto", "photoUrl", "drivePhotoUrl", "image", "avatar"];
  for (const k of keys) {
    const raw = String(record[k] || "").trim();
    if (!raw || isPlaceholderPhotoUrl(raw)) continue;
    const normalized = normalizeDriveImageUrl(raw);
    if (normalized && !isPlaceholderPhotoUrl(normalized)) return normalized;
  }
  return "";
}

function normalizeRecordPhotos(key, record) {
  if (!record || typeof record !== "object") return record;
  if (key === "officers") {
    const resolved = resolvePhotoAlias(record, false);
    if (!resolved) {
      return {
        ...record,
        photoUrl: isPlaceholderPhotoUrl(record.photoUrl) ? "" : record.photoUrl,
        avatar: isPlaceholderPhotoUrl(record.avatar) ? "" : record.avatar,
      };
    }
    return {
      ...record,
      photoUrl: resolved,
      avatar: resolved,
    };
  }
  if (key === "members") {
    const resolved = resolvePhotoAlias(record, true);
    if (!resolved) return record;
    return {
      ...record,
      avatar: resolved,
    };
  }
  if (key === "units") {
    const resolvedLogo = resolveUnitLogoAlias(record);
    if (!resolvedLogo) return record;
    return {
      ...record,
      logo: resolvedLogo,
    };
  }
  return record;
}

function mergeRecordPreserveRealPhoto(key, item, prev) {
  const merged = { ...(prev || {}), ...item };
  if (key === "officers" || key === "members") {
    const isMember = key === "members";
    const incomingPhoto = resolvePhotoAlias(item, isMember);
    const prevPhoto = resolvePhotoAlias(prev, isMember);
    const explicitlyCleared = item?.clearPhoto === true;
    delete merged.clearPhoto;
    if (incomingPhoto) {
      if (key === "officers") {
        merged.photoUrl = incomingPhoto;
        merged.avatar = incomingPhoto;
      } else {
        merged.avatar = incomingPhoto;
      }
    } else if (!explicitlyCleared && prevPhoto) {
      if (key === "officers") {
        merged.photoUrl = prevPhoto;
        merged.avatar = prevPhoto;
        if (!merged.photoFileId && prev?.photoFileId) merged.photoFileId = prev.photoFileId;
        if (!merged.photoViewUrl && prev?.photoViewUrl) merged.photoViewUrl = prev.photoViewUrl;
      } else {
        merged.avatar = prevPhoto;
        if (!merged.avatarFileId && prev?.avatarFileId) merged.avatarFileId = prev.avatarFileId;
        if (!merged.avatarViewUrl && prev?.avatarViewUrl) merged.avatarViewUrl = prev.avatarViewUrl;
      }
    }
  } else if (key === "units") {
    const incomingLogo = resolveUnitLogoAlias(item);
    const prevLogo = resolveUnitLogoAlias(prev);
    const explicitlyCleared = item?.clearLogo === true;
    delete merged.clearLogo;
    if (incomingLogo) {
      merged.logo = incomingLogo;
    } else if (!explicitlyCleared && prevLogo) {
      merged.logo = prevLogo;
    }
  }
  return normalizeRecordPhotos(key, merged);
}

function mergeBranchScopedCollection(key, existing, incoming, session, method, options = {}) {
  const prevArr = Array.isArray(existing) ? existing : [];
  const nextArr = Array.isArray(incoming) ? incoming : [];
  const admin = isAdmin(session);
  const isPatch = true; // Collection updates are upserts; deletion uses dedicated endpoint.
  const isPhotoCollection = key === "officers" || key === "members" || key === "units";

  if (admin) {
    if (key === "spDocs") {
      if (isPatch) {
        return mergeArrayById(prevArr, nextArr, (item, prev) =>
          normalizeSpDocRecord(item, prev, { isAdmin: true })
        );
      }
      if (nextArr.length === 0 && prevArr.length > 0 && !options.allowEmpty) {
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
      return mergeArrayById(
        prevArr,
        nextArr,
        isPhotoCollection ? (item, prev) => mergeRecordPreserveRealPhoto(key, item, prev) : undefined
      );
    }
    if (nextArr.length === 0 && prevArr.length > 0 && !options.allowEmpty) {
      return prevArr;
    }
    if (isPhotoCollection) {
      const prevById = new Map();
      for (const p of prevArr) {
        if (p && p.id) prevById.set(String(p.id), p);
      }
      return nextArr
        .filter((item) => item && typeof item === "object")
        .map((item) => {
          const prev = item.id ? prevById.get(String(item.id)) || null : null;
          return mergeRecordPreserveRealPhoto(key, item, prev);
        });
    }
    return nextArr;
  }

  // Operator Ranting / PK: hanya boleh mengubah data milik scopeId sendiri
  const scopeId = String(session?.scopeId || "").trim();
  if (!scopeId) {
    throw createHttpError(403, "Akses ditolak (403): Akun Ranting/PK belum memiliki scopeId unit.");
  }

  const scopedId = item => key === "units" ? String(item?.id || "") : getRecordScopeId(item);
  const others = prevArr.filter((item) => !scopesMatch(scopedId(item), scopeId));
  const prevMine = prevArr.filter((item) => scopesMatch(scopedId(item), scopeId));
  const otherIds = new Set(others.map(item=>String(item?.id || "")));
  for (const item of nextArr) {
    const id = String(item?.id || "").trim();
    const fields = key === "units" ? [id] : [item?.scopeId,item?.unitId,item?.targetUnitId,item?.ranting_id,item?.unit_id];
    if (!id || otherIds.has(id) || fields.some(x=>x && !scopesMatch(x,scopeId))) throw createHttpError(403,"Data unit lain tidak dapat diubah.");
    if (key === "units" && !scopesMatch(id,scopeId)) throw createHttpError(403,"Data unit lain tidak dapat diubah.");
  }
  const prevMineById = new Map();
  for (const p of prevMine) {
    if (p && p.id) prevMineById.set(String(p.id), p);
  }

  const incomingMine = nextArr
    .filter((item) => item && typeof item === "object")
    .filter((item) => {
      const recScope = scopedId(item);
      return !recScope || scopesMatch(recScope, scopeId);
    })
    .map((item) => {
      const prev = item.id ? prevMineById.get(String(item.id)) || null : null;
      if (key === "spDocs") {
        return normalizeSpDocRecord(item, prev, { isAdmin: false, forceScopeId: scopeId });
      }
      const baseMerged = {
        ...(prev || {}),
        ...item,
        ...(key === "units" && prev?.name ? { name: prev.name } : {}),
        ...(key === "units"
          ? {
              activeStatus: prev?.activeStatus ?? item.activeStatus,
              statusNotes: prev?.statusNotes ?? "",
            }
          : {}),
        scopeId,
        unitId: scopeId,
        targetUnitId: scopeId,
        ranting_id: scopeId,
        unit_id: scopeId,
      };
      return isPhotoCollection
        ? mergeRecordPreserveRealPhoto(key, baseMerged, prev)
        : baseMerged;
    });

  if (isPatch) {
    const mergedMine = mergeArrayById(prevMine, incomingMine);
    return [...others, ...mergedMine];
  }
  if (incomingMine.length === 0 && prevMine.length > 0 && !options.allowEmpty) {
    return prevArr;
  }
  return [...others, ...incomingMine];
}

// ==========================================
// Tombstones (Anti-Zombie saat Hapus Data)
// ==========================================
async function readTombstones(env) {
  const data = await readCol(env, TOMBSTONE_KEY);
  return Array.isArray(data) ? data : [];
}

async function addTombstone(env, collectionKey, id) {
  const prev = await readTombstones(env);
  const entry = { collection: collectionKey, id: String(id), deletedAt: new Date().toISOString() };
  const filtered = prev.filter((t) => !(t.collection === collectionKey && String(t.id) === String(id)));
  const next = [entry, ...filtered].slice(0, MAX_TOMBSTONES);
  await writeCol(env, TOMBSTONE_KEY, next, { skipVersionBump: true });
  return next;
}

function filterOutTombstones(collectionKey, data, tombstones) {
  if (!Array.isArray(data) || !Array.isArray(tombstones) || tombstones.length === 0) return data;
  const deletedSet = new Set(
    tombstones
      .filter((t) => t && t.collection === collectionKey && t.id !== undefined && t.id !== null)
      .map((t) => String(t.id).trim())
      .filter(Boolean)
  );
  if (deletedSet.size === 0) return data;
  return data.filter((item) => {
    if (!item || typeof item !== "object") return true;
    const id = String(item.id || "").trim();
    return !id || !deletedSet.has(id);
  });
}

// ==========================================
// Mirror Non-Blocking ke Google Sheets (GAS)
// ==========================================
async function mirrorToSheet(env, action, payload) {
  const gasUrl = String(env?.GAS_UPLOAD_URL || "").trim();
  const gasSecret = String(env?.GAS_UPLOAD_SECRET || "").trim();
  if (!gasUrl || !gasSecret || !isAllowedGasUrl(gasUrl)) return { ok: false, skipped: true };
  try {
    const res = await fetch(gasUrl, {
      method: "POST",
      redirect: "follow",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret: gasSecret, action, payload }),
    });
    return { ok: res.ok, status: res.status };
  } catch (err) {
    return { ok: false, error: String(err?.message || err) };
  }
}

// ==========================================
// Session & Auth Helpers
// ==========================================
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
  } else if (kv && typeof kv.list === "function") {
    try {
      const listed = await kv.list({ prefix: "session:" });
      for (const keyInfo of listed?.keys || []) {
        try {
          const raw = await kv.get(keyInfo.name);
          if (!raw) continue;
          const parsed = JSON.parse(raw);
          if (String(parsed?.userId || "") === targetId) {
            await kv.delete(keyInfo.name);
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
  const d1 = getD1(env);
  if(d1){
    await ensureD1Tables(env);
    await d1.prepare("INSERT OR REPLACE INTO app_sessions (token, session_json, expires_at) VALUES (?, ?, ?)").bind(token,JSON.stringify(session),expiresAt).run();
  }
  if(kv) {
    try{await kv.put(`session:${token}`,JSON.stringify(session),{expirationTtl:SESSION_TTL_SECONDS});}
    catch(e){if(!d1)throw e;}
  }
  if(!kv&&!d1)throw createHttpError(503,"Penyimpanan sesi tidak tersedia.");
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

async function readSessionByToken(token, env) {
  if (!token) return null;
  let session = null;
  const d1=getD1(env),kv=getKv(env);
  if(d1){
    await ensureD1Tables(env);
    const row=await d1.prepare("SELECT session_json FROM app_sessions WHERE token = ?").bind(token).first();
    if(row?.session_json)session=JSON.parse(row.session_json);
  }else if(kv){
    const raw=await kv.get(`session:${token}`);
    if(raw)session=JSON.parse(raw);
  }
  if (!session) return null;
  if (!session?.expiresAt || new Date(session.expiresAt).getTime() <= Date.now()) {
    await destroySession(token, env);
    return null;
  }
  return session;
}

async function getSession(request, env) {
  const candidates = extractBearerCandidates(request);
  if (candidates.length === 0) return null;
  for (const token of candidates) {
    const session = await readSessionByToken(token, env);
    if (session) {
      const expectedUser = request.headers.get("X-Session-User");
      if (expectedUser && expectedUser !== String(session.userId)) return null;
      const users = await readCol(env,"users");
      if (Array.isArray(users)) {
        const user=users.find(u=>String(u.id)===String(session.userId));
        if (!user || isUserAccountDisabled(user)) {await destroySession(token,env);continue;}
        return {...session,role:user.role,canonicalRole:normalizeCanonicalRole(user.role),scopeId:String(user.scopeId||user.targetUnitId||""),permissions:user.permissions,allowedTabs:user.allowedTabs,restrictedTabs:user.restrictedTabs};
      }
      return null;
    }
  }
  return null;
}

function filterCollection(key, data, session) {
  if (key === "notifications") return visibleNotifications(data, session);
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
      return data.filter((u) => scopesMatch(u?.id, scopeId));
    case "officers":
    case "members":
    case "spDocs":
    case "activities":
      return data.filter((r) => scopesMatch(getRecordScopeId(r), scopeId) && [r.scopeId,r.unitId,r.targetUnitId,r.ranting_id,r.unit_id].every(x=>!x||scopesMatch(x,scopeId)));
    case "notifications":
      return data.filter(
        (n) =>
          n?.targetRole === "all" ||
          scopesMatch(n?.targetUnitId, scopeId) ||
          n?.targetRole === session.role
      );
    default:
      return data;
  }
}

async function buildStatePayload(env, session, preloadedTombstones = null) {
  const keysToRead = STATE_KEYS.filter((key) => {
    // Izinkan publik & operator membaca koleksi tampilan publik agar perubahan admin tampil di semua browser/perangkat
    if (
      key === "settings" ||
      key === "slides" ||
      key === "supervisors" ||
      key === "alumni" ||
      key === "weights"
    ) {
      return true;
    }
    if (ADMIN_ONLY_KEYS.has(key) && !isAdmin(session)) return false;
    return true;
  });

  const tombstones = Array.isArray(preloadedTombstones) ? preloadedTombstones : await readTombstones(env);

  const entries = await Promise.all(
    keysToRead.map(async (key) => {
      const raw = await readCol(env, key);
      const cleanRaw = Array.isArray(raw) ? filterOutTombstones(key, raw, tombstones) : raw;
      const filtered = filterCollection(key, cleanRaw, session);
      if (key === "units" && Array.isArray(filtered)) {
        return [
          key,
          filtered.map((u) => {
            if (!u || typeof u !== "object") return u;
            const normalizedUnit = normalizeRecordPhotos("units", u);
            const t = String(normalizedUnit.type || "").trim().toUpperCase();
            if (t === "RANTING" || t === "KOMISARIAT") return normalizedUnit;
            const idLow = String(normalizedUnit.id || "").trim().toLowerCase();
            const nameLow = `${normalizedUnit.name || ""} ${normalizedUnit.villageOrSchool || ""}`.toLowerCase();
            const inferred =
              t === "PK" ||
              t.includes("KOMISARIAT") ||
              idLow.startsWith("pk-") ||
              /^pk[\s.-]/i.test(String(normalizedUnit.name || "").trim()) ||
              /\b(komisariat|smk|sma|ma\s|mts|smp|sekolah|madrasah|pesantren|ponpes)\b/i.test(nameLow)
                ? "KOMISARIAT"
                : "RANTING";
            return { ...normalizedUnit, type: inferred };
          }),
        ];
      }
      if (key === "officers" && Array.isArray(filtered)) {
        return [
          key,
          filtered.map((o) => {
            if (!o || typeof o !== "object") return o;
            const normalizedOff = normalizeRecordPhotos("officers", o);
            const orgRaw = String(normalizedOff.organization || "").trim().toUpperCase();
            if (orgRaw === "IPNU" || orgRaw === "IPPNU") return normalizedOff;
            const pos = String(normalizedOff.position || "");
            const inferredOrg = /\bippnu\b/i.test(pos)
              ? "IPPNU"
              : /\bipnu\b/i.test(pos)
              ? "IPNU"
              : String(normalizedOff.gender || "").toUpperCase() === "P"
              ? "IPPNU"
              : "IPNU";
            return { ...normalizedOff, organization: inferredOrg };
          }),
        ];
      }
      if (key === "members" && Array.isArray(filtered)) {
        return [
          key,
          filtered.map((m) => normalizeRecordPhotos("members", m)),
        ];
      }
      if (key === "slides" && Array.isArray(filtered)) {
        return [
          key,
          filtered.map((s) => {
            if (!s || typeof s !== "object") return s;
            const rawImg = String(s.imageUrl || s.coverImage || s.image || "").trim();
            const normImg = rawImg ? normalizeDriveImageUrl(rawImg) || rawImg : "";
            return normImg ? { ...s, imageUrl: normImg } : s;
          }),
        ];
      }
      return [key, filtered === undefined ? [] : filtered];
    })
  );

  const state = {};
  for (const [k, v] of entries) state[k] = v;

  // Pastikan field logo navigasi selalu sinkron
  if (state.settings && typeof state.settings === "object" && !Array.isArray(state.settings)) {
    const s = state.settings;
    const primaryLogo = s.navLogoUrl || s.logoUrl || s.headerLogo || s.brandLogo || s.siteLogo || s.logo || "";
    state.settings = {
      ...s,
      navLogoUrl: primaryLogo,
      logoUrl: s.logoUrl || primaryLogo,
    };
  }

  return state;
}

// ==========================================
// Main Fetch Handler
// ==========================================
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
      return json(request, env, { ok: false, error: "Origin tidak diizinkan." }, 403);
    }

    try {
      // 0. Public non-PII lookup: ONLY { unitId, username } for active branch operators
      if (pathname === "/api/auth/unit-usernames" && request.method === "GET") {
        const usersList = await readCol(env, "users");
        const hints = [];
        const seen = new Set();
        for (const u of Array.isArray(usersList) ? usersList : []) {
          if (!u || u.isActive === false) continue;
          const r = String(u.role || "").toLowerCase();
          if (r !== "operator_ranting" && r !== "user_ranting" && r !== "user_pk") continue;
          const unitId = String(u.scopeId || u.targetUnitId || "").trim();
          const username = String(u.username || "").trim();
          if (!unitId || !username || seen.has(unitId)) continue;
          seen.add(unitId);
          hints.push({ unitId, username });
        }
        return json(request, env, { ok: true, hints }, 200, { "Cache-Control": "no-store" });
      }

      // 1. Auth: Login
      if (pathname === "/api/auth/login" && request.method === "POST") {
        let body;
        try {
          body = await request.json();
        } catch {
          return json(request, env, { ok: false, error: "Format permintaan tidak valid." }, 400);
        }
        const cleanUser = normalizeLoginIdentifier(
          body?.username || body?.email || body?.id || body?.identifier
        );
        const password = String(body?.password ?? "");
        if (!cleanUser || !password) {
          return json(request, env, { ok: false, error: "Username dan password wajib diisi." }, 400);
        }
        const authDebug = isDevAuthDebugEnabled(env);
        let users = await readCol(env, "users");
        if (!Array.isArray(users) || users.length === 0) {
          const bootstrapped = await maybeBootstrapAdminFromEnv(env);
          if (bootstrapped) {
            users = bootstrapped;
          } else {
            return json(
              request,
              env,
              authDebug
                ? { ok: false, error: "Data akun belum tersedia di server.", reason: "empty_users" }
                : { ok: false, error: "Data akun belum tersedia di server." },
              401
            );
          }
        } else {
          // Migrasi/cleanup idempoten jika ada duplikat @adminsuper di D1 & KV
          const deduped = deduplicateUsersCollection(users);
          if (deduped.changed) {
            users = deduped.users;
            await writeCol(env, "users", users, { skipVersionBump: true });
            for (const dupId of deduped.removedIds) {
              await revokeUserSessions(env, dupId);
            }
          }
        }
        const idx = users.findIndex((u) => matchesUserRecord(u, cleanUser));
        if (idx === -1) {
          return json(
            request,
            env,
            authDebug
              ? { ok: false, error: "Username atau password salah.", reason: "user_not_found" }
              : { ok: false, error: "Username atau password salah." },
            401
          );
        }
        const user = users[idx];
        if (isUserAccountDisabled(user)) {
          return json(request, env, { ok: false, error: "Akun sedang dinonaktifkan." }, 403);
        }
        const storedPw = getStoredPassword(user);
        if (!(await verifyPassword(password, storedPw))) {
          return json(
            request,
            env,
            authDebug
              ? {
                  ok: false,
                  error: "Username atau password salah.",
                  reason: "hash_mismatch",
                  hashFormat: detectPasswordHashFormat(storedPw),
                }
              : { ok: false, error: "Username atau password salah." },
            401
          );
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
          session.token,
          env
        );
      }

      // 1b. Auth: Admin Reset Password (token HANYA via header X-Admin-Reset-Token, patuhi DISABLE_ADMIN_RESET)
      if (pathname === "/api/auth/admin-reset-password") {
        if (isAdminResetDisabled(env)) {
          return json(
            request,
            env,
            {
              ok: false,
              code: "ADMIN_RESET_DISABLED",
              error: "Endpoint reset password darurat sedang dinonaktifkan (DISABLE_ADMIN_RESET=true).",
            },
            403
          );
        }
        const configuredToken = String(env?.ADMIN_RESET_TOKEN || "").trim();

        if (request.method === "GET") {
          if (url.searchParams.has("token")) {
            return json(
              request,
              env,
              {
                ok: false,
                error: "Token reset dilarang dikirim melalui query URL. Gunakan header X-Admin-Reset-Token.",
              },
              400
            );
          }
          const providedToken = extractAdminResetToken(request);
          const hasValidToken =
            Boolean(configuredToken) &&
            Boolean(providedToken) &&
            (await timingSafeCompareSecret(providedToken, configuredToken));
          if (!hasValidToken) {
            return json(
              request,
              env,
              {
                ok: false,
                error:
                  "Method Not Allowed (405). Endpoint /api/auth/admin-reset-password khusus metode POST dengan header X-Admin-Reset-Token.",
              },
              405,
              { Allow: "POST" }
            );
          }
          return renderAdminResetPage();
        }

        if (request.method === "POST") {
          if (url.searchParams.has("token")) {
            return json(
              request,
              env,
              {
                ok: false,
                error: "Token reset dilarang dikirim melalui query URL. Gunakan header X-Admin-Reset-Token.",
              },
              400
            );
          }
          if (!configuredToken) {
            return json(request, env, { ok: false, error: "ADMIN_RESET_TOKEN belum diatur." }, 503);
          }
          const providedToken = extractAdminResetToken(request);
          if (!providedToken || !(await timingSafeCompareSecret(providedToken, configuredToken))) {
            return json(request, env, { ok: false, error: "Token otorisasi tidak valid." }, 401);
          }
          const body = await request.json().catch(() => null);
          const newPassword = String(body?.newPassword ?? "");
          if (newPassword.length < 6) {
            return json(request, env, { ok: false, error: "Password baru minimal 6 karakter." }, 400);
          }
          const normalizedUsername = normalizeAccountUsername(body?.username);
          const hasExplicitUsername = Boolean(normalizedUsername);
          const targetUsername = normalizedUsername || "adminsuper";
          const storedUsers = await readCol(env, "users");
          const rawUsers = Array.isArray(storedUsers) ? storedUsers : [];
          const passwordHash = await hashPassword(newPassword);
          const nowIso = new Date().toISOString();

          // Cari semua record yang cocok dengan targetUsername (cegah duplikasi @adminsuper ganda)
          const matchesTarget = (u) => {
            if (!u || typeof u !== "object") return false;
            const uName = normalizeAccountUsername(u.username);
            const uId = normalizeLoginIdentifier(u.id);
            if (uName && uName === targetUsername) return true;
            if (hasExplicitUsername && (uId === targetUsername || matchesUserRecord(u, targetUsername))) {
              return true;
            }
            if (!hasExplicitUsername && normalizeCanonicalRole(u.role) === "super_admin") {
              return true;
            }
            return false;
          };

          const matchedEntries = [];
          for (let i = 0; i < rawUsers.length; i++) {
            if (matchesTarget(rawUsers[i])) {
              matchedEntries.push({ idx: i, user: rawUsers[i] });
            }
          }

          // Jika belum ketemu, periksa juga fallback record dengan id === "user-superadmin"
          if (matchedEntries.length === 0 && !hasExplicitUsername) {
            const defIdx = rawUsers.findIndex((u) => String(u?.id || "").trim() === "user-superadmin");
            if (defIdx !== -1) matchedEntries.push({ idx: defIdx, user: rawUsers[defIdx] });
          }

          const mergeNonEmptyFields = (records) => {
            const merged = {};
            const metaKeys = [
              "fullName",
              "email",
              "phone",
              "avatar",
              "scopeId",
              "targetUnitId",
              "targetUnitName",
              "targetUnitType",
              "unitPenugasan",
              "createdAt",
              "lastLogin",
            ];
            for (const rec of records) {
              if (!rec || typeof rec !== "object") continue;
              for (const k of metaKeys) {
                if (
                  (merged[k] === undefined || merged[k] === null || merged[k] === "") &&
                  rec[k] !== undefined &&
                  rec[k] !== null &&
                  String(rec[k]).trim() !== ""
                ) {
                  merged[k] = rec[k];
                }
              }
            }
            return merged;
          };

          const removedDuplicateIds = [];
          const matchedIndices = new Set(matchedEntries.map((m) => m.idx));

          if (matchedEntries.length === 0) {
            const hasDefaultId = rawUsers.some(
              (u) => String(u?.id || "").trim() === "user-superadmin"
            );
            const createdUser = {
              id: hasDefaultId ? `user-superadmin-${Date.now()}` : "user-superadmin",
              username: targetUsername,
              fullName: String(body?.fullName || "Super Admin PAC").trim() || "Super Admin PAC",
              role: "super_admin",
              isActive: true,
              passwordHash,
              passwordUpdatedAt: nowIso,
              createdAt: nowIso,
              updatedAt: nowIso,
            };
            delete createdUser.password;
            delete createdUser.password_hash;

            const nextUsers = [...rawUsers, createdUser];
            await writeCol(env, "users", nextUsers);
            await revokeUserSessions(env, createdUser.id);

            return withClearSessionCookie(
              request,
              json(request, env, {
                ok: true,
                created: true,
                id: createdUser.id,
                username: createdUser.username,
                role: createdUser.role,
                removedDuplicateIds: [],
                updatedAt: createdUser.passwordUpdatedAt,
                message: `Akun super_admin "${createdUser.username}" berhasil dibuat dan disimpan.`,
              }),
              env
            );
          }

          // Pilih 1 record utama (prioritas id "user-superadmin", lalu role super_admin, lalu pertama)
          const primaryEntry =
            matchedEntries.find((m) => String(m.user?.id || "").trim() === "user-superadmin") ||
            matchedEntries.find((m) => normalizeCanonicalRole(m.user?.role) === "super_admin") ||
            matchedEntries[0];

          const existingPrimary = primaryEntry.user && typeof primaryEntry.user === "object" ? primaryEntry.user : {};
          const mergedMeta = mergeNonEmptyFields([
            existingPrimary,
            ...matchedEntries.filter((m) => m !== primaryEntry).map((m) => m.user),
          ]);

          const resolvedId = String(existingPrimary.id || "").trim() || "user-superadmin";
          const resolvedUsername = hasExplicitUsername
            ? targetUsername
            : normalizeAccountUsername(existingPrimary.username) || "adminsuper";

          // Gabungkan & bersihkan duplikat yang punya username sama (atau match set)
          for (const m of matchedEntries) {
            if (m === primaryEntry) continue;
            const dupId = String(m.user?.id || "").trim();
            if (dupId && dupId !== resolvedId) {
              removedDuplicateIds.push(dupId);
            }
          }

          const updatedUser = {
            ...existingPrimary,
            ...mergedMeta,
            id: resolvedId,
            username: resolvedUsername,
            fullName:
              String(body?.fullName || "").trim() ||
              String(mergedMeta.fullName || existingPrimary.fullName || "Super Admin PAC").trim(),
            role: "super_admin",
            isActive: true,
            passwordHash,
            passwordUpdatedAt: nowIso,
            updatedAt: nowIso,
          };
          delete updatedUser.password;
          delete updatedUser.password_hash;

          const keptIds = new Set([resolvedId]);
          const nextUsers = [];
          for (let i = 0; i < rawUsers.length; i++) {
            const cur = rawUsers[i];
            if (i === primaryEntry.idx) {
              nextUsers.push(updatedUser);
              continue;
            }
            if (matchedIndices.has(i)) continue;
            const curId = String(cur?.id || "").trim();
            const curUser = normalizeAccountUsername(cur?.username);
            if (curUser && curUser === resolvedUsername) {
              if (curId && curId !== resolvedId) removedDuplicateIds.push(curId);
              continue;
            }
            if (curId && keptIds.has(curId)) {
              continue;
            }
            if (curId) keptIds.add(curId);
            nextUsers.push(cur);
          }

          await writeCol(env, "users", nextUsers);
          await revokeUserSessions(env, resolvedId);
          for (const dupId of removedDuplicateIds) {
            await revokeUserSessions(env, dupId);
          }

          return withClearSessionCookie(
            request,
            json(request, env, {
              ok: true,
              created: false,
              id: updatedUser.id,
              username: updatedUser.username,
              role: updatedUser.role,
              removedDuplicateIds,
              updatedAt: updatedUser.passwordUpdatedAt,
              message:
                removedDuplicateIds.length > 0
                  ? `Password admin berhasil direset, ${removedDuplicateIds.length} record duplikat digabung/dihapus, dan sesi lama telah dicabut.`
                  : "Password admin berhasil direset dan sesi lama telah dicabut.",
            }),
            env
          );
        }

        return json(
          request,
          env,
          {
            ok: false,
            error:
              "Method Not Allowed (405). Endpoint /api/auth/admin-reset-password khusus metode POST.",
          },
          405,
          { Allow: "POST" }
        );
      }

      // 2. Auth: Me (selalu validasi terhadap data user terbaru di storage)
      if ((pathname === "/api/auth/me" || pathname === "/api/me") && request.method === "GET") {
        const session = await getSession(request, env);
        if (!session) {
          return json(request, env, { ok: false, authenticated: false, error: "Sesi tidak valid." }, 401);
        }
        const storedUsers = await readCol(env, "users");
        const usersList = Array.isArray(storedUsers) ? storedUsers : [];
        const matchedUser = usersList.find(
          (u) => String(u?.id || "").trim() === String(session.userId || "").trim()
        );
        if (usersList.length > 0 && (!matchedUser || isUserAccountDisabled(matchedUser))) {
          await destroySession(session.token, env);
          return withClearSessionCookie(
            request,
            json(request, env, { ok: false, authenticated: false, error: "Akun tidak aktif atau sesi dicabut." }, 401),
            env
          );
        }
        if (matchedUser) {
          const safeUser = toSafeUser(matchedUser);
          const canonicalRole = normalizeCanonicalRole(matchedUser.role);
          const liveScopeId = String(matchedUser.scopeId || matchedUser.targetUnitId || "").trim();
          return json(request, env, {
            ok: true,
            authenticated: true,
            user: {
              ...safeUser,
              canonicalRole,
              unitName: matchedUser.targetUnitName ? String(matchedUser.targetUnitName) : undefined,
              unitType: matchedUser.targetUnitType ? String(matchedUser.targetUnitType) : undefined,
            },
            role: canonicalRole,
            scopeId: liveScopeId,
            impersonatedBy: session.impersonatedBy || null,
          });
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
          impersonatedBy: session.impersonatedBy || null,
        });
      }

      if (pathname === "/api/auth/account" && request.method === "POST") {
        const session = await getSession(request,env);
        if (!session) return json(request,env,{ok:false,error:"Sesi tidak valid."},401);
        if (session.impersonatedBy) return json(request,env,{ok:false,error:"Kembali ke akun asli untuk mengubah kredensial."},403);
        const body = await request.json().catch(()=>null);
        const users = await readCol(env,"users");
        const i = Array.isArray(users)?users.findIndex(u=>String(u.id)===String(session.userId)):-1;
        if (i<0) return json(request,env,{ok:false,error:"Akun tidak ditemukan."},404);
        const old=users[i];
        if (isUserAccountDisabled(old) || !body?.currentPassword || !await verifyPassword(String(body.currentPassword),getStoredPassword(old))) return json(request,env,{ok:false,error:"Kata sandi saat ini tidak sesuai."},401);
        const next={...old};
        if (body.newUsername !== undefined) {
          const name=normalizeLoginIdentifier(body.newUsername);
          if (!/^[a-z0-9._-]{3,40}$/.test(name)) return json(request,env,{ok:false,error:"Username tidak valid."},400);
          if (users.some((u,j)=>j!==i&&normalizeLoginIdentifier(u.username)===name)) return json(request,env,{ok:false,error:"Username sudah digunakan."},409);
          next.username=name;
        }
        if (body.newFullName !== undefined) {const v=String(body.newFullName).trim();if(v.length<2||v.length>120)return json(request,env,{ok:false,error:"Nama tidak valid."},400);next.fullName=v;}
        if (body.newEmail !== undefined) {const v=String(body.newEmail).trim();if(v&&!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v))return json(request,env,{ok:false,error:"Email tidak valid."},400);next.email=v;}
        if (body.newPassword) {if(String(body.newPassword).length<6)return json(request,env,{ok:false,error:"Kata sandi minimal 6 karakter."},400);next.passwordHash=await hashPassword(String(body.newPassword));delete next.password;delete next.password_hash;next.passwordUpdatedAt=new Date().toISOString();}
        next.updatedAt=new Date().toISOString();
        const updated=[...users];updated[i]=next;
        const meta=await writeCol(env,"users",updated);
        await revokeUserSessions(env,old.id);
        const current=await createSession(env,next);
        return withSessionCookie(request,json(request,env,{ok:true,user:toSafeUser(next),token:current.token,...meta}),current.token,env);
      }
      if (pathname === "/api/auth/switch-role" && request.method === "POST") {
        const session=await getSession(request,env);
        if (!session) return json(request,env,{ok:false,error:"Sesi tidak valid."},401);
        const body=await request.json().catch(()=>null);
        const users=await readCol(env,"users");
        const rootId=session.impersonatedBy||session.userId;
        const root=Array.isArray(users)&&users.find(u=>String(u.id)===String(rootId));
        if (!root || isUserAccountDisabled(root) || normalizeCanonicalRole(root.role)!=="super_admin") return json(request,env,{ok:false,error:"Hanya Super Admin."},403);
        const target=users.find(u=>String(u.id)===String(body?.targetUserId));
        if (!target || isUserAccountDisabled(target)) return json(request,env,{ok:false,error:"Akun tujuan tidak aktif atau tidak ditemukan."},404);
        const next=await createSession(env,target,String(target.id)===String(rootId)?undefined:rootId);
        await destroySession(session.token,env);
        return withSessionCookie(request,json(request,env,{ok:true,user:toSafeUser(target),token:next.token,role:next.canonicalRole,scopeId:next.scopeId,impersonatedBy:next.impersonatedBy||null}),next.token,env);
      }

      // 3. Auth: Logout
      if (pathname === "/api/auth/logout" && request.method === "POST") {
        const tokens = extractBearerCandidates(request);
        for (const token of tokens) {
          await destroySession(token, env);
        }
        return withClearSessionCookie(request, json(request, env, { ok: true }), env, {
          includeClearSiteData: true,
        });
      }

      if (pathname === "/api/state/reset" && request.method === "POST") {
        return json(request,env,{ok:false,error:"Reset produksi dinonaktifkan. Buat cadangan dan gunakan prosedur pemulihan terkontrol."},403);
      }

      // 3b. Media Upload -> GAS Drive
      if (pathname === "/api/media/upload" && request.method === "POST") {
        const session = await getSession(request, env);
        if (!session) {
          return json(request, env, { ok: false, error: "Unauthorized" }, 401);
        }
        const gasUrl = String(env?.GAS_UPLOAD_URL || "").trim();
        const gasSecret = String(env?.GAS_UPLOAD_SECRET || "").trim();
        if (!gasUrl || !gasSecret || !isAllowedGasUrl(gasUrl)) {
          return json(
            request,
            env,
            {
              ok: false,
              code: "GAS_CONFIG_INVALID",
              error: "Konfigurasi upstream GAS_UPLOAD_URL atau GAS_UPLOAD_SECRET belum valid di server.",
            },
            503
          );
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
          folder === "sp-docs" ? new Set(["pdf", "jpg", "png", "webp"]) : new Set(["webp", "jpg", "png"]);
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
        const safeFilename = `${scopePart}-${entityId}-${Date.now()}.${ext}`;

        let gasRes;
        try {
          gasRes = await fetch(gasUrl, {
            method: "POST",
            redirect: "follow",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action: "upload_media",
              secret: gasSecret,
              folder,
              scopePart,
              entityId,
              filename: safeFilename,
              mimeType: mime,
              base64: btoa(binary),
            }),
          });
        } catch (fetchErr) {
          return json(
            request,
            env,
            {
              ok: false,
              code: "GAS_UPSTREAM_UNREACHABLE",
              error: `Gagal menghubungi upstream Google Apps Script: ${fetchErr?.message || "network error"}`,
            },
            502
          );
        }

        const rawText = await gasRes.text().catch(() => "");
        let gasData = null;
        try {
          gasData = rawText ? JSON.parse(rawText) : null;
        } catch {
          gasData = null;
        }

        if (!gasData || typeof gasData !== "object") {
          const preview = rawText.replace(/\s+/g, " ").trim().slice(0, 160);
          return json(
            request,
            env,
            {
              ok: false,
              code: "GAS_UPSTREAM_INVALID_RESPONSE",
              upstreamStatus: gasRes.status,
              error: `Upstream GAS mengembalikan respons non-JSON (HTTP ${gasRes.status}). Pastikan Web App Apps Script di-deploy dengan akses publik ("Anyone") dan URL /exec benar.${preview ? ` Cuplikan: ${preview}` : ""}`,
            },
            502
          );
        }

        if (!gasRes.ok || !gasData.ok) {
          const upstreamErr = String(gasData.error || "").trim();
          const isGasAuthErr =
            /unauthorized|secret|401|forbidden/i.test(upstreamErr) || gasRes.status === 401 || gasRes.status === 403;
          return json(
            request,
            env,
            {
              ok: false,
              code: isGasAuthErr ? "GAS_UPSTREAM_UNAUTHORIZED" : "GAS_UPSTREAM_ERROR",
              upstreamStatus: gasRes.status,
              error: isGasAuthErr
                ? `Upstream GAS menolak permintaan (${upstreamErr || `HTTP ${gasRes.status}`}). Periksa kecocokan secret GAS_UPLOAD_SECRET dan izin deploy Web App Apps Script.`
                : upstreamErr
                ? `Upstream GAS gagal (HTTP ${gasRes.status}): ${upstreamErr}`
                : `Upstream GAS gagal menyimpan media ke Google Drive (HTTP ${gasRes.status}).`,
            },
            502
          );
        }

        const fileId = String(gasData.fileId || "").trim();
        const safeUrl = isSafeHttpUrl(gasData.url)
          ? gasData.url
          : fileId
          ? `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w1280`
          : "";
        const safeViewUrl = isSafeHttpUrl(gasData.viewUrl)
          ? gasData.viewUrl
          : fileId
          ? `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/view?usp=sharing`
          : safeUrl;
        const safeDownloadUrl = isSafeHttpUrl(gasData.downloadUrl)
          ? gasData.downloadUrl
          : fileId
          ? `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`
          : "";

        return json(request, env, {
          ok: true,
          fileId,
          url: safeUrl,
          viewUrl: safeViewUrl,
          downloadUrl: safeDownloadUrl,
          name: String(gasData.name || file.name || safeFilename),
          mimeType: String(gasData.mimeType || mime),
          size: Number(gasData.size || file.size),
          folder,
          scopePart,
          visibility: folder === "sp-docs" ? "private" : "link_view",
          uploadedAt: String(gasData.uploadedAt || new Date().toISOString()),
        });
      }

      // 4a. State Version (selalu JSON + ETag, tidak jatuh ke SPA)
      if (pathname === "/api/version" && request.method === "GET") {
        const meta = await getStateMeta(env);
        const etag = `W/"ver-${meta.version}"`;
        if (parseEtagMatches(request.headers.get("If-None-Match"), etag)) {
          return new Response(null, {
            status: 304,
            headers: {
              ...buildCorsHeaders(request, env, "no-store"),
              ETag: etag,
              "X-State-Version": meta.version,
              "X-State-Updated-At": meta.updatedAt,
            },
          });
        }
        return json(
          request,
          env,
          { ok: true, version: meta.version, updatedAt: meta.updatedAt },
          200,
          {
            ETag: etag,
            "Cache-Control": "no-store",
            "X-State-Version": meta.version,
            "X-State-Updated-At": meta.updatedAt,
          }
        );
      }

      // 4b. Read State (ETag sinkron dengan role/scope + deletedIds)
      if (pathname === "/api/state" && request.method === "GET") {
        const session = await getSession(request, env);
        const meta = await getStateMeta(env);
        const roleTag = session
          ? isAdmin(session)
            ? `admin-${encodeURIComponent(session.userId)}`
            : `scope-${encodeURIComponent(session.scopeId || "none")}-${encodeURIComponent(session.userId)}`
          : "public";
        const etag = `W/"state-${meta.version}-${roleTag}"`;
        if (parseEtagMatches(request.headers.get("If-None-Match"), etag)) {
          return new Response(null, {
            status: 304,
            headers: {
              ...buildCorsHeaders(request, env, "private, no-cache"),
              ETag: etag,
              "X-State-Version": meta.version,
              "X-State-Updated-At": meta.updatedAt,
            },
          });
        }
        const tombstones = await readTombstones(env);
        const state = await buildStatePayload(env, session, tombstones);
        return json(
          request,
          env,
          {
            ok: true,
            version: meta.version,
            updatedAt: meta.updatedAt,
            state,
            sessionUserId: session?.userId || null,
            deletedIds: tombstones,
          },
          200,
          {
            ETag: etag,
            "Cache-Control": "private, no-store",
            "X-State-Version": meta.version,
            "X-State-Updated-At": meta.updatedAt,
          }
        );
      }

      if (pathname === "/api/notifications/dismiss" && request.method === "POST") {
        const session = await getSession(request,env);
        if (!session) return json(request,env,{ok:false,error:"Autentikasi diperlukan."},401);
        const body = await request.json().catch(()=>null);
        if (!Array.isArray(body?.ids)) return json(request,env,{ok:false,error:"ID notifikasi tidak valid."},400);
        const current = await getStateMeta(env);
        const data = await readCol(env,"notifications");
        const next = dismissNotifications(data,body.ids,session);
        const meta = await writeMultipleCols(env,[["notifications",next]],current.version);
        return json(request,env,{ok:true,...meta});
      }
      // 4c. Write State (POST / PUT / PATCH) & Layout Aliases
      const isStateWrite =
        (pathname === "/api/state" || LAYOUT_PATHS.has(pathname)) &&
        ["POST", "PUT", "PATCH"].includes(request.method);

      if (isStateWrite) {
        const session = await getSession(request, env);
        if (!session) {
          return json(request, env, { ok: false, error: "Autentikasi diperlukan (401)." }, 401);
        }
        const body = await request.json().catch(() => null);
        if (!body || typeof body !== "object") {
          return json(request, env, { ok: false, error: "Payload JSON tidak valid." }, 400);
        }

        // Optimistic concurrency check (version / If-Match / updatedAt)
        const currentMeta = await getStateMeta(env);
        const expectedVersion = parseExpectedVersionFromRequest(request, body);
        if (expectedVersion && currentMeta.version && expectedVersion !== String(currentMeta.version)) {
          return json(
            request,
            env,
            {
              ok: false,
              code: "STATE_VERSION_CONFLICT",
              error: "Konflik versi data: data di server lebih baru. Muat ulang / sinkronkan data sebelum menyimpan.",
              serverVersion: currentMeta.version,
              serverUpdatedAt: currentMeta.updatedAt,
            },
            409
          );
        }
        const expectedUpdatedAt = String(body.expectedUpdatedAt || body.baseUpdatedAt || "").trim();
        if (expectedUpdatedAt && currentMeta.updatedAt) {
          const clientTs = Date.parse(expectedUpdatedAt) || 0;
          const serverTs = Date.parse(currentMeta.updatedAt) || 0;
          if (clientTs > 0 && serverTs > 0 && clientTs < serverTs) {
            return json(
              request,
              env,
              {
                ok: false,
                code: "STATE_VERSION_CONFLICT",
                error: "Konflik timestamp: data di server lebih baru. Sinkronkan ulang sebelum menyimpan.",
                serverVersion: currentMeta.version,
                serverUpdatedAt: currentMeta.updatedAt,
              },
              409
            );
          }
        }

        const incomingState = body.state ?? body.collections ?? body;
        if (!incomingState || typeof incomingState !== "object" || Array.isArray(incomingState) || !STATE_KEYS.some(k => Object.hasOwn(incomingState,k))) return json(request,env,{ok:false,error:"Tidak ada koleksi valid."},400);
        const allowEmpty = Boolean(body.allowEmpty || body.deleteEmpty);
        const isSeedRequest = Boolean(body.isSeed);
        const clearFields = Array.isArray(body.clearFields) ? body.clearFields : [];
        const serverTombstones = await readTombstones(env);

        const toWrite = [];
        const syncMeta = { skippedStaleUserIds: [], removedDuplicateUserIds: [] };
        for (const key of STATE_KEYS) {
          if (!Object.prototype.hasOwnProperty.call(incomingState, key)) continue;
          if (ADMIN_ONLY_KEYS.has(key) && !isAdmin(session)) {
            return json(request, env, { ok: false, error: `Akses ditolak (403) untuk ${key}.` }, 403);
          }
          const writeCheck = canSessionWriteCollection(session, key);
          if (!writeCheck.ok) {
            return json(request, env, { ok: false, error: writeCheck.error }, 403);
          }

          const existing = await readCol(env, key);
          // Cegah payload seed menimpa koleksi yang sudah berisi data di database
          if (
            isSeedRequest &&
            ((Array.isArray(existing) && existing.length > 0) ||
              (existing && typeof existing === "object" && !Array.isArray(existing) && Object.keys(existing).length > 0))
          ) {
            continue;
          }
          let nextVal = incomingState[key];
          if (key !== "settings" && key !== "weights" && !Array.isArray(nextVal)) throw createHttpError(400,"Koleksi harus berupa array.");
          if (!isSuperAdmin(session) && !["logs","notifications"].includes(key)) {
            const old = Array.isArray(existing) ? existing : [];
            const incoming = Array.isArray(nextVal) ? nextVal : [];
            const oldIds = new Set(old.map(x=>String(x?.id)));
            if (Array.isArray(nextVal) && session.permissions?.canCreate === false && incoming.some(x=>!oldIds.has(String(x?.id)))) throw createHttpError(403,"Izin tambah dibatasi.");
            if (session.permissions?.canEdit === false && (!Array.isArray(nextVal) || incoming.some(x=>oldIds.has(String(x?.id))))) throw createHttpError(403,"Izin edit dibatasi.");
            if (Array.isArray(nextVal) && request.method !== "PATCH" && session.permissions?.canDelete === false && old.some(x=>!incoming.some(n=>String(n?.id)===String(x?.id)))) throw createHttpError(403,"Izin hapus dibatasi.");
          }


          if (key === "notifications") {
            const previousIds = new Set((Array.isArray(existing)?existing:[]).map(n=>String(n.id)));
            const units = await readCol(env,"units");
            for(const n of nextVal) if(!previousIds.has(String(n?.id)) && n?.targetUnitId && !(Array.isArray(units)&&units.some(u=>scopesMatch(u.id,n.targetUnitId)))) throw createHttpError(400,"Unit tujuan notifikasi tidak ditemukan.");
            nextVal = mergeNotificationUpdates(existing,nextVal,session);
          } else if (key === "logs") {
            if (!Array.isArray(nextVal)) throw createHttpError(400,"Format log tidak valid.");
            const old = Array.isArray(existing) ? existing : [];
            const ids = new Set(old.map(x=>String(x.id)));
            nextVal = [...nextVal.filter(x=>x?.id && !ids.has(String(x.id))).map(x=>({...x,userName:session.fullName||session.username,userRole:session.role})),...old].slice(0,1000);
          } else if (key === "users") {
            if (!Array.isArray(nextVal)) {
              return json(request, env, { ok: false, error: "Format koleksi users tidak valid." }, 400);
            }
            // Merge per-id & blokir overwrite field sensitif (passwordHash, role, isActive) via sync umum
            const merged = mergeUsersForGenericSync(existing, nextVal);
            const checkUsers = validateUsersMutationBySession(merged.users, existing, session);
            if (!checkUsers.ok) {
              return json(
                request,
                env,
                { ok: false, code: checkUsers.code, error: checkUsers.error },
                checkUsers.status || 403
              );
            }
            syncMeta.skippedStaleUserIds = merged.skippedStaleIds;
            syncMeta.removedDuplicateUserIds = merged.removedDuplicateIds;
            // Hash password hanya untuk akun BARU yang belum punya passwordHash
            const prevIds = new Set(
              (Array.isArray(existing) ? existing : []).map((u) => String(u?.id || "").trim())
            );
            const processed = [];
            for (const u of merged.users) {
              const uid = String(u?.id || "").trim();
              if (!prevIds.has(uid) && typeof u?.password === "string" && u.password.trim()) {
                const pwHash = await hashPassword(u.password.trim());
                const copy = { ...u, passwordHash: pwHash };
                delete copy.password;
                delete copy.password_hash;
                processed.push(copy);
              } else {
                const copy = { ...u };
                delete copy.password;
                delete copy.password_hash;
                processed.push(copy);
              }
            }
            nextVal = processed;
          } else if (key === "settings") {
            nextVal = mergeSettings(existing, nextVal, {
              replaceSettings: Boolean(body.replaceSettings),
              clearFields,
            });
          } else if (BRANCH_SCOPED_KEYS.has(key)) {
            nextVal = mergeBranchScopedCollection(key, existing, nextVal, session, request.method, { allowEmpty });
          } else if (Array.isArray(nextVal)) {
            nextVal = mergeArrayById(existing,nextVal);
          }

          if (Array.isArray(nextVal) && key !== "users") {
            nextVal = filterOutTombstones(key, nextVal, serverTombstones);
          }

          toWrite.push([key, nextVal]);
        }

        const result = await writeMultipleCols(env, toWrite, currentMeta.version);
        return json(request, env, {
          ok: true,
          version: result.version,
          updatedAt: result.updatedAt,
          savedKeys: result.savedKeys,
          skippedStaleUserIds: syncMeta.skippedStaleUserIds,
          removedDuplicateUserIds: syncMeta.removedDuplicateUserIds,
        });
      }

      // 4c-1. Idempotent Users Deduplication Cleanup (Khusus Super Admin)
      if (pathname === "/api/users/cleanup" && request.method === "POST") {
        const session = await getSession(request, env);
        if (!session) {
          return json(request, env, { ok: false, error: "Autentikasi diperlukan (401)." }, 401);
        }
        if (!isSuperAdmin(session)) {
          return json(
            request,
            env,
            { ok: false, error: "Akses ditolak (403): Hanya Super Admin yang dapat menjalankan cleanup akun." },
            403
          );
        }
        const storedUsers = await readCol(env, "users");
        const deduped = deduplicateUsersCollection(storedUsers);
        if (deduped.changed) {
          await writeCol(env, "users", deduped.users, { skipVersionBump: true });
          for (const dupId of deduped.removedIds) {
            await revokeUserSessions(env, dupId);
          }
          await bumpStateVersion(env);
        }
        const meta = await getStateMeta(env);
        return json(request, env, {
          ok: true,
          changed: deduped.changed,
          removedDuplicateIds: deduped.removedIds,
          totalUsers: deduped.users.length,
          version: meta.version,
          updatedAt: meta.updatedAt,
        });
      }

      // 4c-2. Update User Satuan: PUT/PATCH /api/users/:id
      const userUpdateMatch = pathname.match(/^\/api\/users\/([^/]+)$/);
      if (userUpdateMatch && (request.method === "PUT" || request.method === "PATCH")) {
        const session = await getSession(request, env);
        if (!session) {
          return json(request, env, { ok: false, error: "Autentikasi diperlukan (401)." }, 401);
        }
        if (!isSuperAdmin(session) && (!isAdmin(session) || !canSessionAccessTab(session, "user-management"))) {
          return json(
            request,
            env,
            { ok: false, error: "Akses ditolak (403): Anda tidak memiliki izin mengelola akun pengguna." },
            403
          );
        }

        const targetId = safeDecodeParam(userUpdateMatch[1]).trim();
        const body = await request.json().catch(() => null);
        if (!body || typeof body !== "object") {
          return json(request, env, { ok: false, error: "Format payload JSON tidak valid." }, 400);
        }

        const storedUsers = await readCol(env, "users");
        const users = Array.isArray(storedUsers) ? storedUsers : [];
        const idx = users.findIndex((u) => String(u?.id || "").trim() === targetId);
        if (idx === -1) {
          return json(request, env, { ok: false, error: "Akun pengguna tidak ditemukan." }, 404);
        }

        const existingUser = users[idx] && typeof users[idx] === "object" ? users[idx] : {};
        const prevRoleRaw = String(existingUser.role || "user_ranting").trim().toLowerCase();
        const prevRoleCanon = normalizeCanonicalRole(prevRoleRaw);
        const callerIsSuper = isSuperAdmin(session);

        if (!callerIsSuper && prevRoleCanon === "super_admin") {
          return json(
            request,
            env,
            { ok: false, error: "Akses ditolak (403): Hanya Super Admin yang dapat mengubah akun Super Admin." },
            403
          );
        }

        const hasRoleField = Object.prototype.hasOwnProperty.call(body, "role");
        const nextRoleRaw = hasRoleField
          ? String(body.role || "").trim().toLowerCase()
          : prevRoleRaw;
        if (!VALID_USER_ROLES.has(nextRoleRaw)) {
          return json(request, env, { ok: false, error: `Role "${nextRoleRaw}" tidak valid.` }, 400);
        }
        if (!callerIsSuper && normalizeCanonicalRole(nextRoleRaw) === "super_admin") {
          return json(
            request,
            env,
            { ok: false, error: "Akses ditolak (403): Hanya Super Admin yang dapat menetapkan peran Super Admin." },
            403
          );
        }

        const nextIsActive =
          body.isActive !== undefined ? Boolean(body.isActive) : existingUser.isActive !== false;

        // Cegah penurunan role / penonaktifan akun super_admin terakhir atau akun aktif sendiri
        const safety = validateSuperAdminSafety(users, existingUser, nextRoleRaw, nextIsActive, session);
        if (!safety.ok) {
          return json(
            request,
            env,
            { ok: false, code: safety.code, error: safety.error },
            safety.status || 409
          );
        }

        // Validasi username unik
        const nextUsername =
          body.username !== undefined
            ? normalizeAccountUsername(body.username)
            : normalizeAccountUsername(existingUser.username);
        if (!nextUsername) {
          return json(request, env, { ok: false, error: "Username tidak boleh kosong." }, 400);
        }
        const dupUser = users.find(
          (u, i) => i !== idx && normalizeAccountUsername(u?.username) === nextUsername
        );
        if (dupUser) {
          return json(
            request,
            env,
            {
              ok: false,
              code: "DUPLICATE_USERNAME",
              error: `Username "${nextUsername}" sudah digunakan oleh akun lain (${dupUser.fullName || dupUser.id}).`,
            },
            409
          );
        }

        const hasAccessChange =
          body.allowedTabs !== undefined ||
          body.restrictedTabs !== undefined ||
          body.permissions !== undefined ||
          body.accessNotes !== undefined;
        if (hasAccessChange && !callerIsSuper) {
          return json(
            request,
            env,
            { ok: false, error: "Akses ditolak (403): Hanya Super Admin yang dapat mengatur pembatasan akses per akun." },
            403
          );
        }

        const units = await readCol(env, "units");
        const unitInfo = resolveUnitAssignment(units, body, nextRoleRaw, existingUser);
        if (isBranchUserRole(nextRoleRaw) && !unitInfo.targetUnitId) {
          return json(
            request,
            env,
            { ok: false, error: "Unit Penugasan / Ranting wajib dipilih untuk role Ranting/PK." },
            400
          );
        }

        const nowIso = new Date().toISOString();
        const updatedUser = {
          ...existingUser,
          username: nextUsername,
          fullName:
            body.fullName !== undefined
              ? String(body.fullName || "").trim() || existingUser.fullName || nextUsername
              : existingUser.fullName,
          role: nextRoleRaw,
          isActive: nextIsActive,
          email:
            body.email !== undefined ? String(body.email || "").trim() || undefined : existingUser.email,
          phone:
            body.phone !== undefined ? String(body.phone || "").trim() || undefined : existingUser.phone,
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
        if (typeof body.password === "string" && body.password.trim().length > 0) {
          const cleanPw = body.password.trim();
          if (cleanPw.length < 4) {
            return json(request, env, { ok: false, error: "Kata sandi minimal 4 karakter." }, 400);
          }
          updatedUser.passwordHash = await hashPassword(cleanPw);
          updatedUser.passwordUpdatedAt = nowIso;
          passwordChanged = true;
        }
        delete updatedUser.password;
        delete updatedUser.password_hash;

        const nextUsers = [...users];
        nextUsers[idx] = updatedUser;
        await writeCol(env, "users", nextUsers, { skipVersionBump: true });
        const meta = await bumpStateVersion(env);

        const prevUsername = normalizeAccountUsername(existingUser.username);
        const prevScope = String(existingUser.scopeId || existingUser.targetUnitId || "").trim();
        const nextScope = String(updatedUser.scopeId || updatedUser.targetUnitId || "").trim();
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
          await revokeUserSessions(env, updatedUser.id);
        } else if (
          isSelf &&
          (identityOrAccessChanged ||
            String(updatedUser.fullName || "") !== String(existingUser.fullName || "") ||
            String(updatedUser.email || "") !== String(existingUser.email || ""))
        ) {
          if (passwordChanged) {
            await revokeUserSessions(env, updatedUser.id);
          } else {
            await destroySession(session.token, env);
          }
          const refreshed = await createSession(env, updatedUser, session.impersonatedBy);
          return withSessionCookie(
            request,
            json(request, env, {
              ok: true,
              token: refreshed.token,
              expiresAt: refreshed.expiresAt,
              user: toSafeUser(updatedUser),
              version: meta.version,
              updatedAt: meta.updatedAt,
              message: `Akun "${updatedUser.username}" berhasil diperbarui.`,
            }),
            refreshed.token,
            env
          );
        }

        return json(request, env, {
          ok: true,
          user: toSafeUser(updatedUser),
          version: meta.version,
          updatedAt: meta.updatedAt,
          message: `Akun "${updatedUser.username}" berhasil diperbarui.`,
        });
      }

      // 4d. Anti-Zombie Delete Satuan: DELETE /api/collections/:collection/:id
      const delMatch = pathname.match(/^\/api\/collections\/([^/]+)\/([^/]+)$/);
      if (delMatch && request.method === "DELETE") {
        const session = await getSession(request, env);
        if (!session) {
          return json(request, env, { ok: false, error: "Autentikasi diperlukan (401)." }, 401);
        }
        if (!isSuperAdmin(session) && (session.permissions?.readOnly || session.permissions?.canDelete === false)) return json(request,env,{ok:false,error:"Izin hapus dibatasi."},403);
        const rawCol = safeDecodeParam(delMatch[1]).toLowerCase();
        const collectionKey = VERIFICATION_TYPE_MAP[rawCol] || safeDecodeParam(delMatch[1]);
        const targetId = safeDecodeParam(delMatch[2]);
        if (!STATE_KEYS.includes(collectionKey) || ["settings","weights","logs","notifications"].includes(collectionKey)) {
          return json(request, env, { ok: false, error: "Koleksi tidak valid." }, 400);
        }
        if (ADMIN_ONLY_KEYS.has(collectionKey) && !isAdmin(session)) {
          return json(request, env, { ok: false, error: "Hanya Admin yang dapat menghapus data ini." }, 403);
        }
        const writeCheck = canSessionWriteCollection({...session,permissions:{...session.permissions,canEdit:true}}, collectionKey);
        if (!writeCheck.ok) {
          return json(request, env, { ok: false, error: writeCheck.error }, 403);
        }

        const base = await getStateMeta(env);
        const raw = await readCol(env,collectionKey);
        const list = Array.isArray(raw)?raw:[];
        const target = list.find((item) => String(item?.id || "") === targetId);
        if (!target) {
          return json(request, env, { ok: false, error: "Data tidak ditemukan." }, 404);
        }
        if (!isAdmin(session) && !scopesMatch(collectionKey === "units" ? target.id : getRecordScopeId(target), session.scopeId)) {
          return json(request, env, { ok: false, error: "Akses ditolak (403): Bukan milik unit Anda." }, 403);
        }

        if (collectionKey === "users" && (!isSuperAdmin(session) || normalizeCanonicalRole(target.role) === "super_admin" || String(target.id) === String(session.userId))) return json(request,env,{ok:false,error:"Akun dilindungi."},403);
        const nextList = list.filter((item) => String(item?.id || "") !== targetId);
        const tombstones=await readTombstones(env);
        const nextTombstones=[{collection:collectionKey,id:targetId,deletedAt:new Date().toISOString()},...tombstones.filter(t=>!(t.collection===collectionKey&&String(t.id)===targetId))].slice(0,MAX_TOMBSTONES);
        const meta=await writeMultipleCols(env,[[collectionKey,nextList],[TOMBSTONE_KEY,nextTombstones]],base.version);
        if(collectionKey==="users")await revokeUserSessions(env,targetId);

        return json(request, env, {
          ok: true,
          deletedId: targetId,
          collection: collectionKey,
          version: meta.version,
          updatedAt: meta.updatedAt,
        });
      }

      // 4e. Verifikasi Satuan Admin: POST/PATCH/PUT /api/sp-docs/:id/verify, /api/sp-docs/verify, dan /api/verifications/:type/:id
      const spVerifyByIdMatch = pathname.match(/^\/api\/sp-docs\/([^/]+)\/verify$/);
      const isSpVerifyBodyRoute = pathname === "/api/sp-docs/verify";
      const verMatch = pathname.match(/^\/api\/verifications\/([^/]+)\/([^/]+)$/);
      const isVerifyMethod =
        request.method === "POST" || request.method === "PATCH" || request.method === "PUT";
      if ((spVerifyByIdMatch || isSpVerifyBodyRoute || verMatch) && isVerifyMethod) {
        const session = await getSession(request, env);
        if (!session) {
          return json(request, env, { ok: false, error: "Autentikasi diperlukan (401)." }, 401);
        }
        if (!isAdmin(session)) {
          return json(request, env, { ok: false, error: "Hanya Admin/Super Admin yang dapat memverifikasi." }, 403);
        }
        if (isSessionReadOnly(session)) {
          return json(request, env, { ok: false, error: "Akses ditolak (403): Akun Anda dalam mode Baca Saja." }, 403);
        }
        const body = await request.json().catch(() => null);
        const rawType = verMatch
          ? safeDecodeParam(verMatch[1]).toLowerCase()
          : String(body?.type || "sp-docs").trim().toLowerCase();
        const collectionKey = VERIFICATION_TYPE_MAP[rawType];
        const targetId = spVerifyByIdMatch
          ? safeDecodeParam(spVerifyByIdMatch[1])
          : verMatch
          ? safeDecodeParam(verMatch[2])
          : String(body?.id || body?.docId || body?.recordId || "").trim();
        if (!collectionKey) {
          return json(request, env, { ok: false, error: `Tipe verifikasi "${rawType}" tidak valid.` }, 400);
        }
        if (!targetId) {
          return json(request, env, { ok: false, error: "ID item verifikasi wajib diisi." }, 400);
        }
        const parsedAction = parseVerificationAction(body?.action || body?.status || body?.decision);
        if (!parsedAction) {
          return json(request, env, { ok: false, error: "Status/aksi verifikasi tidak valid." }, 400);
        }

        if(!isSuperAdmin(session)&&session.permissions?.canEdit===false)return json(request,env,{ok:false,error:"Izin edit dibatasi."},403);
        const access=canSessionWriteCollection(session,collectionKey);
        if(!access.ok)return json(request,env,{ok:false,error:access.error},403);
        const base = await getStateMeta(env);
        const raw=await readCol(env,collectionKey);
        const list = Array.isArray(raw)?raw:[];
        const idx = list.findIndex((item) => String(item?.id || "") === targetId);
        if (idx === -1) {
          return json(
            request,
            env,
            { ok: false, error: `Data ${collectionKey} dengan ID "${targetId}" tidak ditemukan.` },
            404
          );
        }

        const nowIso = new Date().toISOString();
        const note = String(body?.note ?? body?.notes ?? body?.verifierNote ?? body?.reason ?? "").trim();
        const currentItem = list[idx];
        const updatedItem =
          collectionKey === "spDocs"
            ? {
                ...currentItem,
                status: parsedAction.status,
                verificationStatus: parsedAction.verificationStatus,
                spStatus: parsedAction.spStatus,
                needsRevision: parsedAction.needsRevision,
                verifierNote: note || currentItem.verifierNote || "",
                verificationNote: note || currentItem.verificationNote || "",
                verificationNotes: note || currentItem.verificationNotes || "",
                notes: note || currentItem.notes || "",
                verifiedBy: session.fullName || session.username,
                verifiedById: session.userId,
                verifiedAt: nowIso,
                updatedAt: nowIso,
              }
            : {
                ...currentItem,
                status: collectionKey === "units" || collectionKey === "activities" ? currentItem.status : parsedAction.status,
                verificationStatus: parsedAction.verificationStatus,
                needsRevision: parsedAction.needsRevision,
                verifierNote: note || currentItem.verifierNote || "",
                verificationNote: note || currentItem.verificationNote || "",
                notes: note || currentItem.notes || "",
                verifiedBy: session.fullName || session.username,
                verifiedById: session.userId,
                verifiedAt: nowIso,
                updatedAt: nowIso,
              };
        const nextList = [...list];
        nextList[idx] = updatedItem;
        const targetUnitId = collectionKey === "units" ? String(updatedItem.id||"") : getRecordScopeId(updatedItem);
        const isPacSp =
          collectionKey === "spDocs" &&
          (updatedItem.scopeLevel === "PAC" || updatedItem.unitId === "pac-dukun");
        const prevNotifs = Array.isArray(await readCol(env, "notifications"))
          ? await readCol(env, "notifications")
          : [];
        const notifItem = {
          id: `verif-${collectionKey}-${targetId}-${Date.now()}`,
          type: "verification",
          collection: collectionKey,
          recordId: targetId,
          status: parsedAction.status,
          targetUnitId: !isPacSp && targetUnitId ? targetUnitId : undefined,
          targetRole: isPacSp || !targetUnitId ? "admin_pac" : "operator_ranting",
          title:
            collectionKey === "spDocs"
              ? `Status SP: ${parsedAction.label}`
              : `Verifikasi ${collectionKey}: ${parsedAction.label}`,
          message: note
            ? `${updatedItem.spNumber || updatedItem.title || updatedItem.name || targetId} — ${note}`
            : `${updatedItem.spNumber || updatedItem.title || updatedItem.name || targetId} diperbarui menjadi ${parsedAction.label}.`,
          createdAt: nowIso,
          timestamp: nowIso.replace("T", " ").substring(0, 16),
          read: false,
          isRead: false,
          actionLink: collectionKey === "spDocs" ? "sp" : undefined,
        };
        const meta=await writeMultipleCols(env,[[collectionKey,nextList],["notifications",[notifItem,...prevNotifs]]],base.version);

        // Mirror non-blocking ke Google Sheets via GAS (data pac)
        if (ctx && typeof ctx.waitUntil === "function") {
          ctx.waitUntil(
            mirrorToSheet(env, "sync_verification", {
              collection: collectionKey,
              item: updatedItem,
              notification: notifItem,
            })
          );
        }

        return json(request, env, {
          ok: true,
          version: meta.version,
          updatedAt: meta.updatedAt,
          savedKeys: [collectionKey, "notifications"],
          type: rawType,
          collection: collectionKey,
          id: targetId,
          item: updatedItem,
          notification: notifItem,
        });
      }

      // 4c-4. Dedicated Display Order API (merge by ID — NEVER wipe officer/unit fields!)
      const isDisplayOrderPath =
        pathname === "/api/display-order" || pathname === "/api/state/display-order";

      if (isDisplayOrderPath && request.method === "GET") {
        const settingsObj = (await readCol(env, "settings")) || {};
        const offRaw = (await readCol(env, "officers")) || [];
        const unitsRaw = (await readCol(env, "units")) || [];
        const sortByOrder = (arr) =>
          (Array.isArray(arr) ? arr : [])
            .map((item, idx) => ({ item, idx }))
            .sort((a, b) => {
              const oa = Number(a.item?.displayOrder ?? a.item?.orderIndex ?? 9999);
              const ob = Number(b.item?.displayOrder ?? b.item?.orderIndex ?? 9999);
              return oa !== ob ? oa - ob : a.idx - b.idx;
            })
            .map((e) => e.item);

        const pacOfficers = sortByOrder(
          (Array.isArray(offRaw) ? offRaw : [])
            .filter((o) => !getRecordScopeId(o))
            .map((o) => normalizeRecordPhotos("officers", o))
        );
        const unitsSorted = sortByOrder(
          (Array.isArray(unitsRaw) ? unitsRaw : []).map((u) => normalizeRecordPhotos("units", u))
        );

        return json(
          request,
          env,
          {
            ok: true,
            sectionOrder: Array.isArray(settingsObj.sectionOrder) ? settingsObj.sectionOrder : [],
            navMenuLabels: settingsObj.navMenuLabels || {},
            sectionTitles: settingsObj.sectionTitles || {},
            landingLayout: settingsObj.landingLayout || {},
            officers: pacOfficers,
            units: unitsSorted,
            updatedAt: settingsObj.displayConfigUpdatedAt || null,
            updatedBy: settingsObj.displayConfigUpdatedBy || null,
          },
          200,
          { "Cache-Control": "no-store" }
        );
      }

      if (isDisplayOrderPath && (request.method === "POST" || request.method === "PUT")) {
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
              error:
                "Akses ditolak (403): Hanya super_admin atau admin_pac yang diizinkan mengubah urutan tampil.",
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
            { ok: false, error: "Akses ditolak (403): Akun Anda dibatasi mengubah tata letak." },
            403
          );
        }

        const body = await request.json().catch(() => null);
        if (!body || typeof body !== "object") {
          return json(request, env, { ok: false, error: "Payload JSON tidak valid." }, 400);
        }

        const cleanText = (v, maxLen = 200) =>
          String(v ?? "")
            .trim()
            .slice(0, maxLen);
        const ALLOWED_STATUSES = new Set(["AKTIF", "TIDAK_AKTIF", "PERLU_PERHATIAN"]);
        const inferType = (u) => {
          const t = String(u?.type || "").trim().toUpperCase();
          if (t === "KOMISARIAT" || t === "PK" || t.includes("KOMISARIAT")) return "KOMISARIAT";
          if (t === "RANTING" || t === "PR" || t.includes("RANTING")) return "RANTING";
          const idLow = String(u?.id || "").trim().toLowerCase();
          if (idLow.startsWith("pk-") || idLow.startsWith("komisariat-")) return "KOMISARIAT";
          const nameLow = `${u?.name || ""} ${u?.villageOrSchool || ""}`.toLowerCase();
          if (
            /^pk[\s.-]/i.test(String(u?.name || "").trim()) ||
            /\b(komisariat|smk|sma|ma\s|mts|smp|sekolah|madrasah|pesantren|ponpes)\b/i.test(nameLow)
          ) {
            return "KOMISARIAT";
          }
          return "RANTING";
        };
        const inferOrg = (o) => {
          const rawOrg = String(o?.organization || "").trim().toUpperCase();
          if (rawOrg === "IPPNU") return "IPPNU";
          if (rawOrg === "IPNU") return "IPNU";
          const pos = String(o?.position || "");
          if (/\bippnu\b/i.test(pos)) return "IPPNU";
          if (/\bipnu\b/i.test(pos)) return "IPNU";
          return String(o?.gender || "").toUpperCase() === "P" ? "IPPNU" : "IPNU";
        };

        const updatedAt = new Date().toISOString();
        const updatedBy = session.fullName || session.username || "Admin";
        const currentSettings = (await readCol(env, "settings")) || {};
        const offRaw = await readCol(env, "officers");
        const unitsRaw = await readCol(env, "units");
        let nextOfficers = Array.isArray(offRaw) ? [...offRaw] : [];
        let nextUnits = Array.isArray(unitsRaw) ? [...unitsRaw] : [];

        const nextSettings = {
          ...currentSettings,
          ...(Array.isArray(body.sectionOrder) ? { sectionOrder: body.sectionOrder } : {}),
          navMenuLabels: {
            ...(currentSettings.navMenuLabels || {}),
            ...(body.navMenuLabels && typeof body.navMenuLabels === "object" ? body.navMenuLabels : {}),
          },
          sectionTitles: {
            ...(currentSettings.sectionTitles || {}),
            ...(body.sectionTitles && typeof body.sectionTitles === "object" ? body.sectionTitles : {}),
          },
          ...(body.landingLayout && typeof body.landingLayout === "object"
            ? {
                landingLayout: {
                  ...(currentSettings.landingLayout || {}),
                  ...body.landingLayout,
                },
              }
            : {}),
          displayConfigUpdatedAt: updatedAt,
          displayConfigUpdatedBy: updatedBy,
        };

        if (Array.isArray(body.officers)) {
          const patchMap = new Map();
          body.officers.forEach((entry, idx) => {
            const id = cleanText(entry?.id, 120);
            if (!id) return;
            const n = Number(entry?.displayOrder ?? entry?.orderIndex);
            const order = Number.isFinite(n) && n >= 1 ? Math.round(n) : idx + 1;
            patchMap.set(id, { ...entry, order });
          });
          nextOfficers = nextOfficers.map((o) => {
            if (!o || typeof o !== "object") return o;
            if (getRecordScopeId(o)) return o;
            const patch = patchMap.get(String(o.id || "").trim());
            const org = inferOrg(o);
            if (!patch) return { ...o, organization: org };
            return {
              ...o,
              organization: org,
              fullName: cleanText(patch.fullName, 140) || o.fullName,
              position: cleanText(patch.position, 140) || o.position,
              nia: patch.nia !== undefined ? cleanText(patch.nia, 64) : o.nia,
              displayOrder: patch.order,
              orderIndex: patch.order,
            };
          });
        }

        const sortByOrder = (arr) =>
          (Array.isArray(arr) ? arr : [])
            .map((item, idx) => ({ item, idx }))
            .sort((a, b) => {
              const oa = Number(a.item?.displayOrder ?? a.item?.orderIndex ?? 9999);
              const ob = Number(b.item?.displayOrder ?? b.item?.orderIndex ?? 9999);
              return oa !== ob ? oa - ob : a.idx - b.idx;
            })
            .map((e) => e.item);

        const sortedPac = sortByOrder(nextOfficers.filter((o) => !getRecordScopeId(o)));
        if (sortedPac.length > 0) {
          nextSettings.pacOfficersSlider = sortedPac.map((o) => {
            const org = inferOrg(o);
            const fallbackAvatar =
              org === "IPPNU" ? "/images/avatar-ippnu.svg" : "/images/avatar-ipnu.svg";
            const resolvedPhoto = resolvePhotoAlias(o, false);
            return {
              id: `slide-${o.id}`,
              name: o.fullName,
              position: o.position,
              organization: org,
              photo: resolvedPhoto || fallbackAvatar,
              quote: o.bio || o.description || `Pengurus Harian PAC ${org} Kecamatan Dukun`,
            };
          });
        }

        const renamedUnits = new Map();
        if (Array.isArray(body.units)) {
          const patchMap = new Map();
          body.units.forEach((entry, idx) => {
            const id = cleanText(entry?.id, 120);
            if (!id) return;
            const n = Number(entry?.displayOrder ?? entry?.orderIndex);
            const order = Number.isFinite(n) && n >= 1 ? Math.round(n) : idx + 1;
            patchMap.set(id, { ...entry, order });
          });
          nextUnits = nextUnits.map((u) => {
            if (!u || typeof u !== "object") return u;
            const uid = String(u.id || "").trim();
            const safeType = inferType(u);
            const patch = patchMap.get(uid);
            if (!patch) return { ...u, type: safeType };
            const nextName = cleanText(patch.name, 140) || u.name;
            const nextVillage =
              patch.villageOrSchool !== undefined
                ? cleanText(patch.villageOrSchool, 140) || u.villageOrSchool
                : u.villageOrSchool;
            const rawStatus = cleanText(patch.activeStatus, 32).toUpperCase();
            const nextStatus = ALLOWED_STATUSES.has(rawStatus) ? rawStatus : u.activeStatus;
            if (nextName !== u.name) renamedUnits.set(uid, nextName);
            return {
              ...u,
              type: safeType,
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
        const writes = [
          ["settings", nextSettings],
          ["officers", nextOfficers],
          ["units", sortedUnits],
        ];

        if (renamedUnits.size > 0) {
          nextOfficers = nextOfficers.map((o) => {
            const uid = getRecordScopeId(o);
            return uid && renamedUnits.has(uid) ? { ...o, unitName: renamedUnits.get(uid) } : o;
          });
          writes[1] = ["officers", nextOfficers];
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
              if (changed) writes.push([relKey, nextRel]);
            }
          }
        }

        const result = await writeMultipleCols(env, writes);
        return json(
          request,
          env,
          {
            ok: true,
            version: result.version,
            updatedAt: result.updatedAt,
            updatedBy,
            settings: nextSettings,
            officers: nextOfficers,
            units: sortedUnits,
          },
          200,
          { "Cache-Control": "no-store" }
        );
      }

      // 4d. Detail Pengurus by ID / NIA / Slug
      const officerDetailMatch = pathname.match(/^\/api\/officers\/([^/]+)$/);
      if (officerDetailMatch && request.method === "GET") {
        let rawId = officerDetailMatch[1] || "";
        try {
          rawId = decodeURIComponent(rawId);
        } catch {
          // keep raw segment
        }
        rawId = rawId.trim();
        const lowerId = rawId.toLowerCase();
        const normNia = lowerId.replace(/[^a-z0-9]/g, "");
        const slug = slugifyId(rawId);
        const session = await getSession(request, env);

        const colOfficers = await readCol(env, "officers");
        const pool = Array.isArray(colOfficers) ? colOfficers : [];

        const matchesOfficer = (o) => {
          const oId = String(o?.id || "").trim();
          const oName = String(o?.fullName || o?.full_name || "").trim();
          const oNia = String(o?.nia || "").toLowerCase().replace(/[^a-z0-9]/g, "");
          return (
            oId.toLowerCase() === lowerId ||
            (slug && slugifyId(oId) === slug) ||
            (normNia && oNia && oNia === normNia) ||
            oName.toLowerCase() === lowerId ||
            (slug && oName && slugifyId(oName) === slug)
          );
        };

        let matched = pool.find(matchesOfficer) || null;

        if (!matched) {
          const settingsObj = await readCol(env, "settings");
          const slider = Array.isArray(settingsObj?.pacOfficersSlider)
            ? settingsObj.pacOfficersSlider
            : [];
          const matchedSlide = slider.find((slide) => {
            const rawSlideId = String(slide?.id || "").trim();
            const cleanSlideId = rawSlideId.replace(/^slide-/i, "");
            const sName = String(slide?.name || "").trim();
            return (
              rawSlideId.toLowerCase() === lowerId ||
              cleanSlideId.toLowerCase() === lowerId ||
              (slug && slugifyId(cleanSlideId) === slug) ||
              sName.toLowerCase() === lowerId ||
              (slug && sName && slugifyId(sName) === slug)
            );
          });
          if (matchedSlide) {
            const slidePhoto = normalizeDriveImageUrl(matchedSlide.photo || "");
            matched = {
              id: String(matchedSlide.id || "").replace(/^slide-/i, ""),
              fullName: matchedSlide.name || "",
              position: matchedSlide.position || "",
              organization: matchedSlide.organization || "",
              photoUrl: slidePhoto,
              avatar: slidePhoto,
              bio: matchedSlide.quote || "",
              description: matchedSlide.quote || "",
              status: "Aktif",
            };
          }
        }

        if (!matched) {
          return json(request, env, { ok: false, error: "Pengurus tidak ditemukan" }, 404);
        }

        const unitScope = getRecordScopeId(matched);
        if (unitScope && session && !isAdmin(session) && !scopesMatch(unitScope, session.scopeId)) {
          return json(request, env, { ok: false, error: "Akses ditolak (403)" }, 403);
        }

        return json(request, env, { ok: true, officer: normalizeRecordPhotos("officers", matched) }, 200, {
          "Cache-Control": "no-store",
        });
      }

      // 5. Fallback API 404 (jangan pernah kembalikan HTML SPA untuk /api/*)
      if (pathname.startsWith("/api/")) {
        return json(
          request,
          env,
          {
            ok: false,
            error: `Endpoint API tidak ditemukan: ${request.method} ${pathname} (HTTP 404).`,
          },
          404
        );
      }

      if (env?.ASSETS && typeof env.ASSETS.fetch === "function") {
        const assetRes = await env.ASSETS.fetch(request);
        return withPhasedAppSecurityHeaders(request, env, assetRes);
      }

      return new Response("Not found", { status: 404 });
    } catch (err) {
      const status = Number(err?.status) || 500;
      return json(request, env, { ok: false, error: err?.message || "Internal Worker Error" }, status);
    }
  },
};
