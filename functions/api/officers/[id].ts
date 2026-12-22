import { PagesContext } from '../types.ts';
import {
  buildCorsHeaders,
  ensureD1Tables,
  getD1,
  getSession,
  isAdminSession,
  jsonResponse,
  readCollection,
} from '../_auth.ts';

export async function onRequestOptions(context: PagesContext<'id'>) {
  return new Response(null, { status: 204, headers: buildCorsHeaders(context.request, context.env) });
}

export async function onRequestGet(context: PagesContext<'id'>) {
  const { request, env, params } = context;
  const rawId = decodeURIComponent(String(params.id || '')).trim();
  if (!rawId) {
    return jsonResponse(request, { error: 'ID/NIA tidak valid' }, 400, env);
  }
  const normalizedNia = rawId.toLowerCase().replace(/[^a-z0-9]/g, '');
  const session = await getSession(request, env);

  try {
    const officers = await readCollection(env, 'officers');
    if (Array.isArray(officers)) {
      const matched = officers.find((o: any) => {
        if (String(o?.id || '').toLowerCase() === rawId.toLowerCase()) return true;
        const oNia = String(o?.nia || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        return normalizedNia.length > 0 && oNia === normalizedNia;
      });
      if (!matched) {
        return jsonResponse(request, { error: 'Data pengurus tidak ditemukan' }, 404, env);
      }
      if (matched.unitId && session && !isAdminSession(session) && matched.unitId !== session.scopeId) {
        return jsonResponse(request, { error: 'Akses ditolak (403)' }, 403, env);
      }
      return jsonResponse(request, { officer: matched }, 200, env);
    }

    const d1 = getD1(env);
    if (d1) {
      await ensureD1Tables(env);
      const row = await d1
        .prepare('SELECT * FROM pac_officers WHERE LOWER(id) = LOWER(?) OR LOWER(nia) = LOWER(?)')
        .bind(rawId, rawId)
        .first<{ unit_id?: string | null }>();
      if (!row) {
        return jsonResponse(request, { error: 'Data pengurus tidak ditemukan' }, 404, env);
      }
      if (row.unit_id && session && !isAdminSession(session) && row.unit_id !== session.scopeId) {
        return jsonResponse(request, { error: 'Akses ditolak (403)' }, 403, env);
      }
      return jsonResponse(request, { officer: row }, 200, env);
    }

    return jsonResponse(request, { error: 'Data pengurus tidak ditemukan' }, 404, env);
  } catch (error: any) {
    return jsonResponse(request, { error: error?.message || 'Gagal memuat detail pengurus' }, 500, env);
  }
}

export async function onRequestDelete(context: PagesContext<'id'>) {
  const { request, env, params } = context;
  const id = decodeURIComponent(String(params.id || '')).trim();
  const session = await getSession(request, env);
  if (!session) {
    return jsonResponse(request, { error: 'Autentikasi diperlukan (401)' }, 401, env);
  }

  try {
    const d1 = getD1(env);
    if (d1 && id) {
      await ensureD1Tables(env);
      if (!isAdminSession(session)) {
        const existing = await d1
          .prepare('SELECT unit_id FROM pac_officers WHERE id = ?')
          .bind(id)
          .first<{ unit_id?: string | null }>();
        if (!existing || String(existing.unit_id || '') !== session.scopeId) {
          return jsonResponse(
            request,
            { error: 'Akses ditolak (403): Tidak dapat menghapus pengurus milik unit lain.' },
            403,
            env
          );
        }
      }
      await d1.prepare('DELETE FROM pac_officers WHERE id = ?').bind(id).run();
    }
    return jsonResponse(request, { ok: true, id }, 200, env);
  } catch (error: any) {
    return jsonResponse(request, { error: error?.message || 'Failed to delete officer from D1' }, 500, env);
  }
}
