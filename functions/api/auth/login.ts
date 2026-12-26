import type { PagesContext } from '../_types';
import {
  buildCorsHeaders,
  buildSessionCookie,
  createSession,
  getStoredPassword,
  hashPasswordPbkdf2,
  isUserAccountDisabled,
  jsonResponse,
  matchesUserRecord,
  needsPasswordRehash,
  normalizeLoginIdentifier,
  readCollection,
  toSafePublicUser,
  verifyPassword,
  withSetCookieHeader,
  writeCollection,
} from '../_auth';

export async function onRequestOptions(context: PagesContext) {
  return new Response(null, { status: 204, headers: buildCorsHeaders(context.request, context.env) });
}

export async function onRequestPost(context: PagesContext) {
  const { request, env } = context;
  let body: { username?: string; email?: string; id?: string; identifier?: string; password?: string };
  try {
    body = (await request.json()) as {
      username?: string;
      email?: string;
      id?: string;
      identifier?: string;
      password?: string;
    };
  } catch {
    return jsonResponse(request, { ok: false, error: 'Format permintaan tidak valid.' }, 400, env);
  }

  try {
    const cleanUser = normalizeLoginIdentifier(
      body?.username || body?.email || body?.id || body?.identifier
    );
    const password = String(body?.password ?? '');
    const authDebug = String((env as any)?.DEV_AUTH_DEBUG || '').trim() === '1';

    if (!cleanUser || !password) {
      return jsonResponse(
        request,
        { ok: false, error: 'Username dan password wajib diisi.' },
        400,
        env
      );
    }

    let users = await readCollection(env, 'users');
    if (!Array.isArray(users) || users.length === 0) {
      const bootUser = String((env as any)?.BOOTSTRAP_ADMIN_USER || '').trim();
      const bootPass = String((env as any)?.BOOTSTRAP_ADMIN_PASS || '');
      if (bootUser && bootPass.length >= 6) {
        const nowIso = new Date().toISOString();
        const seeded = {
          id: `user-super-admin-boot-${Date.now()}`,
          username: normalizeLoginIdentifier(bootUser),
          fullName: 'Super Admin PAC',
          role: 'super_admin',
          isActive: true,
          passwordHash: await hashPasswordPbkdf2(bootPass),
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        await writeCollection(env, 'users', [seeded]);
        users = [seeded];
      } else {
        return jsonResponse(
          request,
          authDebug
            ? { ok: false, error: 'Data akun belum tersedia di server.', reason: 'empty_users' }
            : { ok: false, error: 'Data akun belum tersedia di server.' },
          401,
          env
        );
      }
    }

    const userIndex = users.findIndex((u: any) => matchesUserRecord(u, cleanUser));
    if (userIndex === -1) {
      return jsonResponse(
        request,
        authDebug
          ? { ok: false, error: 'Username atau password salah.', reason: 'user_not_found' }
          : { ok: false, error: 'Username atau password salah.' },
        401,
        env
      );
    }

    const user = users[userIndex];
    if (isUserAccountDisabled(user)) {
      return jsonResponse(request, { ok: false, error: 'Akun sedang dinonaktifkan.' }, 403, env);
    }

    const storedPassword = getStoredPassword(user);
    const isValid = await verifyPassword(password, storedPassword);
    if (!isValid) {
      const trimmed = String(storedPassword || '').trim();
      const hashFormat = !trimmed
        ? 'missing'
        : trimmed.startsWith('pbkdf2$')
        ? 'pbkdf2'
        : trimmed.startsWith('sha256$')
        ? 'sha256'
        : trimmed.startsWith('scrypt$')
        ? 'scrypt_unsupported_in_worker'
        : 'plaintext_or_legacy';
      return jsonResponse(
        request,
        authDebug
          ? { ok: false, error: 'Username atau password salah.', reason: 'hash_mismatch', hashFormat }
          : { ok: false, error: 'Username atau password salah.' },
        401,
        env
      );
    }

    const lastLogin = new Date().toISOString().replace('T', ' ').substring(0, 16);
    const updatedUser: any = { ...user, lastLogin };

    // Upgrade legacy plaintext, sha256$, or non-canonical pbkdf2$ hashes on successful login
    if (needsPasswordRehash(storedPassword) || user.password || user.password_hash) {
      updatedUser.passwordHash = await hashPasswordPbkdf2(password);
      delete updatedUser.password;
      delete updatedUser.password_hash;
    }

    const nextUsers = [...users];
    nextUsers[userIndex] = updatedUser;
    await writeCollection(env, 'users', nextUsers);

    const session = await createSession(env, updatedUser);
    const resp = jsonResponse(
      request,
      {
        ok: true,
        token: session.token,
        expiresAt: session.expiresAt,
        user: toSafePublicUser(updatedUser),
        role: session.canonicalRole,
        scopeId: session.scopeId,
      },
      200,
      env
    );
    return withSetCookieHeader(resp, buildSessionCookie(request, session.token, env));
  } catch (error: any) {
    return jsonResponse(
      request,
      { ok: false, error: error?.message || 'Gagal melakukan autentikasi.' },
      500,
      env
    );
  }
}
