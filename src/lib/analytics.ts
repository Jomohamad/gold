"use client";

const SESSION_KEY = "gold_anon_session";
const SESSION_TTL_MS = 30 * 60 * 1000; // 30 min idle → new session

export interface AnalyticsEventInput {
  name: string;
  path?: string;
  meta?: Record<string, string | number | boolean>;
}

function getAnonId(): string {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as { id: string; at: number };
      if (parsed && typeof parsed.id === "string" && parsed.id.length >= 8) return parsed.id;
    }
  } catch {
    /* keep going */
  }
  const id = `anon_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 12)}`;
  try {
    window.localStorage.setItem(SESSION_KEY, JSON.stringify({ id, at: Date.now() }));
  } catch {
    /* quiet */
  }
  return id;
}

export function trackEvent(input: AnalyticsEventInput): void {
  if (typeof window === "undefined") return;
  const name = input.name;
  if (!name || name.length > 64) return;
  // Only allow a fixed allowlist of known safe event names.
  const ALLOWED: Record<string, boolean> = {
    page_view: true,
    tool_open: true,
    calculator_open: true,
    search_performed: true,
    gold_price_view: true,
    store_open: true,
    news_open: true,
    ad_click: true,
    session_start: true,
  };
  if (!ALLOWED[name]) return;

  const path = typeof input.path === "string" ? input.path.slice(0, 500) : "";
  const meta = input.meta ?? {};
  const allowedKeys = ["tool", "karat", "query", "source", "ad", "query_length"];
  const cleanMeta: Array<[string, string | number | boolean]> = [];
  for (const key of Object.keys(meta)) {
    if (allowedKeys.indexOf(key) === -1) continue;
    const v = meta[key];
    if (typeof v === "string" && v.length > 200) continue;
    cleanMeta.push([key, v]);
  }

  const anonId = getAnonId();

  try {
    fetch("/api/analytics/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      keepalive: true,
      body: JSON.stringify({ anonId, name, path, meta: cleanMeta }),
    }).catch(() => undefined);
  } catch {
    /* never throw from tracking */
  }
}
