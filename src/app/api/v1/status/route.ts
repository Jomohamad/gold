import { NextRequest, NextResponse } from "next/server";
import { collectionIsDue } from "@/lib/pricing/collector";
import { getRecentRuns, getStatusSnapshot } from "@/lib/pricing/read";
import {
  PUBLIC_PRICE_CACHE_HEADERS,
  enforcePublicRateLimit,
  schedulePriceCollection,
} from "@/lib/pricing/route-helpers";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const limited = enforcePublicRateLimit(request, "status");
  if (limited) return limited;

  try {
    const [status, runs, due] = await Promise.all([
      getStatusSnapshot(),
      getRecentRuns(10),
      collectionIsDue().catch(() => false),
    ]);
    schedulePriceCollection("api_v1_status");
    return NextResponse.json(
      {
        schemaVersion: status.schemaVersion,
        generatedAt: status.generatedAt,
        lastSuccessfulCollectionAt: status.lastSuccessfulCollectionAt,
        collection: status.collection,
        collectionDue: due,
        providers: status.providers,
        freshness: status.freshness,
        assets: status.assets,
        reference: status.reference,
        recentRuns: runs,
      },
      {
        headers: {
          ...PUBLIC_PRICE_CACHE_HEADERS,
          "Cache-Control": "public, max-age=5, s-maxage=10, stale-while-revalidate=30",
        },
      }
    );
  } catch (error) {
    console.error("[API /v1/status] error:", (error as Error).message);
    return NextResponse.json(
      { error: "Status is temporarily unavailable." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}
