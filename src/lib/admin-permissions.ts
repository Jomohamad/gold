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
  "market",
  "faq",
  "calculators",
  "stores",
  "prices",
  "community",
  "suggestions",
  "contact",
  "translations",
  "settings",
  "analytics",
  "securityLog",
  "users",
  "moderators",
  "automation",
] as const;

export type AdminPermission = (typeof ADMIN_PERMISSION_KEYS)[number];

/**
 * Fine-grained action permissions.
 *
 * These are intentionally a separate vocabulary from the long-standing resource
 * keys above. A legacy grant such as `prices` keeps working and implies every
 * action on that resource; an owner may additionally grant only a read or only
 * a write action. Nothing here is a role name and no route trusts a client's
 * copy of these values.
 */
export const ADMIN_ACTION_KEYS = [
  "prices:read",
  "prices:write",
  "users:read",
  "users:write",
  "settings:read",
  "settings:write",
  "news:write",
  "announcements:write",
  "pages:write",
  "sections:write",
  "blocks:write",
  "market:write",
  "faq:write",
  "calculators:write",
  "stores:write",
  "translations:write",
  "community:moderate",
  "suggestions:write",
  "contact:write",
  "analytics:read",
  "securityLog:read",
  "automation:review",
  "automation:write",
] as const;

export type AdminAction = (typeof ADMIN_ACTION_KEYS)[number];

/**
 * Derived read keys (`news:read`, `faq:read`, ...). They are never stored as a
 * grant: an account either holds the legacy resource key or the matching write
 * action, both of which satisfy the read check. Keeping them in the type lets
 * every GET handler ask for an explicit read without widening the stored
 * permission vocabulary.
 */
export type AdminRead = `${AdminPermission}:read`;
export type PermissionKey = AdminPermission | AdminAction | AdminRead;

/** Every key, used to hand an account full access and to drive the checkbox UI. */
export const ALL_ADMIN_PERMISSIONS: readonly AdminPermission[] = ADMIN_PERMISSION_KEYS;

/** Every stored permission, legacy resource keys first. */
export const ALL_PERMISSION_KEYS: readonly PermissionKey[] = [
  ...ADMIN_PERMISSION_KEYS,
  ...ADMIN_ACTION_KEYS,
];

const ALL_PERMISSION_SET = new Set<string>(ALL_PERMISSION_KEYS);

/** Union-typed subset sorted into display order (declaration order of KEYS). */
export function parseModeratorPermissions(raw: unknown): PermissionKey[] {
  if (raw && typeof raw === "string") {
    try {
      return parseModeratorPermissions(JSON.parse(raw));
    } catch {
      return [];
    }
  }
  if (Array.isArray(raw)) {
    return raw
      .filter((p): p is PermissionKey => typeof p === "string" && ALL_PERMISSION_SET.has(p))
      .map((p) => p as PermissionKey);
  }
  if (raw && typeof raw === "object") {
    return Object.entries(raw)
      .filter(([key, value]) => value === true && ALL_PERMISSION_SET.has(key))
      .map(([key]) => key as PermissionKey);
  }
  return [];
}

/** True when the granted set includes `permission` exactly. */
export function hasPermission(granted: readonly PermissionKey[], permission: AdminPermission): boolean {
  return granted.includes(permission);
}

/**
 * True when a grant satisfies a required permission.
 *
 * - A legacy resource grant (e.g. `prices`) satisfies every action on it.
 * - An explicit action grant satisfies only that action, except that a write
 *   grant also satisfies the matching read (a writer must be able to read).
 * - Unknown / absent grants never satisfy anything (deny by default).
 */
export function permissionSatisfied(
  granted: ReadonlySet<string> | readonly string[],
  required: PermissionKey
): boolean {
  const has = (key: string) =>
    "has" in granted ? (granted as ReadonlySet<string>).has(key) : (granted as readonly string[]).includes(key);

  if (has(required)) return true;

  const separator = required.indexOf(":");
  if (separator === -1) {
    // A resource requirement (e.g. the `/admin/news` page) is satisfied by any
    // explicit action grant on that resource, not only by the legacy grant.
    const prefix = `${required}:`;
    if ("has" in granted) {
      for (const key of granted as ReadonlySet<string>) {
        if (key.startsWith(prefix)) return true;
      }
      return false;
    }
    return (granted as readonly string[]).some((key) => key.startsWith(prefix));
  }

  const resource = required.slice(0, separator);
  const action = required.slice(separator + 1);

  // Legacy resource grants expand to every action on that resource.
  if (has(resource)) return true;

  // Write implies read for the same resource.
  if (action === "read" && has(`${resource}:write`)) return true;

  return false;
}

/** True when an account has any grant for a resource (used for settings reads). */
export function hasResourceAccess(
  granted: ReadonlySet<string> | readonly string[],
  resource: AdminPermission
): boolean {
  return permissionSatisfied(granted, `${resource}:read` as PermissionKey);
}

/** Display labels for the moderator-management screen. */
export const PERMISSION_LABELS: Record<AdminPermission, { ar: string; en: string }> = {
  dashboard: { ar: "لوحة التحكم", en: "Dashboard" },
  announcements: { ar: "الإعلانات", en: "Announcements" },
  news: { ar: "الأخبار", en: "News" },
  sections: { ar: "الأقسام", en: "Sections" },
  blocks: { ar: "البلوكات", en: "Blocks" },
  pages: { ar: "الصفحات", en: "Pages" },
  market: { ar: "أسواق المقارنة", en: "Markets & comparisons" },
  faq: { ar: "الأسئلة الشائعة", en: "FAQ" },
  calculators: { ar: "الحاسبات", en: "Calculators" },
  stores: { ar: "المتاجر", en: "Stores" },
  prices: { ar: "الأسعار", en: "Prices" },
  community: { ar: "المنتدى والمجتمع", en: "Forum & community" },
  suggestions: { ar: "الاقتراحات", en: "Suggestions" },
  contact: { ar: "رسائل التواصل", en: "Contact messages" },
  translations: { ar: "الترجمة", en: "Translations" },
  settings: { ar: "الإعدادات", en: "Settings" },
  analytics: { ar: "التحليلات", en: "Analytics" },
  securityLog: { ar: "سجل الوصول", en: "Access log" },
  users: { ar: "مستخدمو الموقع", en: "Site users" },
  moderators: { ar: "حسابات المشرفين", en: "Moderator accounts" },
  automation: { ar: "مركز الأتمتة بالذكاء الاصطناعي", en: "AI Automation Center" },
};

/** Labels for the optional fine-grained action grants. */
export const ACTION_PERMISSION_LABELS: Record<AdminAction, { ar: string; en: string }> = {
  "prices:read": { ar: "الأسعار: قراءة", en: "Prices: read" },
  "prices:write": { ar: "الأسعار: تعديل", en: "Prices: write" },
  "users:read": { ar: "المستخدمون: قراءة", en: "Users: read" },
  "users:write": { ar: "المستخدمون: إدارة", en: "Users: manage" },
  "settings:read": { ar: "الإعدادات: قراءة", en: "Settings: read" },
  "settings:write": { ar: "الإعدادات: تعديل", en: "Settings: write" },
  "news:write": { ar: "الأخبار: تعديل", en: "News: write" },
  "announcements:write": { ar: "الإعلانات: تعديل", en: "Announcements: write" },
  "pages:write": { ar: "الصفحات: تعديل", en: "Pages: write" },
  "sections:write": { ar: "الأقسام: تعديل", en: "Sections: write" },
  "blocks:write": { ar: "البلوكات: تعديل", en: "Blocks: write" },
  "market:write": { ar: "الأسواق: تعديل", en: "Markets: write" },
  "faq:write": { ar: "الأسئلة: تعديل", en: "FAQ: write" },
  "calculators:write": { ar: "الحاسبات: تعديل", en: "Calculators: write" },
  "stores:write": { ar: "المتاجر: تعديل", en: "Stores: write" },
  "translations:write": { ar: "الترجمة: تعديل", en: "Translations: write" },
  "community:moderate": { ar: "المجتمع: إشراف", en: "Community: moderate" },
  "suggestions:write": { ar: "الاقتراحات: تعديل", en: "Suggestions: write" },
  "contact:write": { ar: "رسائل التواصل: تعديل", en: "Contact: write" },
  "analytics:read": { ar: "التحليلات: قراءة", en: "Analytics: read" },
  "securityLog:read": { ar: "سجل الوصول: قراءة", en: "Access log: read" },
  "automation:review": { ar: "الأتمتة: مراجعة الطابور", en: "Automation: review queue" },
  "automation:write": { ar: "الأتمتة: الإعدادات", en: "Automation: settings" },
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
  "/admin/market": "market",
  "/admin/faq": "faq",
  "/admin/calculators": "calculators",
  "/admin/stores": "stores",
  "/admin/prices": "prices",
  "/admin/manufacturers": "prices",
  "/admin/zakat": "settings",
  "/admin/community": "community",
  "/admin/suggestions": "suggestions",
  "/admin/contact": "contact",
  "/admin/translations": "translations",
  "/admin/settings": "settings",
  "/admin/analytics": "analytics",
  "/admin/security/access-log": "securityLog",
  "/admin/users": "users",
  "/admin/automation": "automation",
  "/admin/automation/queue": "automation",
  "/admin/automation/faq": "faq",
  "/admin/automation/settings": "automation",
  "/admin/automation/audit": "automation",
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
  "/admin/footer",
]);

export function isOwnerOnlyAdminPath(pathname: string): boolean {
  return OWNER_ONLY_ADMIN_PATHS.includes(pathname.replace(/\/+$/, ""));
}

/**
 * Permission a moderator needs to write a settings key.
 *
 * Market-page visibility is intentionally NOT part of `pages`: a moderator who
 * can manage the Comparisons market hub must not thereby be able to edit every
 * public page's content (and vice versa).
 */
const MARKET_PAGE_SETTING_KEYS = new Set([
  "page_charts_enabled",
  "page_compare_enabled",
  "page_history_enabled",
  "page_currency_enabled",
  "page_analytics_enabled",
]);

export function permissionForSettingKey(key: string): AdminPermission {
  if (key === "admin_analytics_enabled") return "analytics";
  if (key.startsWith("automation_")) return "automation";
  if (key === "page_calculators_enabled" || (key.startsWith("calculator_") && key.endsWith("_enabled"))) {
    return "calculators";
  }
  if (MARKET_PAGE_SETTING_KEYS.has(key)) return "market";
  if (/^page_[a-z0-9_]+_enabled$/.test(key)) return "pages";
  return "settings";
}

export interface AdminPathAccess {
  allowed: boolean;
  /** Explicit permission the path needs, or null for an authenticated-admin page. */
  permission: AdminPermission | null;
  /** True when the page is reserved for the Owner regardless of grants. */
  ownerOnly: boolean;
}

/**
 * Single source of truth for "may this verified admin open this page?".
 *
 * Used by /api/admin/access (client UI verdict) and by the server-side proxy
 * that rejects direct URL / RSC navigation before the admin page is rendered.
 * The role and permission set must always come from the server's authenticate()
 * path, never from localStorage or any request-supplied role value.
 */
export function resolveAdminPathAccess(
  role: "owner" | "admin" | "moderator",
  permissions: ReadonlySet<PermissionKey> | readonly PermissionKey[] | ReadonlySet<string> | readonly string[],
  pathname: string
): AdminPathAccess {
  const permission = permissionForAdminPath(pathname);
  const ownerOnly = isOwnerOnlyAdminPath(pathname);

  // Only the environment-defined Owner bypasses individual grants. An `admin`
  // tier account has exactly the permissions explicitly granted to it.
  if (role === "owner") {
    return { allowed: true, permission, ownerOnly };
  }
  if (ownerOnly) {
    return { allowed: false, permission: null, ownerOnly: true };
  }
  if (permission === null) {
    return { allowed: true, permission: null, ownerOnly: false };
  }

  const granted =
    "has" in permissions
      ? permissionSatisfied(permissions as ReadonlySet<string>, permission)
      : permissionSatisfied(permissions as readonly string[], permission);

  return { allowed: granted, permission, ownerOnly: false };
}
