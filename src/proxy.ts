import { NextResponse, type NextRequest } from "next/server";
import { getSetting } from "@/lib/db";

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

const DISABLED_PAGE_HTML = `<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex" />
<title>الصفحة غير متاحة</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; min-height: 100vh; display: flex; align-items: center; justify-content: center;
         background: #0a0a0a; color: #e5e5e5;
         font-family: Cairo, "Noto Kufi Arabic", "Segoe UI", system-ui, sans-serif; padding: 24px; }
  main { text-align: center; }
  .code { font-size: 56px; font-weight: 700; color: #d4af37; line-height: 1; margin: 0 0 12px; }
  h1 { font-size: 20px; margin: 0 0 10px; }
  p { color: #a3a3a3; max-width: 420px; margin: 0 auto 24px; line-height: 1.8; }
  a { display: inline-block; background: #d4af37; color: #0a0a0a; text-decoration: none;
      font-weight: 600; padding: 10px 22px; border-radius: 8px; }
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

export async function proxy(request: NextRequest) {
  const pathname = request.nextUrl.pathname.replace(/\/+$/, "") || "/";
  // Match on the first segment so detail routes such as /news/12, /store/3,
  // /community/7 and /currency/usd follow their parent page's switch.
  const top = `/${pathname.split("/").filter(Boolean)[0] ?? ""}`;
  const slug = GUARDED_PATHS[top];
  if (!slug) return NextResponse.next();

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

  if (enabled) return NextResponse.next();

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
