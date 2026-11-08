import { NextResponse, type NextRequest } from "next/server";
import { getSetting, getSettings } from "@/lib/db";
import { authenticateToken } from "@/lib/admin-auth";
import { ADMIN_COOKIE_NAME } from "@/lib/admin-cookie";
import { resolveAdminPathAccess } from "@/lib/admin-permissions";
import { checkApiRequestOrigin } from "@/lib/csrf";
import { isMaintenanceActive } from "@/lib/settings-utils";
import {
  INTERNAL_PATH_HEADER,
  decodeTokenPathname,
  encodePublicPath,
} from "@/lib/url-obfuscation";
import {
  isPublicObfuscatablePath,
  looksLikeObfuscatedTokenSegment,
} from "@/lib/url-obfuscation-shared";

/**
 * Real 404 status for pages the owner switched off.
 *
 * `notFound()` called from a page component renders the styled 404 UI but the
 * response has already started streaming, so the HTTP status stays 200 (a
 * "soft 404"). Next.js documents proxy as the place to check a resource before
 * the body streams, so the visibility switches are enforced here as well.
 *
 * Every page route still calls `requirePageEnabled()` as a second layer, so a
 * request that bypasses proxy can never render a switched-off page.
 *
 * Proxy runs on the Node.js runtime, so the libSQL/Turso client is available.
 */

/** Slug for each guarded path. Keep in sync with the `togglable` pages. */
const GUARDED_PATHS: Record<string, string> = {
  "/charts": "charts",
  "/compare": "compare",
  "/currency": "currency",
  "/search": "search",
  "/history": "history",
  "/faq": "faq",
  "/calculators": "calculators",
  "/news": "news",
  "/store": "store",
  "/community": "community",
  "/suggestions": "suggestions",
  "/analytics": "analytics",
  "/about": "about",
  "/contact": "contact",
  "/privacy": "privacy",
  "/terms": "terms",
  "/portfolio": "portfolio",
  "/manufacturers": "manufacturers",
};

const FONT_FACE_CSS = `
@font-face {
  font-family: "Arabic UI Display Black";
  src: url("/fonts/ArabicUIDisplayBlack.otf") format("opentype");
  font-style: normal;
  font-weight: 900;
  font-display: swap;
}`;

const DISABLED_PAGE_REDIRECT_PATH = "/";

const ADMIN_403_HTML = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex, nofollow" />
<title>غير مصرح | Access denied</title>
<style>${FONT_FACE_CSS}
  :root { color-scheme: light; }
  body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
         background: #ffffff; color: #1d1d1f;
         font-family: "Arabic UI Display Black", system-ui, sans-serif; padding: 24px; }
  main { text-align: center; max-width: 480px; }
  .code { font-size: 56px; font-weight: 600; color: #1d1d1f; line-height: 1; margin: 0 0 12px; }
  h1 { font-size: 20px; margin: 0 0 10px; }
  p { color: #707070; margin: 0 0 10px; line-height: 1.8; }
  p.en { direction: ltr; font-size: 13px; }
  a { display: inline-block; margin-top: 12px; background: #0071e3; color: #ffffff; text-decoration: none;
      font-weight: 600; padding: 10px 22px; border-radius: 9999px; }
</style>
</head>
<body>
  <main>
    <p class="code">403</p>
    <h1>غير مصرح لك بهذه الصفحة</h1>
    <p>حسابك لا يملك الصلاحية المطلوبة لهذا القسم من لوحة التحكم.</p>
    <p class="en">Your account does not have permission to open this admin section.</p>
    <a href="/admin">العودة إلى لوحة التحكم / Back to admin</a>
  </main>
</body>
</html>
`;

const ADMIN_UNAVAILABLE_HTML = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex, nofollow" />
<title>تعذر التحقق | Unable to verify</title>
<style>${FONT_FACE_CSS}
  :root { color-scheme: light; }
  body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
         background: #ffffff; color: #1d1d1f;
         font-family: "Arabic UI Display Black", system-ui, sans-serif; padding: 24px; }
  main { text-align: center; max-width: 480px; }
  .code { font-size: 56px; font-weight: 600; color: #1d1d1f; line-height: 1; margin: 0 0 12px; }
  h1 { font-size: 20px; margin: 0 0 10px; }
  p { color: #707070; margin: 0 0 10px; line-height: 1.8; }
  a { display: inline-block; margin-top: 12px; background: #0071e3; color: #ffffff; text-decoration: none;
      font-weight: 600; padding: 10px 22px; border-radius: 9999px; }
</style>
</head>
<body>
  <main>
    <p class="code">503</p>
    <h1>تعذر التحقق من صلاحيات الحساب</h1>
    <p>حاول تحديث الصفحة بعد قليل. لم يتم عرض أي محتوى إداري.</p>
    <a href="/admin">إعادة المحاولة / Retry</a>
  </main>
</body>
</html>
`;

/*
 * Maintenance mode
 * ================
 *
 * The public maintenance screen used to be a React overlay inside SiteShell.
 * That meant the server still streamed the full page first and only the client
 * hid it, so a visitor could see prices in the HTML, disable JavaScript, read
 * an API response, or receive a cached document while maintenance was active.
 *
 * The guard below runs in the proxy, before any route renders. It reads the
 * maintenance setting from the database (no in-memory cache, so a change takes
 * effect on the next request) and returns a complete localised 503 response.
 *
 * Exceptions are intentionally tiny: the admin panel, authentication/session
 * endpoints, cron, health checks, avatars and static assets. Everything else -
 * pages, RSC payloads, public APIs - is blocked before it can produce content.
 *
 * Fail-safe: if the database cannot be read, the proxy fails OPEN (lets the
 * request through) and logs the error. Maintenance mode is an operational
 * switch, not a security boundary; taking the whole site down because of a
 * transient database failure would be worse than briefly showing normal
 * content. The other enforcement layer (`requirePageEnabled`) makes the same
 * choice. Once the database is readable again the guard applies immediately.
 */

const MAINTENANCE_SETTING_KEYS = [
  "maintenance_mode",
  "maintenance_message",
  "maintenance_message_en",
  "maintenance_duration_value",
  "maintenance_duration_unit",
  "maintenance_started_at",
  "default_language",
] as const;

/** Paths that must keep working while the public site is in maintenance. */
const MAINTENANCE_EXEMPT_PREFIXES = [
  "/api/admin",
  "/api/auth",
  "/api/cron",
  "/api/avatar",
  "/api/health",
  // Token issuance/resolution is stateless and only reveals paths the client
  // already links to. It must keep working so the public site can render.
  "/api/url",
] as const;

const MAINTENANCE_EXEMPT_PATHS = new Set([
  "/login",
  "/register",
  // A one-time staff password-reset link must keep working while the public
  // site is under maintenance.
  "/reset-password",
]);

function isMaintenanceExempt(pathname: string): boolean {
  if (MAINTENANCE_EXEMPT_PATHS.has(pathname)) return true;
  return MAINTENANCE_EXEMPT_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}

function isApiRequest(pathname: string): boolean {
  return pathname === "/api" || pathname.startsWith("/api/");
}

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => {
    switch (character) {
      case "&":
        return "&amp;";
      case "<":
        return "&lt;";
      case ">":
        return "&gt;";
      case '"':
        return "&quot;";
      default:
        return "&#39;";
    }
  });
}

type ResponseLanguage = "ar" | "en";

/**
 * Resolves the language before the response is built. Priority:
 *   1. the `lang` cookie written by the language switcher,
 *   2. `Accept-Language` from the browser,
 *   3. the owner-configured `default_language` setting,
 *   4. Arabic as the site's original language.
 *
 * This is deliberately server-side: the maintenance page does not hydrate, so
 * waiting for localStorage or React would always show Arabic first.
 */
function resolveResponseLanguage(
  request: NextRequest,
  settings: Record<string, string>
): ResponseLanguage {
  const cookieLanguage = request.cookies.get("lang")?.value;
  if (cookieLanguage === "ar" || cookieLanguage === "en") {
    return cookieLanguage;
  }

  const acceptLanguage = request.headers.get("accept-language") ?? "";
  for (const entry of acceptLanguage.split(",")) {
    const tag = entry.split(";")[0]?.trim().toLowerCase() ?? "";
    if (tag === "ar" || tag.startsWith("ar-")) return "ar";
    if (tag === "en" || tag.startsWith("en-")) return "en";
  }

  const defaultLanguage = settings.default_language;
  if (defaultLanguage === "en") return "en";
  return "ar";
}

const MAINTENANCE_CSS = `
${FONT_FACE_CSS}
:root { color-scheme: light dark; --bg:#ffffff; --card:#ffffff; --fg:#1d1d1f; --muted:#707070; --line:#e5e5e7; --blue:#0071e3; }
@media (prefers-color-scheme: dark) {
  :root { --bg:#000000; --card:#1c1c1e; --fg:#f5f5f7; --muted:#a1a1a6; --line:#2c2c2e; }
}
* { box-sizing: border-box; }
body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
       background: var(--bg); color: var(--fg); padding: 24px;
       font-family: "Arabic UI Display Black", system-ui, -apple-system, sans-serif; }
main { width: 100%; max-width: 520px; text-align: center; }
.brand { display: inline-block; margin-bottom: 22px; font-size: 13px; letter-spacing: .08em;
         text-transform: uppercase; color: var(--muted); }
.icon { width: 56px; height: 56px; margin: 0 auto 20px; border-radius: 18px;
        display: flex; align-items: center; justify-content: center;
        background: color-mix(in srgb, var(--blue) 12%, transparent); color: var(--blue); }
h1 { font-size: clamp(24px, 5vw, 32px); line-height: 1.25; letter-spacing: -.02em; margin: 0 0 14px;
     white-space: pre-line; }
p { color: var(--muted); margin: 0 auto 26px; max-width: 420px; line-height: 1.75; font-size: 15px; }
a { display: inline-flex; align-items: center; justify-content: center; min-height: 44px;
    padding: 0 26px; border-radius: 9999px; background: var(--blue); color: #ffffff;
    text-decoration: none; font-weight: 600; font-size: 15px; }
`;

function maintenanceHtml(
  language: ResponseLanguage,
  customMessage: string
): string {
  const isArabic = language === "ar";
  const dir = isArabic ? "rtl" : "ltr";
  const copy = isArabic
    ? {
        title: "الموقع قيد الصيانة",
        message:
          customMessage ||
          "الموقع قيد الصيانة حالياً. يرجى المحاولة مرة أخرى لاحقاً.",
        hint: "نعمل على تحديث الموقع لتحسين تجربتك. سنعود قريباً.",
        retry: "إعادة المحاولة",
        brand: "ذهب",
      }
    : {
        title: "Site under maintenance",
        message:
          customMessage ||
          "The site is currently under maintenance. Please try again shortly.",
        hint: "We are updating the site to improve your experience. We will be back shortly.",
        retry: "Try again",
        brand: "eGoldLive",
      };

  return `<!DOCTYPE html>
<html lang="${language}" dir="${dir}">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex, nofollow" />
<title>${escapeHtml(copy.title)}</title>
<style>${MAINTENANCE_CSS}</style>
</head>
<body>
<main>
  <span class="brand">${escapeHtml(copy.brand)}</span>
  <div class="icon" aria-hidden="true">
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.3 2.3-2.6-.6-.6-2.6 2.3-2.3Z"/></svg>
  </div>
  <h1>${escapeHtml(copy.message)}</h1>
  <p>${escapeHtml(copy.hint)}</p>
  <a href="/">${escapeHtml(copy.retry)}</a>
</main>
</body>
</html>
`;
}

function maintenanceHeaders(): Record<string, string> {
  return {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control":
      "no-store, no-cache, max-age=0, must-revalidate, proxy-revalidate",
    Pragma: "no-cache",
    Expires: "0",
    "Retry-After": "60",
    "X-Robots-Tag": "noindex, nofollow",
    Vary: "Cookie, Accept-Language",
    "CDN-Cache-Control": "no-store",
    "Surrogate-Control": "no-store",
    "Vercel-CDN-Cache-Control": "no-store",
  };
}

function maintenanceResponse(
  request: NextRequest,
  pathname: string,
  settings: Record<string, string>
): NextResponse {
  const language = resolveResponseLanguage(request, settings);
  const customMessage =
    language === "ar"
      ? (settings.maintenance_message ?? "")
      : (settings.maintenance_message_en ?? "");
  const message =
    customMessage ||
    (language === "ar"
      ? "الموقع قيد الصيانة حالياً. يرجى المحاولة مرة أخرى لاحقاً."
      : "The site is currently under maintenance. Please try again shortly.");

  if (isApiRequest(pathname)) {
    return new NextResponse(
      JSON.stringify({
        error: message,
        maintenance: true,
        language,
      }),
      {
        status: 503,
        headers: {
          ...maintenanceHeaders(),
          "Content-Type": "application/json; charset=utf-8",
        },
      }
    );
  }

  return new NextResponse(maintenanceHtml(language, customMessage), {
    status: 503,
    headers: maintenanceHeaders(),
  });
}

/**
 * True only for a session that the server still resolves as the OWNER.
 * A moderator cookie, an expired token, or a token whose account was removed
 * never qualifies, even if a client-side role flag claims otherwise.
 */
async function isVerifiedOwner(request: NextRequest): Promise<boolean> {
  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value || null;
  if (!token) return false;

  try {
    const session = await authenticateToken(token);
    return !(session instanceof NextResponse) && session.role === "owner";
  } catch (error) {
    console.error("[proxy] failed to verify owner for maintenance bypass:", error);
    return false;
  }
}

/** Any live admin session (owner or moderator) may preview a hidden page. */
async function hasVerifiedAdminSession(request: NextRequest): Promise<boolean> {
  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value || null;
  if (!token) return false;

  try {
    const session = await authenticateToken(token);
    return !(session instanceof NextResponse);
  } catch (error) {
    console.error("[proxy] failed to verify admin session for page bypass:", error);
    return false;
  }
}

/**
 * Hidden public pages redirect to the homepage. Returning a redirect (instead
 * of a styled 404 body) keeps the page out of public navigation, prevents the
 * disabled content from being cached or indexed, and gives the visitor a usable
 * landing page. API/static/auth paths never reach this branch.
 */
function hiddenPageRedirect(request: NextRequest): NextResponse {
  const destination = request.nextUrl.clone();
  destination.pathname = DISABLED_PAGE_REDIRECT_PATH;
  destination.search = "";
  const response = NextResponse.redirect(destination, 307);
  response.headers.set("Cache-Control", "no-store, max-age=0, must-revalidate");
  response.headers.set("Pragma", "no-cache");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

/**
 * Returns a 503 response when maintenance is active and the request is not
 * exempt, or null when the request may continue. Returns null on a database
 * error (documented fail-open behaviour above).
 */
async function guardMaintenance(
  request: NextRequest,
  pathname: string
): Promise<NextResponse | null> {
  let mode: string | null;
  try {
    // One indexed lookup on the hot path. The remaining keys are only read when
    // maintenance is actually on, so normal traffic pays for a single query.
    mode = await getSetting("maintenance_mode");
  } catch (error) {
    console.error(
      "[proxy] failed to read maintenance_mode; allowing the request",
      error
    );
    return null;
  }

  if (mode !== "1") return null;

  let settings: Record<string, string>;
  try {
    settings = await getSettings(MAINTENANCE_SETTING_KEYS);
  } catch (error) {
    console.error(
      "[proxy] failed to read maintenance settings; allowing the request",
      error
    );
    return null;
  }

  // A timed maintenance window ends by itself, even if the stored flag was not
  // cleared yet, so a stale "1" cannot keep the site offline forever.
  if (!isMaintenanceActive(settings)) return null;

  if (await isVerifiedOwner(request)) return null;

  return maintenanceResponse(request, pathname, settings);
}

/**
 * Server-side authorisation for every /admin page request.
 *
 * localStorage is a client-side hint and cannot protect a document request, so
 * the admin session is mirrored in an httpOnly cookie at sign-in. This guard
 * verifies that token, re-resolves the live role/permissions from the server
 * and rejects direct URL / RSC navigation before the admin page is rendered.
 *
 * A request without a cookie is allowed through so the panel can render its
 * sign-in form; it never receives admin content. The API routes keep their own
 * `requirePermission` / `requireOwner` guards, so this is defence in depth and
 * not the only check.
 */
async function guardAdminPage(
  request: NextRequest,
  pathname: string
): Promise<NextResponse> {
  const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value || null;
  if (!token) return NextResponse.next();

  let session;
  try {
    session = await authenticateToken(token);
  } catch (error) {
    console.error("[proxy] admin authentication failed closed:", error);
    return new NextResponse(ADMIN_UNAVAILABLE_HTML, {
      status: 503,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store, max-age=0, must-revalidate",
        "X-Robots-Tag": "noindex, nofollow",
      },
    });
  }

  if (session instanceof NextResponse) {
    if (session.status === 401) {
      // Expired/invalid token: drop it and let the sign-in form render.
      const response = NextResponse.next();
      response.cookies.delete(ADMIN_COOKIE_NAME);
      return response;
    }

    if (session.status === 403) {
      const response = new NextResponse(ADMIN_403_HTML, {
        status: 403,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Cache-Control": "no-store, max-age=0, must-revalidate",
          "X-Robots-Tag": "noindex, nofollow",
        },
      });
      response.cookies.delete(ADMIN_COOKIE_NAME);
      return response;
    }

    return new NextResponse(ADMIN_UNAVAILABLE_HTML, {
      status: 503,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store, max-age=0, must-revalidate",
        "X-Robots-Tag": "noindex, nofollow",
      },
    });
  }

  const verdict = resolveAdminPathAccess(session.role, session.permissions, pathname);
  if (verdict.allowed) return NextResponse.next();

  return new NextResponse(ADMIN_403_HTML, {
    status: 403,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store, max-age=0, must-revalidate",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

/**
 * True for a request that will render a document in the browser, as opposed to
 * an RSC payload or a prefetch. Only document requests are redirected from a
 * readable URL to its opaque form: rewriting an RSC/prefetch request keeps the
 * router payload valid when a link has not been rewritten yet.
 */
function isDocumentNavigation(request: NextRequest): boolean {
  if (request.method !== "GET" && request.method !== "HEAD") return false;
  if (request.headers.get("rsc") === "1") return false;
  if (request.headers.get("next-router-prefetch") !== null) return false;
  if ((request.headers.get("purpose") ?? "").toLowerCase().includes("prefetch")) {
    return false;
  }
  if ((request.headers.get("sec-purpose") ?? "").toLowerCase().includes("prefetch")) {
    return false;
  }

  const destination = request.headers.get("sec-fetch-dest");
  if (destination) return destination === "document" || destination === "iframe";

  return (request.headers.get("accept") ?? "").includes("text/html");
}

/** Token path for a readable public path, or null when obfuscation is unavailable. */
function publicTokenPath(pathname: string): string | null {
  try {
    return `/${encodePublicPath(pathname)}`;
  } catch (error) {
    // Never take the site down because the obfuscation secret is missing.
    // Readable URLs keep working; only the opaque form is skipped.
    console.error("[proxy] could not encode public path:", error);
    return null;
  }
}

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname.replace(/\/+$/, "") || "/";

  // Reject demonstrably cross-site state-changing API requests before any
  // handler runs. Bearer-token and cron/webhook requests are exempt inside the
  // helper; cookie-authenticated browser requests must be same-origin.
  const crossOrigin = checkApiRequestOrigin(request, pathname);
  if (crossOrigin) return crossOrigin;

  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    return guardAdminPage(request, pathname);
  }

  // A token path is one opaque segment that decrypts to the real internal path.
  // Readable paths decode to null and are handled by the redirect below.
  const decoded = decodeTokenPathname(pathname);
  const effectivePathname = decoded ?? pathname;

  // A single token-shaped segment that failed authentication is not a public
  // page. Let the router produce a 404 instead of wrapping it in another token.
  const firstSegment = pathname.split("/").filter(Boolean)[0] ?? "";
  const invalidToken =
    !decoded &&
    pathname !== "/" &&
    !pathname.slice(1).includes("/") &&
    looksLikeObfuscatedTokenSegment(firstSegment);

  // Authentication, cron, health and admin APIs must stay reachable while the
  // public site is under maintenance; everything else goes through the guard.
  // The guard always uses the decoded path, never the opaque token.
  if (!isMaintenanceExempt(effectivePathname)) {
    const maintenance = await guardMaintenance(request, effectivePathname);
    if (maintenance) return maintenance;
  }

  // Match on the first segment so detail routes such as /news/12, /store/3,
  // /community/7 and /currency/usd follow their parent page's switch.
  const top = `/${effectivePathname.split("/").filter(Boolean)[0] ?? ""}`;
  const slugs = new Set<string>();
  if (GUARDED_PATHS[top]) slugs.add(GUARDED_PATHS[top]);
  // Analytics now lives under News, so its own visibility switch still applies
  // to `/news/analytics` in addition to the News switch.
  if (effectivePathname === "/news/analytics") slugs.add("analytics");

  if (slugs.size > 0) {
    let blocked = false;
    for (const slug of slugs) {
      let enabled = true;
      try {
        const value = await getSetting(`page_${slug}_enabled`);
        // An unset flag means enabled, so a partial database never hides a page.
        enabled = value === null || value === undefined ? true : value !== "0";
      } catch (error) {
        // A transient database problem must not take the whole site down.
        console.error(`[proxy] failed to read page_${slug}_enabled; defaulting to enabled`, error);
        return NextResponse.next();
      }
      if (!enabled) {
        blocked = true;
        break;
      }
    }

    if (blocked) {
      // A verified admin session may still preview a hidden page (the admin
      // shell links to them so they can be reviewed before re-enabling). Every
      // other visitor is redirected server-side to the homepage, with no-store
      // headers so the hidden response is never cached or indexed, and never
      // reaches the page component that would render its content or metadata.
      if (!(await hasVerifiedAdminSession(request))) {
        // Next.js strips the RSC and prefetch headers before proxy runs, so this
        // redirect also answers client-side navigations to a switched-off page.
        // Menu links to disabled pages are removed separately in the navbar/footer.
        return hiddenPageRedirect(request);
      }
    }
  }

  if (decoded) {
    // Render the real App Router route while the address bar keeps the token.
    // The internal path is also forwarded as a header for server code that
    // needs the page name (analytics, active navigation), never the token.
    const destination = request.nextUrl.clone();
    destination.pathname = effectivePathname;
    const headers = new Headers(request.headers);
    headers.set(INTERNAL_PATH_HEADER, effectivePathname);
    return NextResponse.rewrite(destination, { request: { headers } });
  }

  // Completed readable public URLs move permanently to their opaque form so
  // search engines never index two addresses for one page. RSC/prefetch and
  // non-document requests are left alone; the client rewriter handles links.
  if (
    !invalidToken &&
    isPublicObfuscatablePath(pathname) &&
    isDocumentNavigation(request)
  ) {
    const tokenPath = publicTokenPath(pathname);
    if (tokenPath) {
      const destination = request.nextUrl.clone();
      destination.pathname = tokenPath;
      return NextResponse.redirect(destination, 308);
    }
  }

  return NextResponse.next();
}


export const config = {
  /**
   * Run on every page, RSC and API request so maintenance cannot be skipped by
   * a direct URL, a client-side navigation, an API call or an RSC payload.
   * Static files and the font/image assets needed to render the maintenance
   * screen itself are excluded - the proxy must never block its own CSS/font.
   */
  matcher: [
    "/((?!_next/static|_next/image|_next/data|favicon.ico|site.webmanifest|robots.txt|sitemap.xml|fonts/|icons/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|avif|ico|css|js|mjs|map|txt|xml|woff|woff2|ttf|otf)$).*)",
  ],
};
