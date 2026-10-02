import { notFound } from "next/navigation";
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
 */
export async function requirePageEnabled(slug: string): Promise<void> {
  if (await isPageEnabled(slug)) return;
  notFound();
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
