export interface PageDef {
  slug: string;
  href: string;
  labelKey: string;
  group: "main" | "tools" | "info";
  togglable: boolean;
  manageHref?: string;
  setting?: string;
}

const SETTING = (slug: string) => `page_${slug}_enabled`;

/**
 * Content-managed pages reuse the generic page editor, so their `manageHref`
 * points at `/admin/pages/<slug>` rather than at an unrelated admin screen.
 */
const CONTENT = (slug: string) => `/admin/pages/${slug}`;

export const PUBLIC_PAGES: PageDef[] = [
  { slug: "charts", href: "/charts", labelKey: "nav.charts", group: "tools", togglable: true, setting: SETTING("charts") },
  { slug: "calculators", href: "/calculators", labelKey: "nav.calculators", group: "tools", togglable: true, setting: SETTING("calculators"), manageHref: "/admin/calculators" },
  { slug: "news", href: "/news", labelKey: "nav.news", group: "tools", togglable: true, setting: SETTING("news"), manageHref: "/admin/news" },
  { slug: "compare", href: "/compare", labelKey: "nav.compare", group: "tools", togglable: true, setting: SETTING("compare") },
  { slug: "currency", href: "/currency", labelKey: "nav.currency", group: "tools", togglable: true, setting: SETTING("currency") },
  { slug: "search", href: "/search", labelKey: "nav.search", group: "tools", togglable: true, setting: SETTING("search") },
  { slug: "store", href: "/store", labelKey: "nav.store", group: "tools", togglable: true, setting: SETTING("store"), manageHref: "/admin/stores" },
  { slug: "community", href: "/community", labelKey: "nav.community", group: "tools", togglable: true, setting: SETTING("community"), manageHref: "/admin/community" },
  { slug: "suggestions", href: "/suggestions", labelKey: "nav.suggestions", group: "tools", togglable: true, setting: SETTING("suggestions"), manageHref: "/admin/suggestions" },
  { slug: "history", href: "/history", labelKey: "nav.history", group: "info", togglable: true, setting: SETTING("history") },
  { slug: "analytics", href: "/analytics", labelKey: "nav.analytics", group: "info", togglable: false },
  { slug: "about", href: "/about", labelKey: "nav.about", group: "info", togglable: true, setting: SETTING("about"), manageHref: CONTENT("about") },
  { slug: "faq", href: "/faq", labelKey: "nav.faq", group: "info", togglable: true, setting: SETTING("faq"), manageHref: "/admin/faq" },
  { slug: "contact", href: "/contact", labelKey: "nav.contact", group: "info", togglable: true, setting: SETTING("contact"), manageHref: CONTENT("contact") },
  { slug: "privacy", href: "/privacy", labelKey: "nav.privacy", group: "info", togglable: true, setting: SETTING("privacy"), manageHref: CONTENT("privacy") },
  { slug: "terms", href: "/terms", labelKey: "nav.terms", group: "info", togglable: true, setting: SETTING("terms"), manageHref: CONTENT("terms") },
];

/**
 * Pages whose visibility the owner can actually switch off.
 *
 * Every slug listed here is enforced on the server by `requirePageEnabled`, so
 * a toggle genuinely removes the route (and its nav/footer link) instead of only
 * hiding a menu entry. Keep this list in sync with the `togglable` flags above.
 */
export const TOGGLEABLE_PAGE_SLUGS: readonly string[] = Object.freeze(
  PUBLIC_PAGES.filter((p) => p.togglable).map((p) => p.slug)
);

/** True when the slug is one whose enabled flag is enforced on the public site. */
export function isToggleablePage(slug: string): boolean {
  return TOGGLEABLE_PAGE_SLUGS.includes(slug);
}

export function pageEnabled(settings: Record<string, string> | undefined, slug: string): boolean {
  return (settings?.[`page_${slug}_enabled`] ?? "1") !== "0";
}