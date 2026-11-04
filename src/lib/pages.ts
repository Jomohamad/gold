export interface PageDef {
  slug: string;
  href: string;
  labelKey: string;
  group: "main" | "tools" | "info" | "market";
  togglable: boolean;
  manageHref?: string;
  setting?: string;
  /** Admin screen that controls the data this page renders, when one exists. */
  dataHref?: string;
  /** i18n key describing where this page's data comes from. */
  noteKey?: string;
}

const SETTING = (slug: string) => `page_${slug}_enabled`;

/**
 * Content-managed pages reuse the generic page editor, so their `manageHref`
 * points at `/admin/pages/<slug>` rather than at an unrelated admin screen.
 */
const CONTENT = (slug: string) => `/admin/pages/${slug}`;

export const PUBLIC_PAGES: PageDef[] = [
  { slug: "charts", href: "/charts", labelKey: "nav.charts", group: "tools", togglable: true, setting: SETTING("charts"), manageHref: "/admin/market", dataHref: "/admin/prices", noteKey: "admin.market.noteCharts" },
  { slug: "calculators", href: "/calculators", labelKey: "nav.calculators", group: "tools", togglable: true, setting: SETTING("calculators"), manageHref: "/admin/calculators" },
  { slug: "manufacturers", href: "/manufacturers", labelKey: "nav.manufacturers", group: "tools", togglable: true, setting: SETTING("manufacturers"), manageHref: "/admin/manufacturers" },
  { slug: "portfolio", href: "/portfolio", labelKey: "nav.portfolio", group: "tools", togglable: true, setting: SETTING("portfolio") },
  { slug: "news", href: "/news", labelKey: "nav.news", group: "tools", togglable: true, setting: SETTING("news"), manageHref: "/admin/news" },
  { slug: "compare", href: "/compare", labelKey: "nav.compare", group: "tools", togglable: true, setting: SETTING("compare"), manageHref: "/admin/market", dataHref: "/admin/prices", noteKey: "admin.market.noteCompare" },
  { slug: "currency", href: "/currency", labelKey: "nav.currency", group: "tools", togglable: true, setting: SETTING("currency"), manageHref: "/admin/market", dataHref: "/admin/settings", noteKey: "admin.market.noteCurrency" },
  { slug: "search", href: "/search", labelKey: "nav.search", group: "tools", togglable: true, setting: SETTING("search") },
  { slug: "store", href: "/store", labelKey: "nav.store", group: "tools", togglable: true, setting: SETTING("store"), manageHref: "/admin/stores" },
  { slug: "community", href: "/community", labelKey: "nav.community", group: "tools", togglable: true, setting: SETTING("community"), manageHref: "/admin/community" },
  { slug: "suggestions", href: "/suggestions", labelKey: "nav.suggestions", group: "tools", togglable: true, setting: SETTING("suggestions"), manageHref: "/admin/suggestions" },
  { slug: "history", href: "/history", labelKey: "nav.history", group: "info", togglable: true, setting: SETTING("history"), manageHref: "/admin/market", dataHref: "/admin/prices", noteKey: "admin.market.noteHistory" },
  // Public price analysis. It only renders recorded price history, so making it
  // switchable here never exposes visitor analytics.
  { slug: "analytics", href: "/news/analytics", labelKey: "nav.analytics", group: "info", togglable: true, setting: SETTING("analytics"), manageHref: "/admin/market", dataHref: "/admin/prices", noteKey: "admin.market.noteAnalytics" },
  { slug: "about", href: "/about", labelKey: "nav.about", group: "info", togglable: true, setting: SETTING("about"), manageHref: CONTENT("about") },
  { slug: "faq", href: "/faq", labelKey: "nav.faq", group: "info", togglable: true, setting: SETTING("faq"), manageHref: "/admin/faq" },
  { slug: "contact", href: "/contact", labelKey: "nav.contact", group: "info", togglable: true, setting: SETTING("contact"), manageHref: CONTENT("contact") },
  { slug: "privacy", href: "/privacy", labelKey: "nav.privacy", group: "info", togglable: true, setting: SETTING("privacy"), manageHref: CONTENT("privacy") },
  { slug: "terms", href: "/terms", labelKey: "nav.terms", group: "info", togglable: true, setting: SETTING("terms"), manageHref: CONTENT("terms") },
];

/**
 * Public pages that present market data and price analysis. They all render the
 * recorded price series (except currencies, which uses the exchange-rate feed),
 * so the Owner manages them together from the single /admin/market hub instead
 * of scattering the controls across the pages list.
 */
export const MARKET_PAGE_SLUGS: readonly string[] = Object.freeze([
  "charts",
  "compare",
  "history",
  "currency",
  "analytics",
]);

/** The market-data pages in a stable display order. */
export const MARKET_PAGES: readonly PageDef[] = Object.freeze(
  MARKET_PAGE_SLUGS.map((slug) => PUBLIC_PAGES.find((p) => p.slug === slug)).filter(
    (p): p is PageDef => Boolean(p)
  )
);

export function isMarketPage(slug: string): boolean {
  return MARKET_PAGE_SLUGS.includes(slug);
}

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

export interface AdminSectionDef {
  slug: string;
  href: string;
  labelKey: string;
  setting: string;
  note: string;
}

/**
 * Admin-only sections the owner can switch off from the same screen.
 *
 * These are private features, so disabling one only hides it from the admin
 * navigation and makes its API answer 404. It never makes private data public.
 */
export const ADMIN_SECTIONS: readonly AdminSectionDef[] = Object.freeze([
  {
    slug: "admin-analytics",
    href: "/admin/analytics",
    labelKey: "admin.nav.analytics",
    setting: "admin_analytics_enabled",
    note: "إحصائيات الزوار والبحث — للإدارة فقط ولا تُعرض للزوار.",
  },
]);

export function pageEnabled(settings: Record<string, string> | undefined, slug: string): boolean {
  return (settings?.[`page_${slug}_enabled`] ?? "1") !== "0";
}