export type MediaFolder = 'avatars' | 'gallery' | 'news' | 'sp-docs';

export interface UploadedMediaResult {
  ok: true;
  fileId: string;
  url: string;
  viewUrl: string;
  downloadUrl: string;
  name: string;
  mimeType: string;
  size: number;
  folder: MediaFolder;
  scopePart?: string;
  visibility?: 'private' | 'link_view';
  uploadedAt: string;
}

const IMAGE_MIME_TYPES = new Set(['image/webp', 'image/jpeg', 'image/png', 'image/jpg']);
const DOC_MIME_TYPES = new Set(['application/pdf', 'image/webp', 'image/jpeg', 'image/png', 'image/jpg']);

export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const MAX_DOC_BYTES = 5 * 1024 * 1024;

export function formatFileSize(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '-';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

/** Extract Google Drive file ID from common Drive link formats. */
export function extractDriveFileId(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  const patterns = [
    /\/file\/d\/([a-zA-Z0-9_-]{10,})/,
    /\/d\/([a-zA-Z0-9_-]{10,})\//,
    /[?&]id=([a-zA-Z0-9_-]{10,})/,
  ];
  for (const re of patterns) {
    const m = trimmed.match(re);
    if (m && m[1]) return m[1];
  }
  return null;
}

/** Allow only safe http(s) or relative local asset paths (blocks javascript: and large data:). */
export function isSafeMediaUrl(rawUrl?: string | null): boolean {
  if (!rawUrl || typeof rawUrl !== 'string') return false;
  const s = rawUrl.trim();
  if (!s) return false;
  if (s.startsWith('/')) return !s.startsWith('//');
  try {
    const parsed = new URL(s);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

/** Return a direct Drive image URL safe for <img> rendering to avoid broken thumbnails. */
export function getSafeDriveImageUrl(rawUrl?: string | null, fallback = '', _size = 1280): string {
  if (!rawUrl || typeof rawUrl !== 'string') return fallback;
  const trimmed = rawUrl.trim();
  if (!trimmed) return fallback;
  // Disallow large inline base64 strings or unsafe schemes
  if (trimmed.startsWith('data:') && trimmed.length > 16 * 1024) return fallback;
  if (!isSafeMediaUrl(trimmed)) return fallback;

  const isDrive =
    trimmed.includes('drive.google.com') ||
    trimmed.includes('docs.google.com') ||
    /lh\d+\.googleusercontent\.com/i.test(trimmed);
  if (isDrive) {
    const fileId = extractDriveFileId(trimmed);
    if (fileId) {
      return `https://lh3.googleusercontent.com/d/${encodeURIComponent(fileId)}`;
    }
  }
  return trimmed;
}

/** Return a safe viewer URL ("Buka di Drive") suitable for anchor href. */
export function getSafeDriveViewUrl(rawUrl?: string | null, fileId?: string | null): string | null {
  if (fileId && /^[a-zA-Z0-9_-]{10,}$/.test(fileId.trim())) {
    return `https://drive.google.com/file/d/${encodeURIComponent(fileId.trim())}/view?usp=sharing`;
  }
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!isSafeMediaUrl(trimmed)) return null;
  const extracted = extractDriveFileId(trimmed);
  if (extracted && (trimmed.includes('drive.google.com') || trimmed.includes('docs.google.com'))) {
    return `https://drive.google.com/file/d/${encodeURIComponent(extracted)}/view?usp=sharing`;
  }
  return trimmed;
}

function replaceFileExt(name: string, ext: string): string {
  const clean = name.replace(/\.[^.]+$/, '') || 'image';
  return `${clean}.${ext}`;
}

function inferImageMimeFromFile(file: File): string {
  const rawMime = String(file.type || '').trim().toLowerCase();
  if (rawMime === 'image/jpg') return 'image/jpeg';
  if (rawMime) return rawMime;
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  if (ext === 'heic' || ext === 'heif') return 'image/heic';
  return '';
}

function isLikelyImageFile(file: File): boolean {
  const mime = inferImageMimeFromFile(file);
  if (mime.startsWith('image/')) return true;
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  return ['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif', 'bmp', 'avif'].includes(ext);
}

/**
 * Compress image files in browser (WebP with JPEG fallback for Safari/mobile compatibility,
 * bounded to maxWidth x maxHeight, quality: 0.82). Safely falls back to original file if
 * decoding fails and file is already within upload limits.
 */
export async function compressImageToWebp(
  file: File,
  options: { maxWidth?: number; maxHeight?: number; quality?: number } = {}
): Promise<File> {
  const mime = inferImageMimeFromFile(file);
  if (!isLikelyImageFile(file) || mime === 'image/svg+xml' || mime === 'image/gif') {
    return file;
  }

  const maxWidth = options.maxWidth ?? 1280;
  const maxHeight = options.maxHeight ?? maxWidth;
  const quality = options.quality ?? 0.82;

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Gagal membaca gambar dari perangkat. Format file mungkin belum didukung browser.'));
      el.src = objectUrl;
    });

    const natW = img.naturalWidth || img.width;
    const natH = img.naturalHeight || img.height;
    if (!natW || !natH) return file;

    const scale = Math.min(1, maxWidth / natW, maxHeight / natH);
    const targetW = Math.max(1, Math.round(natW * scale));
    const targetH = Math.max(1, Math.round(natH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.drawImage(img, 0, 0, targetW, targetH);

    const webpBlob = await new Promise<Blob | null>((resolve) => {
      try {
        canvas.toBlob((b) => resolve(b), 'image/webp', quality);
      } catch {
        resolve(null);
      }
    });

    if (
      webpBlob &&
      webpBlob.type === 'image/webp' &&
      (webpBlob.size < file.size || scale < 1 || mime !== 'image/webp')
    ) {
      return new File([webpBlob], replaceFileExt(file.name, 'webp'), {
        type: 'image/webp',
        lastModified: Date.now(),
      });
    }

    // Fallback to JPEG compression for browsers (e.g., older mobile WebViews/iOS) that do not encode WebP
    const jpegBlob = await new Promise<Blob | null>((resolve) => {
      try {
        canvas.toBlob((b) => resolve(b), 'image/jpeg', quality);
      } catch {
        resolve(null);
      }
    });
    if (
      jpegBlob &&
      jpegBlob.type === 'image/jpeg' &&
      (jpegBlob.size < file.size || scale < 1 || !IMAGE_MIME_TYPES.has(mime))
    ) {
      return new File([jpegBlob], replaceFileExt(file.name, 'jpg'), {
        type: 'image/jpeg',
        lastModified: Date.now(),
      });
    }

    return file;
  } catch {
    // If browser cannot decode (e.g. direct mobile file), let caller check size/mime limits
    return file;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function validateMediaFile(file: File, folder: MediaFolder): { ok: boolean; error?: string } {
  const mime = inferImageMimeFromFile(file);
  const isDocFolder = folder === 'sp-docs';
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const allowedExt = isDocFolder
    ? new Set(['pdf', 'jpg', 'jpeg', 'png', 'webp', 'heic', 'heif'])
    : new Set(['jpg', 'jpeg', 'png', 'webp', 'heic', 'heif']);

  const mimeOk = isDocFolder
    ? DOC_MIME_TYPES.has(mime) || mime.startsWith('image/')
    : IMAGE_MIME_TYPES.has(mime) || mime.startsWith('image/');
  if (!mimeOk && !allowedExt.has(ext)) {
    return {
      ok: false,
      error: isDocFolder
        ? 'Format tidak didukung. Gunakan PDF, JPG, PNG, atau WebP.'
        : 'Format tidak didukung. Gunakan gambar JPG, PNG, atau WebP.',
    };
  }

  const maxBytes = isDocFolder ? MAX_DOC_BYTES : MAX_IMAGE_BYTES;
  if (isDocFolder && mime === 'application/pdf' && file.size > maxBytes) {
    return {
      ok: false,
      error: 'Ukuran berkas PDF melebihi batas maksimal 5 MB.',
    };
  }
  if (!isLikelyImageFile(file) && file.size > maxBytes) {
    return {
      ok: false,
      error: `Ukuran file melebihi batas maksimal ${isDocFolder ? '5 MB' : '2 MB'}.`,
    };
  }
  return { ok: true };
}

/**
 * Compress (for images) and upload a file via POST /api/media/upload to Google Drive.
 */
export async function uploadMediaFile(params: {
  file: File;
  folder: MediaFolder;
  entityId: string;
  fetchWithAuth?: (url: string, init?: RequestInit) => Promise<Response>;
  maxWidth?: number;
  quality?: number;
}): Promise<UploadedMediaResult> {
  const { file, folder, entityId, fetchWithAuth, maxWidth = 1280, quality = 0.82 } = params;

  const check = validateMediaFile(file, folder);
  if (!check.ok) {
    throw new Error(check.error || 'File tidak valid.');
  }

  const isImg = isLikelyImageFile(file);
  const rawPrepared = isImg
    ? await compressImageToWebp(file, { maxWidth, maxHeight: maxWidth, quality })
    : file;

  // Normalize missing/alias image MIME types (common on mobile camera/gallery pickers)
  const inferredMime = inferImageMimeFromFile(rawPrepared) || rawPrepared.type || 'application/octet-stream';
  if (isImg && !IMAGE_MIME_TYPES.has(inferredMime)) {
    throw new Error('Format foto belum didukung untuk unggah langsung. Pilih foto JPG, PNG, atau WebP.');
  }
  const prepared =
    rawPrepared.type === inferredMime
      ? rawPrepared
      : new File([rawPrepared], rawPrepared.name || 'upload.jpg', {
          type: inferredMime,
          lastModified: rawPrepared.lastModified || Date.now(),
        });

  const maxBytes = folder === 'sp-docs' ? MAX_DOC_BYTES : MAX_IMAGE_BYTES;
  if (prepared.size > maxBytes) {
    throw new Error(
      `Ukuran file setelah kompresi masih ${formatFileSize(prepared.size)} (maks ${folder === 'sp-docs' ? '5 MB' : '2 MB'}).`
    );
  }

  const formData = new FormData();
  formData.append('file', prepared, prepared.name);
  formData.append('folder', folder);
  formData.append('entityId', entityId || 'item');

  const requestFn =
    fetchWithAuth ||
    ((url: string, init?: RequestInit) => fetch(url, { ...init, credentials: 'include' }));

  const res = await requestFn('/api/media/upload', {
    method: 'POST',
    credentials: 'include',
    body: formData,
  });

  const payload = await res.json().catch(() => ({}));
  if (!res.ok || !payload?.ok) {
    throw new Error(payload?.error || `Gagal mengunggah file ke Google Drive (HTTP ${res.status}).`);
  }

  return {
    ok: true,
    fileId: String(payload.fileId || ''),
    url: String(payload.url || ''),
    viewUrl: String(payload.viewUrl || payload.url || ''),
    downloadUrl: String(payload.downloadUrl || ''),
    name: String(payload.name || prepared.name),
    mimeType: String(payload.mimeType || prepared.type),
    size: Number(payload.size || prepared.size),
    folder,
    scopePart: payload.scopePart,
    visibility: payload.visibility,
    uploadedAt: String(payload.uploadedAt || new Date().toISOString()),
  };
}
