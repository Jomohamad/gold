import {
  createCipheriv,
  createDecipheriv,
  createHmac,
  timingSafeEqual,
} from "node:crypto";
import {
  isObfuscationExcluded,
  normalizeInternalPath,
  splitInternalHref,
  TOKEN_SEGMENT_PREFIX,
} from "./url-obfuscation-shared.ts";

/**
 * Server-only URL obfuscation.
 *
 * Every public path is encrypted as a single URL-safe token:
 *
 *   /news/gold/21K  ->  /mQ7... (one opaque segment)
 *
 * The token carries the complete internal path, so nested and dynamic routes
 * need no extra token segments. The proxy decrypts it, validates the path and
 * rewrites the request to the real App Router route while the browser keeps the
 * opaque address.
 *
 * Design notes
 * ------------
 * - AES-256-GCM provides confidentiality and authentication. A modified token
 *   fails the GCM tag check and is never routed.
 * - Every path gets a deterministic nonce derived with HMAC-SHA-256. That makes
 *   tokens stable across requests (canonical URLs, sitemap, sharing and browser
 *   history) while still giving each distinct path its own nonce. The nonce is
 *   stored in the token so decryption does not need to know the path first; the
 *   nonce is re-derived from the decrypted path and compared before routing.
 * - The key is derived from `URL_OBFUSCATION_SECRET`, which is server-only and
 *   never exposed through a NEXT_PUBLIC variable or an API response.
 * - This is obfuscation, not authorization. Every private page keeps its own
 *   authentication and authorization checks.
 */

export const INTERNAL_PATH_HEADER = "x-egold-internal-path";

const TOKEN_VERSION = 1;
const NONCE_BYTES = 12;
const TAG_BYTES = 16;
const MIN_SECRET_LENGTH = 32;
const MAX_TOKEN_LENGTH = 4096;
const AAD = Buffer.from("egoldlive-public-url:v1", "utf8");
const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://egoldlive.com").replace(/\/+$/, "");

interface DerivedKeys {
  source: string;
  encryption: Buffer;
  nonce: Buffer;
}

let derivedKeys: DerivedKeys | null = null;

function readSecret(): string {
  const secret = process.env.URL_OBFUSCATION_SECRET;
  if (!secret || secret.length < MIN_SECRET_LENGTH) {
    throw new Error(
      "URL_OBFUSCATION_SECRET is missing or too short. Set a server-only random value of at least 32 characters before building or running the app."
    );
  }
  return secret;
}

function getKeys(): DerivedKeys {
  const source = readSecret();
  if (derivedKeys?.source === source) return derivedKeys;

  derivedKeys = {
    source,
    encryption: createHmac("sha256", source)
      .update("egoldlive.url-obfuscation.v1.encryption")
      .digest(),
    nonce: createHmac("sha256", source)
      .update("egoldlive.url-obfuscation.v1.nonce")
      .digest(),
  };
  return derivedKeys;
}

function nonceForPath(pathname: string): Buffer {
  return createHmac("sha256", getKeys().nonce)
    .update(pathname, "utf8")
    .digest()
    .subarray(0, NONCE_BYTES);
}

/** Encrypts one validated internal path into a URL-safe token. */
export function encodePublicPath(pathname: string): string {
  const normalized = normalizeInternalPath(pathname);
  if (!normalized) throw new Error("Cannot obfuscate an invalid internal path");
  if (normalized === "/" || isObfuscationExcluded(normalized)) {
    throw new Error("Cannot obfuscate an excluded path");
  }

  const nonce = nonceForPath(normalized);
  const payload = Buffer.concat([
    Buffer.from([TOKEN_VERSION]),
    Buffer.from(normalized, "utf8"),
  ]);
  const cipher = createCipheriv("aes-256-gcm", getKeys().encryption, nonce);
  cipher.setAAD(AAD);
  const ciphertext = Buffer.concat([cipher.update(payload), cipher.final()]);
  const tag = cipher.getAuthTag();

  return `${TOKEN_SEGMENT_PREFIX}${Buffer.concat([nonce, ciphertext, tag]).toString("base64url")}`;
}

/**
 * Decrypts and validates one token. Returns null for anything malformed,
 * tampered, excluded, or carrying an unexpected nonce.
 */
export function decodePublicToken(token: string): string | null {
  if (
    typeof token !== "string" ||
    !token.startsWith(TOKEN_SEGMENT_PREFIX) ||
    token.length < TOKEN_SEGMENT_PREFIX.length + NONCE_BYTES + TAG_BYTES + 2 ||
    token.length > MAX_TOKEN_LENGTH ||
    !/^~[A-Za-z0-9_-]+$/.test(token)
  ) {
    return null;
  }

  let raw: Buffer;
  try {
    raw = Buffer.from(token.slice(TOKEN_SEGMENT_PREFIX.length), "base64url");
  } catch {
    return null;
  }

  if (raw.length <= NONCE_BYTES + TAG_BYTES) return null;

  const nonce = raw.subarray(0, NONCE_BYTES);
  const tag = raw.subarray(raw.length - TAG_BYTES);
  const ciphertext = raw.subarray(NONCE_BYTES, raw.length - TAG_BYTES);

  let plaintext: Buffer;
  try {
    const decipher = createDecipheriv("aes-256-gcm", getKeys().encryption, nonce);
    decipher.setAAD(AAD);
    decipher.setAuthTag(tag);
    plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  } catch {
    return null;
  }

  if (plaintext.length < 2 || plaintext[0] !== TOKEN_VERSION) return null;

  let decodedPath: string;
  try {
    decodedPath = plaintext.subarray(1).toString("utf8");
  } catch {
    return null;
  }

  const normalized = normalizeInternalPath(decodedPath);
  if (!normalized || normalized !== decodedPath) return null;
  if (normalized === "/" || isObfuscationExcluded(normalized)) return null;

  const expectedNonce = nonceForPath(normalized);
  if (expectedNonce.length !== nonce.length) return null;
  if (!timingSafeEqual(expectedNonce, nonce)) return null;

  return normalized;
}

/** Decrypts a URL pathname only when it is exactly one token segment. */
export function decodeTokenPathname(pathname: string): string | null {
  if (typeof pathname !== "string" || !pathname.startsWith("/")) return null;
  const segment = pathname.slice(1);
  if (!segment || segment.includes("/")) return null;
  return decodePublicToken(segment);
}

/**
 * Converts an internal href to the public, opaque form. External URLs, the
 * homepage and reserved/operational paths are returned unchanged. Query strings
 * and hashes are preserved, and an href that is already a valid token is not
 * encrypted a second time.
 */
export function toPublicHref(href: string): string {
  const split = splitInternalHref(href);
  if (!split) return href;

  const normalized = normalizeInternalPath(split.path);
  if (!normalized) return href;
  if (normalized === "/" || isObfuscationExcluded(normalized)) return href;
  if (decodeTokenPathname(normalized)) return href;

  return `/${encodePublicPath(normalized)}${split.suffix}`;
}

/** Absolute public URL for canonical tags, JSON-LD and the sitemap. */
export function toPublicAbsoluteUrl(href: string): string {
  const publicHref = toPublicHref(href);
  if (publicHref === "/") return `${SITE_URL}/`;
  if (!publicHref.startsWith("/")) return publicHref;
  return `${SITE_URL}${publicHref}`;
}

/**
 * Resolves an incoming pathname to the internal path. Token paths are decoded;
 * readable and excluded paths are returned unchanged. Used by the small client
 * helper that keeps analytics and active navigation on internal names.
 */
export function resolveInternalPath(pathname: string): string {
  const normalized = normalizeInternalPath(pathname);
  if (!normalized) return pathname;
  return decodeTokenPathname(normalized) ?? normalized;
}

/** True when an internal path is already a valid opaque token. */
export function isPublicTokenPath(pathname: string): boolean {
  return decodeTokenPathname(pathname) !== null;
}
