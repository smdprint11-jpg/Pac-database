import { PagesContext } from '../types.ts';
import { buildCorsHeaders, destroySession, extractBearerToken, jsonResponse } from '../_auth.ts';

export async function onRequestOptions(context: PagesContext) {
  return new Response(null, { status: 204, headers: buildCorsHeaders(context.request, context.env) });
}

export async function onRequestPost(context: PagesContext) {
  const { request, env } = context;
  const token = extractBearerToken(request);
  await destroySession(token, env);
  return jsonResponse(request, { ok: true }, 200, env);
}
