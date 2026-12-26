import { ADMIN_ONLY_KEYS, BRANCH_SCOPED_KEYS, STATE_KEYS } from './_types';
import type { PagesContext } from './_types';
import {
  buildCorsHeaders,
  canSessionWriteCollection,
  ensureD1Tables,
  filterCollectionBySession,
  getD1,
  getKv,
  getSession,
  hashIncomingUsers,
  isAdminSession,
  jsonResponse,
  mergeBranchScopedCollection,
  mergeUsersForGenericSync,
  parseExpectedVersionFromRequest,
  readCollection,
  validateUsersMutationBySession,
  writeCollection,
} from './_auth';

const MAX_DATA_URI_LENGTH = 16 * 1024;

function findOversizedDataUri(value: unknown, path = 'root'): string | null {
  if (typeof value === 'string') {
    if (value.length > MAX_DATA_URI_LENGTH && value.startsWith('data:')) {
      return path;
    }
    return null;
  }
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) {
      const hit = findOversizedDataUri(value[i], `${path}[${i}]`);
      if (hit) return hit;
    }
    return null;
  }
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      const hit = findOversizedDataUri(v, `${path}.${k}`);
      if (hit) return hit;
    }
  }
  return null;
}

async function getCacheVersion(env: PagesContext['env']): Promise<string> {
  const kv = getKv(env);
  if (!kv) return '1';
  return (await kv.get('state_version')) || '1';
}

async function bumpCacheVersion(env: PagesContext['env']): Promise<string> {
  const next = String(Date.now());
  const kv = getKv(env);
  if (kv) {
    await kv.put('state_version', next);
  }
  return next;
}

async function syncOfficersToD1(env: PagesContext['env'], officersData: unknown) {
  const d1 = getD1(env);
  if (!d1 || !Array.isArray(officersData)) return;
  const statements = [];
  for (const off of officersData) {
    if (off && off.id && off.fullName) {
      statements.push(
        d1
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
            off.unitId || off.ranting_id ? String(off.unitId || off.ranting_id) : null,
            off.unitName ? String(off.unitName) : null,
            typeof off.orderIndex === 'number' ? off.orderIndex : 1,
            off.bio || off.description ? String(off.bio || off.description) : null
          )
      );
    }
  }
  if (statements.length > 0) {
    await d1.batch(statements);
  }
}

export async function onRequestOptions(context: PagesContext) {
  return new Response(null, { status: 204, headers: buildCorsHeaders(context.request, context.env) });
}

export async function onRequestGet(context: PagesContext) {
  const { request, env } = context;
  const collections: Record<string, unknown> = {};
  let sqlOfficers: unknown[] = [];

  try {
    const session = await getSession(request, env);

    // Edge cache keyed by KV state_version, always revalidated by browser via ETag + no-cache
    const cache = (caches as any)?.default;
    const url = new URL(request.url);
    const version = await getCacheVersion(env);
    let cacheKey: Request | null = null;
    const etag = `"v${version}-public"`;

    if (!session) {
      if (request.headers.get('If-None-Match') === etag) {
        const headers = buildCorsHeaders(request, env);
        headers['Cache-Control'] = 'no-cache';
        headers['ETag'] = etag;
        headers['X-State-Version'] = version;
        return new Response(null, { status: 304, headers });
      }
      if (cache) {
        cacheKey = new Request(`${url.origin}/__edge_cache/public_state?v=${encodeURIComponent(version)}`, { method: 'GET' });
        const cached = await cache.match(cacheKey);
        if (cached) {
          const hitHeaders = new Headers(cached.headers);
          hitHeaders.set('Cache-Control', 'no-cache');
          hitHeaders.set('ETag', etag);
          hitHeaders.set('X-Cache', 'HIT');
          hitHeaders.set('X-State-Version', version);
          return new Response(cached.body, { status: cached.status, headers: hitHeaders });
        }
      }
    }

    await ensureD1Tables(env);
    const d1 = getD1(env);
    const kv = getKv(env);

    // 1. Read from Cloudflare D1 if bound
    if (d1) {
      const { results } = await d1
        .prepare('SELECT collection_key, data_json FROM app_state_collections')
        .all<{ collection_key: string; data_json: string }>();

      for (const row of results || []) {
        if (row.collection_key === 'currentUser') continue;
        // Untuk tamu publik, lewati koleksi berat/privat sejak awal
        if (!session && (row.collection_key === 'users' || row.collection_key === 'logs' || row.collection_key === 'notifications' || row.collection_key === 'members' || row.collection_key === 'spDocs')) {
          continue;
        }
        try {
          collections[row.collection_key] = JSON.parse(row.data_json);
        } catch {
          // ignore malformed JSON
        }
      }

      if (session && !isAdminSession(session)) {
        if (session.scopeId) {
          const offRes = await d1
            .prepare('SELECT * FROM pac_officers WHERE unit_id = ? ORDER BY order_index ASC')
            .bind(session.scopeId)
            .all();
          sqlOfficers = offRes.results || [];
        } else {
          sqlOfficers = [];
        }
      } else {
        const offRes = await d1
          .prepare('SELECT * FROM pac_officers ORDER BY order_index ASC')
          .all();
        sqlOfficers = offRes.results || [];
      }
    }

    // 2. Read/merge from Cloudflare KV if bound
    if (kv) {
      for (const key of STATE_KEYS) {
        if (!session && (key === 'users' || key === 'logs' || key === 'notifications' || key === 'members' || key === 'spDocs')) {
          continue;
        }
        if (collections[key] === undefined) {
          const kvVal = await readCollection(env, key);
          if (kvVal !== null && kvVal !== undefined) {
            collections[key] = kvVal;
          }
        }
      }
    }

    // 3. Apply strict RBAC filtering & strip sensitive fields
    const filteredCollections: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(collections)) {
      if (key === 'currentUser') continue;
      const filtered = filterCollectionBySession(key, val, session);
      if (filtered !== undefined) {
        filteredCollections[key] = filtered;
      }
    }

    const payload = {
      ok: true,
      version,
      collections: filteredCollections,
      sqlOfficers,
      role: session ? session.canonicalRole : 'public',
      scopeId: session ? session.scopeId : null,
      engine: 'cloudflare-pages-kv-d1',
    };

    if (!session) {
      const headers = buildCorsHeaders(request, env);
      headers['Cache-Control'] = 'no-cache';
      headers['ETag'] = etag;
      headers['X-Cache'] = 'MISS';
      headers['X-State-Version'] = version;
      const res = new Response(JSON.stringify(payload), { status: 200, headers });

      if (cache && cacheKey) {
        context.waitUntil(cache.put(cacheKey, res.clone()));
      }
      return res;
    }

    const authRes = jsonResponse(request, payload, 200, env);
    authRes.headers.set('Cache-Control', 'no-store');
    authRes.headers.set('X-State-Version', version);
    return authRes;
  } catch (error: any) {
    return jsonResponse(
      request,
      { error: error?.message || 'Failed to load state from KV/D1' },
      500,
      env
    );
  }
}

export async function onRequestPost(context: PagesContext) {
  const { request, env } = context;
  try {
    await ensureD1Tables(env);
    const body = (await request.json()) as {
      collectionKey?: string;
      data?: unknown;
      collections?: Record<string, unknown>;
      state?: Record<string, unknown>;
      expectedVersion?: string | number;
      baseVersion?: string | number;
      version?: string | number;
    };
    const expectedVersion = parseExpectedVersionFromRequest(request, body);
    const currentVersion = await getCacheVersion(env);
    if (expectedVersion && currentVersion && expectedVersion !== String(currentVersion)) {
      return jsonResponse(
        request,
        {
          ok: false,
          code: 'STATE_VERSION_CONFLICT',
          error: 'Konflik versi data: data di server lebih baru. Muat ulang / sinkronkan data sebelum menyimpan.',
          serverVersion: currentVersion,
        },
        409,
        env
      );
    }
    const batchCollections =
      body.collections && typeof body.collections === 'object'
        ? body.collections
        : body.state && typeof body.state === 'object'
        ? body.state
        : null;

    const oversizedPath = findOversizedDataUri(batchCollections || body.data);
    if (oversizedPath) {
      return jsonResponse(
        request,
        {
          error: `Media base64 besar ditolak pada ${oversizedPath}. Unggah file ke Google Drive melalui /api/media/upload terlebih dahulu.`,
        },
        413,
        env
      );
    }

    const session = await getSession(request, env);

    const existingUsers = await readCollection(env, 'users');
    const isInitialBootstrap =
      !existingUsers &&
      batchCollections &&
      typeof batchCollections === 'object' &&
      !session;

    if (!session && !isInitialBootstrap) {
      return jsonResponse(
        request,
        { error: 'Autentikasi diperlukan (401): Silakan login terlebih dahulu.' },
        401,
        env
      );
    }

    const savePair = async (key: string, val: unknown): Promise<{ ok: boolean; status?: number; error?: string }> => {
      if (key === 'currentUser') {
        return { ok: true };
      }

      if (isInitialBootstrap) {
        const finalVal = key === 'users' ? await hashIncomingUsers(val, []) : val;
        await writeCollection(env, key, finalVal);
        if (key === 'officers') await syncOfficersToD1(env, finalVal);
        return { ok: true };
      }

      if (!session) {
        return { ok: false, status: 401, error: 'Sesi tidak valid.' };
      }

      const writeCheck = canSessionWriteCollection(session, key);
      if (!writeCheck.ok) {
        return { ok: false, status: 403, error: writeCheck.error };
      }

      if (ADMIN_ONLY_KEYS.has(key) && !isAdminSession(session)) {
        return {
          ok: false,
          status: 403,
          error: `Akses ditolak (403): Hanya admin yang dapat mengubah koleksi ${key}.`,
        };
      }

      if (key === 'users') {
        if (!Array.isArray(val)) {
          return { ok: false, status: 400, error: 'Format koleksi users tidak valid.' };
        }
        const merged = mergeUsersForGenericSync(existingUsers, val);
        const userGuard = validateUsersMutationBySession(merged.users, existingUsers, session);
        if (!userGuard.ok) {
          return { ok: false, status: 403, error: userGuard.error };
        }
        const prevIds = new Set(
          (Array.isArray(existingUsers) ? existingUsers : []).map((u: any) => String(u?.id || '').trim())
        );
        const existingOnlyNew = merged.users.filter((u: any) => !prevIds.has(String(u?.id || '').trim()));
        const hashedNew = existingOnlyNew.length > 0 ? await hashIncomingUsers(existingOnlyNew, []) : [];
        const hashedNewById = new Map(hashedNew.map((u: any) => [String(u?.id || '').trim(), u]));
        const finalUsers = merged.users.map((u: any) => {
          const uid = String(u?.id || '').trim();
          const replacement = hashedNewById.get(uid);
          if (replacement) return replacement;
          const copy = { ...u };
          delete copy.password;
          delete copy.password_hash;
          return copy;
        });
        await writeCollection(env, 'users', finalUsers);
        return { ok: true };
      }

      if (!isAdminSession(session) && BRANCH_SCOPED_KEYS.has(key)) {
        const existingCol = await readCollection(env, key);
        const scoped = mergeBranchScopedCollection(key, existingCol, val, session);
        if (!scoped.ok) {
          return { ok: false, status: 403, error: scoped.error };
        }
        await writeCollection(env, key, scoped.merged);
        if (key === 'officers') {
          await syncOfficersToD1(env, scoped.merged);
        }
        return { ok: true };
      }

      if (!isAdminSession(session)) {
        return {
          ok: false,
          status: 403,
          error: `Akses ditolak (403): Anda tidak memiliki izin untuk mengubah ${key}.`,
        };
      }

      await writeCollection(env, key, val);
      if (key === 'officers') {
        await syncOfficersToD1(env, val);
      }
      return { ok: true };
    };

    if (batchCollections) {
      for (const [k, v] of Object.entries(batchCollections)) {
        const res = await savePair(k, v);
        if (!res.ok) {
          return jsonResponse(request, { error: res.error }, res.status || 403, env);
        }
      }
      const nextVersion = await bumpCacheVersion(env);
      const out = jsonResponse(
        request,
        { ok: true, version: nextVersion, updatedAt: new Date().toISOString() },
        200,
        env
      );
      out.headers.set('X-State-Version', nextVersion);
      return out;
    }

    if (!body.collectionKey || body.data === undefined) {
      return jsonResponse(request, { error: 'collectionKey and data are required' }, 400, env);
    }

    const res = await savePair(body.collectionKey, body.data);
    if (!res.ok) {
      return jsonResponse(request, { error: res.error }, res.status || 403, env);
    }

    const nextVersion = await bumpCacheVersion(env);
    const out = jsonResponse(
      request,
      {
        ok: true,
        collectionKey: body.collectionKey,
        version: nextVersion,
        updatedAt: new Date().toISOString(),
      },
      200,
      env
    );
    out.headers.set('X-State-Version', nextVersion);
    return out;
  } catch (error: any) {
    return jsonResponse(
      request,
      { error: error?.message || 'Failed to save state to KV/D1' },
      500,
      env
    );
  }
}

export async function onRequestPut(context: PagesContext) {
  return onRequestPost(context);
}
