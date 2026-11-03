import { NextRequest, NextResponse } from "next/server";
import { getSetting, fetchMetalPrices } from "@/lib/db";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const CACHE_KEY = "international_metals_json";

/** Do not re-contact the provider if the stored snapshot is this recent. */
const MIN_REFRESH_MS = 60_000;

const FRESH_HEADERS = {
  "Cache-Control": "public, max-age=60, s-maxage=60, stale-while-revalidate=120",
};

/** Parsed stored snapshot when it is fresh enough to serve without a fetch. */
function readFreshSnapshot(raw: string | null): unknown | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { updated_at?: unknown };
    const updatedAt = Date.parse(String(parsed?.updated_at ?? ""));
    if (Number.isFinite(updatedAt) && Date.now() - updatedAt < MIN_REFRESH_MS) {
      return parsed;
    }
  } catch {
    // Corrupt cache: let the provider refill it.
  }
  return null;
}

export async function GET(request: NextRequest) {
  // This route can contact an external price provider. Keep a conservative
  // per-client budget so anonymous traffic cannot drain the upstream quota.
  const ip = getClientIp(request) || "unknown";
  if (!checkRateLimit(`market-international:${ip}`, 30, 60_000)) {
    return NextResponse.json(
      { error: "Too many requests. Please try again shortly." },
      { status: 429, headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const cached = await getSetting(CACHE_KEY);
    const fresh = readFreshSnapshot(cached);
    if (fresh) {
      return NextResponse.json({ metals: fresh }, { headers: FRESH_HEADERS });
    }

    // ensure fresh if possible
    await fetchMetalPrices().catch(() => {});

    const updated = await getSetting(CACHE_KEY);
    if (updated) {
      try {
        const metals = JSON.parse(updated);
        return NextResponse.json({ metals }, { headers: FRESH_HEADERS });
      } catch {
        // Fall through to the explicit "unavailable" response.
      }
    }
    return NextResponse.json(
      { metals: null },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json(
      { metals: null },
      { headers: { "Cache-Control": "no-store" } }
    );
  }
}
