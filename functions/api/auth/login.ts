import { PagesContext } from '../types.ts';
import {
  buildCorsHeaders,
  createSession,
  jsonResponse,
  readCollection,
  writeCollection,
  hashPasswordPbkdf2,
  toSafePublicUser,
  verifyPassword,
} from '../_auth.ts';

export async function onRequestOptions(context: PagesContext) {
  return new Response(null, { status: 204, headers: buildCorsHeaders(context.request, context.env) });
}

export async function onRequestPost(context: PagesContext) {
  const { request, env } = context;
  try {
    const body = (await request.json()) as { username?: string; password?: string };
    const cleanUser = String(body?.username || '').trim().toLowerCase();
    const password = String(body?.password || '');

    if (!cleanUser || !password) {
      return jsonResponse(request, { error: 'Username dan password wajib diisi' }, 400, env);
    }

    const users = await readCollection(env, 'users');
    if (!Array.isArray(users) || users.length === 0) {
      return jsonResponse(request, { error: 'Data akun belum tersedia di server' }, 401, env);
    }

    const userIndex = users.findIndex(
      (u: any) =>
        String(u?.username || '').toLowerCase() === cleanUser ||
        String(u?.email || '').toLowerCase() === cleanUser
    );
    if (userIndex === -1) {
      return jsonResponse(request, { error: 'Username atau kata sandi tidak sesuai' }, 401, env);
    }

    const user = users[userIndex];
    if (!user.isActive) {
      return jsonResponse(request, { error: 'Akun ini sedang dinonaktifkan oleh administrator' }, 403, env);
    }

    const storedPassword = user.passwordHash || user.password;
    const isValid = await verifyPassword(password, storedPassword);
    if (!isValid) {
      return jsonResponse(request, { error: 'Username atau kata sandi tidak sesuai' }, 401, env);
    }

    const lastLogin = new Date().toISOString().replace('T', ' ').substring(0, 16);
    const updatedUser: any = { ...user, lastLogin };

    // Upgrade legacy plaintext password to PBKDF2 hash on successful login
    if (storedPassword && !String(storedPassword).startsWith('pbkdf2$')) {
      updatedUser.passwordHash = await hashPasswordPbkdf2(password);
      delete updatedUser.password;
    }

    const nextUsers = [...users];
    nextUsers[userIndex] = updatedUser;
    await writeCollection(env, 'users', nextUsers);

    const session = await createSession(env, updatedUser);
    return jsonResponse(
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
  } catch (error: any) {
    return jsonResponse(request, { error: error?.message || 'Gagal melakukan autentikasi' }, 500, env);
  }
}
