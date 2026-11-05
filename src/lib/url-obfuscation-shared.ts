/**
 * Public URL obfuscation - rules shared by the server and the browser.
 *
 * This file deliberately contains no encryption and no secret. The browser uses
 * it to decide which links are candidates and to split a link into its path,
 * query and hash. The server uses it to validate a decrypted path before it is
 * ever used for routing.
 */

/** Prefixes that must stay readable. They are operational, private or static. */
const RESERVED_PREFIXES = [
  "/admin",
  "/api",
  "/account",
  "/login",
  "/register",
  // One-time staff credential links must stay readable so the token in the
  // query string is the only secret involved.
  "/reset-password",
  "/out",
  "/og",
  "/_next",
  "/_vercel",
  "/__nextjs",
  "/.well-known",
  "/fonts",
  "/icons",
  "/favicon.ico",
  "/robots.txt",
  "/sitemap.xml",
  "/site.webmanifest",
  "/ads.txt",
  "/sw.js",
] as const;

export const MAX_INTERNAL_PATH_LENGTH = 2048;

/** True for a path whose readable name must never be shown in the address bar. */
export function isObfuscationExcluded(pathname: string): boolean {
  const normalized = normalizeInternalPath(pathname);
  if (!normalized) return true;
  if (normalized === "/") return true;

  const lower = normalized.toLowerCase();
  return RESERVED_PREFIXES.some(
    (prefix) => lower === prefix || lower.startsWith(`${prefix}/`)
  );
}

/**
 * Normalises a path and rejects anything that could escape the site's internal
 * route space. Percent-encoded path segments are decoded only for validation;
 * the original spelling is preserved so a link that was generated with
 * `encodeURIComponent` keeps working when it is rewritten.
 */
export function normalizeInternalPath(raw: string): string | null {
  if (typeof raw !== "string") return null;
  if (!raw.startsWith("/") || raw.startsWith("//")) return null;

  const withoutTrailing = raw.length > 1 ? raw.replace(/\/+$/, "") : "/";
  if (!withoutTrailing || withoutTrailing.length > MAX_INTERNAL_PATH_LENGTH) {
    return null;
  }
  if (withoutTrailing.includes("//")) return null;
  if (/[\\\u0000-\u001f\u007f]/.test(withoutTrailing)) return null;

  for (const segment of withoutTrailing.split("/")) {
    if (!segment) continue;

    let decoded: string;
    try {
      decoded = decodeURIComponent(segment);
    } catch {
      return null;
    }

    if (decoded === "." || decoded === "..") return null;
    if (decoded.includes("/") || decoded.includes("\\")) return null;
    if (/[\u0000-\u001f\u007f]/.test(decoded)) return null;
  }

  return withoutTrailing;
}

/** True when a path is already a single opaque token segment. */
export function isOpaqueTokenPath(pathname: string): boolean {
  const normalized = normalizeInternalPath(pathname);
  if (!normalized || normalized === "/") return false;
  const segment = normalized.slice(1);
  if (!segment || segment.includes("/")) return false;
  return looksLikeObfuscatedTokenSegment(segment);
}

/** True when a readable path should be replaced by an opaque token. */
export function isPublicObfuscatablePath(pathname: string): boolean {
  const normalized = normalizeInternalPath(pathname);
  if (!normalized) return false;
  if (normalized === "/") return false;
  // Never wrap a token in another token.
  if (isOpaqueTokenPath(normalized)) return false;
  return !isObfuscationExcluded(normalized);
}

export interface SplitInternalHref {
  /** Path only, starting with `/`. */
  path: string;
  /** Query/hash suffix, including its leading `?` or `#`. */
  suffix: string;
}

/**
 * Splits an internal href into its path and suffix without touching external
 * URLs, protocol-relative URLs, fragments, mailto:, tel: or data: links.
 */
export function splitInternalHref(href: string): SplitInternalHref | null {
  if (typeof href !== "string") return null;
  if (!href.startsWith("/") || href.startsWith("//")) return null;

  const queryIndex = href.indexOf("?");
  const hashIndex = href.indexOf("#");
  const cutCandidates = [queryIndex, hashIndex].filter((index) => index >= 0);
  const cut = cutCandidates.length > 0 ? Math.min(...cutCandidates) : href.length;
  const path = href.slice(0, cut);
  const suffix = href.slice(cut);
  const normalized = normalizeInternalPath(path);
  if (!normalized) return null;

  return { path: normalized, suffix };
}

/**
 * A valid token segment starts with this URL-safe marker. The marker is not
 * secret; it lets the browser recognise an already-opaque path without being
 * able to decrypt it, so a token is never encrypted a second time.
 */
export const TOKEN_SEGMENT_PREFIX = "~";

/**
 * A valid token segment is the marker plus URL-safe base64, with no separators.
 * This helper is only a shape check; authenticity is verified by AES-GCM on the
 * server.
 */
export function looksLikeObfuscatedTokenSegment(segment: string): boolean {
  return (
    segment.startsWith(TOKEN_SEGMENT_PREFIX) &&
    segment.length >= TOKEN_SEGMENT_PREFIX.length + 32 &&
    /^~[A-Za-z0-9_-]+$/.test(segment)
  );
}
