import { NextRequest, NextResponse } from "next/server";
import { generateDailyMarketReport } from "@/lib/daily-report";
import { isValidDateKey } from "@/lib/daily-report-core";
import { safeEqual } from "@/lib/safe-compare";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store, max-age=0, s-maxage=0, must-revalidate" };

function authorize(request: NextRequest): { ok: true } | { ok: false; status: number; error: string } {
  const secret = process.env.CRON_SECRET;
  const isProduction = process.env.NODE_ENV === "production";

  if (!secret) {
    if (isProduction) {
      return {
        ok: false,
        status: 503,
        error: "CRON_SECRET is not configured on this deployment.",
      };
    }
    return { ok: true };
  }

  const bearer = request.headers.get("authorization") ?? "";
  const headerSecret = bearer.toLowerCase().startsWith("bearer ")
    ? bearer.slice(7).trim()
    : request.headers.get("x-cron-secret") ?? "";

  if (!safeEqual(headerSecret, secret)) {
    return { ok: false, status: 401, error: "Unauthorized." };
  }
  return { ok: true };
}

async function run(request: NextRequest) {
  const auth = authorize(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status, headers: NO_STORE });
  }

  const dateParam = request.nextUrl.searchParams.get("date");
  if (dateParam && !isValidDateKey(dateParam)) {
    return NextResponse.json(
      { error: "Invalid date. Use YYYY-MM-DD." },
      { status: 400, headers: NO_STORE }
    );
  }

  try {
    const result = await generateDailyMarketReport({
      date: dateParam ?? undefined,
      force: request.nextUrl.searchParams.get("force") === "1",
    });

    return NextResponse.json(
      {
        ok: true,
        date: result.report.report_date,
        status: result.report.status,
        reportId: result.reportId,
        newsId: result.newsId,
        articleCreated: result.articleCreated,
        alreadyExisted: result.alreadyExisted,
        metrics: result.report.metrics.length,
        missingMetrics: result.report.missing_metrics.map((metric) => metric.key),
        currencyStatus: result.report.currency_status ?? "unavailable",
        currencyMetrics: result.report.currency_metrics?.length ?? 0,
        chartSeries: result.report.chart_series?.length ?? 0,
        sampleCount: result.report.sample_count,
        message: result.message,
      },
      { headers: NO_STORE }
    );
  } catch (error) {
    console.error("[cron/daily-report] failed:", error);
    return NextResponse.json(
      { error: "Failed to generate the daily market report." },
      { status: 500, headers: NO_STORE }
    );
  }
}

export async function GET(request: NextRequest) {
  return run(request);
}

export async function POST(request: NextRequest) {
  return run(request);
}
