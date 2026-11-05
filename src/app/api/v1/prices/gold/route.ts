import { NextRequest, NextResponse } from "next/server";
import { filterQuotes, marketToApi } from "@/lib/pricing/api";
import { resolveAssetInput } from "@/lib/pricing/assets";
import { getMarketSnapshot } from "@/lib/pricing/read";
import {
  PUBLIC_PRICE_CACHE_HEADERS,
  enforcePublicRateLimit,
  schedulePriceCollection,
} from "@/lib/pricing/route-helpers";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const limited = enforcePublicRateLimit(request, "gold");
  if (limited) return limited;

  const rawAsset = request.nextUrl.searchParams.get("asset");
  let assetKey: string | null = null;
  if (rawAsset) {
    const asset = resolveAssetInput(rawAsset);
    if (!asset || asset.kind !== "gold") {
      return NextResponse.json(
        { error: `Unknown gold asset: ${rawAsset}` },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }
    assetKey = asset.key;
  }

  try {
    const snapshot = await getMarketSnapshot();
    const quotes = filterQuotes(snapshot.quotes, { kind: "gold", assetKey });
    schedulePriceCollection("api_v1_gold");
    return NextResponse.json(marketToApi(snapshot, quotes), {
      headers: PUBLIC_PRICE_CACHE_HEADERS,
    });
  } catch (error) {
    console.error("[API /v1/prices/gold] error:", (error as Error).message);
    return NextResponse.json(
      { error: "Gold pricing data is temporarily unavailable." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}
