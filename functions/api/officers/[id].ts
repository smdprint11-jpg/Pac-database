import type { PagesContext } from '../_types';
import {
  buildCorsHeaders,
  canSessionAccessTab,
  ensureD1Tables,
  getD1,
  getRecordScopeId,
  getSession,
  isAdminSession,
  isSessionReadOnly,
  jsonResponse,
  mapD1OfficerRow,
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
    return jsonResponse(request, { error: 'ID/NIA tidak valid' }, 400, env);
  }
  const lowerId = rawId.toLowerCase();
  const normalizedNia = lowerId.replace(/[^a-z0-9]/g, '');
  const slug = slugifyId(rawId);
  const session = await getSession(request, env);

  try {
    const officers = await readCollection(env, 'officers');
    if (Array.isArray(officers)) {
      const matched = officers.find((o: any) => {
        const oId = String(o?.id || '').trim();
        if (oId.toLowerCase() === lowerId) return true;
        if (slug && slugifyId(oId) === slug) return true;
        const oNia = String(o?.nia || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        if (normalizedNia.length > 0 && oNia === normalizedNia) return true;
        const oName = String(o?.fullName || o?.full_name || '').trim();
        if (oName.toLowerCase() === lowerId) return true;
        if (slug && oName && slugifyId(oName) === slug) return true;
        return false;
      });
      if (!matched) {
        return jsonResponse(request, { error: 'Data pengurus tidak ditemukan' }, 404, env);
      }
      const normalized = mapD1OfficerRow(matched);
      const unitScope = getRecordScopeId(normalized);
      if (unitScope && session && !isAdminSession(session) && unitScope !== session.scopeId) {
        return jsonResponse(request, { error: 'Akses ditolak (403)' }, 403, env);
      }
      return jsonResponse(request, { officer: normalized }, 200, env);
    }

    const d1 = getD1(env);
    if (d1) {
      await ensureD1Tables(env);
      const allRows = await d1.prepare('SELECT * FROM pac_officers').all();
      const matched = (allRows.results || []).find((row: any) => {
        const mapped = mapD1OfficerRow(row);
        if (mapped.id.toLowerCase() === lowerId) return true;
        if (slug && slugifyId(mapped.id) === slug) return true;
        const oNia = String(mapped.nia || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        if (normalizedNia.length > 0 && oNia === normalizedNia) return true;
        if (mapped.fullName && mapped.fullName.toLowerCase() === lowerId) return true;
        if (slug && mapped.fullName && slugifyId(mapped.fullName) === slug) return true;
        return false;
      });
      if (!matched) {
        return jsonResponse(request, { error: 'Data pengurus tidak ditemukan' }, 404, env);
      }
      const normalized = mapD1OfficerRow(matched);
      const unitScope = getRecordScopeId(normalized);
      if (unitScope && session && !isAdminSession(session) && unitScope !== session.scopeId) {
        return jsonResponse(request, { error: 'Akses ditolak (403)' }, 403, env);
      }
      return jsonResponse(request, { officer: normalized }, 200, env);
    }

    return jsonResponse(request, { error: 'Data pengurus tidak ditemukan' }, 404, env);
  } catch (error: any) {
    return jsonResponse(request, { error: error?.message || 'Gagal memuat detail pengurus' }, 500, env);
  }
}

export async function onRequestDelete(context: PagesContext<'id'>) {
  const { request, env, params } = context;
  const id = safeDecodeParam(params.id);
  const session = await getSession(request, env);
  if (!session) {
    return jsonResponse(request, { error: 'Autentikasi diperlukan (401)' }, 401, env);
  }
  if (
    isSessionReadOnly(session) ||
    !canSessionAccessTab(session, 'pac-officers') ||
    session.permissions?.canDelete === false
  ) {
    return jsonResponse(
      request,
      { error: 'Akses ditolak (403): Akun Anda tidak memiliki izin menghapus pengurus.' },
      403,
      env
    );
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
