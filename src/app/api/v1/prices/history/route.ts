import { NextRequest, NextResponse } from "next/server";
import { resolveAssetInput } from "@/lib/pricing/assets";
import { pricingConfig } from "@/lib/pricing/config";
import { getPriceHistory } from "@/lib/pricing/read";
import {
  PUBLIC_PRICE_CACHE_HEADERS,
  enforcePublicRateLimit,
  schedulePriceCollection,
} from "@/lib/pricing/route-helpers";

export const dynamic = "force-dynamic";

function parseDateParam(value: string | null): string | null | undefined {
  if (value === null || value === "") return null;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return undefined;
  return new Date(ms).toISOString();
}

function parseDirection(value: string | null): "dealer_buy" | "dealer_sell" | null | undefined {
  if (value === null || value === "") return null;
  const normalized = value.trim().toLowerCase();
  if (normalized === "dealer_buy" || normalized === "buy") return "dealer_buy";
  if (normalized === "dealer_sell" || normalized === "sell") return "dealer_sell";
  return undefined;
}

export async function GET(request: NextRequest) {
  const limited = enforcePublicRateLimit(request, "history");
  if (limited) return limited;

  const search = request.nextUrl.searchParams;
  const config = pricingConfig();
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

  const from = parseDateParam(search.get("from"));
  const to = parseDateParam(search.get("to"));
  if (from === undefined || to === undefined) {
    return NextResponse.json(
      { error: "Invalid from/to timestamp. Use an ISO-8601 date." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const direction = parseDirection(search.get("direction"));
  if (direction === undefined) {
    return NextResponse.json(
      { error: "Invalid direction. Use dealer_buy or dealer_sell." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const rawLimit = search.get("limit");
  let limit = 500;
  if (rawLimit !== null) {
    const parsed = Number(rawLimit);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      return NextResponse.json(
        { error: "Invalid limit." },
        { status: 400, headers: { "Cache-Control": "no-store" } }
      );
    }
    limit = Math.trunc(parsed);
  }

  const effectiveFrom =
    from ??
    (to === null
      ? new Date(Date.now() - Math.min(config.historyMaxDays, 30) * 24 * 60 * 60 * 1000).toISOString()
      : null);

  try {
    const history = await getPriceHistory({
      assetKey,
      direction,
      from: effectiveFrom,
      to,
      limit,
    });
    schedulePriceCollection("api_v1_history");
    return NextResponse.json(
      {
        schemaVersion: "1.0",
        generatedAt: new Date().toISOString(),
        asset: history.assetKey,
        source: history.source,
        count: history.observations.length,
        data: history.observations,
        legacy: history.legacy,
      },
      { headers: PUBLIC_PRICE_CACHE_HEADERS }
    );
  } catch (error) {
    console.error("[API /v1/prices/history] error:", (error as Error).message);
    return NextResponse.json(
      { error: "Price history is temporarily unavailable." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
}
