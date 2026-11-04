"use client";

import {
  isPublicObfuscatablePath,
  looksLikeObfuscatedTokenSegment,
  splitInternalHref,
} from "@/lib/url-obfuscation-shared";

/**
 * Browser-side cache and helpers for opaque URLs.
 *
 * The browser never receives the encryption key. It asks the server for the
 * token of a path, caches the answer for the rest of the tab, and rewrites
 * links/navigations. Tokens are deterministic, so the same path always maps to
 * the same address and back/forward/history and shared links stay stable.
 */

const tokenCache = new Map<string, string>();
const resolvedPathCache = new Map<string, string>();
const knownTokenPaths = new Set<string>();

function cacheToken(path: string, token: string): void {
  tokenCache.set(path, token);
  if (token !== path) knownTokenPaths.add(token);
}

export function hasResolvedPublicPath(path: string): boolean {
  return tokenCache.has(path);
}

export function seedPublicHrefs(entries: Record<string, string>): void {
  for (const [path, token] of Object.entries(entries)) {
    if (typeof path !== "string" || typeof token !== "string") continue;
    cacheToken(path, token);
    // Also remember the token itself, so a link rendered on the server with an
    // opaque href is never encrypted a second time.
    if (token.startsWith("/")) cacheToken(token, token);
  }
}

/** Synchronous best effort: returns the token when it is already cached. */
export function getCachedPublicHref(href: string): string {
  const split = splitInternalHref(href);
  if (!split || !isPublicObfuscatablePath(split.path)) return href;
  const token = tokenCache.get(split.path);
  return token ? `${token}${split.suffix}` : href;
}

export function isKnownPublicToken(pathname: string): boolean {
  return knownTokenPaths.has(pathname);
}

async function requestTokens(paths: string[]): Promise<Record<string, string>> {
  const unique = [...new Set(paths)].filter(
    (path) => path.startsWith("/") && !path.startsWith("//")
  );
  if (unique.length === 0) return {};

  try {
    const response = await fetch("/api/url/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ paths: unique }),
    });
    if (!response.ok) return {};
    const data = (await response.json()) as { paths?: Record<string, string> };
    if (!data?.paths || typeof data.paths !== "object") return {};
    return data.paths;
  } catch {
    return {};
  }
}

/** Resolves one internal href, using the cache when possible. */
export async function getPublicHref(href: string): Promise<string> {
  const split = splitInternalHref(href);
  if (!split || !isPublicObfuscatablePath(split.path)) return href;

  const cached = tokenCache.get(split.path);
  if (cached) return `${cached}${split.suffix}`;

  const response = await requestTokens([split.path]);
  const token = response[split.path] ?? split.path;
  cacheToken(split.path, token);
  return `${token}${split.suffix}`;
}

/** Batch resolver used by the global link rewriter. */
export async function getPublicHrefs(
  hrefs: string[]
): Promise<Record<string, string>> {
  const splitByHref = new Map<string, ReturnType<typeof splitInternalHref>>();
  const missing = new Set<string>();

  for (const href of hrefs) {
    const split = splitInternalHref(href);
    if (!split || !isPublicObfuscatablePath(split.path)) continue;
    splitByHref.set(href, split);
    if (!tokenCache.has(split.path)) missing.add(split.path);
  }

  const response =
    missing.size > 0 ? await requestTokens([...missing]) : {};

  for (const [path, token] of Object.entries(response)) {
    if (typeof path === "string" && typeof token === "string") {
      cacheToken(path, token);
    }
  }

  const result: Record<string, string> = {};
  for (const href of hrefs) {
    result[href] = getCachedPublicHref(href);
  }
  return result;
}

/**
 * Resolves the internal pathname of the current address. Readable paths are
 * returned immediately; token-like paths are resolved by the server once and
 * cached. This keeps analytics and active navigation on internal page names.
 */
export async function resolveInternalPathname(pathname: string): Promise<string> {
  const normalized = pathname.replace(/\/+$/, "") || "/";
  if (normalized === "/") return "/";
  const cached = resolvedPathCache.get(normalized);
  if (cached) return cached;

  const segment = normalized.startsWith("/") ? normalized.slice(1) : normalized;
  if (segment.includes("/") || !looksLikeObfuscatedTokenSegment(segment)) {
    resolvedPathCache.set(normalized, normalized);
    return normalized;
  }

  try {
    const response = await fetch(
      `/api/url/resolve?path=${encodeURIComponent(normalized)}`,
      { credentials: "same-origin", cache: "no-store" }
    );
    if (response.ok) {
      const data = (await response.json()) as { path?: string };
      if (typeof data.path === "string" && data.path.startsWith("/")) {
        resolvedPathCache.set(normalized, data.path);
        return data.path;
      }
    }
  } catch {
    /* fall back to the address bar path */
  }

  resolvedPathCache.set(normalized, normalized);
  return normalized;
}

interface RouterLike {
  push(href: string): void;
}

/** Navigates to the opaque form of an internal href. */
export async function navigateToPublicHref(
  router: RouterLike,
  href: string
): Promise<void> {
  const split = splitInternalHref(href);
  if (!split || !isPublicObfuscatablePath(split.path)) {
    router.push(href);
    return;
  }

  const token = await getPublicHref(split.path);
  router.push(`${token}${split.suffix}`);
}

/** Absolute canonical URL for sharing, without query/hash. */
export async function getPublicShareUrl(
  href: string,
  origin: string
): Promise<string> {
  const split = splitInternalHref(href);
  if (!split) return `${origin}${href.startsWith("/") ? href : `/${href}`}`;
  const token = await getPublicHref(split.path);
  return `${origin}${token}`;
}
