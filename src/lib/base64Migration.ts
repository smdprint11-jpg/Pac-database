import { Activity } from '../types';
import { uploadMediaFile, UploadedMediaResult } from './mediaUpload';

export type ActivityBase64Field = 'imageUrl' | 'coverImage' | 'photos';

export interface ActivityBase64Finding {
  id: string;
  activityId: string;
  activityIndex: number;
  activityTitle: string;
  field: ActivityBase64Field;
  photoIndex?: number;
  path: string;
  mimeType: string;
  approxBytes: number;
  kb: number;
  dataUri: string;
}

export type MigrationLogStatus = 'success' | 'error' | 'skipped';

export interface ActivityMigrationLogEntry {
  path: string;
  activityId: string;
  activityTitle: string;
  status: MigrationLogStatus;
  beforeKb: number;
  afterUrl?: string;
  message: string;
}

export interface ActivityMigrationSummary {
  totalScanned: number;
  migratedCount: number;
  reusedCount: number;
  failedCount: number;
  skippedCount: number;
  savedBytes: number;
  logs: ActivityMigrationLogEntry[];
  backup: Record<string, Partial<Activity>>;
}

const BASE64_IMAGE_REGEX = /^data:(image\/[a-zA-Z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/;

export function isBase64ImageUri(value?: unknown): value is string {
  if (typeof value !== 'string') return false;
  return BASE64_IMAGE_REGEX.test(value.trim());
}

export function estimateBase64Bytes(dataUri: string): number {
  const commaIdx = dataUri.indexOf(',');
  if (commaIdx === -1) return 0;
  const b64 = dataUri.slice(commaIdx + 1).replace(/\s+/g, '');
  const padding = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((b64.length * 3) / 4) - padding);
}

function mimeToExt(mimeType: string): string {
  switch (mimeType.toLowerCase()) {
    case 'image/webp':
      return 'webp';
    case 'image/png':
      return 'png';
    case 'image/jpeg':
    case 'image/jpg':
      return 'jpg';
    case 'image/gif':
      return 'gif';
    case 'image/svg+xml':
      return 'svg';
    default:
      return 'bin';
  }
}

export function dataUriToFile(dataUri: string, baseName: string): File {
  const match = dataUri.trim().match(BASE64_IMAGE_REGEX);
  if (!match) {
    throw new Error('Format data URI gambar base64 tidak valid.');
  }
  const mimeType = match[1].toLowerCase() === 'image/jpg' ? 'image/jpeg' : match[1].toLowerCase();
  const base64Clean = match[2].replace(/\s+/g, '');
  const binary = atob(base64Clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const ext = mimeToExt(mimeType);
  const safeBase = baseName.replace(/[^a-zA-Z0-9_-]+/g, '-').replace(/^-+|-+$/g, '') || 'activity-img';
  return new File([bytes], `${safeBase}.${ext}`, {
    type: mimeType,
    lastModified: Date.now(),
  });
}

/**
 * Scan activities for inline base64 image payloads (imageUrl, coverImage, photos[]).
 */
export function scanActivityBase64Items(activities: Activity[]): ActivityBase64Finding[] {
  const findings: ActivityBase64Finding[] = [];
  if (!Array.isArray(activities)) return findings;

  activities.forEach((act, idx) => {
    const title = act.title || act.id || `Kegiatan #${idx + 1}`;
    const checkStringField = (field: 'imageUrl' | 'coverImage') => {
      const val = act[field];
      if (!isBase64ImageUri(val)) return;
      const match = val.trim().match(BASE64_IMAGE_REGEX);
      const mimeType = (match?.[1] || 'image/jpeg').toLowerCase();
      const approxBytes = estimateBase64Bytes(val);
      findings.push({
        id: `${act.id}:${field}`,
        activityId: act.id,
        activityIndex: idx,
        activityTitle: title,
        field,
        path: `activities[${idx}].${field}`,
        mimeType,
        approxBytes,
        kb: Math.max(1, Math.round(approxBytes / 1024)),
        dataUri: val.trim(),
      });
    };

    checkStringField('imageUrl');
    checkStringField('coverImage');

    if (Array.isArray(act.photos)) {
      act.photos.forEach((photo, pIdx) => {
        if (!isBase64ImageUri(photo)) return;
        const match = photo.trim().match(BASE64_IMAGE_REGEX);
        const mimeType = (match?.[1] || 'image/jpeg').toLowerCase();
        const approxBytes = estimateBase64Bytes(photo);
        findings.push({
          id: `${act.id}:photos:${pIdx}`,
          activityId: act.id,
          activityIndex: idx,
          activityTitle: title,
          field: 'photos',
          photoIndex: pIdx,
          path: `activities[${idx}].photos[${pIdx}]`,
          mimeType,
          approxBytes,
          kb: Math.max(1, Math.round(approxBytes / 1024)),
          dataUri: photo.trim(),
        });
      });
    }
  });

  return findings;
}

/**
 * Trigger a client-side JSON backup download of activities before running migration.
 */
export function exportActivitiesBackupJson(activities: Activity[]): string {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `backup-activities-before-migration-${timestamp}.json`;
  const payload = JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      totalActivities: activities.length,
      activities,
    },
    null,
    2
  );
  const blob = new Blob([payload], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
  return fileName;
}

const SUPPORTED_UPLOAD_MIMES = new Set(['image/webp', 'image/jpeg', 'image/jpg', 'image/png']);

/**
 * Migrate base64 image fields in `activities` to uploaded URLs via POST /api/media/upload.
 * Preserves original base64 values whenever an upload fails or format is unsupported.
 */
export async function runActivitiesBase64Migration(params: {
  activities: Activity[];
  findings: ActivityBase64Finding[];
  fetchWithAuth: (url: string, init?: RequestInit) => Promise<Response>;
  updateActivity: (id: string, patch: Partial<Activity>) => void;
  onProgress?: (current: number, total: number, currentPath: string) => void;
}): Promise<ActivityMigrationSummary> {
  const { activities, findings, fetchWithAuth, updateActivity, onProgress } = params;

  const logs: ActivityMigrationLogEntry[] = [];
  const backup: Record<string, Partial<Activity>> = {};
  const activityPatches = new Map<string, Partial<Activity>>();
  const activityPhotoCopies = new Map<string, string[]>();
  const uploadCache = new Map<string, UploadedMediaResult>();

  let migratedCount = 0;
  let reusedCount = 0;
  let failedCount = 0;
  let skippedCount = 0;
  let savedBytes = 0;

  const actById = new Map(activities.map((a) => [a.id, a]));

  const ensureBackup = (act: Activity) => {
    if (!backup[act.id]) {
      backup[act.id] = {
        imageUrl: act.imageUrl,
        coverImage: act.coverImage,
        coverFileId: act.coverFileId,
        coverViewUrl: act.coverViewUrl,
        photos: Array.isArray(act.photos) ? [...act.photos] : undefined,
        galleryMeta: Array.isArray(act.galleryMeta) ? [...act.galleryMeta] : undefined,
      };
    }
  };

  for (let i = 0; i < findings.length; i++) {
    const item = findings[i];
    onProgress?.(i + 1, findings.length, item.path);

    const act = actById.get(item.activityId);
    if (!act) {
      skippedCount += 1;
      logs.push({
        path: item.path,
        activityId: item.activityId,
        activityTitle: item.activityTitle,
        status: 'skipped',
        beforeKb: item.kb,
        message: 'Data kegiatan tidak lagi tersedia di state.',
      });
      continue;
    }

    if (!SUPPORTED_UPLOAD_MIMES.has(item.mimeType)) {
      skippedCount += 1;
      logs.push({
        path: item.path,
        activityId: item.activityId,
        activityTitle: item.activityTitle,
        status: 'skipped',
        beforeKb: item.kb,
        message: `Format ${item.mimeType} tidak didukung endpoint /api/media/upload. Data asli dipertahankan.`,
      });
      continue;
    }

    try {
      let uploaded = uploadCache.get(item.dataUri);
      let reused = false;

      if (uploaded) {
        reused = true;
        reusedCount += 1;
      } else {
        const file = dataUriToFile(item.dataUri, `${act.id}-${item.field}${item.photoIndex ?? ''}`);
        const folder = item.field === 'photos' ? 'gallery' : 'news';
        uploaded = await uploadMediaFile({
          file,
          folder,
          entityId: item.field === 'photos' ? `${act.id}-foto-${(item.photoIndex ?? 0) + 1}` : act.id,
          fetchWithAuth,
          maxWidth: 1280,
          quality: 0.82,
        });
        uploadCache.set(item.dataUri, uploaded);
      }

      const finalUrl = uploaded.url || uploaded.viewUrl;
      if (!finalUrl || finalUrl.startsWith('data:')) {
        throw new Error('Server upload tidak mengembalikan URL valid.');
      }

      ensureBackup(act);
      const patch = activityPatches.get(act.id) || {};

      if (item.field === 'imageUrl') {
        patch.imageUrl = finalUrl;
        if (uploaded.fileId) patch.coverFileId = uploaded.fileId;
        if (uploaded.viewUrl) patch.coverViewUrl = uploaded.viewUrl;
      } else if (item.field === 'coverImage') {
        patch.coverImage = finalUrl;
        if (uploaded.fileId && !patch.coverFileId) patch.coverFileId = uploaded.fileId;
        if (uploaded.viewUrl && !patch.coverViewUrl) patch.coverViewUrl = uploaded.viewUrl;
      } else if (item.field === 'photos' && typeof item.photoIndex === 'number') {
        let nextPhotos = activityPhotoCopies.get(act.id);
        if (!nextPhotos) {
          nextPhotos = Array.isArray(act.photos) ? [...act.photos] : [];
          activityPhotoCopies.set(act.id, nextPhotos);
        }
        nextPhotos[item.photoIndex] = finalUrl;
        patch.photos = nextPhotos;

        const existingMeta = Array.isArray(patch.galleryMeta)
          ? [...patch.galleryMeta]
          : Array.isArray(act.galleryMeta)
          ? [...act.galleryMeta]
          : [];
        existingMeta.push({
          fileId: uploaded.fileId,
          url: finalUrl,
          viewUrl: uploaded.viewUrl,
          downloadUrl: uploaded.downloadUrl,
          name: uploaded.name,
          uploadedAt: uploaded.uploadedAt,
        });
        patch.galleryMeta = existingMeta;
      }

      activityPatches.set(act.id, patch);
      migratedCount += 1;
      savedBytes += item.approxBytes;

      logs.push({
        path: item.path,
        activityId: item.activityId,
        activityTitle: item.activityTitle,
        status: 'success',
        beforeKb: item.kb,
        afterUrl: finalUrl,
        message: reused
          ? `URL dipakai ulang dari upload identik (${item.kb} KB hemat).`
          : `Berhasil diunggah (${item.kb} KB -> URL ringan).`,
      });
    } catch (err: any) {
      failedCount += 1;
      logs.push({
        path: item.path,
        activityId: item.activityId,
        activityTitle: item.activityTitle,
        status: 'error',
        beforeKb: item.kb,
        message: `${err?.message || 'Upload gagal.'} Data base64 asli dipertahankan sebagai fallback.`,
      });
    }
  }

  // Commit patches only for activities that had at least one successful migration
  activityPatches.forEach((patch, actId) => {
    updateActivity(actId, patch);
  });

  return {
    totalScanned: findings.length,
    migratedCount,
    reusedCount,
    failedCount,
    skippedCount,
    savedBytes,
    logs,
    backup,
  };
}
