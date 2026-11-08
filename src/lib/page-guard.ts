import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { NextRequest, NextResponse } from "next/server";
import { authenticateToken } from "@/lib/admin-auth";
import { ADMIN_COOKIE_NAME } from "@/lib/admin-cookie";
import { getSetting } from "@/lib/db";
import { isToggleablePage } from "@/lib/pages";

/**
 * Server-side enforcement of the Admin -> Pages "visible" switches.
 *
 * The `page_<slug>_enabled` settings used to be read only by the navbar and the
 * footer, so turning a page off removed its menu link while the route itself
 * stayed fully public. Each page route now calls `requirePageEnabled` so the
 * stored setting genuinely controls the page.
 *
 * Rules kept deliberately:
 *  - A missing setting means "enabled", so a page is never hidden by accident or
 *    by a partially migrated database.
 *  - A database failure falls back to enabled rather than 404-ing every page.
 *  - Only slugs marked `togglable` are enforced, so `analytics` (a private
 *    insights page) cannot be switched off by accident.
 */

/** Reads the raw flag for a slug. Defaults to enabled when unset or unreadable. */
export async function isPageEnabled(slug: string): Promise<boolean> {
  if (!isToggleablePage(slug)) return true;
  try {
    const value = await getSetting(`page_${slug}_enabled`);
    if (value === null || value === undefined) return true;
    return value !== "0";
  } catch (error) {
    // Never let a transient database problem hide the whole site.
    console.error(`[page-guard] failed to read page_${slug}_enabled; defaulting to enabled`, error);
    return true;
  }
}

/**
 * Call at the top of a page's server component. Renders the standard 404 when
 * the owner has switched the page off.
 *
 * A verified admin session is allowed through so an owner/moderator can review
 * a hidden page. The proxy already applies the same rule; this is the second
 * server-side layer for direct RSC/data requests.
 */
export async function requirePageEnabled(slug: string): Promise<void> {
  if (await isPageEnabled(slug)) return;
  if (await hasVerifiedAdminSession()) return;
  notFound();
}

/** True only when the request carries a token the server still accepts. */
async function hasVerifiedAdminSession(): Promise<boolean> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(ADMIN_COOKIE_NAME)?.value ?? null;
    if (!token) return false;
    const session = await authenticateToken(token);
    return !(session instanceof NextResponse);
  } catch (error) {
    console.error("[page-guard] failed to verify admin session for hidden page:", error);
    return false;
  }
}

/**
 * Non-throwing variant for code that only needs to decide what to render
 * (navigation lists, sitemap entries, footer columns).
 */
export async function getDisabledPageSlugs(slugs: readonly string[]): Promise<Set<string>> {
  const disabled = new Set<string>();
  for (const slug of slugs) {
    if (!(await isPageEnabled(slug))) disabled.add(slug);
  }
  return disabled;
}

/**
 * JSON 404 for public data APIs whose only consumers live on a toggleable
 * page. Route handlers cannot call `notFound()`, and `requirePageEnabled`
 * reads cookies through `next/headers`, which is unavailable in route
 * handlers run outside a request scope, so the same rule is re-checked here
 * against the incoming request.
 *
 * Returns null when the request may proceed. Non-admin visitors receive a
 * 404 body (never a redirect) so search engines and scrapers learn nothing
 * about the page beyond its absence.
 */
export async function requirePageDataEnabled(
  request: NextRequest,
  slug: string
): Promise<NextResponse | null> {
  return requireAnyPageDataEnabled(request, [slug]);
}

/**
 * Same as `requirePageDataEnabled`, but for shared data feeds: they stay
 * available while at least one of the pages that render them is enabled.
 */
export async function requireAnyPageDataEnabled(
  request: NextRequest,
  slugs: readonly string[]
): Promise<NextResponse | null> {
  for (const slug of slugs) {
    if (await isPageEnabled(slug)) return null;
  }
  if (await hasVerifiedAdminRequest(request)) return null;
  return hiddenDataResponse();
}

function hiddenDataResponse(): NextResponse {
  return NextResponse.json(
    { error: "Not found", code: "not_found" },
    {
      status: 404,
      headers: {
        "Cache-Control": "no-store, max-age=0, s-maxage=0, must-revalidate",
      },
    }
  );
}

/** True when the request carries a token the server still accepts. */
async function hasVerifiedAdminRequest(request: NextRequest): Promise<boolean> {
  try {
    const token = request.cookies.get(ADMIN_COOKIE_NAME)?.value ?? null;
    if (!token) return false;
    const session = await authenticateToken(token);
    return !(session instanceof NextResponse);
  } catch (error) {
    console.error("[page-guard] failed to verify admin session for hidden data route:", error);
    return false;
  }
}
