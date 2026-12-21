import { sanitizeUrl } from "./news-content";

export const POST_TITLE_MAX = 200;
export const POST_CONTENT_MAX = 30_000;
export const AUTHOR_NAME_MAX = 60;
export const REPORT_REASON_MAX = 500;
export const SUGGESTION_CONTENT_MAX = 10_000;
export const CONTACT_MESSAGE_MAX = 10_000;
export const CONTACT_SUBJECT_MAX = 200;

export const COMMUNITY_IMAGE_MAX_BYTES = 1_000_000;

const IMAGE_LINE_RE = /^!\[([^\]]*)\]\(([^)\s]+)\)\s*$/;
const AUDIO_LINE_RE = /^\{audio:([^}]+)\}\s*$/;
const VIDEO_LINE_RE = /^\{video:([^}]+)\}\s*$/;
const HEADING_LINE_RE = /^##\s+(.+)\s*$/;
const LINK_RE = /\[([^\]]+)\]\(([^)\s]+)\)/g;

function cleanInline(text: string): string {
  let out = text.replace(/<[^>]*>/g, "");
  out = out.replace(/[<>]/g, "");
  out = out.replace(LINK_RE, (_full, label: string, url: string) => {
    const safe = sanitizeUrl(url);
    if (!safe) return String(label).slice(0, 500);
    return `[${String(label).slice(0, 500)}](${safe})`;
  });
  return out.slice(0, 5000);
}

/**
 * Server-side sanitizer for user-created rich content. Only the safe subset of
 * the markdown-like syntax the project already uses is allowed: headings,
 * bold/italic, inline links (http/https only), and media lines whose URL is
 * validated (data: image base64 or http/https). Raw HTML is stripped, and any
 * construct that does not match an allowed pattern is removed.
 *
 * The result is stored raw and rendered with structured React blocks only
 * (parseRichContent), never via dangerouslySetInnerHTML.
 */
export function sanitizeCommunityContent(raw: string): string {
  if (!raw || !raw.trim()) return "";
  const lines: string[] = [];

  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const image = line.match(IMAGE_LINE_RE);
    if (image) {
      const url = sanitizeUrl(image[2], true);
      if (!url || url.length > COMMUNITY_IMAGE_MAX_BYTES) continue;
      const alt = String(image[1]).replace(/[\[\]]/g, "").slice(0, 120);
      lines.push(`![${alt}](${url})`);
      continue;
    }

    const audio = line.match(AUDIO_LINE_RE);
    if (audio) {
      const url = sanitizeUrl(audio[1]);
      if (url) lines.push(`{audio:${url}}`);
      continue;
    }

    const video = line.match(VIDEO_LINE_RE);
    if (video) {
      const url = sanitizeUrl(video[1]);
      if (url) lines.push(`{video:${url}}`);
      continue;
    }

    if (HEADING_LINE_RE.test(line)) {
      lines.push(line.slice(0, 300));
      continue;
    }

    const cleaned = cleanInline(line);
    if (cleaned) lines.push(cleaned);
  }

  return lines.join("\n").slice(0, POST_CONTENT_MAX);
}

export function sanitizeName(name: string): string {
  return name.replace(/[<>]/g, "").trim().slice(0, AUTHOR_NAME_MAX);
}

export function sanitizeTitle(title: string): string {
  return title.replace(/[<>]/g, "").trim().slice(0, POST_TITLE_MAX);
}

/**
 * External links in user content are routed through the /out interstitial so
 * visitors are warned before leaving the site. Same-origin links are kept as-is.
 */
export function externalHref(raw: string): string {
  const safe = sanitizeUrl(raw);
  if (!safe) return "#";
  try {
    if (typeof window !== "undefined" && new URL(safe).origin === window.location.origin) {
      return safe;
    }
  } catch {
    // Fall through to the interstitial for anything that cannot be parsed.
  }
  return `/out?url=${encodeURIComponent(safe)}`;
}

export function postIsVisible(status: string, isHidden: number): boolean {
  return status === "approved" && Number(isHidden) === 0;
}