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

function parseKind(value: string | null): "gold" | "silver" | null {
  if (value === null || value === "") return null;
  const normalized = value.trim().toLowerCase();
  if (normalized === "gold") return "gold";
  if (normalized === "silver") return "silver";
  return null;
}

export async function GET(request: NextRequest) {
  const limited = enforcePublicRateLimit(request, "prices");
  if (limited) return limited;

  const search = request.nextUrl.searchParams;
  const rawKind = search.get("kind") ?? search.get("category");
  const kind = parseKind(rawKind);
  if (rawKind && !kind) {
    return NextResponse.json(
      { error: "Invalid kind. Use gold or silver." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const rawAsset = search.get("asset") ?? search.get("karat");
  let assetKey: string | null = null;
  if (rawAsset) {
    const asset = resolveAssetInput(rawAsset);
    if (!asset) {
      return NextResponse.json(
        { error: `Unknown asset: ${rawAsset}` },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }
    assetKey = asset.key;
  }

  try {
    const snapshot = await getMarketSnapshot();
    const quotes = filterQuotes(snapshot.quotes, { kind, assetKey });
    schedulePriceCollection("api_v1_prices");
    return NextResponse.json(marketToApi(snapshot, quotes), {
      headers: PUBLIC_PRICE_CACHE_HEADERS,
    });
  } catch (error) {
    console.error("[API /v1/prices] error:", (error as Error).message);
    return NextResponse.json(
      { error: "Pricing data is temporarily unavailable." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}
