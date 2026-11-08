import { NextRequest, NextResponse } from "next/server";
import { collectionIsDue, collectPrices } from "@/lib/pricing/collector";
import { getPricingFreshnessSnapshot } from "@/lib/pricing/read";
import { enforcePublicRateLimit, NO_STORE_HEADERS } from "@/lib/pricing/route-helpers";

export const dynamic = "force-dynamic";

/**
 * Visitor-triggered freshness check.
 *
 * This route never forces an upstream request. It only runs a collection when
 * the provider cadence says one is due AND no other collection holds the
 * database lease. Otherwise it steps aside and returns the real stored
 * freshness plus the next permitted collection time. The response is never
 * cached, so the caller sees the actual collection result rather than a
 * frontend animation.
 */
export async function POST(request: NextRequest) {
  const limited = enforcePublicRateLimit(request, "refresh");
  if (limited) return limited;

  try {
    const before = await getPricingFreshnessSnapshot();
    let collectionStatus: string;
    let collectionMessage: string | null = null;

    if (before.collectionRunning) {
      // Another request/instance is already collecting. Never queue a second
      // upstream request; report the lease instead.
      collectionStatus = "running";
      collectionMessage = "another_collection_is_running";
    } else if (!(await collectionIsDue().catch(() => false))) {
      collectionStatus = "not_due";
      collectionMessage = "collection_interval_not_elapsed";
    } else {
      const summary = await collectPrices({ triggeredBy: "api_prices_refresh" });
      collectionStatus = summary.status;
      collectionMessage = summary.message ?? null;
    }

    const after = await getPricingFreshnessSnapshot();
    const collected = collectionStatus === "success" || collectionStatus === "partial";

    return NextResponse.json(
      {
        ok: true,
        collected,
        collectionStatus,
        collectionMessage,
        freshness: after,
        lastUpdate: after.lastPriceUpdatedAt,
        stale: after.stale,
        pricingFreshness: after.state,
      },
      { headers: NO_STORE_HEADERS }
    );
  } catch (error) {
    console.error("[API /prices/refresh] error:", (error as Error).message);
    return NextResponse.json(
      {
        ok: false,
        error: "Freshness check failed.",
        code: "refresh_failed",
      },
      { status: 503, headers: NO_STORE_HEADERS }
    );
  }
}
