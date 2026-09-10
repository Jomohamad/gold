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

export const PUBLIC_PAGES: PageDef[] = [
  { slug: "charts", href: "/charts", labelKey: "nav.charts", group: "tools", togglable: true, setting: SETTING("charts") },
  { slug: "calculators", href: "/calculators", labelKey: "nav.calculators", group: "tools", togglable: true, setting: SETTING("calculators"), manageHref: "/admin/calculators" },
  { slug: "news", href: "/news", labelKey: "nav.news", group: "tools", togglable: true, setting: SETTING("news"), manageHref: "/admin/news" },
  { slug: "compare", href: "/compare", labelKey: "nav.compare", group: "tools", togglable: true, setting: SETTING("compare") },
  { slug: "currency", href: "/currency", labelKey: "nav.currency", group: "tools", togglable: true, setting: SETTING("currency") },
  { slug: "search", href: "/search", labelKey: "nav.search", group: "tools", togglable: true, setting: SETTING("search") },
  { slug: "store", href: "/store", labelKey: "nav.store", group: "tools", togglable: true, setting: SETTING("store"), manageHref: "/admin/stores" },
  { slug: "history", href: "/history", labelKey: "nav.history", group: "info", togglable: false },
  { slug: "analytics", href: "/analytics", labelKey: "nav.analytics", group: "info", togglable: false },
  { slug: "about", href: "/about", labelKey: "nav.about", group: "info", togglable: false },
  { slug: "faq", href: "/faq", labelKey: "nav.faq", group: "info", togglable: false },
  { slug: "contact", href: "/contact", labelKey: "nav.contact", group: "info", togglable: false, manageHref: "/admin/settings" },
];

export function pageEnabled(settings: Record<string, string> | undefined, slug: string): boolean {
  return (settings?.[`page_${slug}_enabled`] ?? "1") !== "0";
}