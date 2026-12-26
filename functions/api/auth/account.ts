import type { PagesContext } from '../_types';
import {
  buildCorsHeaders,
  buildSessionCookie,
  createSession,
  destroySession,
  extractBearerToken,
  getSession,
  getStoredPassword,
  hashPasswordPbkdf2,
  isAdminSession,
  isUserAccountDisabled,
  jsonResponse,
  normalizeLoginIdentifier,
  readCollection,
  revokeUserSessions,
  toSafePublicUser,
  verifyPassword,
  withSetCookieHeader,
  writeCollection,
} from '../_auth';

interface UpdateAccountBody {
  currentPassword?: string;
  newUsername?: string;
  newFullName?: string;
  newEmail?: string;
  newPassword?: string;
}

export async function onRequestOptions(context: PagesContext) {
  return new Response(null, {
    status: 204,
    headers: buildCorsHeaders(context.request, context.env),
  });
}

export async function onRequestPost(context: PagesContext) {
  const { request, env } = context;
  const session = await getSession(request, env);
  if (!session) {
    return jsonResponse(request, { ok: false, error: 'Autentikasi diperlukan (401).' }, 401, env);
  }

  if (!isAdminSession(session)) {
    return jsonResponse(
      request,
      {
        ok: false,
        error: 'Akses ditolak (403): Hanya super_admin atau admin_pac yang dapat mengubah pengaturan akun.',
      },
      403,
      env
    );
  }

  let body: UpdateAccountBody;
  try {
    body = (await request.json()) as UpdateAccountBody;
  } catch {
    return jsonResponse(request, { ok: false, error: 'Format permintaan tidak valid.' }, 400, env);
  }

  try {
    const currentPassword = String(body?.currentPassword ?? '');
    if (!currentPassword) {
      return jsonResponse(
        request,
        { ok: false, error: 'Kata sandi saat ini wajib diisi untuk verifikasi.' },
        400,
        env
      );
    }

    const users = await readCollection(env, 'users');
    if (!Array.isArray(users) || users.length === 0) {
      return jsonResponse(
        request,
        { ok: false, error: 'Data akun belum tersedia di server.' },
        404,
        env
      );
    }

    const idx = users.findIndex((u: any) => String(u?.id || '').trim() === session.userId);
    if (idx === -1) {
      return jsonResponse(request, { ok: false, error: 'Akun pengguna tidak ditemukan.' }, 404, env);
    }

    const target = users[idx];
    if (isUserAccountDisabled(target)) {
      return jsonResponse(request, { ok: false, error: 'Akun sedang dinonaktifkan.' }, 403, env);
    }

    const storedPw = getStoredPassword(target);
    const isCurrentValid = await verifyPassword(currentPassword, storedPw);
    if (!isCurrentValid) {
      return jsonResponse(
        request,
        { ok: false, error: 'Kata sandi saat ini tidak sesuai.' },
        401,
        env
      );
    }

    const updatedUser: any = { ...target };
    let hasChanges = false;

    if (body.newUsername !== undefined) {
      const cleanUsername = normalizeLoginIdentifier(body.newUsername);
      if (!/^[a-z0-9._-]{3,40}$/.test(cleanUsername)) {
        return jsonResponse(
          request,
          {
            ok: false,
            error: 'Username baru harus 3–40 karakter (huruf kecil, angka, titik, garis bawah, atau tanda hubung).',
          },
          400,
          env
        );
      }
      const duplicateUsername = users.some(
        (u: any, i: number) =>
          i !== idx && normalizeLoginIdentifier(u?.username) === cleanUsername
      );
      if (duplicateUsername) {
        return jsonResponse(
          request,
          { ok: false, error: 'Username tersebut sudah digunakan oleh akun lain.' },
          409,
          env
        );
      }
      if (cleanUsername !== normalizeLoginIdentifier(target.username)) {
        updatedUser.username = cleanUsername;
        hasChanges = true;
      } else {
        updatedUser.username = cleanUsername;
      }
    }

    if (body.newFullName !== undefined) {
      const cleanName = String(body.newFullName || '').trim().slice(0, 120);
      if (cleanName.length < 2) {
        return jsonResponse(
          request,
          { ok: false, error: 'Nama lengkap minimal 2 karakter.' },
          400,
          env
        );
      }
      if (cleanName !== String(target.fullName || '').trim()) {
        updatedUser.fullName = cleanName;
        hasChanges = true;
      }
    }

    if (body.newEmail !== undefined) {
      const cleanEmail = normalizeLoginIdentifier(body.newEmail);
      if (cleanEmail) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
          return jsonResponse(
            request,
            { ok: false, error: 'Format alamat email tidak valid.' },
            400,
            env
          );
        }
        const duplicateEmail = users.some(
          (u: any, i: number) =>
            i !== idx && normalizeLoginIdentifier(u?.email) === cleanEmail
        );
        if (duplicateEmail) {
          return jsonResponse(
            request,
            { ok: false, error: 'Email tersebut sudah terdaftar pada akun lain.' },
            409,
            env
          );
        }
      }
      if (cleanEmail !== normalizeLoginIdentifier(target.email)) {
        updatedUser.email = cleanEmail;
        hasChanges = true;
      }
    }

    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    let passwordChanged = false;
    if (newPassword.length > 0) {
      if (newPassword.length < 6) {
        return jsonResponse(
          request,
          { ok: false, error: 'Kata sandi baru minimal 6 karakter.' },
          400,
          env
        );
      }
      updatedUser.passwordHash = await hashPasswordPbkdf2(newPassword);
      updatedUser.passwordUpdatedAt = new Date().toISOString();
      delete updatedUser.password;
      delete updatedUser.password_hash;
      passwordChanged = true;
      hasChanges = true;
    }

    if (!hasChanges) {
      return jsonResponse(
        request,
        { ok: false, error: 'Tidak ada perubahan data akun yang disimpan.' },
        400,
        env
      );
    }

    const nextUsers = [...users];
    nextUsers[idx] = updatedUser;
    await writeCollection(env, 'users', nextUsers);

    const oldToken = extractBearerToken(request);
    if (passwordChanged) {
      await revokeUserSessions(env, String(target.id));
    } else if (oldToken) {
      await destroySession(oldToken, env);
    }

    const nextSession = await createSession(env, updatedUser, session.impersonatedBy);

    const resp = jsonResponse(
      request,
      {
        ok: true,
        token: nextSession.token,
        expiresAt: nextSession.expiresAt,
        user: toSafePublicUser(updatedUser),
      },
      200,
      env
    );
    return withSetCookieHeader(resp, buildSessionCookie(request, nextSession.token, env));
  } catch (error: any) {
    return jsonResponse(
      request,
      { ok: false, error: error?.message || 'Gagal memperbarui pengaturan akun.' },
      500,
      env
    );
  }
}
