import { NextResponse, type NextRequest } from "next/server";
import { getSetting } from "@/lib/db";
import { authenticateToken } from "@/lib/admin-auth";
import { ADMIN_COOKIE_NAME } from "@/lib/admin-cookie";
import { resolveAdminPathAccess } from "@/lib/admin-permissions";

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
};

const FONT_FACE_CSS = `
@font-face {
  font-family: "Arabic UI Display Black";
  src: url("/fonts/ArabicUIDisplayBlack.otf") format("opentype");
  font-style: normal;
  font-weight: 900;
  font-display: swap;
}`;

const DISABLED_PAGE_HTML = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex" />
<title>الصفحة غير متاحة</title>
<style>${FONT_FACE_CSS}
  :root { color-scheme: light; }
  body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
         background: #ffffff; color: #1d1d1f;
         font-family: "Arabic UI Display Black", system-ui, sans-serif; padding: 24px; }
  main { text-align: center; }
  .code { font-size: 56px; font-weight: 600; color: #1d1d1f; line-height: 1; margin: 0 0 12px; }
  h1 { font-size: 20px; margin: 0 0 10px; }
  p { color: #707070; max-width: 420px; margin: 0 auto 24px; line-height: 1.8; }
  a { display: inline-block; background: #0071e3; color: #ffffff; text-decoration: none;
      font-weight: 600; padding: 10px 22px; border-radius: 9999px; }
</style>
</head>
<body>
  <main>
    <p class="code">404</p>
    <h1>الصفحة غير متاحة</h1>
    <p>هذه الصفحة غير متاحة حاليًا. يمكنك العودة إلى الصفحة الرئيسية أو تصفح باقي الأقسام.</p>
    <a href="/">العودة للرئيسية</a>
  </main>
</body>
</html>
`;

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

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname.replace(/\/+$/, "") || "/";

  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    return guardAdminPage(request, pathname);
  }

  // Match on the first segment so detail routes such as /news/12, /store/3,
  // /community/7 and /currency/usd follow their parent page's switch.
  const top = `/${pathname.split("/").filter(Boolean)[0] ?? ""}`;
  const slugs = new Set<string>();
  if (GUARDED_PATHS[top]) slugs.add(GUARDED_PATHS[top]);
  // Analytics now lives under News, so its own visibility switch still applies
  // to `/news/analytics` in addition to the News switch.
  if (pathname === "/news/analytics") slugs.add("analytics");
  if (slugs.size === 0) return NextResponse.next();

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

  if (!blocked) return NextResponse.next();

  // Next.js strips the RSC and prefetch headers before proxy runs, so this
  // response also answers client-side navigations to a switched-off page. The
  // App Router turns a 404 into a hard navigation to the same URL, so the
  // visitor lands on this page instead of a blank router state. Menu links to
  // disabled pages are removed separately in the navbar and footer.
  return new NextResponse(DISABLED_PAGE_HTML, {
    status: 404,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "no-store, max-age=0, must-revalidate",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

export const config = {
  matcher: [
    "/admin",
    "/admin/:path*",
    "/charts",
    "/compare",
    "/currency",
    "/currency/:path*",
    "/search",
    "/history",
    "/faq",
    "/calculators",
    "/news",
    "/news/:path*",
    "/store",
    "/store/:path*",
    "/community",
    "/community/:path*",
"/suggestions",
  "/analytics",
  "/about",
    "/contact",
    "/privacy",
    "/terms",
  ],
};
