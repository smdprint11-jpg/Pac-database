import { Activity } from '../types';
import { extractGoogleDriveFileId, isSafeFileUrl } from './rbac';

export const ARTICLE_CATEGORIES = new Set<string>([
  'Artikel',
  'Template SP',
  'Logo & Desain',
]);

export function isArticleActivity(activity: Activity): boolean {
  return (
    activity.contentType === 'ARTIKEL' ||
    ARTICLE_CATEGORIES.has(activity.category) ||
    Boolean(activity.downloadUrl?.trim()) ||
    Boolean(activity.attachments && activity.attachments.length > 0)
  );
}

export function normalizeDownloadHref(url?: string | null): string | null {
  const trimmed = String(url || '').trim();
  if (!trimmed) return null;
  const candidate =
    /^www\./i.test(trimmed) ? `https://${trimmed}` : trimmed;
  if (!isSafeFileUrl(candidate)) return null;
  const driveId = extractGoogleDriveFileId(candidate);
  if (driveId && !/export=download/i.test(candidate)) {
    return `https://drive.google.com/uc?export=download&id=${encodeURIComponent(driveId)}`;
  }
  return candidate;
}

export interface ActivityDownloadLink {
  id: string;
  label: string;
  name: string;
  href: string;
  size?: string;
  isUploaded: boolean;
}

export function getActivityDownloadLinks(activity: Activity): ActivityDownloadLink[] {
  const links: ActivityDownloadLink[] = [];
  const seen = new Set<string>();

  const pushLink = (item: ActivityDownloadLink) => {
    const key = item.href.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    links.push(item);
  };

  if (Array.isArray(activity.attachments)) {
    activity.attachments.forEach((att, idx) => {
      const rawUrl = att.downloadUrl || att.url;
      const safeHref = normalizeDownloadHref(rawUrl);
      if (!safeHref) return;
      pushLink({
        id: att.id || `att-${idx}`,
        label: (att.label || '').trim() || `Download ${att.name || 'Berkas'}`,
        name: att.name || 'Lampiran',
        href: safeHref,
        size: att.size,
        isUploaded: Boolean(att.fileId),
      });
    });
  }

  if (activity.downloadUrl?.trim()) {
    const safeHref = normalizeDownloadHref(activity.downloadUrl);
    if (safeHref) {
      const customLabel = (activity.downloadLabel || '').trim();
      pushLink({
        id: 'primary-link',
        label: customLabel || 'Download File',
        name: customLabel || activity.title,
        href: safeHref,
        isUploaded: false,
      });
    }
  }

  return links;
}

export function formatAttachmentSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
