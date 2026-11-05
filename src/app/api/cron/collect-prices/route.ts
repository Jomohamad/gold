import { NextRequest, NextResponse } from "next/server";
import { safeEqual } from "@/lib/safe-compare";
import { collectPrices } from "@/lib/pricing/collector";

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

/**
 * Scheduled provider collection.
 *
 * The route is protected by the deployment's cron secret. It never runs one
 * upstream request per visitor: the collector enforces its provider cadence,
 * ETag validators, daily/per-minute limits and a database lease, so overlapping
 * or duplicate cron invocations are harmless.
 */
export async function GET(request: NextRequest) {
  const auth = authorize(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status, headers: NO_STORE });
  }

  try {
    const result = await collectPrices({ triggeredBy: "vercel_cron" });
    return NextResponse.json({ success: result.status !== "failed", result }, { headers: NO_STORE });
  } catch (error) {
    console.error("[cron/collect-prices] error:", (error as Error).message);
    return NextResponse.json(
      { success: false, error: "Price collection failed." },
      { status: 500, headers: NO_STORE }
    );
  }
}
