import type { PagesContext } from '../_types';
import {
  buildCorsHeaders,
  hashPasswordPbkdf2,
  jsonResponse,
  matchesUserRecord,
  normalizeLoginIdentifier,
  readCollection,
  revokeUserSessions,
  timingSafeEqualStr,
  writeCollection,
} from '../_auth';

function extractResetToken(request: Request): string {
  const custom = request.headers.get('X-Admin-Reset-Token') || '';
  if (custom.trim()) return custom.trim();
  const auth = request.headers.get('Authorization') || '';
  if (auth.startsWith('Bearer ')) return auth.slice(7).trim();
  return '';
}

export async function onRequestOptions(context: PagesContext) {
  return new Response(null, { status: 204, headers: buildCorsHeaders(context.request, context.env) });
}

export async function onRequestPost(context: PagesContext) {
  const { request, env } = context;
  const configuredToken = String(env?.ADMIN_RESET_TOKEN || '').trim();
  if (!configuredToken) {
    return jsonResponse(
      request,
      { ok: false, error: 'Endpoint reset password dinonaktifkan (ADMIN_RESET_TOKEN belum diatur).' },
      503,
      env
    );
  }

  const providedToken = extractResetToken(request);
  if (!providedToken || !timingSafeEqualStr(providedToken, configuredToken)) {
    return jsonResponse(request, { ok: false, error: 'Token otorisasi tidak valid.' }, 401, env);
  }

  let body: { username?: string; newPassword?: string };
  try {
    body = (await request.json()) as { username?: string; newPassword?: string };
  } catch {
    return jsonResponse(request, { ok: false, error: 'Format permintaan tidak valid.' }, 400, env);
  }

  const newPassword = String(body?.newPassword ?? '');
  if (newPassword.length < 8) {
    return jsonResponse(
      request,
      { ok: false, error: 'Password baru minimal 8 karakter.' },
      400,
      env
    );
  }

  const targetIdentifier = normalizeLoginIdentifier(body?.username);
  const users = await readCollection(env, 'users');
  if (!Array.isArray(users) || users.length === 0) {
    return jsonResponse(request, { ok: false, error: 'Data akun belum tersedia di server.' }, 404, env);
  }

  const idx = users.findIndex((u: any) =>
    targetIdentifier
      ? u?.role === 'super_admin' && matchesUserRecord(u, targetIdentifier)
      : u?.role === 'super_admin'
  );
  if (idx === -1) {
    return jsonResponse(request, { ok: false, error: 'Akun super_admin tidak ditemukan.' }, 404, env);
  }

  const target = users[idx];
  const passwordHash = await hashPasswordPbkdf2(newPassword);
  const updatedUser: any = {
    ...target,
    username: normalizeLoginIdentifier(target.username),
    passwordHash,
    isActive: true,
    passwordUpdatedAt: new Date().toISOString(),
  };
  delete updatedUser.password;
  delete updatedUser.password_hash;

  const nextUsers = [...users];
  nextUsers[idx] = updatedUser;
  await writeCollection(env, 'users', nextUsers);
  await revokeUserSessions(env, String(target.id));

  return jsonResponse(
    request,
    {
      ok: true,
      username: updatedUser.username,
      role: 'super_admin',
      updatedAt: updatedUser.passwordUpdatedAt,
    },
    200,
    env
  );
}
