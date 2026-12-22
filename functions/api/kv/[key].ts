import { ADMIN_ONLY_KEYS, BRANCH_SCOPED_KEYS } from '../_types';
import type { PagesContext } from '../_types';
import {
  buildCorsHeaders,
  canSessionAccessTab,
  canSessionWriteCollection,
  filterCollectionBySession,
  getD1,
  getKv,
  getSession,
  hashIncomingUsers,
  isAdminSession,
  isSessionReadOnly,
  jsonResponse,
  mergeBranchScopedCollection,
  readCollection,
  validateUsersMutationBySession,
  writeCollection,
} from '../_auth';

export async function onRequestOptions(context: PagesContext<'key'>) {
  return new Response(null, { status: 204, headers: buildCorsHeaders(context.request, context.env) });
}

export async function onRequestGet(context: PagesContext<'key'>) {
  const { request, env, params } = context;
  const key = String(params.key || '');
  if (!key || key === 'currentUser') {
    return jsonResponse(request, { error: 'Key tidak valid' }, 400, env);
  }

  const session = await getSession(request, env);
  if ((key === 'users' || key === 'logs') && !isAdminSession(session)) {
    return jsonResponse(
      request,
      { error: 'Akses ditolak (403): Hanya admin yang dapat mengakses data ini.' },
      session ? 403 : 401,
      env
    );
  }

  try {
    const raw = await readCollection(env, key);
    if (raw === null || raw === undefined) {
      return jsonResponse(request, { key, value: null }, 404, env);
    }
    const filtered = filterCollectionBySession(key, raw, session);
    return jsonResponse(request, { key, value: filtered }, 200, env);
  } catch (error: any) {
    return jsonResponse(request, { error: error?.message || 'Failed to read KV key' }, 500, env);
  }
}

export async function onRequestPut(context: PagesContext<'key'>) {
  const { request, env, params } = context;
  const key = String(params.key || '');
  if (!key || key === 'currentUser') {
    return jsonResponse(request, { error: 'Key tidak valid' }, 400, env);
  }

  const session = await getSession(request, env);
  if (!session) {
    return jsonResponse(request, { error: 'Autentikasi diperlukan (401)' }, 401, env);
  }

  if (ADMIN_ONLY_KEYS.has(key) && !isAdminSession(session)) {
    return jsonResponse(
      request,
      { error: `Akses ditolak (403): Hanya admin yang dapat mengubah ${key}.` },
      403,
      env
    );
  }

  const writeCheck = canSessionWriteCollection(session, key);
  if (!writeCheck.ok) {
    return jsonResponse(request, { error: writeCheck.error || 'Akses ditolak (403)' }, 403, env);
  }

  try {
    const body = (await request.json()) as any;
    const value = body?.value !== undefined ? body.value : body;

    if (!isAdminSession(session) && BRANCH_SCOPED_KEYS.has(key)) {
      const existing = await readCollection(env, key);
      const scoped = mergeBranchScopedCollection(key, existing, value, session);
      if (!scoped.ok) {
        return jsonResponse(request, { error: scoped.error }, 403, env);
      }
      await writeCollection(env, key, scoped.merged);
      return jsonResponse(request, { ok: true, key, updatedAt: new Date().toISOString() }, 200, env);
    }

    if (!isAdminSession(session)) {
      return jsonResponse(request, { error: 'Akses ditolak (403)' }, 403, env);
    }

    if (key === 'users') {
      const existingUsers = await readCollection(env, 'users');
      const userCheck = validateUsersMutationBySession(value, existingUsers, session);
      if (!userCheck.ok) {
        return jsonResponse(request, { error: userCheck.error }, 403, env);
      }
      const hashedUsers = await hashIncomingUsers(value, existingUsers);
      await writeCollection(env, 'users', hashedUsers);
      return jsonResponse(request, { ok: true, key, updatedAt: new Date().toISOString() }, 200, env);
    }

    await writeCollection(env, key, value);
    return jsonResponse(request, { ok: true, key, updatedAt: new Date().toISOString() }, 200, env);
  } catch (error: any) {
    return jsonResponse(request, { error: error?.message || 'Failed to write KV key' }, 500, env);
  }
}

export async function onRequestDelete(context: PagesContext<'key'>) {
  const { request, env, params } = context;
  const key = String(params.key || '');
  const session = await getSession(request, env);
  if (!session) {
    return jsonResponse(request, { error: 'Autentikasi diperlukan (401)' }, 401, env);
  }
  if (!isAdminSession(session)) {
    return jsonResponse(request, { error: 'Akses ditolak (403): Hanya admin yang dapat menghapus key.' }, 403, env);
  }
  if (isSessionReadOnly(session) || session.permissions?.canDelete === false) {
    return jsonResponse(request, { error: 'Akses ditolak (403): Izin hapus dibatasi oleh Super Admin.' }, 403, env);
  }
  if (key === 'users' && !canSessionAccessTab(session, 'user-management')) {
    return jsonResponse(request, { error: 'Akses ditolak (403)' }, 403, env);
  }

  try {
    const kv = getKv(env);
    if (kv) {
      await kv.delete(`pac_state:${key}`);
      await kv.delete(`col:${key}`);
    }
    const d1 = getD1(env);
    if (d1) {
      await d1.prepare('DELETE FROM app_state_collections WHERE collection_key = ?').bind(key).run();
    }
    return jsonResponse(request, { ok: true, key }, 200, env);
  } catch (error: any) {
    return jsonResponse(request, { error: error?.message || 'Failed to delete KV key' }, 500, env);
  }
}
