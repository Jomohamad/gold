import { NextRequest, NextResponse } from "next/server";
import { getDb, ensureInitialized, getSetting } from "@/lib/db";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

const MAX_PATH = 200;
const MAX_SESSION = 128;
const MAX_ANON = 32;
const MAX_META_SIZE = 2048;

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
  // Kept in sync with the client allowlist in src/lib/analytics.ts.
  "share_price_image",
]);

const ALLOWED_META_KEYS = new Set([
  "tool",
  "karat",
  "query",
  "source",
  "ad",
  "query_length",
  "has_results",
  "id",
  "category",
  "device",
  "browser",
  "os",
  "referrer",
  "action",
  "target",
]);

function sanitizeString(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  const clean = value.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, max);
  return clean.trim();
}

function sanitizeMeta(input: unknown): Record<string, string | number | boolean> {
  if (!input || typeof input !== "object" || Array.isArray(input)) return {};
  const out: Record<string, string | number | boolean> = {};
  const record = input as Record<string, unknown>;
  for (const key of ALLOWED_META_KEYS) {
    const value = record[key];
    if (typeof value === "string" && value.length > 0 && value.length <= 200) {
      const cleanVal = value.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 200);
      if (cleanVal) out[key] = cleanVal;
    } else if (typeof value === "number" && Number.isFinite(value)) {
      out[key] = value;
    } else if (typeof value === "boolean") {
      out[key] = value;
    }
  }
  if (JSON.stringify(out).length > MAX_META_SIZE) return {};
  return out;
}

function classifyDevice(ua: string): string {
  if (/(ipad|tablet|playbook|silk)/i.test(ua)) return "tablet";
  if (/(iphone|ipod|android.*mobile|mobile|blackberry|opera mini)/i.test(ua)) return "mobile";
  if (/bot|crawler|spider|preview/i.test(ua)) return "bot";
  return "desktop";
}

function classifyBrowser(ua: string): string {
  if (/edg\//i.test(ua)) return "edge";
  if (/opera|opr\//i.test(ua)) return "opera";
  if (/samsungbrowser/i.test(ua)) return "samsung";
  if (/chrome|crios/i.test(ua)) return "chrome";
  if (/safari/i.test(ua)) return "safari";
  if (/firefox|fxios/i.test(ua)) return "firefox";
  if (/msie|trident/i.test(ua)) return "ie";
  return "other";
}

function classifyOs(ua: string): string {
  if (/windows|win32|win64/i.test(ua)) return "windows";
  if (/iphone|ipad|ipod|ios/i.test(ua)) return "ios";
  if (/android/i.test(ua)) return "android";
  if (/mac os x|macintosh/i.test(ua)) return "macos";
  if (/cros/i.test(ua)) return "chromeos";
  if (/linux/i.test(ua)) return "linux";
  return "unknown";
}

function classifyReferer(referer: string): string {
  if (!referer) return "direct";
  try {
    const url = new URL(referer);
    const host = url.hostname.toLowerCase();
    if (host === "www.google.com" || host === "google.com" || host === "www.google.eg") return "google";
    if (host === "www.bing.com" || host === "bing.com") return "bing";
    if (host.endsWith("facebook.com") || host === "facebook.com") return "facebook";
    if (host === "t.me" || host.endsWith(".t.me") || host.endsWith("t.me")) return "telegram";
    if (host === "whatsapp.com" || host === "wa.me" || host.endsWith("whatsapp.com")) return "whatsapp";
    if (host === "instagram.com" || host.endsWith(".instagram.com")) return "instagram";
    // Only this site's own hosts are "internal". The previous `host.includes("gold")`
    // rule also swallowed unrelated third parties (goldprice.org, kitco.com…).
    if (host === "egoldlive.com" || host.endsWith(".egoldlive.com")) return "internal";
    if (host === "localhost" || host === "127.0.0.1" || host.endsWith(".local")) return "internal";
    return "other";
  } catch {
    return "other";
  }
}

/** True for crawler/preview user agents: their hits never become rows. */
function isBotUa(ua: string): boolean {
  if (!ua) return false;
  return (
    /bot|crawler|spider|slurp|crawling|bingpreview|preview|headless|lighthouse|pagespeed|monitoring|uptime|scanner|curl\/|wget|python-requests|go-http-client|okhttp|axios|node-fetch/i.test(
      ua
    ) || classifyDevice(ua) === "bot"
  );
}

/**
 * Server-side double-fire guard: an identical (session, event, path) repeated
 * within a short window is dropped. React StrictMode, a remounting layout or a
 * retried beacon can otherwise record the same page view twice.
 *
 * Per-process like the rate limiter; a restart simply resets the window, which
 * only ever means one extra duplicate at worst.
 */
const recentInserts = new Map<string, number>();
const DEDUP_WINDOW_MS = 2000;

function isDuplicate(sessionKey: string, name: string, path: string): boolean {
  const key = `${sessionKey}|${name}|${path}`;
  const now = Date.now();
  const last = recentInserts.get(key);
  if (last !== undefined && now - last < DEDUP_WINDOW_MS) return true;
  if (recentInserts.size > 500) {
    for (const [k, at] of recentInserts) {
      if (now - at >= DEDUP_WINDOW_MS) recentInserts.delete(k);
    }
    if (recentInserts.size > 500) recentInserts.clear();
  }
  recentInserts.set(key, now);
  return false;
}

/** Marks sessions idle for >5 minutes as ended, at most once a minute. */
let lastSweepAt = 0;
async function sweepIdleSessions(db: ReturnType<typeof getDb>): Promise<void> {
  const now = Date.now();
  if (now - lastSweepAt < 60_000) return;
  lastSweepAt = now;
  try {
    await db.execute(
      `UPDATE analytics_sessions SET is_active = 0, ended_at = COALESCE(ended_at, datetime('now'))
        WHERE is_active = 1 AND last_seen_at < datetime('now', '-5 minutes')`
    );
  } catch (error) {
    console.error("analytics session sweep failed:", error);
  }
}

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  if (!checkRateLimit(`analytics-track:${ip}`, 40, 60 * 1000)) {
    return NextResponse.json({ error: "Too many requests." }, { status: 429 });
  }

  // When the owner disables the analytics section from /admin/pages, collection
  // stops entirely: no visitor session or event row is written, so switching it
  // off really does stop tracking rather than only hiding the report. The public
  // /analytics page (price history) is a separate setting and is unaffected.
  const analyticsEnabled = await getSetting("admin_analytics_enabled");
  if (analyticsEnabled !== null && analyticsEnabled !== "1") {
    return new NextResponse(null, { status: 204 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return NextResponse.json({ error: "Invalid body." }, { status: 400 });
  }
  const payload = body as {
    name?: unknown;
    path?: unknown;
    sessionKey?: unknown;
    anonId?: unknown;
    meta?: unknown;
  };

  const name = sanitizeString(payload.name, 40);
  if (!ALLOWED_EVENTS.has(name)) {
    return NextResponse.json({ error: "Unknown event." }, { status: 400 });
  }
  const path = sanitizeString(payload.path, MAX_PATH);
  const sessionKey = sanitizeString(payload.sessionKey, MAX_SESSION);
  const anonId = sanitizeString(payload.anonId, MAX_ANON);
  if (!sessionKey) {
    return NextResponse.json({ error: "Missing sessionKey." }, { status: 400 });
  }

  const ua = request.headers.get("user-agent") || "";
  const referer = request.headers.get("referer") || "";

  // Crawlers and the team's own admin navigation are excluded before anything
  // is written: no session row and no event row, so bots can never inflate
  // visitors, page views or the device breakdown. Answered with 204 (like the
  // analytics-disabled switch) so a retry storm has nothing to latch onto.
  if (isBotUa(ua)) return new NextResponse(null, { status: 204 });
  if (path.startsWith("/admin")) return new NextResponse(null, { status: 204 });

  // Identical repeats inside the dedup window are acknowledged but not stored.
  if (isDuplicate(sessionKey, name, path)) {
    return NextResponse.json({ ok: true, deduped: true });
  }

  const payloadMeta =
    typeof payload.meta === "object" && !Array.isArray(payload.meta)
      ? (payload.meta as Record<string, unknown>)
      : {};
  const meta = sanitizeMeta({
    ...payloadMeta,
    device: classifyDevice(ua),
    browser: classifyBrowser(ua),
    os: classifyOs(ua),
    // `document.referrer` (sent by the client) carries the real external
    // source; the Referer header of this fetch points at our own page as soon
    // as the visitor navigates internally.
    referrer: classifyReferer(String(payloadMeta.referrer ?? "") || referer),
  });
  const metaJson = JSON.stringify(meta);

  try {
    await ensureInitialized();
    const db = getDb();

    if (name === "page_view") {
      await db.execute(
        `INSERT INTO analytics_sessions (session_key, anon_id, started_at, last_seen_at, page_views, is_active)
         VALUES (?, ?, datetime('now'), datetime('now'), 1, 1)
         ON CONFLICT(session_key) DO UPDATE SET
           anon_id = CASE WHEN excluded.anon_id = '' THEN analytics_sessions.anon_id ELSE excluded.anon_id END,
           last_seen_at = datetime('now'),
           is_active = 1,
           page_views = analytics_sessions.page_views + 1`,
        [sessionKey, anonId]
      );
    } else {
      await db.execute(
        `INSERT INTO analytics_sessions (session_key, anon_id, started_at, last_seen_at, page_views, is_active)
         VALUES (?, ?, datetime('now'), datetime('now'), 0, 1)
         ON CONFLICT(session_key) DO UPDATE SET
           anon_id = CASE WHEN excluded.anon_id = '' THEN analytics_sessions.anon_id ELSE excluded.anon_id END,
           last_seen_at = datetime('now'),
           is_active = 1`,
        [sessionKey, anonId]
      );
    }

    // Close out sessions that stopped reporting, so `is_active` reflects real
    // activity instead of staying 1 forever and `ended_at` is never dead data.
    await sweepIdleSessions(db);

    await db.execute(
      `INSERT INTO analytics_events (session_key, anon_id, name, path, meta_json)
       VALUES (?, ?, ?, ?, ?)`,
      [sessionKey, anonId, name, path, metaJson]
    );

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("analytics track error:", error);
    return NextResponse.json({ error: "Failed to record event." }, { status: 500 });
  }
}
