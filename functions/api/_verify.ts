import {
  buildCorsHeaders,
  getRecordScopeId,
  getSession,
  isAdminSession,
  isSessionReadOnly,
  jsonResponse,
  normalizeSpDoc,
  readCollection,
  safeDecodeParam,
  writeCollection,
} from './_auth';
import type { Env } from './_types';

const VERIFY_TYPE_MAP: Record<string, string> = {
  sp: 'spDocs',
  spdoc: 'spDocs',
  spdocs: 'spDocs',
  'sp-doc': 'spDocs',
  'sp-docs': 'spDocs',
  member: 'members',
  members: 'members',
  anggota: 'members',
  officer: 'officers',
  officers: 'officers',
  pengurus: 'officers',
  activity: 'activities',
  activities: 'activities',
  kegiatan: 'activities',
  unit: 'units',
  units: 'units',
  ranting: 'units',
  pk: 'units',
};

function parseVerifyAction(raw: unknown) {
  const clean = String(raw || '').trim().toLowerCase();
  if (['approve', 'approved', 'verify', 'verified', 'aktif', 'active', 'disetujui'].includes(clean)) {
    return {
      status: 'AKTIF',
      verificationStatus: 'VERIFIED',
      spStatus: 'AKTIF',
      needsRevision: false,
      label: 'Disetujui & Aktif',
    };
  }
  if (['reject', 'rejected', 'ditolak', 'tidak_aktif', 'inactive'].includes(clean)) {
    return {
      status: 'DITOLAK',
      verificationStatus: 'REJECTED',
      spStatus: 'DITOLAK',
      needsRevision: true,
      label: 'Ditolak',
    };
  }
  if (['revision', 'perlu_revisi', 'revisi', 'needs_revision'].includes(clean)) {
    return {
      status: 'MENUNGGU_VERIFIKASI',
      verificationStatus: 'NEEDS_REVISION',
      spStatus: 'PERLU_REVISI',
      needsRevision: true,
      label: 'Perlu Revisi',
    };
  }
  if (['pending', 'menunggu', 'menunggu_verifikasi', 'waiting'].includes(clean)) {
    return {
      status: 'MENUNGGU_VERIFIKASI',
      verificationStatus: 'PENDING',
      spStatus: 'MENUNGGU_VERIFIKASI',
      needsRevision: false,
      label: 'Menunggu Verifikasi',
    };
  }
  return null;
}

export function handleVerifyOptions(request: Request, env: Env) {
  return new Response(null, { status: 204, headers: buildCorsHeaders(request, env) });
}

export async function handleVerifyRequest(
  request: Request,
  env: Env,
  rawType?: string,
  rawId?: string
): Promise<Response> {
  const session = await getSession(request, env);
  if (!session) {
    return jsonResponse(request, { ok: false, error: 'Autentikasi diperlukan (401).' }, 401, env);
  }
  if (!isAdminSession(session)) {
    return jsonResponse(
      request,
      { ok: false, error: 'Akses ditolak (403): Hanya Admin/Super Admin yang dapat memverifikasi.' },
      403,
      env
    );
  }
  if (isSessionReadOnly(session)) {
    return jsonResponse(
      request,
      { ok: false, error: 'Akses ditolak (403): Akun Anda dalam mode Baca Saja.' },
      403,
      env
    );
  }

  try {
    const body = await request.json().catch(() => null);
    const cleanType = safeDecodeParam(rawType || body?.type || 'sp-docs').trim().toLowerCase();
    const collectionKey = VERIFY_TYPE_MAP[cleanType];
    if (!collectionKey) {
      return jsonResponse(
        request,
        { ok: false, error: `Tipe verifikasi "${cleanType}" tidak dikenali.` },
        400,
        env
      );
    }
    const targetId = safeDecodeParam(
      rawId || body?.id || body?.docId || body?.recordId || ''
    ).trim();
    if (!targetId) {
      return jsonResponse(request, { ok: false, error: 'ID item verifikasi wajib diisi.' }, 400, env);
    }
    const parsed = parseVerifyAction(body?.action || body?.status || body?.decision);
    if (!parsed) {
      return jsonResponse(
        request,
        {
          ok: false,
          error: 'Aksi verifikasi tidak valid. Gunakan: approve/verified, reject/rejected, revision, atau pending.',
        },
        400,
        env
      );
    }

    const note = String(
      body?.note ?? body?.notes ?? body?.verifierNote ?? body?.reason ?? ''
    ).trim();
    const nowIso = new Date().toISOString();

    const list = await readCollection(env, collectionKey);
    if (!Array.isArray(list)) {
      return jsonResponse(
        request,
        { ok: false, error: `Koleksi "${collectionKey}" tidak valid atau belum tersedia.` },
        500,
        env
      );
    }
    const idx = list.findIndex((item: any) => String(item?.id || '') === targetId);
    if (idx === -1) {
      return jsonResponse(
        request,
        { ok: false, error: `Data ${collectionKey} dengan ID "${targetId}" tidak ditemukan.` },
        404,
        env
      );
    }

    const currentItem = list[idx];
    const scopeId =
      getRecordScopeId(currentItem) || (collectionKey === 'units' ? String(currentItem?.id || '') : '');
    const isPacSp =
      collectionKey === 'spDocs' &&
      (currentItem?.scopeLevel === 'PAC' || currentItem?.unitId === 'pac-dukun');
    const updatedItem =
      collectionKey === 'spDocs'
        ? normalizeSpDoc({
            ...currentItem,
            status: parsed.status,
            verificationStatus: parsed.verificationStatus,
            spStatus: parsed.spStatus,
            needsRevision: parsed.needsRevision,
            verifiedAt: nowIso,
            verifiedBy: session.fullName || session.username,
            verifiedById: session.userId,
            verifierNote: note || currentItem.verifierNote || '',
            verificationNote: note || currentItem.verificationNote || '',
            verificationNotes: note || currentItem.verificationNotes || '',
            notes: note || currentItem.notes || '',
            updatedAt: nowIso,
          })
        : {
            ...currentItem,
            verificationStatus: parsed.verificationStatus,
            status:
              collectionKey === 'units' || collectionKey === 'activities'
                ? currentItem.status
                : parsed.status,
            needsRevision: parsed.needsRevision,
            verifiedAt: nowIso,
            verifiedBy: session.fullName || session.username,
            verifiedById: session.userId,
            verifierNote: note || currentItem.verifierNote || '',
            verificationNote: note || currentItem.verificationNote || '',
            notes: note || currentItem.notes || '',
            updatedAt: nowIso,
          };

    const nextList = [...list];
    nextList[idx] = updatedItem;
    await writeCollection(env, collectionKey, nextList);

    const existingNotifs = await readCollection(env, 'notifications');
    const entityLabel =
      currentItem.spNumber ||
      currentItem.fileName ||
      currentItem.fullName ||
      currentItem.title ||
      currentItem.name ||
      targetId;
    const notification = {
      id: `notif-ver-${collectionKey}-${targetId}-${Date.now()}`,
      type: 'verification',
      entityType: collectionKey,
      entityId: targetId,
      status: parsed.verificationStatus,
      title:
        collectionKey === 'spDocs'
          ? `Status SP: ${parsed.label}`
          : `Verifikasi ${cleanType}: ${parsed.label}`,
      message: note
        ? `${entityLabel} telah ${parsed.label.toLowerCase()} oleh ${session.fullName || session.username}. Catatan: ${note}`
        : `${entityLabel} telah ${parsed.label.toLowerCase()} oleh ${session.fullName || session.username}.`,
      note,
      targetRole: isPacSp || !scopeId ? 'all' : 'operator_ranting',
      targetUnitId: !isPacSp && scopeId ? scopeId : undefined,
      scopeId: !isPacSp && scopeId ? scopeId : undefined,
      timestamp: nowIso.replace('T', ' ').substring(0, 16),
      isRead: false,
      read: false,
      createdAt: nowIso,
      updatedAt: nowIso,
      actionLink: collectionKey === 'spDocs' ? 'sp' : undefined,
    };
    const nextNotifs = Array.isArray(existingNotifs)
      ? [notification, ...existingNotifs.slice(0, 199)]
      : [notification];
    await writeCollection(env, 'notifications', nextNotifs);

    return jsonResponse(
      request,
      {
        ok: true,
        updatedAt: nowIso,
        savedKeys: [collectionKey, 'notifications'],
        type: cleanType,
        collection: collectionKey,
        id: targetId,
        item: updatedItem,
        notification,
      },
      200,
      env
    );
  } catch (error: any) {
    return jsonResponse(
      request,
      { ok: false, error: error?.message || 'Gagal memverifikasi data.' },
      500,
      env
    );
  }
}
