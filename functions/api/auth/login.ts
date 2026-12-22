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
  let body: { username?: string; email?: string; password?: string };
  try {
    body = (await request.json()) as { username?: string; email?: string; password?: string };
  } catch {
    return jsonResponse(request, { ok: false, error: 'Format permintaan tidak valid.' }, 400, env);
  }

  try {
    const cleanUser = normalizeLoginIdentifier(body?.username || body?.email);
    const password = String(body?.password ?? '');

    if (!cleanUser || !password) {
      return jsonResponse(
        request,
        { ok: false, error: 'Username dan password wajib diisi.' },
        400,
        env
      );
    }

    const users = await readCollection(env, 'users');
    if (!Array.isArray(users) || users.length === 0) {
      return jsonResponse(
        request,
        { ok: false, error: 'Data akun belum tersedia di server.' },
        401,
        env
      );
    }

    const userIndex = users.findIndex((u: any) => matchesUserRecord(u, cleanUser));
    if (userIndex === -1) {
      return jsonResponse(request, { ok: false, error: 'Username atau password salah.' }, 401, env);
    }

    const user = users[userIndex];
    if (isUserAccountDisabled(user)) {
      return jsonResponse(request, { ok: false, error: 'Akun sedang dinonaktifkan.' }, 403, env);
    }

    const storedPassword = getStoredPassword(user);
    const isValid = await verifyPassword(password, storedPassword);
    if (!isValid) {
      return jsonResponse(request, { ok: false, error: 'Username atau password salah.' }, 401, env);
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
    return withSetCookieHeader(resp, buildSessionCookie(request, session.token));
  } catch (error: any) {
    return jsonResponse(
      request,
      { ok: false, error: error?.message || 'Gagal melakukan autentikasi.' },
      500,
      env
    );
  }
}
