import type { PagesContext } from '../_types';
import { buildCorsHeaders, getKv, getSession, jsonResponse } from '../_auth';

export async function onRequestOptions(context: PagesContext) {
  return new Response(null, { status: 204, headers: buildCorsHeaders(context.request, context.env) });
}

export async function onRequestGet(context: PagesContext) {
  const { request, env } = context;
  const session = await getSession(request, env);
  const kv = getKv(env);
  const version = kv ? (await kv.get('state_version')) || '1' : '1';
  const res = jsonResponse(
    request,
    {
      ok: true,
      version,
      role: session ? session.canonicalRole : 'public',
      scopeId: session ? session.scopeId : null,
      checkedAt: new Date().toISOString(),
    },
    200,
    env
  );
  res.headers.set('Cache-Control', 'no-store');
  res.headers.set('X-State-Version', version);
  return res;
}
