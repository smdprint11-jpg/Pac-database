import type { PagesContext } from './_types';
import {
  buildCorsHeaders,
  getRecordScopeId,
  getSession,
  isAdminSession,
  jsonResponse,
  normalizeSpDoc,
  readCollection,
  slugifyId,
} from './_auth';

export async function onRequestOptions(context: PagesContext) {
  return new Response(null, { status: 204, headers: buildCorsHeaders(context.request, context.env) });
}

export async function onRequestGet(context: PagesContext) {
  const { request, env } = context;
  const session = await getSession(request, env);
  const url = new URL(request.url);
  const requestedScope = String(
    url.searchParams.get('ranting_id') ||
      url.searchParams.get('unit_id') ||
      url.searchParams.get('unitId') ||
      ''
  ).trim();

  if (session && !isAdminSession(session)) {
    if (!session.scopeId) {
      return jsonResponse(request, { error: 'Akses ditolak (403): scopeId akun tidak valid.' }, 403, env);
    }
    if (
      requestedScope &&
      requestedScope.toLowerCase() !== session.scopeId.toLowerCase() &&
      slugifyId(requestedScope) !== slugifyId(session.scopeId)
    ) {
      return jsonResponse(
        request,
        { error: 'Akses ditolak (403): Tidak diizinkan mengakses dokumen SP milik ranting lain.' },
        403,
        env
      );
    }
  }

  try {
    const rawDocs = await readCollection(env, 'spDocs');
    const docs = Array.isArray(rawDocs) ? rawDocs.map(normalizeSpDoc) : [];

    if (!session) {
      const publicDocs = docs.filter((d: any) =>
        requestedScope
          ? getRecordScopeId(d).toLowerCase() === requestedScope.toLowerCase() ||
            slugifyId(getRecordScopeId(d)) === slugifyId(requestedScope)
          : true
      );
      return jsonResponse(request, { results: publicDocs }, 200, env);
    }

    if (isAdminSession(session)) {
      const filtered = requestedScope
        ? docs.filter(
            (d: any) =>
              getRecordScopeId(d).toLowerCase() === requestedScope.toLowerCase() ||
              slugifyId(getRecordScopeId(d)) === slugifyId(requestedScope)
          )
        : docs;
      return jsonResponse(request, { results: filtered }, 200, env);
    }

    const ownDocs = docs.filter(
      (d: any) =>
        getRecordScopeId(d).toLowerCase() === session.scopeId.toLowerCase() ||
        slugifyId(getRecordScopeId(d)) === slugifyId(session.scopeId)
    );
    return jsonResponse(request, { results: ownDocs }, 200, env);
  } catch (error: any) {
    return jsonResponse(request, { error: error?.message || 'Gagal memuat dokumen SP' }, 500, env);
  }
}
