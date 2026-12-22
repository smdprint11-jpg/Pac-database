import type { PagesContext } from '../_types';
import {
  buildCorsHeaders,
  getRecordScopeId,
  getSession,
  isAdminSession,
  jsonResponse,
  readCollection,
  safeDecodeParam,
  slugifyId,
} from '../_auth';

export async function onRequestOptions(context: PagesContext<'id'>) {
  return new Response(null, { status: 204, headers: buildCorsHeaders(context.request, context.env) });
}

export async function onRequestGet(context: PagesContext<'id'>) {
  const { request, env, params } = context;
  const rawId = safeDecodeParam(params.id);
  if (!rawId) {
    return jsonResponse(request, { error: 'ID kegiatan/berita tidak valid' }, 400, env);
  }
  const lowerId = rawId.toLowerCase();
  const slug = slugifyId(rawId);
  const session = await getSession(request, env);

  try {
    const activities = await readCollection(env, 'activities');
    const matched = Array.isArray(activities)
      ? activities.find((a: any) => {
          const aId = String(a?.id || '').trim();
          const aTitle = String(a?.title || '').trim();
          return (
            aId.toLowerCase() === lowerId ||
            (slug && slugifyId(aId) === slug) ||
            aTitle.toLowerCase() === lowerId ||
            (slug && slugifyId(aTitle) === slug)
          );
        })
      : null;

    if (!matched) {
      return jsonResponse(request, { error: 'Berita/kegiatan tidak ditemukan' }, 404, env);
    }

    const isDraft = matched.publicationStatus === 'DRAFT';
    if (isDraft) {
      const scopeId = getRecordScopeId(matched);
      const allowed =
        session && (isAdminSession(session) || (scopeId && scopeId === session.scopeId));
      if (!allowed) {
        return jsonResponse(request, { error: 'Akses ditolak (403)' }, 403, env);
      }
    }

    return jsonResponse(request, { activity: matched }, 200, env);
  } catch (error: any) {
    return jsonResponse(request, { error: error?.message || 'Gagal memuat detail kegiatan' }, 500, env);
  }
}
