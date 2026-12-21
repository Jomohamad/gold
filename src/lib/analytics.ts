"use client";

/**
 * Client-side analytics.
 *
 * The server contract (/api/analytics/track) requires BOTH `sessionKey` and
 * `anonId`; the previous implementation only sent `anonId`, so every event was
 * rejected with "Missing sessionKey" and no data was ever recorded.
 *
 * Two identifiers are kept deliberately:
 *  - `anonId`    a long-lived pseudonymous device id, so unique-visitor counts
 *                survive individual sessions.
 *  - `sessionKey` a per-visit id that rotates after 30 minutes of inactivity.
 *
 * Nothing here throws: tracking must never break the page.
 */

const STORAGE_KEY = "gold_anon_session";
const SESSION_TTL_MS = 30 * 60 * 1000;

const ALLOWED_EVENTS = new Set([
  "page_view",
  "tool_open",
  "calculator_open",
  "search_performed",
  "gold_price_view",
  "store_open",
  "news_open",
  "ad_click",
  "session_start",
  // Kept in sync with the server allowlist; this event used to be sent but was
  // silently dropped because it was missing from both lists.
  "share_price_image",
]);

const ALLOWED_META_KEYS = [
  "tool",
  "karat",
  "query",
  "source",
  "ad",
  "query_length",
  "has_results",
  "id",
  "category",
  "action",
  "target",
  // The document referrer of the first load, sent so the server can classify
  // the real external source (the Referer header of a fetch always points at
  // our own page after the first navigation).
  "referrer",
];

export interface AnalyticsEventInput {
  name: string;
  path?: string;
  meta?: Record<string, string | number | boolean>;
}

interface StoredSession {
  anonId: string;
  sessionKey: string;
  lastSeenAt: number;
}

function randomId(prefix: string): string {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 16)
      : Math.random().toString(36).slice(2, 12) + Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now().toString(36)}_${random}`;
}

function readStoredSession(): StoredSession | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (
      typeof parsed?.anonId === "string" &&
      typeof parsed.sessionKey === "string" &&
      typeof parsed.lastSeenAt === "number"
    ) {
      return {
        anonId: parsed.anonId,
        sessionKey: parsed.sessionKey,
        lastSeenAt: parsed.lastSeenAt,
      };
    }
  } catch {
    /* ignore malformed storage */
  }
  return null;
}

function writeStoredSession(session: StoredSession): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    /* private mode / quota: tracking still works in-memory for this page */
  }
}

/** Returns the active session, rotating it when the idle window has elapsed. */
function getSession(): { session: StoredSession; isNew: boolean } {
  const now = Date.now();
  const existing = readStoredSession();

  if (existing && now - existing.lastSeenAt < SESSION_TTL_MS) {
    const session: StoredSession = { ...existing, lastSeenAt: now };
    writeStoredSession(session);
    return { session, isNew: false };
  }

  const session: StoredSession = {
    // Reuse the existing anonId so unique visitors survive a session rotation.
    anonId: existing?.anonId ?? randomId("anon"),
    sessionKey: randomId("sess"),
    lastSeenAt: now,
  };
  writeStoredSession(session);
  return { session, isNew: true };
}

/** Only the first event of a new session reports `isNew`, so callers can fire session_start. */
let lastReportedSessionKey: string | null = null;

/** Double-fire guard for page views of the same route. */
let lastPageView: { path: string; at: number } = { path: "", at: 0 };

/**
 * Records a search, counting one occurrence per unique term per minute.
 *
 * Both search surfaces (the dedicated page and the header dropdown) re-query on
 * every debounce while the visitor types; without this guard a single search
 * would be counted once per keystroke pause.
 */
const recentSearches = new Map<string, number>();

export function trackSearch(query: string, source: "search_page" | "header_search", hasResults: boolean, path: string): void {
  const trimmed = query.trim();
  if (trimmed.length < 2) return;
  // Deduped per term (not per source): a search started in the header dropdown
  // and finished on /search page must stay ONE event, not two.
  const key = trimmed.toLowerCase();
  const now = Date.now();
  const last = recentSearches.get(key) ?? 0;
  if (now - last < 60_000) return;
  // Bounded so a long browsing session cannot grow the map without limit.
  if (recentSearches.size > 50) {
    for (const [k, at] of recentSearches) {
      if (now - at >= 60_000) recentSearches.delete(k);
    }
    if (recentSearches.size > 50) recentSearches.clear();
  }
  recentSearches.set(key, now);
  trackEvent({
    name: "search_performed",
    path,
    meta: {
      query: trimmed,
      query_length: trimmed.length,
      has_results: hasResults,
      source,
    },
  });
}

/**
 * The existing pseudonymous device id, or an empty string when storage is
 * unavailable. Reused by the forum view counter so the site keeps exactly one
 * visitor identifier instead of a second one.
 */
export function getVisitorKey(): string {
  if (typeof window === "undefined") return "";
  try {
    const stored = readStoredSession();
    if (stored) return stored.anonId;
  } catch {
    /* ignore malformed storage */
  }
  return getSession().session.anonId;
}

export function trackEvent(input: AnalyticsEventInput): void {
  if (typeof window === "undefined") return;

  const name = input.name;
  if (typeof name !== "string" || !ALLOWED_EVENTS.has(name) || name.length > 64) return;

  const path = typeof input.path === "string" ? input.path.slice(0, 200) : "";
  if (path && !path.startsWith("/")) return;

  // Server expects a meta OBJECT; the old client sent an array of pairs.
  const meta: Record<string, string | number | boolean> = {};
  for (const key of ALLOWED_META_KEYS) {
    const value = input.meta?.[key];
    if (typeof value === "string") {
      if (value.length === 0 || value.length > 200) continue;
      meta[key] = value.slice(0, 200);
    } else if (typeof value === "number" && Number.isFinite(value)) {
      meta[key] = value;
    } else if (typeof value === "boolean") {
      meta[key] = value;
    }
  }

  // The Referer header the server sees always points at our own page after the
  // first navigation, so the real external source comes from document.referrer
  // (constant for the lifetime of the document). The server classifies it.
  if (!("referrer" in meta) && typeof document !== "undefined" && document.referrer) {
    meta.referrer = document.referrer.slice(0, 200);
  }

  // Client-side double-fire guard: React StrictMode and rapid remounts can run
  // the page-view effect twice for the same route within a few milliseconds.
  if (name === "page_view") {
    const now = Date.now();
    if (lastPageView.path === path && now - lastPageView.at < 1000) return;
    lastPageView = { path, at: now };
  }

  let session: StoredSession;
  try {
    session = getSession().session;
  } catch {
    return;
  }

  if (name === "session_start") {
    if (lastReportedSessionKey === session.sessionKey) return;
    lastReportedSessionKey = session.sessionKey;
  }

  const body = JSON.stringify({
    anonId: session.anonId,
    sessionKey: session.sessionKey,
    name,
    path,
    meta,
  });

  // sendBeacon survives page unload, which is exactly when session_start fires.
  if (name === "session_start" && typeof navigator !== "undefined" && navigator.sendBeacon) {
    try {
      if (navigator.sendBeacon("/api/analytics/track", new Blob([body], { type: "application/json" }))) {
        return;
      }
    } catch {
      /* fall through to fetch */
    }
  }

  try {
    void fetch("/api/analytics/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body,
    }).catch(() => undefined);
  } catch {
    /* never throw from tracking */
  }
}

/** Records a page view for the current route. */
export function trackPageView(path?: string): void {
  trackEvent({
    name: "page_view",
    path: path ?? (typeof window !== "undefined" ? window.location.pathname : "/"),
  });
}