import { NextRequest, NextResponse } from "next/server";
import { requirePermission, ensureDbInit } from "@/lib/admin-auth";
import { getDb, getSetting } from "@/lib/db";

export const dynamic = "force-dynamic";

/**
 * Availability switch for the admin analytics section.
 *
 * This is a private feature switch only: the endpoint still requires an owner or
 * manager session, and turning it off makes the visitor analytics unavailable
 * rather than public. The public `/analytics` page is a separate price-analysis
 * page controlled by `page_analytics_enabled` and never exposes visitor data.
 */
const ADMIN_ANALYTICS_KEY = "admin_analytics_enabled";

/**
 * Crawlers are rejected at the track endpoint now; this filter keeps legacy bot
 * rows (written before that change) out of every figure as well, so history and
 * new data are counted the same way.
 */
const BOT_FILTER = `AND COALESCE(json_extract(meta_json, '$.device'), '') <> 'bot'`;

type RangeSpec = {
  /** Inclusive UTC lower bound, `YYYY-MM-DD HH:MM:SS` (matches `created_at`). */
  from: string;
  /** Inclusive UTC upper bound. */
  to: string;
  /** Series bucket size: hourly for short windows, daily otherwise. */
  bucket: "hour" | "day";
}

type AnyRecord = Record<string, unknown>;

const toNumber = (rows: unknown[], key = "c"): number => Number((rows[0] as AnyRecord | undefined)?.[key] ?? 0);

const toGrouped = (rows: unknown[]): { g: string; c: number }[] =>
  rows.map((row) => {
    const r = row as AnyRecord;
    return { g: String(r.g ?? "unknown"), c: Number(r.c ?? 0) };
  });

const pad2 = (n: number) => String(n).padStart(2, "0");

/** `YYYY-MM-DD HH:MM:SS` in UTC — the exact format `datetime('now')` stores. */
function utcStamp(d: Date): string {
  return (
    `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())} ` +
    `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}:${pad2(d.getUTCSeconds())}`
  );
}

/** UTC midnight of the same day. */
function utcDayStart(d: Date): string {
  return `${utcStamp(d).slice(0, 10)} 00:00:00`;
}

/** Accepts `YYYY-MM-DD` and normalises it to a UTC day boundary. */
function parseDay(value: string | null, endOfDay: boolean): string | null {
  const m = /^(\d{4}-\d{2}-\d{2})$/.exec((value ?? "").trim());
  if (!m) return null;
  return `${m[1]} ${endOfDay ? "23:59:59" : "00:00:00"}`;
}

/**
 * Resolves the requested window.
 *
 * Every boundary is UTC, because that is what `datetime('now')` writes into
 * `created_at`. The previous `today` period used `localtime`, which mixed a
 * local day boundary with UTC-stored rows and shifted "today" by the server's
 * offset. `today` is now UTC's current day, matching every stored timestamp.
 */
function resolveRange(searchParams: URLSearchParams): RangeSpec {
  const now = new Date();
  const to = utcStamp(now);
  const key = (searchParams.get("range") ?? "7d").toLowerCase();

  let from: string;
  let end = to;

  if (key === "custom") {
    from = parseDay(searchParams.get("from"), false) ?? utcDayStart(new Date(now.getTime() - 7 * 86_400_000));
    end = parseDay(searchParams.get("to"), true) ?? to;
    if (from > end) {
      const swap = from;
      from = end;
      end = swap;
    }
    if (end > to) end = to;
    // Hard cap so a typo cannot ask for a multi-decade scan.
    const earliest = utcDayStart(new Date(now.getTime() - 366 * 86_400_000));
    if (from < earliest) from = earliest;
  } else if (key === "today") {
    from = utcDayStart(now);
  } else if (key === "24h") {
    from = utcStamp(new Date(now.getTime() - 86_400_000));
  } else if (key === "30d") {
    from = utcStamp(new Date(now.getTime() - 30 * 86_400_000));
  } else {
    from = utcStamp(new Date(now.getTime() - 7 * 86_400_000));
  }

  const spanHours =
    (Date.parse(`${end.replace(" ", "T")}Z`) - Date.parse(`${from.replace(" ", "T")}Z`)) / 3_600_000;
  return { from, to: end, bucket: spanHours <= 48 ? "hour" : "day" };
}

interface SeriesRow {
  t: string;
  events: number;
  pageViews: number;
  sessions: number;
  visitors: number;
}

/**
 * Fills every bucket between `from` and `to`, so a chart never shows a gap for
 * a quiet hour/day — a zero and a missing point mean different things.
 */
function fillSeries(rows: SeriesRow[], spec: RangeSpec): SeriesRow[] {
  const byTime = new Map(rows.map((row) => [row.t, row]));
  const out: SeriesRow[] = [];
  const hourMs = 3_600_000;
  const dayMs = 86_400_000;
  const step = spec.bucket === "hour" ? hourMs : dayMs;
  const fmt = (ms: number) => {
    const iso = new Date(ms).toISOString();
    // Must match SQLite's strftime output exactly: `2026-12-20 14:00:00`.
    return spec.bucket === "hour" ? `${iso.slice(0, 13).replace("T", " ")}:00:00` : iso.slice(0, 10);
  };

  const startKey =
    spec.bucket === "hour" ? `${spec.from.slice(0, 13)}:00:00` : spec.from.slice(0, 10);
  const startIso = startKey.length === 10 ? `${startKey}T00:00:00Z` : `${startKey.replace(" ", "T")}Z`;
  let cursor = Date.parse(startIso);
  const end = Date.parse(`${spec.to.replace(" ", "T")}Z`);
  if (Number.isNaN(cursor) || Number.isNaN(end)) return out;

  // 366 days of hourly buckets is the widest window the API can return.
  while (cursor <= end && out.length < 9_000) {
    const key = fmt(cursor);
    const row = byTime.get(key);
    out.push({
      t: key,
      events: row?.events ?? 0,
      pageViews: row?.pageViews ?? 0,
      sessions: row?.sessions ?? 0,
      visitors: row?.visitors ?? 0,
    });
    cursor += step;
  }
  return out;
}

/** The four fixed comparison windows shown in the period summary table. */
function fixedPeriods(now: Date): Array<{ key: string; from: string }> {
  return [
    { key: "today", from: utcDayStart(now) },
    { key: "24h", from: utcStamp(new Date(now.getTime() - 86_400_000)) },
    { key: "7d", from: utcStamp(new Date(now.getTime() - 7 * 86_400_000)) },
    { key: "30d", from: utcStamp(new Date(now.getTime() - 30 * 86_400_000)) },
  ];
}

export async function GET(request: NextRequest) {
  const authError = await requirePermission(request, "analytics:read");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();

    if ((await getSetting(ADMIN_ANALYTICS_KEY)) === "0") {
      return NextResponse.json({ error: "Analytics is disabled", code: "analytics_disabled" }, { status: 404 });
    }

    const { searchParams } = new URL(request.url);
    const spec = resolveRange(searchParams);
    const now = new Date();
    const toStamp = spec.to;
    const rangeArgs = [spec.from, toStamp];

    const eventsWindow = () =>
      `SELECT
         COUNT(*) AS events,
         SUM(CASE WHEN name = 'page_view' THEN 1 ELSE 0 END) AS pageViews,
         COUNT(DISTINCT session_key) AS sessions,
         COUNT(DISTINCT anon_id) AS visitors
       FROM analytics_events
       WHERE created_at >= ? AND created_at <= ? ${BOT_FILTER}`;

    const periods = fixedPeriods(now);

    const [
      totalsRes,
      seriesRes,
      period0Res,
      period1Res,
      period2Res,
      period3Res,
      topPathsRes,
      topToolsRes,
      toolUsageRes,
      searchesRes,
      topSearchesRes,
      topArticlesRes,
      topSourcesRes,
      devicesRes,
      browsersRes,
      osRes,
      activeNowRes,
      activeSessionsRes,
      activeVisitorsRes,
    ] = await Promise.all([
      // Selected range: headline totals + the chart series.
      db.execute(eventsWindow(), rangeArgs),
      db.execute(
        `SELECT strftime(?, created_at) AS t,
           COUNT(*) AS events,
           SUM(CASE WHEN name = 'page_view' THEN 1 ELSE 0 END) AS pageViews,
           COUNT(DISTINCT session_key) AS sessions,
           COUNT(DISTINCT anon_id) AS visitors
         FROM analytics_events
         WHERE created_at >= ? AND created_at <= ? ${BOT_FILTER}
         GROUP BY t ORDER BY t`,
        [spec.bucket === "hour" ? "%Y-%m-%d %H:00:00" : "%Y-%m-%d", ...rangeArgs]
      ),
      // Fixed comparison periods (one scan each instead of four COUNTs).
      db.execute(eventsWindow(), [periods[0].from, toStamp]),
      db.execute(eventsWindow(), [periods[1].from, toStamp]),
      db.execute(eventsWindow(), [periods[2].from, toStamp]),
      db.execute(eventsWindow(), [periods[3].from, toStamp]),
      db.execute(
        `SELECT path, COUNT(*) AS c FROM analytics_events
         WHERE name = 'page_view' AND created_at >= ? AND created_at <= ? ${BOT_FILTER}
         GROUP BY path ORDER BY c DESC LIMIT 10`,
        rangeArgs
      ),
      db.execute(
        `SELECT COALESCE(json_extract(meta_json, '$.tool'), 'other') AS g, COUNT(*) AS c
         FROM analytics_events
         WHERE name = 'tool_open' AND created_at >= ? AND created_at <= ? ${BOT_FILTER}
         GROUP BY g ORDER BY c DESC LIMIT 6`,
        rangeArgs
      ),
      db.execute(
        `SELECT COALESCE(json_extract(meta_json, '$.tool'), 'other') AS g, COUNT(*) AS c
         FROM analytics_events
         WHERE name IN ('calculator_open', 'tool_open')
           AND created_at >= ? AND created_at <= ? ${BOT_FILTER}
         GROUP BY g ORDER BY c DESC LIMIT 10`,
        rangeArgs
      ),
      db.execute(
        `SELECT
           COUNT(*) AS c,
           SUM(CASE WHEN json_extract(meta_json, '$.has_results') IN (0, 'false') THEN 1 ELSE 0 END) AS empty
         FROM analytics_events
         WHERE name = 'search_performed' AND created_at >= ? AND created_at <= ? ${BOT_FILTER}`,
        rangeArgs
      ),
      db.execute(
        `SELECT json_extract(meta_json, '$.query') AS g, COUNT(*) AS c FROM analytics_events
         WHERE name = 'search_performed'
           AND created_at >= ? AND created_at <= ? ${BOT_FILTER}
           AND json_extract(meta_json, '$.query') IS NOT NULL
           AND TRIM(json_extract(meta_json, '$.query')) <> ''
         GROUP BY g ORDER BY c DESC LIMIT 10`,
        rangeArgs
      ),
      db.execute(
        `SELECT json_extract(meta_json, '$.id') AS g, COUNT(*) AS c FROM analytics_events
         WHERE name = 'news_open' AND created_at >= ? AND created_at <= ? ${BOT_FILTER}
         GROUP BY g ORDER BY c DESC LIMIT 10`,
        rangeArgs
      ),
      // One source per session (the referrer of its first event in the range),
      // so a session is counted once with its real entry source instead of once
      // per event with whatever the Referer header happened to be that time.
      db.execute(
        `SELECT COALESCE(json_extract(e.meta_json, '$.referrer'), 'direct') AS g, COUNT(*) AS c
         FROM analytics_events e
         WHERE e.id IN (
           SELECT MIN(id) FROM analytics_events
           WHERE created_at >= ? AND created_at <= ? ${BOT_FILTER}
           GROUP BY session_key
         )
         GROUP BY g ORDER BY c DESC LIMIT 8`,
        rangeArgs
      ),
      db.execute(
        `SELECT COALESCE(json_extract(meta_json, '$.device'), 'unknown') AS g, COUNT(*) AS c
         FROM analytics_events WHERE created_at >= ? AND created_at <= ? ${BOT_FILTER}
         GROUP BY g ORDER BY c DESC`,
        rangeArgs
      ),
      db.execute(
        `SELECT COALESCE(json_extract(meta_json, '$.browser'), 'unknown') AS g, COUNT(*) AS c
         FROM analytics_events WHERE created_at >= ? AND created_at <= ? ${BOT_FILTER}
         GROUP BY g ORDER BY c DESC`,
        rangeArgs
      ),
      db.execute(
        `SELECT COALESCE(json_extract(meta_json, '$.os'), 'unknown') AS g, COUNT(*) AS c
         FROM analytics_events WHERE created_at >= ? AND created_at <= ? ${BOT_FILTER}
         GROUP BY g ORDER BY c DESC`,
        rangeArgs
      ),
      // Rolling activity windows (independent of the selected range).
      db.execute(
        `SELECT COUNT(*) AS c FROM analytics_sessions
         WHERE is_active = 1 AND last_seen_at >= datetime('now', '-5 minutes')`
      ),
      db.execute(
        `SELECT COUNT(*) AS c FROM analytics_sessions
         WHERE last_seen_at >= datetime('now', '-30 minutes')`
      ),
      db.execute(
        `SELECT COUNT(DISTINCT anon_id) AS c FROM analytics_sessions
         WHERE last_seen_at >= datetime('now', '-30 minutes')`
      ),
    ]);

    const readWindow = (result: { rows: unknown[] }) => {
      const row = (result.rows[0] ?? {}) as AnyRecord;
      return {
        events: Number(row.events ?? 0),
        pageViews: Number(row.pageViews ?? 0),
        sessions: Number(row.sessions ?? 0),
        visitors: Number(row.visitors ?? 0),
      };
    };

    const periodResults = [period0Res, period1Res, period2Res, period3Res];
    const overviewByPeriod: Record<string, { events: number; sessions: number; visitors: number; pageViews: number }> = {};
    periods.forEach((period, index) => {
      overviewByPeriod[period.key] = readWindow(periodResults[index]);
    });

    const totals = readWindow(totalsRes);
    const series = fillSeries(seriesRes.rows as unknown as SeriesRow[], spec);
    const searchRow = (searchesRes.rows[0] ?? {}) as AnyRecord;
    const activeNow = toNumber(activeNowRes.rows);

    const hasData =
      activeNow > 0 ||
      totals.events > 0 ||
      Object.values(overviewByPeriod).some((p) => p.events > 0 || p.sessions > 0 || p.visitors > 0);

    return NextResponse.json({
      range: spec,
      series,
      totals,
      overviewByPeriod,
      topPaths: topPathsRes.rows,
      topTools: toGrouped(topToolsRes.rows),
      toolUsage: toGrouped(toolUsageRes.rows),
      topSearches: toGrouped(topSearchesRes.rows),
      topArticles: toGrouped(topArticlesRes.rows),
      topSources: toGrouped(topSourcesRes.rows),
      devices: toGrouped(devicesRes.rows),
      browsers: toGrouped(browsersRes.rows),
      os: toGrouped(osRes.rows),
      activeNow,
      activeSessions: toNumber(activeSessionsRes.rows),
      activeVisitors: toNumber(activeVisitorsRes.rows),
      searches: {
        total: Number(searchRow.c ?? 0),
        withoutResults: Number(searchRow.empty ?? 0),
      },
      // Lets the UI show an empty state instead of implying a failure when the
      // tables are simply empty.
      hasData,
    });
  } catch (error) {
    console.error("admin analytics overview error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
