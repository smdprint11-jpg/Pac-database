import { STATE_KEYS } from '../_types';
import type { PagesContext } from '../_types';
import { buildCorsHeaders, getD1, getKv, getSession, isSuperAdminSession, jsonResponse } from '../_auth';

export async function onRequestOptions(context: PagesContext) {
  return new Response(null, { status: 204, headers: buildCorsHeaders(context.request, context.env) });
}

export async function onRequestPost(context: PagesContext) {
  const { request, env } = context;
  const session = await getSession(request, env);
  if (!session) {
    return jsonResponse(request, { error: 'Autentikasi diperlukan (401)' }, 401, env);
  }
  if (!isSuperAdminSession(session)) {
    return jsonResponse(
      request,
      { error: 'Akses ditolak (403): Hanya super_admin yang dapat mereset database.' },
      403,
      env
    );
  }

  try {
    const kv = getKv(env);
    if (kv) {
      for (const key of STATE_KEYS) {
        await kv.delete(`pac_state:${key}`);
        await kv.delete(`col:${key}`);
      }
    }

    const d1 = getD1(env);
    if (d1) {
      await d1.prepare('DELETE FROM app_state_collections').run();
      await d1.prepare('DELETE FROM pac_officers').run();
    }

    return jsonResponse(request, { ok: true, resetAt: new Date().toISOString() }, 200, env);
  } catch (error: any) {
    return jsonResponse(request, { error: error?.message || 'Failed to reset KV/D1 state' }, 500, env);
  }
}
