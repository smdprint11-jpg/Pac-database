import type { PagesContext } from '../_types';
import {
  buildClearSessionCookie,
  buildCorsHeaders,
  hashPasswordPbkdf2,
  isAdminResetDisabled,
  jsonResponse,
  matchesUserRecord,
  normalizeCanonicalRole,
  normalizeLoginIdentifier,
  readCollection,
  revokeUserSessions,
  timingSafeCompareSecret,
  withSetCookieHeader,
  writeCollection,
} from '../_auth';

// Token reset HANYA diterima dari header X-Admin-Reset-Token (tidak dari query URL atau Bearer).
function extractResetToken(request: Request): string {
  return String(request.headers.get('X-Admin-Reset-Token') || '').trim();
}

function renderRecoveryPage(): Response {
  const html = `<!doctype html>
<html lang="id">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Recovery Password Admin - Pelajar NU Dukun</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 20px; font-family: system-ui, -apple-system, sans-serif; background: linear-gradient(135deg, #ecf7f1, #f8fbf9 55%, #e3f2ea); color: #12211a; }
    .card { width: 100%; max-width: 420px; background: rgba(255,255,255,.94); border: 1px solid #d1e5da; border-radius: 20px; padding: 28px 24px; box-shadow: 0 18px 42px -18px rgba(12,72,44,.25); }
    h1 { margin: 0 0 6px; font-size: 20px; color: #0b4a2e; }
    p.sub { margin: 0 0 20px; font-size: 13px; color: #465950; line-height: 1.5; }
    label { display: block; font-size: 12px; font-weight: 600; margin: 12px 0 6px; color: #20372d; }
    input { width: 100%; padding: 10px 12px; border-radius: 12px; border: 1px solid #bfd6ca; font-size: 14px; outline: none; }
    input:focus { border-color: #0f6b43; box-shadow: 0 0 0 3px rgba(15,107,67,.14); }
    button { width: 100%; margin-top: 18px; padding: 12px 16px; border: 0; border-radius: 12px; background: #0f6b43; color: #fff; font-size: 14px; font-weight: 700; cursor: pointer; }
    button:disabled { opacity: .65; cursor: not-allowed; }
    .msg { margin-top: 14px; padding: 10px 12px; border-radius: 12px; font-size: 13px; display: none; }
    .msg.ok { display: block; background: #e6f7ee; color: #0b4a2e; border: 1px solid #9ad9b8; }
    .msg.err { display: block; background: #fef2f2; color: #991b1b; border: 1px solid #fecaca; }
  </style>
</head>
<body>
  <main class="card">
    <h1>Reset Password Admin</h1>
    <p class="sub">Formulir pemulihan akun <strong>super_admin</strong> tanpa perlu curl atau PowerShell.</p>
    <form id="resetForm" autocomplete="off">
      <label for="resetToken">Token Reset Darurat (X-Admin-Reset-Token)</label>
      <input id="resetToken" type="password" required autocomplete="off" placeholder="Tempel ADMIN_RESET_TOKEN" />
      <label for="username">Username</label>
      <input id="username" type="text" value="adminsuper" />
      <label for="newPassword">Password Baru (minimal 6 karakter)</label>
      <input id="newPassword" type="password" minlength="6" required />
      <label for="confirmPassword">Konfirmasi Password Baru</label>
      <input id="confirmPassword" type="password" minlength="6" required />
      <button id="submitBtn" type="submit">Reset Password Sekarang</button>
    </form>
    <div id="statusMsg" class="msg" role="status"></div>
  </main>
  <script>
    (function () {
      const form = document.getElementById("resetForm");
      const btn = document.getElementById("submitBtn");
      const msg = document.getElementById("statusMsg");
      function show(text, ok) { msg.textContent = text; msg.className = "msg " + (ok ? "ok" : "err"); }
      form.addEventListener("submit", async function (e) {
        e.preventDefault();
        const resetToken = (document.getElementById("resetToken").value || "").trim();
        if (!resetToken) { show("Token X-Admin-Reset-Token wajib diisi.", false); return; }
        const username = (document.getElementById("username").value || "").trim() || "adminsuper";
        const newPassword = document.getElementById("newPassword").value || "";
        const confirmPassword = document.getElementById("confirmPassword").value || "";
        if (newPassword.length < 6) { show("Password baru minimal 6 karakter.", false); return; }
        if (newPassword !== confirmPassword) { show("Konfirmasi password tidak cocok.", false); return; }
        btn.disabled = true;
        try {
          const res = await fetch("/api/auth/admin-reset-password", {
            method: "POST",
            headers: { "Content-Type": "application/json", "X-Admin-Reset-Token": resetToken },
            body: JSON.stringify({ username: username, newPassword: newPassword }),
          });
          const data = await res.json().catch(function () { return null; });
          if (res.ok && data && data.ok) {
            show((data.message || "Password berhasil direset.") + " Silakan login kembali.", true);
            form.reset();
            document.getElementById("username").value = username;
          } else {
            show((data && data.error) || "Gagal mereset password.", false);
          }
        } catch (_err) {
          show("Gagal terhubung ke server.", false);
        } finally {
          btn.disabled = false;
        }
      });
    })();
  </script>
</body>
</html>`;
  return new Response(html, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy':
        "default-src 'self'; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self' https://pelajarnudukun.my.id https://www.pelajarnudukun.my.id; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
    },
  });
}

export async function onRequestOptions(context: PagesContext) {
  return new Response(null, { status: 204, headers: buildCorsHeaders(context.request, context.env) });
}

export async function onRequestGet(context: PagesContext) {
  const { request, env } = context;
  if (isAdminResetDisabled(env)) {
    return jsonResponse(
      request,
      { ok: false, code: 'ADMIN_RESET_DISABLED', error: 'Endpoint reset password darurat sedang dinonaktifkan (DISABLE_ADMIN_RESET=true).' },
      403,
      env
    );
  }
  const reqUrl = new URL(request.url);
  if (reqUrl.searchParams.has('token')) {
    return jsonResponse(
      request,
      { ok: false, error: 'Token reset dilarang dikirim melalui query URL. Gunakan header X-Admin-Reset-Token.' },
      400,
      env
    );
  }
  const configuredToken = String(env?.ADMIN_RESET_TOKEN || '').trim();
  const providedToken = extractResetToken(request);
  if (!configuredToken || !providedToken || !(await timingSafeCompareSecret(providedToken, configuredToken))) {
    const headers = new Headers(buildCorsHeaders(request, env));
    headers.set('Allow', 'POST');
    return new Response(
      JSON.stringify({
        ok: false,
        error: 'Method Not Allowed (405). Endpoint /api/auth/admin-reset-password khusus metode POST dengan header X-Admin-Reset-Token.',
      }),
      { status: 405, headers }
    );
  }
  return renderRecoveryPage();
}

export async function onRequestPost(context: PagesContext) {
  const { request, env } = context;
  if (isAdminResetDisabled(env)) {
    return jsonResponse(
      request,
      { ok: false, code: 'ADMIN_RESET_DISABLED', error: 'Endpoint reset password darurat sedang dinonaktifkan (DISABLE_ADMIN_RESET=true).' },
      403,
      env
    );
  }
  const reqUrl = new URL(request.url);
  if (reqUrl.searchParams.has('token')) {
    return jsonResponse(
      request,
      { ok: false, error: 'Token reset dilarang dikirim melalui query URL. Gunakan header X-Admin-Reset-Token.' },
      400,
      env
    );
  }
  const configuredToken = String(env?.ADMIN_RESET_TOKEN || '').trim();
  if (!configuredToken) {
    return jsonResponse(
      request,
      { ok: false, error: 'Endpoint reset password dinonaktifkan (ADMIN_RESET_TOKEN belum diatur).' },
      503,
      env
    );
  }

  const providedToken = extractResetToken(request);
  if (!providedToken || !(await timingSafeCompareSecret(providedToken, configuredToken))) {
    return jsonResponse(request, { ok: false, error: 'Token otorisasi tidak valid.' }, 401, env);
  }

  let body: { username?: string; newPassword?: string; fullName?: string };
  try {
    body = (await request.json()) as { username?: string; newPassword?: string; fullName?: string };
  } catch {
    return jsonResponse(request, { ok: false, error: 'Format permintaan tidak valid.' }, 400, env);
  }

  const newPassword = String(body?.newPassword ?? '');
  if (newPassword.length < 6) {
    return jsonResponse(
      request,
      { ok: false, error: 'Password baru minimal 6 karakter.' },
      400,
      env
    );
  }

  const normalizedUsername = normalizeLoginIdentifier(body?.username ?? '').replace(/^@+/, '');
  const hasExplicitUsername = Boolean(normalizedUsername);
  const targetUsername = normalizedUsername || 'adminsuper';
  const storedUsers = await readCollection(env, 'users');
  const rawUsers = Array.isArray(storedUsers) ? storedUsers : [];
  const passwordHash = await hashPasswordPbkdf2(newPassword);
  const nowIso = new Date().toISOString();

  const normUname = (v: unknown) => normalizeLoginIdentifier(v ?? '').replace(/^@+/, '');

  const matchedEntries: Array<{ idx: number; user: any }> = [];
  for (let i = 0; i < rawUsers.length; i++) {
    const u = rawUsers[i];
    if (!u || typeof u !== 'object') continue;
    const uName = normUname(u.username);
    const uId = normalizeLoginIdentifier(u.id ?? '');
    const match =
      (Boolean(uName) && uName === targetUsername) ||
      (hasExplicitUsername && (uId === targetUsername || matchesUserRecord(u, targetUsername))) ||
      (!hasExplicitUsername && normalizeCanonicalRole(u.role) === 'super_admin');
    if (match) matchedEntries.push({ idx: i, user: u });
  }
  if (matchedEntries.length === 0 && !hasExplicitUsername) {
    const defIdx = rawUsers.findIndex((u: any) => String(u?.id || '').trim() === 'user-superadmin');
    if (defIdx !== -1) matchedEntries.push({ idx: defIdx, user: rawUsers[defIdx] });
  }

  if (matchedEntries.length === 0) {
    const hasDefaultId = rawUsers.some((u: any) => String(u?.id || '').trim() === 'user-superadmin');
    const createdUser: any = {
      id: hasDefaultId ? `user-superadmin-${Date.now()}` : 'user-superadmin',
      username: targetUsername,
      fullName: String(body?.fullName || 'Super Admin PAC').trim() || 'Super Admin PAC',
      role: 'super_admin',
      isActive: true,
      passwordHash,
      passwordUpdatedAt: nowIso,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    delete createdUser.password;
    delete createdUser.password_hash;

    const nextUsers = [...rawUsers, createdUser];
    await writeCollection(env, 'users', nextUsers);
    await revokeUserSessions(env, String(createdUser.id));

    return withSetCookieHeader(
      jsonResponse(
        request,
        {
          ok: true,
          created: true,
          id: createdUser.id,
          username: createdUser.username,
          role: createdUser.role,
          removedDuplicateIds: [],
          updatedAt: createdUser.passwordUpdatedAt,
          message: `Akun super_admin "${createdUser.username}" berhasil dibuat dan disimpan.`,
        },
        200,
        env
      ),
      buildClearSessionCookie(request, env)
    );
  }

  const primaryEntry =
    matchedEntries.find((m) => String(m.user?.id || '').trim() === 'user-superadmin') ||
    matchedEntries.find((m) => normalizeCanonicalRole(m.user?.role) === 'super_admin') ||
    matchedEntries[0];

  const existingPrimary = primaryEntry.user && typeof primaryEntry.user === 'object' ? primaryEntry.user : {};
  const metaKeys = [
    'fullName',
    'email',
    'phone',
    'avatar',
    'scopeId',
    'targetUnitId',
    'targetUnitName',
    'targetUnitType',
    'unitPenugasan',
    'createdAt',
    'lastLogin',
  ];
  const mergedMeta: Record<string, any> = {};
  for (const rec of [
    existingPrimary,
    ...matchedEntries.filter((m) => m !== primaryEntry).map((m) => m.user),
  ]) {
    if (!rec || typeof rec !== 'object') continue;
    for (const k of metaKeys) {
      if (
        (mergedMeta[k] === undefined || mergedMeta[k] === null || mergedMeta[k] === '') &&
        rec[k] !== undefined &&
        rec[k] !== null &&
        String(rec[k]).trim() !== ''
      ) {
        mergedMeta[k] = rec[k];
      }
    }
  }

  const resolvedId = String(existingPrimary.id || '').trim() || 'user-superadmin';
  const resolvedUsername = hasExplicitUsername
    ? targetUsername
    : normUname(existingPrimary.username) || 'adminsuper';

  const removedDuplicateIds: string[] = [];
  for (const m of matchedEntries) {
    if (m === primaryEntry) continue;
    const dupId = String(m.user?.id || '').trim();
    if (dupId && dupId !== resolvedId) removedDuplicateIds.push(dupId);
  }

  const updatedUser: any = {
    ...existingPrimary,
    ...mergedMeta,
    id: resolvedId,
    username: resolvedUsername,
    fullName:
      String(body?.fullName || '').trim() ||
      String(mergedMeta.fullName || existingPrimary.fullName || 'Super Admin PAC').trim(),
    role: 'super_admin',
    isActive: true,
    passwordHash,
    passwordUpdatedAt: nowIso,
    updatedAt: nowIso,
  };
  delete updatedUser.password;
  delete updatedUser.password_hash;

  const matchedIndices = new Set(matchedEntries.map((m) => m.idx));
  const keptIds = new Set([resolvedId]);
  const nextUsers: any[] = [];
  for (let i = 0; i < rawUsers.length; i++) {
    const cur = rawUsers[i];
    if (i === primaryEntry.idx) {
      nextUsers.push(updatedUser);
      continue;
    }
    if (matchedIndices.has(i)) continue;
    const curId = String(cur?.id || '').trim();
    const curUser = normUname(cur?.username);
    if (curUser && curUser === resolvedUsername) {
      if (curId && curId !== resolvedId) removedDuplicateIds.push(curId);
      continue;
    }
    if (curId && keptIds.has(curId)) continue;
    if (curId) keptIds.add(curId);
    nextUsers.push(cur);
  }

  await writeCollection(env, 'users', nextUsers);
  await revokeUserSessions(env, resolvedId);
  for (const dupId of removedDuplicateIds) {
    await revokeUserSessions(env, dupId);
  }

  return withSetCookieHeader(
    jsonResponse(
      request,
      {
        ok: true,
        created: false,
        id: updatedUser.id,
        username: updatedUser.username,
        role: updatedUser.role,
        removedDuplicateIds,
        updatedAt: updatedUser.passwordUpdatedAt,
        message:
          removedDuplicateIds.length > 0
            ? `Password admin berhasil direset, ${removedDuplicateIds.length} record duplikat digabung/dihapus, dan sesi lama telah dicabut.`
            : 'Password admin berhasil direset dan sesi lama telah dicabut.',
      },
      200,
      env
    ),
    buildClearSessionCookie(request, env)
  );
}
