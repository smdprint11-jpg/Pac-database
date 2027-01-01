import { Activity } from '../types';
import { slugifyIdentifier } from './rbac';

export function buildNewsShareUrl(article: Pick<Activity, 'id' | 'title'>, hashPrefix = '#kegiatan'): string {
  const key = slugifyIdentifier(article.id || article.title) || encodeURIComponent(article.id || '');
  const segment = hashPrefix.replace(/^[#/]+/, '') || 'kegiatan';
  if (typeof window === 'undefined') return `/${segment}/${key}`;
  return `${window.location.origin}/${segment}/${key}`;
}

export function buildWhatsAppShareUrl(article: Pick<Activity, 'id' | 'title' | 'summary' | 'description'>, hashPrefix = '#kegiatan'): string {
  const url = buildNewsShareUrl(article, hashPrefix);
  const summary = (article.summary || article.description || '').trim();
  const snippet = summary.length > 140 ? `${summary.slice(0, 140)}...` : summary;
  const text = snippet
    ? `${article.title}\n\n${snippet}\n\nBaca selengkapnya:\n${url}`
    : `${article.title}\n\nBaca selengkapnya:\n${url}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

export async function copyNewsShareLink(article: Pick<Activity, 'id' | 'title'>, hashPrefix = '#kegiatan'): Promise<boolean> {
  const url = buildNewsShareUrl(article, hashPrefix);
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(url);
      return true;
    }
  } catch {
    // fallback below
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = url;
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
