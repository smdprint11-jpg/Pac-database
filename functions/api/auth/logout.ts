import type { PagesContext } from '../_types';
import {
  buildClearSessionCookie,
  buildCorsHeaders,
  destroySession,
  extractBearerToken,
  jsonResponse,
  withSetCookieHeader,
} from '../_auth';

export async function onRequestOptions(context: PagesContext) {
  return new Response(null, { status: 204, headers: buildCorsHeaders(context.request, context.env) });
}

export async function onRequestPost(context: PagesContext) {
  const { request, env } = context;
  const token = extractBearerToken(request);
  await destroySession(token, env);
  return withSetCookieHeader(
    jsonResponse(request, { ok: true }, 200, env),
    buildClearSessionCookie(request, env)
  );
}
