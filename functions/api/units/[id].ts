import type { PagesContext } from '../_types';
import {
  buildCorsHeaders,
  getRecordScopeId,
  getSession,
  isAdminSession,
  jsonResponse,
  mapD1OfficerRow,
  normalizeSpDoc,
  readCollection,
  safeDecodeParam,
  slugifyId,
} from '../_auth';

function matchesUnit(record: any, unit: any): boolean {
  if (!record || !unit) return false;
  const rId = getRecordScopeId(record);
  const uId = String(unit.id || '').trim();
  if (rId && uId && (rId.toLowerCase() === uId.toLowerCase() || slugifyId(rId) === slugifyId(uId))) {
    return true;
  }
  const rName = String(record.unitName || record.unit_name || record.organizer || '').trim().toLowerCase();
  const uName = String(unit.name || '').trim().toLowerCase();
  return !!rName && !!uName && (rName === uName || slugifyId(rName) === slugifyId(uName));
}

export async function onRequestOptions(context: PagesContext<'id'>) {
  return new Response(null, { status: 204, headers: buildCorsHeaders(context.request, context.env) });
}

export async function onRequestGet(context: PagesContext<'id'>) {
  const { request, env, params } = context;
  const rawId = safeDecodeParam(params.id);
  if (!rawId) {
    return jsonResponse(request, { error: 'ID unit tidak valid' }, 400, env);
  }
  const lowerId = rawId.toLowerCase();
  const slug = slugifyId(rawId);
  const session = await getSession(request, env);

  try {
    const units = await readCollection(env, 'units');
    const unit = Array.isArray(units)
      ? units.find((u: any) => {
          const uId = String(u?.id || '').trim();
          const uName = String(u?.name || '').trim();
          const uVillage = String(u?.villageOrSchool || '').trim();
          return (
            uId.toLowerCase() === lowerId ||
            (slug && slugifyId(uId) === slug) ||
            uName.toLowerCase() === lowerId ||
            (slug && slugifyId(uName) === slug) ||
            uVillage.toLowerCase() === lowerId
          );
        })
      : null;

    if (!unit) {
      return jsonResponse(request, { error: 'Data ranting/komisariat tidak ditemukan' }, 404, env);
    }

    const unitId = String(unit.id || '');
    if (session && !isAdminSession(session)) {
      if (!session.scopeId || (unitId !== session.scopeId && slugifyId(unitId) !== slugifyId(session.scopeId))) {
        return jsonResponse(
          request,
          { error: 'Akses ditolak (403): Operator ranting hanya dapat mengakses detail dan SP milik rantingnya sendiri.' },
          403,
          env
        );
      }
    }

    const officersRaw = await readCollection(env, 'officers');
    const spDocsRaw = await readCollection(env, 'spDocs');
    const activitiesRaw = await readCollection(env, 'activities');

    const officers = Array.isArray(officersRaw)
      ? officersRaw.filter((o: any) => matchesUnit(o, unit)).map(mapD1OfficerRow)
      : [];

    const spDocs = Array.isArray(spDocsRaw)
      ? spDocsRaw
          .filter((s: any) => matchesUnit(s, unit))
          .map((s: any) => {
            const norm = normalizeSpDoc(s);
            if (!session) {
              // Public visitors only receive non-sensitive SP metadata summary
              return {
                id: norm.id,
                unitId: norm.unitId,
                ranting_id: norm.unitId,
                unitName: norm.unitName,
                unitType: norm.unitType,
                organization: norm.organization,
                spNumber: norm.spNumber,
                validFrom: norm.validFrom,
                validUntil: norm.validUntil,
                legalizationDate: norm.legalizationDate,
                status: norm.status,
                submittedAt: norm.submittedAt,
                fileName: norm.fileName,
                fileUrl: norm.fileUrl,
                verificationNotes: norm.verificationNotes,
              };
            }
            return norm;
          })
      : [];

    const activities = Array.isArray(activitiesRaw)
      ? activitiesRaw.filter(
          (a: any) =>
            matchesUnit(a, unit) &&
            (session ? true : !a?.publicationStatus || a.publicationStatus === 'PUBLISHED')
        )
      : [];

    return jsonResponse(request, { unit, officers, spDocs, activities }, 200, env);
  } catch (error: any) {
    return jsonResponse(request, { error: error?.message || 'Gagal memuat detail unit' }, 500, env);
  }
}
