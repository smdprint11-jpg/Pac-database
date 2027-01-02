// Shared audience rules: an explicit unit is always a hard boundary.
// Legacy unaddressed/system verification messages are PAC-only.
const roleOf = (r) => ['super_admin', 'admin_pac'].includes(String(r).toLowerCase())
  ? String(r).toLowerCase() : 'operator_ranting';
const idOf = (u) => String(u?.userId || u?.id || '');
const list = (x) => Array.isArray(x) ? x : [];
const admin = (u) => ['super_admin', 'admin_pac'].includes(roleOf(u?.canonicalRole || u?.role));
export function canReceiveNotification(n, user) {
  if (!n || !user) return false;
  const role = roleOf(user.canonicalRole || user.role);
  const target = String(n.targetRole || '').toLowerCase();
  const unit = String(n.targetUnitId || '').trim().toLowerCase();
  const scope = String(user.scopeId || user.targetUnitId || '').trim().toLowerCase();
  if (unit) return !admin(user) && scope === unit &&
    (!target || target === 'all' || ['operator_ranting','user_ranting','user_pk'].includes(target));
  if (target === 'all' && n.broadcast === true && n.type !== 'verification') return true;
  if (!target || target === 'admin_pac' || target === 'all') return admin(user);
  if (target === 'super_admin') return role === 'super_admin';
  return false; // branch notifications require a concrete target unit
}
export function visibleNotifications(data, user) {
  const uid = idOf(user);
  return list(data).filter(n => canReceiveNotification(n, user) && !list(n.dismissedBy).includes(uid)).map(n => {
    const { readBy, dismissedBy, ...safe } = n;
    return { ...safe, isRead: list(readBy).includes(uid), read: list(readBy).includes(uid) };
  });
}
export function mergeNotificationUpdates(existing, incoming, user) {
  const byId = new Map(list(existing).map(n => [String(n.id), n]));
  const uid = idOf(user);
  if (!uid || !Array.isArray(incoming)) throw Object.assign(new Error('Payload notifikasi tidak valid.'), {status:400});
  for (const n of incoming) {
    const id = String(n?.id || '').trim();
    if (!id) throw Object.assign(new Error('ID notifikasi wajib diisi.'), {status:400});
    const prev = byId.get(id);
    if (prev) {
      if (!canReceiveNotification(prev,user)) continue; // ignore stale/outgoing copies
      if (n.isRead === true) byId.set(id,{...prev,readBy:[...new Set([...list(prev.readBy),uid])]});
      continue;
    }
    // A branch may submit notices to PAC only, never to another branch or all.
    if (!admin(user) && (n.targetRole !== 'admin_pac' || n.targetUnitId)) {
      throw Object.assign(new Error('Operator hanya dapat mengirim notifikasi kepada Admin PAC.'), {status:403});
    }
    const { readBy, dismissedBy, isRead, read, ...safe } = n;
    byId.set(id,{...safe,id,createdBy:uid,isRead:false,read:false,readBy:[],dismissedBy:[]});
  }
  return [...byId.values()];
}
export function dismissNotifications(existing, ids, user) {
  const targets = new Set(ids.map(String));
  const uid = idOf(user);
  return list(existing).map(n => targets.has(String(n.id)) && canReceiveNotification(n,user)
    ? {...n,dismissedBy:[...new Set([...list(n.dismissedBy),uid])]} : n);
}
