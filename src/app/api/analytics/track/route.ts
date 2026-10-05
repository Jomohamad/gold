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
    if (host === "t.me" || host.endsWith("t.me")) return "telegram";
    if (host === "whatsapp.com" || host === "wa.me" || host.endsWith("whatsapp.com")) return "whatsapp";
    if (host === "instagram.com" || host.endsWith("instagram.com")) return "instagram";
    if (host.includes("gold")) return "internal";
    return "other";
  } catch {
    return "other";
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

  const meta = sanitizeMeta({
    ...(typeof payload.meta === "object" && !Array.isArray(payload.meta)
      ? (payload.meta as Record<string, unknown>)
      : {}),
    device: classifyDevice(ua),
    browser: classifyBrowser(ua),
    os: classifyOs(ua),
    referrer: classifyReferer(referer),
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
           anon_id = excluded.anon_id,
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
           anon_id = excluded.anon_id,
           last_seen_at = datetime('now'),
           is_active = 1`,
        [sessionKey, anonId]
      );
    }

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
