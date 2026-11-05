import { NextResponse, type NextRequest } from "next/server";

/**
 * Same-origin enforcement for state-changing API requests.
 *
 * Cookie-authenticated endpoints are vulnerable to cross-site request forgery
 * if the browser attaches the cookie to a request triggered by another origin.
 * Bearer-token requests are exempt because an attacker's page cannot set the
 * Authorization header. Server-to-server callbacks (cron/webhooks) are exempt
 * because they do not rely on ambient cookies.
 *
 * Origin is preferred; Sec-Fetch-Site and Referer are used as fallbacks for
 * browsers that omit it. Missing headers are allowed so non-browser clients and
 * older same-origin forms keep working - the actual auth guard is still the
 * server-side session check.
 */

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

const EXEMPT_PREFIXES = [
  "/api/cron",
  "/api/webhooks",
  "/api/health",
];

export function isUnsafeMethod(method: string): boolean {
  return !SAFE_METHODS.has(method.toUpperCase());
}

function normalizeHost(host: string): string {
  return host.trim().toLowerCase().replace(/\.$/, "");
}

/** True when the Origin/Referer host equals the request host. */
export function originMatchesHost(origin: string, requestHost: string): boolean {
  if (!origin || !requestHost) return false;
  try {
    const parsed = new URL(origin);
    return normalizeHost(parsed.host) === normalizeHost(requestHost);
  } catch {
    return false;
  }
}

export function isCsrfExemptPath(pathname: string): boolean {
  return EXEMPT_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function reject(message: string): NextResponse {
  return NextResponse.json(
    { error: message, code: "cross_origin_rejected" },
    { status: 403, headers: { "Cache-Control": "no-store" } }
  );
}

/**
 * Returns a 403 response when an unsafe API request is demonstrably cross-site,
 * or null when it may proceed.
 */
export function checkApiRequestOrigin(
  request: NextRequest,
  pathname: string
): NextResponse | null {
  if (!pathname.startsWith("/api/")) return null;
  if (!isUnsafeMethod(request.method)) return null;
  if (isCsrfExemptPath(pathname)) return null;

  // A browser cannot add this header cross-origin without a CORS preflight,
  // which this app never grants.
  if (request.headers.get("authorization")?.startsWith("Bearer ")) return null;

  const forwardedHost = request.headers.get("x-forwarded-host");
  const host = forwardedHost || request.headers.get("host") || request.nextUrl.host;
  if (!host) return null;

  const origin = request.headers.get("origin");
  if (origin) {
    if (origin.trim().toLowerCase() === "null") return reject("Cross-origin request blocked");
    if (!originMatchesHost(origin, host)) {
      return reject("Cross-origin request blocked");
    }
    return null;
  }

  const secFetchSite = (request.headers.get("sec-fetch-site") || "").toLowerCase();
  if (secFetchSite && !["same-origin", "same-site", "none"].includes(secFetchSite)) {
    return reject("Cross-site request blocked");
  }

  const referer = request.headers.get("referer");
  if (referer && !originMatchesHost(referer, host)) {
    return reject("Cross-origin request blocked");
  }

  return null;
}
