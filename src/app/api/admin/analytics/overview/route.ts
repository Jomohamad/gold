import { NextRequest, NextResponse } from "next/server";
import { authCheck, ensureDbInit } from "@/lib/admin-auth";
import { getDb } from "@/lib/db";

export const dynamic = "force-dynamic";

const PERIODS = [
  { key: "1h", startExpr: "datetime('now', '-1 hour')" },
  { key: "24h", startExpr: "datetime('now', '-1 day')" },
  { key: "7d", startExpr: "datetime('now', '-7 days')" },
  { key: "30d", startExpr: "datetime('now', '-30 days')" },
] as const;

/**
 * `analytics_events` records when a row was written in `created_at`, but
 * `analytics_sessions` has no such column: it records `started_at` /
 * `last_seen_at` / `ended_at`. Filtering sessions on `created_at` raised
 * "no such column: created_at" and turned the whole overview into a 500, which
 * the UI reported as "Failed to load analytics."
 */
const baseWhere = (startExpr: string, column = "created_at") =>
  `WHERE ${column} >= ${startExpr} AND ${column} <= datetime('now')`;

type AnyRecord = Record<string, unknown>;

const toNumber = (rows: unknown[], key = "c"): number => Number((rows[0] as AnyRecord | undefined)?.[key] ?? 0);

const toGrouped = (rows: unknown[]): { g: string; c: number }[] =>
  rows.map((row) => {
    const r = row as AnyRecord;
    return { g: String(r.g ?? "unknown"), c: Number(r.c ?? 0) };
  });

export async function GET(request: NextRequest) {
  const authError = await authCheck(request, ["owner", "admin"]);
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();

    const overviewByPeriod: Record<string, { events: number; sessions: number; visitors: number; pageViews: number }> = {};
    for (const period of PERIODS) {
      const eventsRes = await db.execute(
        `SELECT COUNT(*) AS c FROM analytics_events ${baseWhere(period.startExpr)}`
      );
      const sessionsRes = await db.execute(
        `SELECT COUNT(*) AS c FROM analytics_sessions ${baseWhere(period.startExpr, "started_at")}`
      );
      const visitorsRes = await db.execute(
        `SELECT COUNT(DISTINCT anon_id) AS c FROM analytics_events ${baseWhere(period.startExpr)}`
      );
      const pageViewsRes = await db.execute(
        `SELECT COUNT(*) AS c FROM analytics_events ${baseWhere(period.startExpr)} AND name = 'page_view'`
      );
      overviewByPeriod[period.key] = {
        events: toNumber(eventsRes.rows),
        sessions: toNumber(sessionsRes.rows),
        visitors: toNumber(visitorsRes.rows),
        pageViews: toNumber(pageViewsRes.rows),
      };
    }

    const topPathsRes = await db.execute(
      `SELECT path, COUNT(*) AS c FROM analytics_events
       WHERE name = 'page_view' AND created_at >= datetime('now', '-7 days')
       GROUP BY path ORDER BY c DESC LIMIT 10`
    );
    const topToolsRes = await db.execute(
      `SELECT COALESCE(json_extract(meta_json, '$.tool'), 'other') AS g, COUNT(*) AS c FROM analytics_events
       WHERE name = 'tool_open' AND created_at >= datetime('now', '-7 days')
       GROUP BY g ORDER BY c DESC LIMIT 6`
    );
    const topSourcesRes = await db.execute(
      `SELECT COALESCE(json_extract(meta_json, '$.referrer'), 'direct') AS g, COUNT(*) AS c FROM analytics_events
       WHERE name IN ('page_view', 'tool_open', 'gold_price_view') AND created_at >= datetime('now', '-7 days')
       GROUP BY g ORDER BY c DESC LIMIT 8`
    );
    const devicesRes = await db.execute(
      `SELECT COALESCE(json_extract(meta_json, '$.device'), 'unknown') AS g, COUNT(*) AS c FROM analytics_events
       WHERE created_at >= datetime('now', '-7 days')
       GROUP BY g ORDER BY c DESC`
    );
    const browsersRes = await db.execute(
      `SELECT COALESCE(json_extract(meta_json, '$.browser'), 'unknown') AS g, COUNT(*) AS c FROM analytics_events
       WHERE created_at >= datetime('now', '-7 days')
       GROUP BY g ORDER BY c DESC`
    );
    const activeNowRes = await db.execute(
      `SELECT COUNT(*) AS c FROM analytics_sessions
       WHERE is_active = 1 AND last_seen_at >= datetime('now', '-5 minutes')`
    );

    const overviewByPeriodEmpty =
      Object.values(overviewByPeriod).every(
        (p) => p.events === 0 && p.sessions === 0 && p.visitors === 0 && p.pageViews === 0
      ) && toNumber(activeNowRes.rows) === 0;

    return NextResponse.json({
      overviewByPeriod,
      topPaths: topPathsRes.rows,
      topTools: toGrouped(topToolsRes.rows),
      topSources: toGrouped(topSourcesRes.rows),
      devices: toGrouped(devicesRes.rows),
      browsers: toGrouped(browsersRes.rows),
      activeNow: toNumber(activeNowRes.rows),
      // Lets the UI show an empty state instead of implying a failure when the
      // tables are simply empty.
      hasData: !overviewByPeriodEmpty,
    });
  } catch (error) {
    console.error("admin analytics overview error:", error);
    return NextResponse.json(
      { error: "Internal server error", code: "analytics_query_failed" },
      { status: 500 }
    );
  }
}