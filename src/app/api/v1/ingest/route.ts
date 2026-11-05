import { NextRequest, NextResponse } from "next/server";
import { authenticate } from "@/lib/admin-auth";
import { checkApiRequestOrigin } from "@/lib/csrf";
import { checkDurableRateLimit, getClientIp } from "@/lib/rate-limit";
import { safeEqual } from "@/lib/safe-compare";
import { PRICING_PROVIDERS } from "@/lib/pricing/config";
import { collectPrices } from "@/lib/pricing/collector";
import { NO_STORE_HEADERS } from "@/lib/pricing/route-helpers";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function isCronAuthorized(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const bearer = request.headers.get("authorization") ?? "";
  const candidate = bearer.toLowerCase().startsWith("bearer ")
    ? bearer.slice(7).trim()
    : request.headers.get("x-cron-secret") ?? "";
  return safeEqual(candidate, secret);
}

/**
 * Protected ingestion/collection trigger. It never accepts arbitrary prices:
 * the only action is running the registered provider collectors, so an
 * authenticated caller cannot inject a fake quote into the database.
 */
export async function POST(request: NextRequest) {
  const csrfError = checkApiRequestOrigin(request, "/api/v1/ingest");
  if (csrfError) return csrfError;

  const isCron = isCronAuthorized(request);
  let actor = "cron";

  if (!isCron) {
    const auth = await authenticate(request);
    if (auth instanceof NextResponse) return auth;
    if (!auth.permissions.has("prices")) {
      return NextResponse.json(
        { error: "You do not have permission to trigger price collection." },
        { status: 403, headers: NO_STORE_HEADERS }
      );
    }
    actor = auth.email;
  }

  const ip = getClientIp(request) || "unknown";
  if (!(await checkDurableRateLimit(`price-ingest:${actor}:${ip}`, 12, 60_000))) {
    return NextResponse.json(
      { error: "Too many collection requests." },
      { status: 429, headers: { ...NO_STORE_HEADERS, "Retry-After": "60" } }
    );
  }

  const body = (await request.json().catch(() => null)) as
    | { provider?: unknown; force?: unknown }
    | null;

  if (body !== null && (typeof body !== "object" || Array.isArray(body))) {
    return NextResponse.json(
      { error: "Invalid JSON body." },
      { status: 400, headers: NO_STORE_HEADERS }
    );
  }

  let providerId: string | undefined;
  if (body && body.provider !== undefined) {
    if (typeof body.provider !== "string") {
      return NextResponse.json(
        { error: "provider must be a string." },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }
    if (!PRICING_PROVIDERS.some((provider) => provider.id === body.provider)) {
      return NextResponse.json(
        { error: `Unknown provider: ${body.provider}` },
        { status: 400, headers: NO_STORE_HEADERS }
      );
    }
    providerId = body.provider;
  }

  // An explicit admin refresh may bypass the cadence; cron and scheduled work
  // never do, so documented provider limits stay authoritative.
  const force = !isCron && body?.force === true;

  try {
    const result = await collectPrices({
      triggeredBy: isCron ? "ingest_cron" : "ingest_admin",
      providerId,
      force,
    });
    return NextResponse.json(
      {
        success: result.status === "success" || result.status === "partial",
        result,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("[API /v1/ingest] error:", (error as Error).message);
    return NextResponse.json(
      { success: false, error: "Price collection failed." },
      { status: 500, headers: NO_STORE_HEADERS }
    );
  }
}
