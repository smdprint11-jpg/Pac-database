import type { PagesContext } from '../_types';
import {
  buildCorsHeaders,
  canSessionAccessTab,
  getKv,
  getSession,
  hashPasswordPbkdf2,
  isAdminSession,
  isSuperAdminSession,
  jsonResponse,
  normalizeCanonicalRole,
  normalizeLoginIdentifier,
  readCollection,
  revokeUserSessions,
  safeDecodeParam,
  toSafePublicUser,
  writeCollection,
} from '../_auth';

const VALID_USER_ROLES = new Set([
  'super_admin',
  'admin_pac',
  'operator_ranting',
  'user_ranting',
  'user_pk',
]);

function normUsername(value: unknown): string {
  return normalizeLoginIdentifier(value ?? '').replace(/^@+/, '');
}

function isBranchUserRole(role: string): boolean {
  return role === 'operator_ranting' || role === 'user_ranting' || role === 'user_pk';
}

function resolveUnitAssignment(units: unknown, input: any, role: string, existingUser: any) {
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
    scopeId: isBranchUserRole(role) ? finalUnitId : undefined,
  };
}

async function handleUpdateUser(context: PagesContext) {
  const { request, env, params } = context;
  const session = await getSession(request, env);
  if (!session) {
    return jsonResponse(request, { ok: false, error: 'Autentikasi diperlukan (401).' }, 401, env);
  }
  const callerIsSuper = isSuperAdminSession(session);
  if (!callerIsSuper && (!isAdminSession(session) || !canSessionAccessTab(session, 'user-management'))) {
    return jsonResponse(
      request,
      { ok: false, error: 'Akses ditolak (403): Anda tidak memiliki izin mengelola akun pengguna.' },
      403,
      env
    );
  }

  const targetId = safeDecodeParam(params?.id || '').trim();
  const body = (await request.json().catch(() => null)) as Record<string, any> | null;
  if (!body || typeof body !== 'object') {
    return jsonResponse(request, { ok: false, error: 'Format payload JSON tidak valid.' }, 400, env);
  }

  const storedUsers = await readCollection(env, 'users');
  const users = Array.isArray(storedUsers) ? storedUsers : [];
  const idx = users.findIndex((u: any) => String(u?.id || '').trim() === targetId);
  if (idx === -1) {
    return jsonResponse(request, { ok: false, error: 'Akun pengguna tidak ditemukan.' }, 404, env);
  }

  const existingUser = users[idx] && typeof users[idx] === 'object' ? users[idx] : {};
  const prevRoleRaw = String(existingUser.role || 'user_ranting').trim().toLowerCase();
  const prevRoleCanon = normalizeCanonicalRole(prevRoleRaw);

  if (!callerIsSuper && prevRoleCanon === 'super_admin') {
    return jsonResponse(
      request,
      { ok: false, error: 'Akses ditolak (403): Hanya Super Admin yang dapat mengubah akun Super Admin.' },
      403,
      env
    );
  }

  const nextRoleRaw = Object.prototype.hasOwnProperty.call(body, 'role')
    ? String(body.role || '').trim().toLowerCase()
    : prevRoleRaw;
  if (!VALID_USER_ROLES.has(nextRoleRaw)) {
    return jsonResponse(request, { ok: false, error: `Role "${nextRoleRaw}" tidak valid.` }, 400, env);
  }
  if (!callerIsSuper && normalizeCanonicalRole(nextRoleRaw) === 'super_admin') {
    return jsonResponse(
      request,
      { ok: false, error: 'Akses ditolak (403): Hanya Super Admin yang dapat menetapkan peran Super Admin.' },
      403,
      env
    );
  }

  const nextIsActive = body.isActive !== undefined ? Boolean(body.isActive) : existingUser.isActive !== false;
  if (prevRoleCanon === 'super_admin') {
    const isSelf =
      String(existingUser.id || '').trim() === String(session.userId || '').trim() ||
      normUsername(existingUser.username) === normUsername(session.username);
    const isDemoting = normalizeCanonicalRole(nextRoleRaw) !== 'super_admin';
    const wasActive = existingUser.isActive !== false;
    const isDeactivating = wasActive && !nextIsActive;

    if (isDemoting && isSelf) {
      return jsonResponse(
        request,
        {
          ok: false,
          code: 'CANNOT_DEMOTE_SELF',
          error: 'Role akun Super Admin yang sedang aktif Anda gunakan tidak dapat diturunkan.',
        },
        400,
        env
      );
    }
    if (isDeactivating && isSelf) {
      return jsonResponse(
        request,
        {
          ok: false,
          code: 'CANNOT_DEACTIVATE_SELF',
          error: 'Akun yang sedang aktif Anda gunakan tidak dapat dinonaktifkan.',
        },
        400,
        env
      );
    }
    const allSuper = users.filter((u: any) => normalizeCanonicalRole(u?.role) === 'super_admin');
    const activeSuper = allSuper.filter((u: any) => u?.isActive !== false);
    if (isDemoting && ((wasActive && activeSuper.length <= 1) || allSuper.length <= 1)) {
      return jsonResponse(
        request,
        {
          ok: false,
          code: 'LAST_SUPER_ADMIN',
          error: 'Tidak dapat menurunkan role akun Super Admin terakhir. Minimal harus ada satu akun Super Admin aktif.',
        },
        409,
        env
      );
    }
    if (isDeactivating && activeSuper.length <= 1) {
      return jsonResponse(
        request,
        {
          ok: false,
          code: 'LAST_SUPER_ADMIN',
          error: 'Tidak dapat menonaktifkan akun Super Admin terakhir. Minimal harus ada satu akun Super Admin aktif.',
        },
        409,
        env
      );
    }
  }

  const nextUsername =
    body.username !== undefined ? normUsername(body.username) : normUsername(existingUser.username);
  if (!nextUsername) {
    return jsonResponse(request, { ok: false, error: 'Username tidak boleh kosong.' }, 400, env);
  }
  const dupUser = users.find((u: any, i: number) => i !== idx && normUsername(u?.username) === nextUsername);
  if (dupUser) {
    return jsonResponse(
      request,
      {
        ok: false,
        code: 'DUPLICATE_USERNAME',
        error: `Username "${nextUsername}" sudah digunakan oleh akun lain (${dupUser.fullName || dupUser.id}).`,
      },
      409,
      env
    );
  }

  const hasAccessChange =
    body.allowedTabs !== undefined ||
    body.restrictedTabs !== undefined ||
    body.permissions !== undefined ||
    body.accessNotes !== undefined;
  if (hasAccessChange && !callerIsSuper) {
    return jsonResponse(
      request,
      { ok: false, error: 'Akses ditolak (403): Hanya Super Admin yang dapat mengatur pembatasan akses per akun.' },
      403,
      env
    );
  }

  const units = await readCollection(env, 'units');
  const unitInfo = resolveUnitAssignment(units, body, nextRoleRaw, existingUser);
  if (isBranchUserRole(nextRoleRaw) && !unitInfo.targetUnitId) {
    return jsonResponse(
      request,
      { ok: false, error: 'Unit Penugasan / Ranting wajib dipilih untuk role Ranting/PK.' },
      400,
      env
    );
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
      return jsonResponse(request, { ok: false, error: 'Kata sandi minimal 4 karakter.' }, 400, env);
    }
    updatedUser.passwordHash = await hashPasswordPbkdf2(cleanPw);
    updatedUser.passwordUpdatedAt = nowIso;
    passwordChanged = true;
  }
  delete updatedUser.password;
  delete updatedUser.password_hash;

  const nextUsers = [...users];
  nextUsers[idx] = updatedUser;
  await writeCollection(env, 'users', nextUsers);

  const kv = getKv(env);
  let nextVersion = String(Date.now());
  if (kv) {
    const curVer = Number((await kv.get('state_version')) || '1');
    nextVersion = String((Number.isFinite(curVer) ? curVer : 1) + 1);
    await kv.put('state_version', nextVersion);
  }

  const isSelf =
    String(updatedUser.id) === String(session.userId) ||
    normUsername(updatedUser.username) === normUsername(session.username);
  if (!isSelf && (passwordChanged || !nextIsActive || prevRoleRaw !== nextRoleRaw)) {
    await revokeUserSessions(env, String(updatedUser.id));
  }

  return jsonResponse(
    request,
    {
      ok: true,
      user: toSafePublicUser(updatedUser),
      version: nextVersion,
      updatedAt: nowIso,
      message: `Akun "${updatedUser.username}" berhasil diperbarui.`,
    },
    200,
    env
  );
}

export async function onRequestOptions(context: PagesContext) {
  return new Response(null, { status: 204, headers: buildCorsHeaders(context.request, context.env) });
}

export async function onRequestPut(context: PagesContext) {
  return handleUpdateUser(context);
}

export async function onRequestPatch(context: PagesContext) {
  return handleUpdateUser(context);
}
