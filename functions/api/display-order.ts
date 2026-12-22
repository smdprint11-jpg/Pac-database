import type { PagesContext } from './_types';
import {
  buildCorsHeaders,
  ensureD1Tables,
  getD1,
  getRecordScopeId,
  getSession,
  isAdminSession,
  jsonResponse,
  mapD1OfficerRow,
  readCollection,
  writeCollection,
} from './_auth';

const DEFAULT_SECTION_ORDER = ['pengurus', 'rantingPk', 'kegiatan', 'galeri'];
const ALLOWED_SECTION_SET = new Set(DEFAULT_SECTION_ORDER);
const ALLOWED_NAV_KEYS = ['beranda', 'profil', 'pengurus', 'rantingPk', 'kegiatan', 'galeri', 'kontak'];
const ALLOWED_TITLE_KEYS = [
  'pengurusTitle',
  'pengurusSubtitle',
  'rantingPkTitle',
  'rantingPkSubtitle',
  'kegiatanTitle',
  'kegiatanSubtitle',
  'galeriTitle',
  'galeriSubtitle',
];
const ALLOWED_UNIT_STATUS = new Set(['AKTIF', 'TIDAK_AKTIF', 'PERLU_PERHATIAN']);

function normalizeOrder(order: unknown): string[] {
  const result: string[] = [];
  if (Array.isArray(order)) {
    for (const raw of order) {
      const k = String(raw || '').trim();
      if (ALLOWED_SECTION_SET.has(k) && !result.includes(k)) {
        result.push(k);
      }
    }
  }
  for (const k of DEFAULT_SECTION_ORDER) {
    if (!result.includes(k)) result.push(k);
  }
  return result;
}

function sortByOrder(items: any[]): any[] {
  return [...items]
    .map((item, idx) => ({ item, idx }))
    .sort((a, b) => {
      const oa = Number.isFinite(Number(a.item?.displayOrder ?? a.item?.orderIndex))
        ? Number(a.item?.displayOrder ?? a.item?.orderIndex)
        : 9999;
      const ob = Number.isFinite(Number(b.item?.displayOrder ?? b.item?.orderIndex))
        ? Number(b.item?.displayOrder ?? b.item?.orderIndex)
        : 9999;
      if (oa !== ob) return oa - ob;
      return a.idx - b.idx;
    })
    .map((entry) => entry.item);
}

function cleanText(val: unknown, maxLen = 180): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

export async function onRequestOptions(context: PagesContext): Promise<Response> {
  return new Response(null, {
    status: 204,
    headers: buildCorsHeaders(context.request, context.env),
  });
}

export async function onRequestGet(context: PagesContext): Promise<Response> {
  const { request, env } = context;
  try {
    const settings = (await readCollection(env, 'settings')) || {};
    const officersRaw = (await readCollection(env, 'officers')) || [];
    const unitsRaw = (await readCollection(env, 'units')) || [];

    const pacOfficers = Array.isArray(officersRaw)
      ? sortByOrder(officersRaw.filter((o: any) => !getRecordScopeId(o)).map(mapD1OfficerRow))
      : [];
    const units = Array.isArray(unitsRaw) ? sortByOrder(unitsRaw) : [];

    return jsonResponse(
      request,
      {
        ok: true,
        sectionOrder: normalizeOrder(settings.sectionOrder),
        navMenuLabels: settings.navMenuLabels || {},
        sectionTitles: settings.sectionTitles || {},
        officers: pacOfficers,
        units,
        updatedAt: settings.displayConfigUpdatedAt || null,
        updatedBy: settings.displayConfigUpdatedBy || null,
      },
      200,
      env
    );
  } catch (err: any) {
    return jsonResponse(
      request,
      { error: err?.message || 'Gagal memuat konfigurasi urutan tampil' },
      500,
      env
    );
  }
}

async function handleSaveDisplayOrder(context: PagesContext): Promise<Response> {
  const { request, env } = context;
  const session = await getSession(request, env);
  if (!session) {
    return jsonResponse(request, { error: 'Autentikasi diperlukan (401)' }, 401, env);
  }
  if (!isAdminSession(session)) {
    return jsonResponse(
      request,
      {
        error:
          'Akses ditolak (403): Hanya super_admin atau admin_pac yang diizinkan mengubah urutan dan nama tampil.',
      },
      403,
      env
    );
  }

  try {
    const body = (await request.json().catch(() => null)) as Record<string, any> | null;
    if (!body || typeof body !== 'object') {
      return jsonResponse(request, { error: 'Payload JSON tidak valid' }, 400, env);
    }

    const updatedAt = new Date().toISOString();
    const updatedBy = session.fullName || session.username || 'Admin';

    const currentSettings = (await readCollection(env, 'settings')) || {};
    const currentOfficersRaw = (await readCollection(env, 'officers')) || [];
    const currentUnitsRaw = (await readCollection(env, 'units')) || [];
    const currentOfficers = Array.isArray(currentOfficersRaw) ? [...currentOfficersRaw] : [];
    const currentUnits = Array.isArray(currentUnitsRaw) ? [...currentUnitsRaw] : [];

    // 1. Update section order & menu/section labels
    const nextSettings: Record<string, any> = {
      ...currentSettings,
      sectionOrder:
        body.sectionOrder !== undefined
          ? normalizeOrder(body.sectionOrder)
          : normalizeOrder(currentSettings.sectionOrder),
      navMenuLabels: { ...(currentSettings.navMenuLabels || {}) },
      sectionTitles: { ...(currentSettings.sectionTitles || {}) },
      displayConfigUpdatedAt: updatedAt,
      displayConfigUpdatedBy: updatedBy,
    };

    if (body.navMenuLabels && typeof body.navMenuLabels === 'object') {
      for (const key of ALLOWED_NAV_KEYS) {
        if (body.navMenuLabels[key] !== undefined) {
          const val = cleanText(body.navMenuLabels[key], 80);
          if (val) nextSettings.navMenuLabels[key] = val;
        }
      }
    }

    if (body.sectionTitles && typeof body.sectionTitles === 'object') {
      for (const key of ALLOWED_TITLE_KEYS) {
        if (body.sectionTitles[key] !== undefined) {
          const val = cleanText(body.sectionTitles[key], 240);
          if (val) nextSettings.sectionTitles[key] = val;
        }
      }
    }

    // 2. Update PAC officers (order, fullName, position, nia) — never touch branch unit officers here
    let nextOfficers = currentOfficers;
    const updatedD1Officers: any[] = [];
    if (Array.isArray(body.officers)) {
      const updateMap = new Map<string, any>();
      body.officers.forEach((entry: any, idx: number) => {
        const id = cleanText(entry?.id, 120);
        if (!id) return;
        const parsedOrder = Number(entry?.displayOrder ?? entry?.orderIndex);
        const order = Number.isFinite(parsedOrder) && parsedOrder >= 1 ? Math.round(parsedOrder) : idx + 1;
        updateMap.set(id, { ...entry, order });
      });

      nextOfficers = currentOfficers.map((o: any) => {
        if (getRecordScopeId(o)) return o;
        const patch = updateMap.get(String(o?.id || '').trim());
        if (!patch) return o;
        const fullName = cleanText(patch.fullName, 140) || o.fullName;
        const position = cleanText(patch.position, 140) || o.position;
        const nia = patch.nia !== undefined ? cleanText(patch.nia, 64) : o.nia;
        const updatedOfficer = {
          ...o,
          fullName,
          position,
          nia,
          displayOrder: patch.order,
          orderIndex: patch.order,
        };
        updatedD1Officers.push(updatedOfficer);
        return updatedOfficer;
      });
    }

    // Sync pacOfficersSlider with updated PAC officers order & labels
    const sortedPac = sortByOrder(nextOfficers.filter((o: any) => !getRecordScopeId(o)));
    if (sortedPac.length > 0) {
      nextSettings.pacOfficersSlider = sortedPac.map((o: any) => ({
        id: `slide-${o.id}`,
        name: o.fullName,
        position: o.position,
        organization: o.organization === 'IPPNU' ? 'IPPNU' : 'IPNU',
        photo: o.photoUrl || o.avatar || '/images/avatar-default.svg',
        quote:
          o.bio || o.description || `Pengurus Harian PAC ${o.organization} Kecamatan Dukun`,
      }));
    }

    // 3. Update Units (order, name, villageOrSchool, activeStatus)
    let nextUnits = currentUnits;
    const renamedUnits = new Map<string, string>();
    if (Array.isArray(body.units)) {
      const updateMap = new Map<string, any>();
      body.units.forEach((entry: any, idx: number) => {
        const id = cleanText(entry?.id, 120);
        if (!id) return;
        const parsedOrder = Number(entry?.displayOrder ?? entry?.orderIndex);
        const order = Number.isFinite(parsedOrder) && parsedOrder >= 1 ? Math.round(parsedOrder) : idx + 1;
        updateMap.set(id, { ...entry, order });
      });

      nextUnits = currentUnits.map((u: any) => {
        const uid = String(u?.id || '').trim();
        const patch = updateMap.get(uid);
        if (!patch) return u;
        const nextName = cleanText(patch.name, 140) || u.name;
        const nextVillage =
          patch.villageOrSchool !== undefined
            ? cleanText(patch.villageOrSchool, 140) || u.villageOrSchool
            : u.villageOrSchool;
        const rawStatus = cleanText(patch.activeStatus, 32).toUpperCase();
        const nextStatus = ALLOWED_UNIT_STATUS.has(rawStatus) ? rawStatus : u.activeStatus;
        if (nextName !== u.name) {
          renamedUnits.set(uid, nextName);
        }
        return {
          ...u,
          name: nextName,
          villageOrSchool: nextVillage,
          activeStatus: nextStatus,
          displayOrder: patch.order,
          orderIndex: patch.order,
          lastUpdated: updatedAt.split('T')[0],
        };
      });
    }

    const sortedUnits = sortByOrder(nextUnits);

    // Persist renamed unit names to related collections so filters/details stay synced
    if (renamedUnits.size > 0) {
      nextOfficers = nextOfficers.map((o: any) => {
        const uid = getRecordScopeId(o);
        return uid && renamedUnits.has(uid) ? { ...o, unitName: renamedUnits.get(uid) } : o;
      });
      for (const relKey of ['members', 'spDocs', 'activities']) {
        const relData = await readCollection(env, relKey);
        if (Array.isArray(relData)) {
          let changed = false;
          const nextRel = relData.map((item: any) => {
            const uid = getRecordScopeId(item);
            if (uid && renamedUnits.has(uid)) {
              changed = true;
              const newUnitName = renamedUnits.get(uid);
              return relKey === 'activities'
                ? { ...item, unitName: newUnitName, organizer: newUnitName }
                : { ...item, unitName: newUnitName };
            }
            return item;
          });
          if (changed) {
            await writeCollection(env, relKey, nextRel);
          }
        }
      }
    }

    // Persist to both KV and D1
    await writeCollection(env, 'settings', nextSettings);
    await writeCollection(env, 'officers', nextOfficers);
    await writeCollection(env, 'units', sortedUnits);

    // Sync updated PAC officer fields to relational D1 table `pac_officers`
    const d1 = getD1(env);
    if (d1 && updatedD1Officers.length > 0) {
      try {
        await ensureD1Tables(env);
        for (const off of updatedD1Officers) {
          await d1
            .prepare(
              `UPDATE pac_officers
               SET full_name = ?, position = ?, nia = ?, order_index = ?, updated_at = datetime('now')
               WHERE id = ?`
            )
            .bind(
              String(off.fullName || ''),
              String(off.position || ''),
              String(off.nia || ''),
              Number(off.orderIndex || 1),
              String(off.id)
            )
            .run();
        }
      } catch {
        // Collection state in KV + D1 already updated
      }
    }

    return jsonResponse(
      request,
      {
        ok: true,
        settings: nextSettings,
        officers: nextOfficers,
        units: sortedUnits,
        updatedAt,
        updatedBy,
      },
      200,
      env
    );
  } catch (err: any) {
    return jsonResponse(
      request,
      { error: err?.message || 'Gagal menyimpan konfigurasi urutan tampil' },
      500,
      env
    );
  }
}

export async function onRequestPost(context: PagesContext): Promise<Response> {
  return handleSaveDisplayOrder(context);
}

export async function onRequestPut(context: PagesContext): Promise<Response> {
  return handleSaveDisplayOrder(context);
}
