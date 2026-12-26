import type { PagesContext } from '../_types';
import {
  buildCorsHeaders,
  getSession,
  isAdminSession,
  jsonResponse,
  slugifyId,
} from '../_auth';

const ALLOWED_FOLDERS = new Set(['avatars', 'news', 'gallery', 'sp-docs']);
const EXT_MAP: Record<string, string> = {
  'image/webp': 'webp',
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'application/pdf': 'pdf',
};

function isAllowedGasUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    return (
      parsed.hostname === 'script.google.com' ||
      parsed.hostname === 'script.googleusercontent.com'
    );
  } catch {
    return false;
  }
}

function isSafeHttpUrl(val: unknown): val is string {
  if (typeof val !== 'string' || !val.trim()) return false;
  try {
    const parsed = new URL(val);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export async function onRequestOptions(context: PagesContext) {
  return new Response(null, { status: 204, headers: buildCorsHeaders(context.request, context.env) });
}

export async function onRequestPost(context: PagesContext) {
  const { request, env } = context;
  const session = await getSession(request, env);
  if (!session) {
    return jsonResponse(request, { ok: false, error: 'Unauthorized' }, 401, env);
  }

  const gasUrl = String(env.GAS_UPLOAD_URL || '').trim();
  const gasSecret = String(env.GAS_UPLOAD_SECRET || '').trim();
  if (!gasUrl || !gasSecret) {
    return jsonResponse(
      request,
      {
        ok: false,
        code: 'GAS_CONFIG_INVALID',
        error: 'GAS_UPLOAD_URL atau GAS_UPLOAD_SECRET belum diatur di server.',
      },
      503,
      env
    );
  }
  if (!isAllowedGasUrl(gasUrl)) {
    return jsonResponse(
      request,
      {
        ok: false,
        code: 'GAS_CONFIG_INVALID',
        error: 'Konfigurasi GAS_UPLOAD_URL tidak valid (wajib HTTPS script.google.com).',
      },
      503,
      env
    );
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return jsonResponse(request, { ok: false, error: 'Format multipart/form-data tidak valid.' }, 400, env);
  }

  const file = form.get('file');
  const folder = String(form.get('folder') || 'gallery').trim().toLowerCase();
  const entityId = slugifyId(String(form.get('entityId') || 'item')) || 'item';

  if (!ALLOWED_FOLDERS.has(folder)) {
    return jsonResponse(request, { ok: false, error: 'Folder media tidak valid.' }, 400, env);
  }
  if ((folder === 'avatars' || folder === 'news') && !isAdminSession(session)) {
    return jsonResponse(request, { ok: false, error: 'Akses upload ditolak (403).' }, 403, env);
  }
  if (!file || typeof (file as File).arrayBuffer !== 'function') {
    return jsonResponse(request, { ok: false, error: 'File wajib dikirim (field: file).' }, 400, env);
  }

  const uploadedFile = file as File;
  const mime = String(uploadedFile.type || '').toLowerCase();
  const ext = EXT_MAP[mime];
  const allowedExt =
    folder === 'sp-docs'
      ? new Set(['pdf', 'jpg', 'png', 'webp'])
      : new Set(['webp', 'jpg', 'png']);

  if (!ext || !allowedExt.has(ext)) {
    return jsonResponse(request, { ok: false, error: 'Tipe file tidak diizinkan.' }, 400, env);
  }

  const maxBytes = folder === 'sp-docs' ? 5 * 1024 * 1024 : 2 * 1024 * 1024;
  if (uploadedFile.size > maxBytes) {
    return jsonResponse(
      request,
      {
        ok: false,
        error: `Ukuran file melebihi batas (${folder === 'sp-docs' ? '5 MB' : '2 MB'}).`,
      },
      413,
      env
    );
  }

  const scopePart = isAdminSession(session)
    ? 'shared'
    : slugifyId(session.scopeId || '');
  if (!scopePart) {
    return jsonResponse(
      request,
      { ok: false, error: 'Akses ditolak (403): Akun tidak memiliki scopeId unit.' },
      403,
      env
    );
  }

  const buf = new Uint8Array(await uploadedFile.arrayBuffer());
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < buf.length; i += chunkSize) {
    binary += String.fromCharCode.apply(null, Array.from(buf.subarray(i, i + chunkSize)));
  }
  const base64 = btoa(binary);

  const safeFilename = `${scopePart}-${entityId}-${Date.now()}.${ext}`;

  let gasRes: Response;
  try {
    gasRes = await fetch(gasUrl, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'upload_media',
        secret: gasSecret,
        folder,
        scopePart,
        entityId,
        filename: safeFilename,
        mimeType: mime,
        base64,
      }),
    });
  } catch (fetchErr: any) {
    return jsonResponse(
      request,
      {
        ok: false,
        code: 'GAS_UPSTREAM_UNREACHABLE',
        error: `Gagal menghubungi upstream Google Apps Script: ${fetchErr?.message || 'network error'}`,
      },
      502,
      env
    );
  }

  const rawText = await gasRes.text().catch(() => '');
  let gasData: any = null;
  try {
    gasData = rawText ? JSON.parse(rawText) : null;
  } catch {
    gasData = null;
  }

  if (!gasData || typeof gasData !== 'object') {
    const preview = rawText.replace(/\s+/g, ' ').trim().slice(0, 160);
    return jsonResponse(
      request,
      {
        ok: false,
        code: 'GAS_UPSTREAM_INVALID_RESPONSE',
        upstreamStatus: gasRes.status,
        error: `Upstream GAS mengembalikan respons non-JSON (HTTP ${gasRes.status}). Pastikan Web App Apps Script di-deploy dengan akses publik ("Anyone") dan URL /exec benar.${preview ? ` Cuplikan: ${preview}` : ''}`,
      },
      502,
      env
    );
  }

  if (!gasRes.ok || !gasData.ok) {
    const upstreamErr = String(gasData.error || '').trim();
    const isGasAuthErr =
      /unauthorized|secret|401|forbidden/i.test(upstreamErr) || gasRes.status === 401 || gasRes.status === 403;
    return jsonResponse(
      request,
      {
        ok: false,
        code: isGasAuthErr ? 'GAS_UPSTREAM_UNAUTHORIZED' : 'GAS_UPSTREAM_ERROR',
        upstreamStatus: gasRes.status,
        error: isGasAuthErr
          ? `Upstream GAS menolak permintaan (${upstreamErr || `HTTP ${gasRes.status}`}). Periksa kecocokan secret GAS_UPLOAD_SECRET dan izin deploy Web App Apps Script.`
          : upstreamErr
          ? `Upstream GAS gagal (HTTP ${gasRes.status}): ${upstreamErr}`
          : `Upstream GAS gagal menyimpan media ke Google Drive (HTTP ${gasRes.status}).`,
      },
      502,
      env
    );
  }

  const fileId = String(gasData.fileId || '').trim();
  const safeUrl = isSafeHttpUrl(gasData.url)
    ? gasData.url
    : fileId
    ? `https://drive.google.com/thumbnail?id=${encodeURIComponent(fileId)}&sz=w1280`
    : '';
  const safeViewUrl = isSafeHttpUrl(gasData.viewUrl)
    ? gasData.viewUrl
    : fileId
    ? `https://drive.google.com/file/d/${encodeURIComponent(fileId)}/view?usp=sharing`
    : safeUrl;
  const safeDownloadUrl = isSafeHttpUrl(gasData.downloadUrl)
    ? gasData.downloadUrl
    : fileId
    ? `https://drive.google.com/uc?export=download&id=${encodeURIComponent(fileId)}`
    : '';

  return jsonResponse(
    request,
    {
      ok: true,
      fileId,
      url: safeUrl,
      viewUrl: safeViewUrl,
      downloadUrl: safeDownloadUrl,
      name: String(gasData.name || uploadedFile.name || safeFilename),
      mimeType: String(gasData.mimeType || mime),
      size: Number(gasData.size || uploadedFile.size),
      folder,
      scopePart,
      visibility: folder === 'sp-docs' ? 'private' : 'link_view',
      uploadedAt: String(gasData.uploadedAt || new Date().toISOString()),
    },
    200,
    env
  );
}
