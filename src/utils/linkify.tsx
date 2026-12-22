import React from 'react';

const URL_REGEX = /(https?:\/\/[^\s<>"')]+|www\.[^\s<>"')]+)/gi;

function toSafeHref(raw: string): string | null {
  const trimmed = raw.trim().replace(/[.,;:!?)]+$/g, '');
  const candidate = trimmed.toLowerCase().startsWith('www.') ? `https://${trimmed}` : trimmed;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.href;
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Safely renders plain text with auto-detected clickable HTTP(S) and www links.
 * Uses pure React elements (no raw HTML injection) and blocks non-http(s) schemes.
 */
export function renderTextWithLinks(
  text?: string | null,
  linkClassName = 'text-[#0F6B43] font-semibold underline decoration-[#0F6B43]/50 hover:decoration-[#0F6B43] hover:text-[#0B5635] break-all transition-colors'
): React.ReactNode {
  if (!text) return null;

  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  URL_REGEX.lastIndex = 0;

  while ((match = URL_REGEX.exec(text)) !== null) {
    const start = match.index;
    const rawMatch = match[0];

    if (start > lastIndex) {
      nodes.push(text.slice(lastIndex, start));
    }

    // Preserve trailing punctuation outside the clickable anchor
    const strippedMatch = rawMatch.replace(/[.,;:!?)]+$/g, '');
    const trailingPunct = rawMatch.slice(strippedMatch.length);
    const safeHref = toSafeHref(strippedMatch);

    if (safeHref) {
      nodes.push(
        <a
          key={`link-${start}`}
          href={safeHref}
          target="_blank"
          rel="noopener noreferrer"
          className={linkClassName}
          onClick={(e) => e.stopPropagation()}
        >
          {strippedMatch}
        </a>
      );
      if (trailingPunct) {
        nodes.push(trailingPunct);
      }
    } else {
      nodes.push(rawMatch);
    }

    lastIndex = start + rawMatch.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes.length > 0 ? nodes : text;
}
