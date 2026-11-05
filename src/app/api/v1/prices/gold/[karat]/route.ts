import { NextRequest, NextResponse } from "next/server";
import { marketToApi } from "@/lib/pricing/api";
import { resolveAssetInput } from "@/lib/pricing/assets";
import { getMarketSnapshot } from "@/lib/pricing/read";
import {
  PUBLIC_PRICE_CACHE_HEADERS,
  enforcePublicRateLimit,
  schedulePriceCollection,
} from "@/lib/pricing/route-helpers";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ karat: string }> }
) {
  const limited = enforcePublicRateLimit(request, "gold-karat");
  if (limited) return limited;

  const { karat: rawKarat } = await params;
  const asset = resolveAssetInput(rawKarat);
  if (!asset || asset.kind !== "gold") {
    return NextResponse.json(
      { error: `Unknown gold asset: ${rawKarat}` },
      {
        status: 404,
        headers: { "Cache-Control": "no-store" },
      }
    );
  }

  try {
    const snapshot = await getMarketSnapshot();
    const quote = snapshot.quotes.find((candidate) => candidate.assetKey === asset.key);
    if (!quote) {
      return NextResponse.json(
        { error: `No pricing data for ${asset.key}` },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    schedulePriceCollection("api_v1_gold_karat");
    return NextResponse.json(
      {
        ...marketToApi(snapshot, [quote]),
        requested: rawKarat,
      },
      { headers: PUBLIC_PRICE_CACHE_HEADERS }
    );
  } catch (error) {
    console.error("[API /v1/prices/gold/[karat]] error:", (error as Error).message);
    return NextResponse.json(
      { error: "Gold pricing data is temporarily unavailable." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}
