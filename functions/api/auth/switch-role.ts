import type { PagesContext } from '../_types';
import {
  buildCorsHeaders,
  buildSessionCookie,
  createSession,
  getSession,
  isSuperAdminSession,
  jsonResponse,
  readCollection,
  toSafePublicUser,
  withSetCookieHeader,
} from '../_auth';

export async function onRequestOptions(context: PagesContext) {
  return new Response(null, { status: 204, headers: buildCorsHeaders(context.request, context.env) });
}

export async function onRequestPost(context: PagesContext) {
  const { request, env } = context;
  const session = await getSession(request, env);
  if (!session) {
    return jsonResponse(request, { error: 'Harus login terlebih dahulu' }, 401, env);
  }

  // Only genuine super_admin sessions can switch user perspective
  if (!isSuperAdminSession(session) && !session.impersonatedBy) {
    return jsonResponse(
      request,
      { error: 'Akses ditolak (403): Hanya super_admin yang diizinkan berganti perspektif akun.' },
      403,
      env
    );
  }

  try {
    const body = (await request.json()) as { targetUserId?: string };
    const targetUserId = String(body?.targetUserId || '').trim();
    if (!targetUserId) {
      return jsonResponse(request, { error: 'targetUserId wajib diisi' }, 400, env);
    }

    const users = await readCollection(env, 'users');
    if (!Array.isArray(users)) {
      return jsonResponse(request, { error: 'Daftar akun tidak ditemukan' }, 404, env);
    }

    const target = users.find((u: any) => String(u?.id) === targetUserId);
    if (!target) {
      return jsonResponse(request, { error: 'Akun tujuan tidak ditemukan' }, 404, env);
    }

    const rootAdminId = session.impersonatedBy || session.userId;
    const isReturningToSelf = String(target.id) === rootAdminId;
    const nextSession = await createSession(
      env,
      target,
      isReturningToSelf ? undefined : rootAdminId
    );

    const resp = jsonResponse(
      request,
      {
        ok: true,
        token: nextSession.token,
        expiresAt: nextSession.expiresAt,
        user: toSafePublicUser(target),
        role: nextSession.canonicalRole,
        scopeId: nextSession.scopeId,
        impersonatedBy: nextSession.impersonatedBy || null,
      },
      200,
      env
    );
    return withSetCookieHeader(resp, buildSessionCookie(request, nextSession.token, env));
  } catch (error: any) {
    return jsonResponse(request, { error: error?.message || 'Gagal beralih perspektif akun' }, 500, env);
  }
}
