/**
 * Cookie / privacy preferences.
 *
 * This is a real preference store, not a legal-compliance claim. It records the
 * visitor's choice with a version and timestamp so a later change to the policy
 * can ask again, and it is the single source of truth that gates optional
 * scripts (analytics and advertising).
 *
 * The record itself is written to localStorage and mirrored into a first-party
 * cookie so it can survive a cleared localStorage and be read during the first
 * paint. It contains no identifiers beyond the choice and its timestamp.
 */

export const CONSENT_VERSION = 1;
export const CONSENT_STORAGE_KEY = "egold_cookie_consent_v1";
export const CONSENT_COOKIE = "egold_consent";
export const CONSENT_MAX_AGE_DAYS = 180;

/** Dispatched on `window` after any change, so every consumer re-renders. */
export const CONSENT_CHANGE_EVENT = "egold:consent-change";
/** Dispatched by the footer "Cookie Settings" button. */
export const OPEN_CONSENT_SETTINGS_EVENT = "egold:open-cookie-settings";

export type ConsentCategory = "necessary" | "functional" | "analytics" | "marketing";

export interface ConsentState {
  version: number;
  /** ISO timestamp of when the visitor made the choice. */
  timestamp: string;
  necessary: true;
  functional: boolean;
  analytics: boolean;
  marketing: boolean;
}

export interface ConsentChoice {
  functional: boolean;
  analytics: boolean;
  marketing: boolean;
}

export const DENY_OPTIONAL: ConsentChoice = {
  functional: false,
  analytics: false,
  marketing: false,
};

export const ACCEPT_ALL: ConsentChoice = {
  functional: true,
  analytics: true,
  marketing: true,
};

export const CONSENT_CATEGORIES: Array<{
  key: ConsentCategory;
  locked: boolean;
  ar: string;
  en: string;
  descriptionAr: string;
  descriptionEn: string;
}> = [
  {
    key: "necessary",
    locked: true,
    ar: "ضرورية",
    en: "Necessary",
    descriptionAr:
      "مطلوبة لتشغيل الموقع: تسجيل الدخول، الأمان، اللغة، وحفظ اختياراتك. لا يمكن تعطيلها.",
    descriptionEn:
      "Required for the site to work: sign-in, security, language and remembering this choice. These cannot be disabled.",
  },
  {
    key: "functional",
    locked: false,
    ar: "وظيفية",
    en: "Functional",
    descriptionAr:
      "تتذكر تفضيلات إضافية مثل المفضلة والمثبتة على هذا الجهاز. تعطيلها لا يمنع تصفح الموقع.",
    descriptionEn:
      "Remembers extra preferences such as favourites and pins on this device. Disabling them does not block browsing.",
  },
  {
    key: "analytics",
    locked: false,
    ar: "تحليلية",
    en: "Analytics",
    descriptionAr:
      "إحصاءات مجهولة الهوية عن الصفحات الأكثر زيارة لتحسين الموقع. تُحمّل فقط بعد موافقتك.",
    descriptionEn:
      "Anonymous page statistics used to improve the site. Loaded only after you agree.",
  },
  {
    key: "marketing",
    locked: false,
    ar: "تسويقية",
    en: "Marketing",
    descriptionAr:
      "تسمح بتحميل إعلانات Google AdSense. لا يتم تحميل أي إعلان قبل موافقتك.",
    descriptionEn:
      "Allows Google AdSense advertising to load. No ad script is loaded before you agree.",
  },
];

function normalizeState(value: unknown): ConsentState | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const version = Number(raw.version);
  if (version !== CONSENT_VERSION) return null;
  const timestamp = typeof raw.timestamp === "string" ? raw.timestamp : "";
  if (!timestamp || Number.isNaN(new Date(timestamp).getTime())) return null;
  return {
    version,
    timestamp,
    necessary: true,
    functional: raw.functional === true,
    analytics: raw.analytics === true,
    marketing: raw.marketing === true,
  };
}

/**
 * Cached snapshot for `useSyncExternalStore`.
 *
 * `readConsent()` returns a fresh object each call, which would make React
 * re-render forever. The cache is invalidated whenever the stored choice may
 * have changed (this tab or another one).
 */
let snapshotCache: ConsentState | null | undefined;

export function getConsentSnapshot(): ConsentState | null {
  if (typeof window === "undefined") return null;
  if (snapshotCache === undefined) snapshotCache = readConsent();
  return snapshotCache;
}

export function invalidateConsentSnapshot(): void {
  snapshotCache = undefined;
}

export function subscribeConsent(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};

  const onLocalChange = () => {
    invalidateConsentSnapshot();
    listener();
  };
  const onStorage = (event: StorageEvent) => {
    if (event.key === null || event.key === CONSENT_STORAGE_KEY) onLocalChange();
  };

  window.addEventListener(CONSENT_CHANGE_EVENT, onLocalChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CONSENT_CHANGE_EVENT, onLocalChange);
    window.removeEventListener("storage", onStorage);
  };
}

/**
 * Reads the stored choice without throwing in private mode or when blocked.
 */
export function readConsent(): ConsentState | null {
  if (typeof window === "undefined") return null;

  try {
    const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (raw) {
      const parsed = normalizeState(JSON.parse(raw));
      if (parsed) return parsed;
    }
  } catch {
    // localStorage can be unavailable; fall through to the cookie mirror.
  }

  try {
    const match = document.cookie
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${CONSENT_COOKIE}=`));
    if (!match) return null;
    const encoded = match.slice(CONSENT_COOKIE.length + 1);
    return normalizeState(JSON.parse(decodeURIComponent(encoded)));
  } catch {
    return null;
  }
}

/**
 * Persists a choice. `necessary` is always true. Returns the stored state so a
 * caller can update its context without a second read.
 */
export function writeConsent(choice: ConsentChoice): ConsentState {
  const state: ConsentState = {
    version: CONSENT_VERSION,
    timestamp: new Date().toISOString(),
    necessary: true,
    functional: choice.functional === true,
    analytics: choice.analytics === true,
    marketing: choice.marketing === true,
  };

  // Keep the external-store snapshot in sync before any listener runs.
  snapshotCache = state;

  if (typeof window === "undefined") return state;

  try {
    window.localStorage.setItem(CONSENT_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // The cookie mirror below still keeps the choice for this browser.
  }

  try {
    const maxAge = CONSENT_MAX_AGE_DAYS * 24 * 60 * 60;
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie =
      `${CONSENT_COOKIE}=${encodeURIComponent(JSON.stringify(state))}` +
      `; Path=/; Max-Age=${maxAge}; SameSite=Lax${secure}`;
  } catch {
    // Cookies can be blocked; the in-memory state still applies for this tab.
  }

  try {
    window.dispatchEvent(new CustomEvent(CONSENT_CHANGE_EVENT, { detail: state }));
  } catch {
    // Older browsers without CustomEvent constructor: consumers still have the
    // returned value and the next navigation re-reads storage.
  }

  return state;
}

export function hasConsent(
  state: ConsentState | null,
  category: Exclude<ConsentCategory, "necessary">
): boolean {
  return Boolean(state?.[category]);
}
