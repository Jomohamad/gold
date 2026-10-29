/**
 * Granular admin permissions.
 *
 * The Owner always holds every permission and every admin page/API is server-side
 * protected. Moderators are granted a subset of these keys per account; the list
 * here is the single source of truth used by (1) the route guards, (2) the page
 * access endpoint and (3) the owner's moderator-management screen.
 */

export const ADMIN_PERMISSION_KEYS = [
  "dashboard",
  "announcements",
  "news",
  "sections",
  "blocks",
  "pages",
  "faq",
  "calculators",
  "stores",
  "prices",
  "community",
  "suggestions",
  "translations",
  "settings",
  "analytics",
  "securityLog",
  "users",
  "moderators",
] as const;

export type AdminPermission = (typeof ADMIN_PERMISSION_KEYS)[number];

/** Every key, used to hand an account full access and to drive the checkbox UI. */
export const ALL_ADMIN_PERMISSIONS: readonly AdminPermission[] = ADMIN_PERMISSION_KEYS;

const ALL_ADMIN_PERMISSION_SET = new Set<string>(ADMIN_PERMISSION_KEYS);

/** Union-typed subset sorted into display order (declaration order of KEYS). */
export function parseModeratorPermissions(raw: unknown): AdminPermission[] {
  if (raw && typeof raw === "string") {
    try {
      return parseModeratorPermissions(JSON.parse(raw));
    } catch {
      return [];
    }
  }
  if (Array.isArray(raw)) {
    return raw
      .filter((p): p is AdminPermission => typeof p === "string" && ALL_ADMIN_PERMISSION_SET.has(p))
      .map((p) => p as AdminPermission);
  }
  if (raw && typeof raw === "object") {
    return Object.entries(raw)
      .filter(([key, value]) => value === true && ALL_ADMIN_PERMISSION_SET.has(key))
      .map(([key]) => key as AdminPermission);
  }
  return [];
}

/** True when the granted set includes `permission`. */
export function hasPermission(granted: readonly AdminPermission[], permission: AdminPermission): boolean {
  return granted.includes(permission);
}

/** Display labels for the moderator-management screen. */
export const PERMISSION_LABELS: Record<AdminPermission, { ar: string; en: string }> = {
  dashboard: { ar: "لوحة التحكم", en: "Dashboard" },
  announcements: { ar: "الإعلانات", en: "Announcements" },
  news: { ar: "الأخبار", en: "News" },
  sections: { ar: "الأقسام", en: "Sections" },
  blocks: { ar: "البلوكات", en: "Blocks" },
  pages: { ar: "الصفحات", en: "Pages" },
  faq: { ar: "الأسئلة الشائعة", en: "FAQ" },
  calculators: { ar: "الحاسبات", en: "Calculators" },
  stores: { ar: "المتاجر", en: "Stores" },
  prices: { ar: "الأسعار", en: "Prices" },
  community: { ar: "المنتدى والمجتمع", en: "Forum & community" },
  suggestions: { ar: "الاقتراحات", en: "Suggestions" },
  translations: { ar: "الترجمة", en: "Translations" },
  settings: { ar: "الإعدادات", en: "Settings" },
  analytics: { ar: "التحليلات", en: "Analytics" },
  securityLog: { ar: "سجل الوصول", en: "Access log" },
  users: { ar: "مستخدمو الموقع", en: "Site users" },
  moderators: { ar: "حسابات المشرفين", en: "Moderator accounts" },
};

/** Exact admin page → permission. Detail routes also match their parent. */
const EXACT_PAGE_PERMISSION: Record<string, AdminPermission> = {
  "/admin": "dashboard",
  "/admin/announcements": "announcements",
  "/admin/notifications": "announcements",
  "/admin/news": "news",
  "/admin/sections": "sections",
  "/admin/blocks": "blocks",
  "/admin/pages": "pages",
  "/admin/market": "pages",
  "/admin/faq": "faq",
  "/admin/calculators": "calculators",
  "/admin/stores": "stores",
  "/admin/prices": "prices",
  "/admin/manufacturers": "prices",
  "/admin/zakat": "settings",
  "/admin/community": "community",
  "/admin/suggestions": "suggestions",
  "/admin/translations": "translations",
  "/admin/settings": "settings",
  "/admin/analytics": "analytics",
  "/admin/security/access-log": "securityLog",
  "/admin/users": "users",
};

/** Prefix matches for detail routes that inherit a parent page's permission. */
const PREFIX_PAGE_PERMISSION: Array<[string, AdminPermission]> = [
  ["/admin/pages", "pages"],
  ["/admin/stores", "stores"],
];

/**
 * Permission a moderator needs to open an admin page, or `null` when the page
 * is open to every authenticated admin (e.g. change-password, login).
 */
export function permissionForAdminPath(pathname: string): AdminPermission | null {
  const path = pathname.replace(/\/+$/, "") || "/admin";
  const exact = EXACT_PAGE_PERMISSION[path];
  if (exact) return exact;
  for (const [prefix, permission] of PREFIX_PAGE_PERMISSION) {
    if (path.startsWith(`${prefix}/`)) return permission;
  }
  return null;
}

/**
 * Admin pages that are reserved for the Owner regardless of any permission
 * grant: accounts that manage moderators and the legacy password-request queue.
 */
export const OWNER_ONLY_ADMIN_PATHS: readonly string[] = Object.freeze([
  "/admin/security/accounts",
  "/admin/security/password-requests",
]);

export function isOwnerOnlyAdminPath(pathname: string): boolean {
  return OWNER_ONLY_ADMIN_PATHS.includes(pathname.replace(/\/+$/, ""));
}
