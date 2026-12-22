import type { PagesContext } from '../_types';
import { buildCorsHeaders, getSession, jsonResponse, readCollection, toSafePublicUser } from '../_auth';

export async function onRequestOptions(context: PagesContext) {
  return new Response(null, { status: 204, headers: buildCorsHeaders(context.request, context.env) });
}

export async function onRequestGet(context: PagesContext) {
  const { request, env } = context;
  const session = await getSession(request, env);
  if (!session) {
    return jsonResponse(request, { error: 'Sesi tidak valid atau telah berakhir' }, 401, env);
  }

  const users = await readCollection(env, 'users');
  const matched = Array.isArray(users)
    ? users.find((u: any) => String(u?.id) === session.userId)
    : null;

  return jsonResponse(
    request,
    {
      ok: true,
      user: matched
        ? toSafePublicUser(matched)
        : {
            id: session.userId,
            username: session.username,
            fullName: session.fullName,
            role: session.role,
            scopeId: session.scopeId,
            targetUnitId: session.scopeId || undefined,
            targetUnitName: session.unitName,
            targetUnitType: session.unitType,
            email: session.email,
            allowedTabs: session.allowedTabs,
            restrictedTabs: session.restrictedTabs,
            permissions: session.permissions,
            isActive: true,
          },
      role: session.canonicalRole,
      scopeId: session.scopeId,
      impersonatedBy: session.impersonatedBy || null,
      expiresAt: session.expiresAt,
    },
    200,
    env
  );
}
