import type { PagesContext } from '../_types';
import {
  buildCorsHeaders,
  canSessionAccessTab,
  ensureD1Tables,
  getD1,
  getSession,
  isAdminSession,
  isSessionReadOnly,
  jsonResponse,
} from '../_auth';

export async function onRequestOptions(context: PagesContext) {
  return new Response(null, { status: 204, headers: buildCorsHeaders(context.request, context.env) });
}

export async function onRequestGet(context: PagesContext) {
  const { request, env } = context;
  try {
    const d1 = getD1(env);
    if (!d1) {
      return jsonResponse(request, { results: [] }, 200, env);
    }
    await ensureD1Tables(env);
    const session = await getSession(request, env);

    // Branch operator strictly locked to their own ranting/PK scopeId
    if (session && !isAdminSession(session)) {
      if (!session.scopeId) {
        return jsonResponse(request, { results: [] }, 200, env);
      }
      const { results } = await d1
        .prepare('SELECT * FROM pac_officers WHERE unit_id = ? ORDER BY order_index ASC')
        .bind(session.scopeId)
        .all();
      return jsonResponse(request, { results }, 200, env);
    }

    // Admin sees all (or optional ranting_id filter); public sees PAC-level officers only
    const reqUrl = new URL(request.url);
    const filterRanting = reqUrl.searchParams.get('ranting_id') || reqUrl.searchParams.get('unitId');
    if (filterRanting) {
      const { results } = await d1
        .prepare('SELECT * FROM pac_officers WHERE unit_id = ? ORDER BY order_index ASC')
        .bind(filterRanting)
        .all();
      return jsonResponse(request, { results }, 200, env);
    }

    const { results } = session && isAdminSession(session)
      ? await d1.prepare('SELECT * FROM pac_officers ORDER BY order_index ASC').all()
      : await d1.prepare("SELECT * FROM pac_officers WHERE unit_id IS NULL OR unit_id = '' ORDER BY order_index ASC").all();

    return jsonResponse(request, { results }, 200, env);
  } catch (error: any) {
    return jsonResponse(request, { error: error?.message || 'Failed to query D1 officers' }, 500, env);
  }
}

export async function onRequestPost(context: PagesContext) {
  const { request, env } = context;
  const session = await getSession(request, env);
  if (!session) {
    return jsonResponse(request, { error: 'Autentikasi diperlukan (401)' }, 401, env);
  }
  if (
    isSessionReadOnly(session) ||
    !canSessionAccessTab(session, 'pac-officers') ||
    (session.permissions?.canCreate === false && session.permissions?.canEdit === false)
  ) {
    return jsonResponse(
      request,
      { error: 'Akses ditolak (403): Akun Anda tidak memiliki izin mengubah data pengurus.' },
      403,
      env
    );
  }

  try {
    const d1 = getD1(env);
    if (!d1) {
      return jsonResponse(request, { error: 'D1 binding not configured' }, 500, env);
    }
    await ensureD1Tables(env);

    const off = (await request.json()) as any;
    if (!off || !off.id || !off.fullName) {
      return jsonResponse(request, { error: 'id and fullName are required' }, 400, env);
    }

    let unitId = off.unitId || off.ranting_id ? String(off.unitId || off.ranting_id) : null;
    let unitName = off.unitName ? String(off.unitName) : null;

    if (!isAdminSession(session)) {
      if (!session.scopeId) {
        return jsonResponse(request, { error: 'Akses ditolak (403): Akun tidak memiliki scopeId.' }, 403, env);
      }
      if (unitId && unitId !== session.scopeId) {
        return jsonResponse(
          request,
          { error: 'Akses ditolak (403): Tidak dapat menambah/mengubah pengurus ranting lain.' },
          403,
          env
        );
      }
      // Verify existing record ownership before update
      const existing = await d1
        .prepare('SELECT unit_id FROM pac_officers WHERE id = ?')
        .bind(String(off.id))
        .first<{ unit_id: string | null }>();
      if (existing && String(existing.unit_id || '') !== session.scopeId) {
        return jsonResponse(
          request,
          { error: 'Akses ditolak (403): Pengurus ini milik unit lain.' },
          403,
          env
        );
      }
      unitId = session.scopeId;
      unitName = session.unitName || unitName;
    }

    await d1
      .prepare(
        `INSERT INTO pac_officers (
          id, full_name, nia, position, department, organization,
          phone, email, photo_url, period, status, unit_id, unit_name,
          order_index, bio, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT(id) DO UPDATE SET
          full_name = excluded.full_name,
          nia = excluded.nia,
          position = excluded.position,
          department = excluded.department,
          organization = excluded.organization,
          phone = excluded.phone,
          email = excluded.email,
          photo_url = excluded.photo_url,
          period = excluded.period,
          status = excluded.status,
          unit_id = excluded.unit_id,
          unit_name = excluded.unit_name,
          order_index = excluded.order_index,
          bio = excluded.bio,
          updated_at = datetime('now')`
      )
      .bind(
        String(off.id),
        String(off.fullName),
        off.nia ? String(off.nia) : null,
        String(off.position || 'Pengurus'),
        off.department ? String(off.department) : null,
        String(off.organization || 'IPNU'),
        off.phone ? String(off.phone) : null,
        off.email ? String(off.email) : null,
        off.photoUrl || off.avatar ? String(off.photoUrl || off.avatar) : null,
        off.period ? String(off.period) : null,
        off.status ? String(off.status) : 'Aktif',
        unitId,
        unitName,
        typeof off.orderIndex === 'number' ? off.orderIndex : 1,
        off.bio || off.description ? String(off.bio || off.description) : null
      )
      .run();

    return jsonResponse(request, { ok: true, id: off.id, unitId }, 200, env);
  } catch (error: any) {
    return jsonResponse(request, { error: error?.message || 'Failed to save officer to D1' }, 500, env);
  }
}
