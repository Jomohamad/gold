export interface RichInlineSegment {
  text: string;
  bold?: boolean;
  italic?: boolean;
  url?: string;
}

export type NewsBlock =
  | { type: "paragraph"; segments: RichInlineSegment[] }
  | { type: "heading"; text: string }
  | { type: "image"; url: string; alt: string }
  | { type: "audio"; url: string }
  | { type: "video"; url: string };

export function sanitizeUrl(raw: string, allowDataImage = false): string | null {
  if (!raw || !raw.trim()) return null;
  const value = raw.trim();
  if (value.startsWith("data:")) {
    return allowDataImage && /^data:image\/(png|jpe?g|gif|webp|avif);base64,[A-Za-z0-9+/=]+$/i.test(value)
      ? value
      : null;
  }
  if (value.startsWith("mailto:")) {
    return /^mailto:[^\s]+$/i.test(value) ? value : null;
  }
  try {
    const u = new URL(value);
    if (u.protocol === "http:" || u.protocol === "https:") return u.href;
    return null;
  } catch {
    return null;
  }
}

/**
 * Links inside article bodies may point to another page on this site. Only a
 * single-leading-slash path is accepted; protocol-relative URLs (`//host`) and
 * schemes other than http(s)/mailto are rejected. Unsafe markdown links are
 * rendered as plain text instead of being passed through to an href.
 */
export function sanitizeContentHref(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  if (value.startsWith("/") && !value.startsWith("//")) {
    return /^\/[A-Za-z0-9\-._~!$&'()*+,;=:@/%?#]*$/.test(value) ? value : null;
  }
  return sanitizeUrl(value);
}

const LINK_RE = /\[([^\]]+)\]\(([^)\s]+)\)/;
// No `g` flag: `String.match` with a global regex drops capture groups and the
// match index, which used to render every bold label as an empty <strong>.
const BOLD_RE = /\*\*([^*]+)\*\*/;
const ITALIC_RE = /\*([^*]+)\*/;

function parseInline(text: string): RichInlineSegment[] {
  const segments: RichInlineSegment[] = [];
  const rest = text;
  const linkMatch = rest.match(LINK_RE);
  if (linkMatch) {
    const before = rest.slice(0, linkMatch.index);
    const after = rest.slice((linkMatch.index ?? 0) + linkMatch[0].length);
    segments.push(...parseInline(before));
    const href = sanitizeContentHref(linkMatch[2]);
    segments.push(href ? { text: linkMatch[1], url: href } : { text: linkMatch[1] });
    segments.push(...parseInline(after));
    return segments;
  }
  const boldMatch = rest.match(BOLD_RE);
  if (boldMatch) {
    const index = boldMatch.index ?? 0;
    const before = rest.slice(0, index);
    const after = rest.slice(index + boldMatch[0].length);
    segments.push(...parseInline(before));
    segments.push({ text: boldMatch[1], bold: true });
    segments.push(...parseInline(after));
    return segments;
  }
  const italicMatch = rest.match(ITALIC_RE);
  if (italicMatch) {
    const index = italicMatch.index ?? 0;
    const before = rest.slice(0, index);
    const after = rest.slice(index + italicMatch[0].length);
    segments.push(...parseInline(before));
    segments.push({ text: italicMatch[1], italic: true });
    segments.push(...parseInline(after));
    return segments;
  }
  if (rest) segments.push({ text: rest });
  return segments;
}

const IMAGE_LINE_RE = /^!\[([^\]]*)\]\(([^)\s]+)\)\s*$/;
const AUDIO_LINE_RE = /^\{audio:([^}]+)\}\s*$/;
const VIDEO_LINE_RE = /^\{video:([^}]+)\}\s*$/;
const HEADING_LINE_RE = /^##\s+(.+)\s*$/;

export function parseRichContent(raw: string): NewsBlock[] {
  if (!raw) return [];
  const blocks: NewsBlock[] = [];
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;

    const imageMatch = line.match(IMAGE_LINE_RE);
    if (imageMatch) {
      const url = sanitizeUrl(imageMatch[2], true);
      if (url) blocks.push({ type: "image", url, alt: imageMatch[1] || "" });
      continue;
    }

    const audioMatch = line.match(AUDIO_LINE_RE);
    if (audioMatch) {
      const url = sanitizeUrl(audioMatch[1]);
      if (url) blocks.push({ type: "audio", url });
      continue;
    }

    const videoMatch = line.match(VIDEO_LINE_RE);
    if (videoMatch) {
      const url = sanitizeUrl(videoMatch[1]);
      if (url) blocks.push({ type: "video", url });
      continue;
    }

    const headingMatch = line.match(HEADING_LINE_RE);
    if (headingMatch) {
      blocks.push({ type: "heading", text: headingMatch[1] });
      continue;
    }

    const segments = parseInline(line);
    if (segments.length > 0) blocks.push({ type: "paragraph", segments });
  }
  return blocks;
}

export function richContentToPlainText(raw: string): string {
  const blocks = parseRichContent(raw);
  return blocks
    .map((b) => {
      if (b.type === "paragraph") return b.segments.map((s) => s.text).join("");
      if (b.type === "heading") return b.text;
      return "";
    })
    .filter(Boolean)
    .join(" ");
}

export function excerptFromContent(raw: string, maxLength = 160): string {
  const plain = richContentToPlainText(raw).replace(/\s+/g, " ").trim();
  if (!plain) return "";
  if (plain.length <= maxLength) return plain;
  const cut = plain.slice(0, maxLength + 1);
  const lastSpace = cut.lastIndexOf(" ");
  if (lastSpace > maxLength * 0.6) return `${cut.slice(0, lastSpace).trim()}…`;
  return `${plain.slice(0, maxLength).trim()}…`;
}

export function extractYouTubeId(url: string): string | null {
  const match = url.match(
    /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/
  );
  return match ? match[1] : null;
}