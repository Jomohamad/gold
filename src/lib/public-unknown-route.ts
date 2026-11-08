/**
 * Prefixes an unknown URL must not be redirected from.
 *
 * The root catch-all only receives paths that no real route claimed. Reserving
 * these prefixes keeps API clients, the admin panel, auth callbacks, Next
 * internals and operational files on their normal 404/JSON behaviour instead of
 * bouncing them to the homepage.
 */
export const RESERVED_UNKNOWN_ROUTE_PREFIXES = [
  "/api",
  "/admin",
  "/_next",
  "/_vercel",
  "/__nextjs",
  "/.well-known",
  "/out",
  "/og",
  "/account",
  "/login",
  "/register",
  "/reset-password",
  "/fonts",
  "/icons",
  "/favicon.ico",
  "/robots.txt",
  "/sitemap.xml",
  "/site.webmanifest",
  "/ads.txt",
  "/sw.js",
] as const;

export function isReservedUnknownRoute(pathname: string): boolean {
  const lower = pathname.toLowerCase();
  return RESERVED_UNKNOWN_ROUTE_PREFIXES.some(
    (prefix) => lower === prefix || lower.startsWith(`${prefix}/`)
  );
}
