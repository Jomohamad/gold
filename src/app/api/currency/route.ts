import { NextRequest, NextResponse } from "next/server";
import { getSetting, setSetting } from "@/lib/db";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Server-side exchange-rate proxy.
 *
 * The currency pages used to call the public CDN straight from the browser,
 * which meant every visitor hit the provider independently (no caching, no rate
 * limit protection) and required the provider hosts to be allow-listed in the
 * CSP. Fetching here instead:
 *
 *  - keeps the third party out of the browser entirely (no secrets, no CSP
 *    widening, works even if the visitor blocks the CDN),
 *  - collapses all visitors onto one upstream request per cache window,
 *  - validates and bounds the provider response before it is stored.
 *
 * Data is only ever the real provider payload. If the provider is unavailable
 * and nothing valid is cached, this returns an explicit error rather than
 * fabricated numbers.
 */

const PROVIDERS = [
  "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json",
  "https://latest.currency-api.pages.dev/v1/currencies/usd.json",
] as const;

/** How long a fetched snapshot is served before re-contacting the provider. */
const CACHE_TTL_MS = 30 * 60 * 1000;

const CACHE_KEY = "currency_rates_cached_json";
const CACHE_AT_KEY = "currency_rates_cached_at";
const HISTORY_CACHE_KEY = "currency_history_cached_json";
const HISTORY_CACHE_AT_KEY = "currency_history_cached_at";

/** Historical daily snapshots are immutable, so they can be cached far longer. */
const HISTORY_TTL_MS = 12 * 60 * 60 * 1000;
const HISTORY_DAYS_MAX = 30;
/** Only a few upstream snapshot requests at a time, to be a good citizen. */
const HISTORY_CONCURRENCY = 4;

const FETCH_TIMEOUT_MS = 8_000;
const MAX_RATES = 400;
const MAX_PROVIDER_BYTES = 2_000_000;

interface StoredSnapshot {
  rates: Record<string, number>;
  date: string;
  fetchedAt: number;
}

interface HistoryPoint {
  date: string;
  rates: Record<string, number>;
}

function isHistoryPoint(value: unknown): value is HistoryPoint {
  if (!value || typeof value !== "object") return false;
  const point = value as { date?: unknown; rates?: unknown };
  return typeof point.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(point.date) && isUsableRates(point.rates);
}

/** Fetch one provider with a timeout, handling 429 and malformed payloads. */
async function fetchProvider(url: string): Promise<{ rates: Record<string, number>; date: string } | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      signal: controller.signal,
      cache: "no-store",
      headers: { Accept: "application/json" },
    });

    if (res.status === 429) {
      console.warn("[currency] provider rate limited:", url);
      return null;
    }
    if (!res.ok) {
      console.warn(`[currency] provider responded ${res.status}:`, url);
      return null;
    }

    const text = await res.text();
    if (text.length > MAX_PROVIDER_BYTES) {
      console.warn("[currency] provider response too large:", url);
      return null;
    }

    const json = JSON.parse(text) as { date?: unknown; usd?: unknown };
    const rawRates = json?.usd;
    if (!rawRates || typeof rawRates !== "object" || Array.isArray(rawRates)) {
      console.warn("[currency] provider payload missing 'usd' map:", url);
      return null;
    }

    // Keep only finite numeric rates, uppercased, bounded in count.
    const rates: Record<string, number> = {};
    let count = 0;
    for (const [code, value] of Object.entries(rawRates as Record<string, unknown>)) {
      if (count >= MAX_RATES) break;
      if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) continue;
      rates[code.toLowerCase()] = value;
      count += 1;
    }

    if (Object.keys(rates).length === 0) {
      console.warn("[currency] provider returned no usable rates:", url);
      return null;
    }

    return {
      rates,
      date: typeof json.date === "string" ? json.date : "",
    };
  } catch (error) {
    const message = (error as Error).message;
    console.warn("[currency] provider fetch failed:", url, message);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/** Rejects rates maps that are empty or contain no usable positive numbers. */
function isUsableRates(value: unknown): value is Record<string, number> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const entries = Object.entries(value as Record<string, unknown>);
  if (entries.length === 0) return false;
  let usable = 0;
  for (const [, rate] of entries) {
    if (typeof rate === "number" && Number.isFinite(rate) && rate > 0) usable += 1;
  }
  return usable > 0;
}

async function readCached(): Promise<StoredSnapshot | null> {
  try {
    const [json, at] = await Promise.all([
      getSetting(CACHE_KEY),
      getSetting(CACHE_AT_KEY),
    ]);
    if (!json || !at) return null;
    const fetchedAt = Number(at);
    if (!Number.isFinite(fetchedAt)) return null;
    const parsed = JSON.parse(json) as { rates?: unknown; date?: unknown };
    if (!isUsableRates(parsed?.rates)) return null;
    return {
      rates: parsed.rates,
      date: typeof parsed.date === "string" ? parsed.date : "",
      fetchedAt,
    };
  } catch {
    return null;
  }
}

async function writeCached(snapshot: StoredSnapshot): Promise<void> {
  try {
    await Promise.all([
      setSetting(CACHE_KEY, JSON.stringify({ rates: snapshot.rates, date: snapshot.date })),
      setSetting(CACHE_AT_KEY, String(snapshot.fetchedAt)),
    ]);
  } catch (error) {
    console.error("[currency] failed to persist cache:", error);
  }
}

/** Fetches one dated snapshot from the provider and returns the usd rate map. */
async function fetchDailyRates(date: string): Promise<Record<string, number> | null> {
  for (const url of PROVIDERS) {
    const daily = url.replace("/latest/", `/${date}/`);
    const result = await fetchProvider(daily);
    if (result) return result.rates;
  }
  return null;
}

function lastNDates(n: number): string[] {
  const out: string[] = [];
  const now = new Date();
  for (let i = 1; i <= n; i += 1) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

export async function GET(request: NextRequest) {
  // Public, but it can contact an upstream provider. Cap requests per client so
  // a script cannot turn the proxy into an outbound-fetch amplifier; ordinary
  // visitors hit this once per page and are far below the limit.
  const ip = getClientIp(request) || "unknown";
  if (!checkRateLimit(`currency:${ip}`, 60, 60_000)) {
    return NextResponse.json(
      { error: "Too many requests. Please try again shortly." },
      { status: 429, headers: { "Cache-Control": "no-store" } }
    );
  }

  // `?history=N` returns N days of daily snapshots. Served and cached from the
  // server so a visitor no longer triggers N separate provider requests.
  const historyParam = request.nextUrl.searchParams.get("history");

  if (historyParam !== null) {
    // The history path is the expensive one (up to 30 dated provider calls), so
    // it gets a tighter independent budget.
    if (!checkRateLimit(`currency-history:${ip}`, 12, 60_000)) {
      return NextResponse.json(
        { error: "Too many history requests. Please try again shortly." },
        { status: 429, headers: { "Cache-Control": "no-store" } }
      );
    }

    const days = Math.min(
      Math.max(Number.parseInt(historyParam, 10) || HISTORY_DAYS_MAX, 1),
      HISTORY_DAYS_MAX
    );

    const now = Date.now();
    const dates = lastNDates(days);
    const wanted = new Set(dates);

    // The cache always holds a 30-day window, so a smaller request is a slice
    // of it. Reusing the cached points means a `?history=5` call can never
    // overwrite (and then under-serve) a later `?history=30` call.
    let cached: { points: HistoryPoint[]; fetchedAt: number } | null = null;
    try {
      const [json, at] = await Promise.all([
        getSetting(HISTORY_CACHE_KEY),
        getSetting(HISTORY_CACHE_AT_KEY),
      ]);
      if (json && at) {
        const fetchedAt = Number(at);
        const parsed = JSON.parse(json) as unknown;
        if (Number.isFinite(fetchedAt) && Array.isArray(parsed)) {
          const points = parsed.filter(isHistoryPoint);
          if (points.length > 0) cached = { points, fetchedAt };
        }
      }
    } catch {
      cached = null;
    }

    const covered = new Set((cached?.points ?? []).map((p) => p.date));
    const missing = dates.filter((date) => !covered.has(date));

    // Dated snapshots are immutable, so a fresh cache only needs refilling for
    // dates it has never stored. Serving a short window here would silently
    // under-deliver a larger `?history=N` request.
    if (cached && missing.length === 0 && now - cached.fetchedAt < HISTORY_TTL_MS) {
      return NextResponse.json(
        {
          points: cached.points.filter((p) => wanted.has(p.date)),
          days,
          source: "cache",
        },
        { headers: { "Cache-Control": "public, max-age=1800, s-maxage=1800" } }
      );
    }
    const fetched: HistoryPoint[] = [];
    let cursor = 0;

    const worker = async () => {
      while (cursor < missing.length) {
        const index = cursor;
        cursor += 1;
        const date = missing[index];
        const rates = await fetchDailyRates(date);
        if (rates) fetched.push({ date, rates });
      }
    };

    await Promise.all(
      Array.from({ length: Math.min(HISTORY_CONCURRENCY, missing.length) }, () => worker())
    );

    const merged = new Map<string, HistoryPoint>();
    for (const point of cached?.points ?? []) {
      if (wanted.has(point.date)) merged.set(point.date, point);
    }
    for (const point of fetched) merged.set(point.date, point);

    const points = Array.from(merged.values());
    if (points.length === 0) {
      return NextResponse.json(
        { error: "Historical rates are temporarily unavailable.", code: "provider_unavailable" },
        { status: 503, headers: { "Cache-Control": "no-store" } }
      );
    }

    points.sort((a, b) => a.date.localeCompare(b.date));

    try {
      await Promise.all([
        setSetting(HISTORY_CACHE_KEY, JSON.stringify(points)),
        setSetting(HISTORY_CACHE_AT_KEY, String(now)),
      ]);
    } catch (error) {
      console.error("[currency] failed to persist history cache:", error);
    }

    return NextResponse.json(
      { points, days, source: "live" },
      { headers: { "Cache-Control": "public, max-age=1800, s-maxage=1800" } }
    );
  }

  const now = Date.now();
  const cachedSnapshot = await readCached();
  const isFresh = cachedSnapshot !== null && now - cachedSnapshot.fetchedAt < CACHE_TTL_MS;

  if (isFresh && cachedSnapshot) {
    return NextResponse.json(
      {
        rates: cachedSnapshot.rates,
        date: cachedSnapshot.date,
        fetchedAt: new Date(cachedSnapshot.fetchedAt).toISOString(),
        source: "cache",
      },
      {
        headers: {
          "Cache-Control": "public, max-age=300, s-maxage=300, stale-while-revalidate=600",
        },
      }
    );
  }

  for (const url of PROVIDERS) {
    const result = await fetchProvider(url);
    if (!result) continue;

    const snapshot: StoredSnapshot = { ...result, fetchedAt: now };
    await writeCached(snapshot);

    return NextResponse.json(
      {
        rates: result.rates,
        date: result.date,
        fetchedAt: new Date(now).toISOString(),
        source: "live",
      },
      {
        headers: {
          "Cache-Control": "public, max-age=300, s-maxage=300, stale-while-revalidate=600",
        },
      }
    );
  }

  // Every provider failed. Serving a stale snapshot is honest (it is clearly
  // labelled with its original fetch time) whereas inventing rates is not.
  if (cachedSnapshot) {
    return NextResponse.json(
      {
        rates: cachedSnapshot.rates,
        date: cachedSnapshot.date,
        fetchedAt: new Date(cachedSnapshot.fetchedAt).toISOString(),
        source: "stale",
      },
      {
        headers: { "Cache-Control": "no-store" },
      }
    );
  }

  return NextResponse.json(
    {
      error: "Exchange rates are temporarily unavailable. Please try again shortly.",
      code: "provider_unavailable",
    },
    { status: 503, headers: { "Cache-Control": "no-store" } }
  );
}