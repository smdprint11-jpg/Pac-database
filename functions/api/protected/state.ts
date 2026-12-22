import { PagesContext } from '../types.ts';
import { buildCorsHeaders, getSession, jsonResponse } from '../_auth.ts';
import { onRequestGet as stateGet, onRequestPost as statePost } from '../state.ts';

export async function onRequestOptions(context: PagesContext) {
  return new Response(null, { status: 204, headers: buildCorsHeaders(context.request, context.env) });
}

export async function onRequestGet(context: PagesContext) {
  const session = await getSession(context.request, context.env);
  if (!session) {
    return jsonResponse(context.request, { error: 'Autentikasi diperlukan (401)' }, 401, context.env);
  }
  return stateGet(context);
}

export async function onRequestPost(context: PagesContext) {
  const session = await getSession(context.request, context.env);
  if (!session) {
    return jsonResponse(context.request, { error: 'Autentikasi diperlukan (401)' }, 401, context.env);
  }
  return statePost(context);
}
