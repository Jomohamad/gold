import { after, NextResponse, type NextRequest } from "next/server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { pricingConfig } from "./config";
import { collectionIsDue, collectPrices } from "./collector";

export const PUBLIC_PRICE_CACHE_HEADERS = {
  "Cache-Control": "public, max-age=15, s-maxage=30, stale-while-revalidate=60",
  "X-Pricing-Schema": "1.0",
} as const;

export const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0, s-maxage=0, must-revalidate",
} as const;

/**
 * Per-instance guard for the hot public read endpoints. It avoids a database
 * write on every page poll; the durable limiter is used on ingestion/cron.
 */
export function enforcePublicRateLimit(
  request: NextRequest,
  scope: string
): NextResponse | null {
  const config = pricingConfig();
  const ip = getClientIp(request) || "unknown";
  if (!checkRateLimit(`price-api:${scope}:${ip}`, config.publicRateLimitPerMinute, 60_000)) {
    return NextResponse.json(
      { error: "Too many requests. Try again shortly.", code: "rate_limited" },
      {
        status: 429,
        headers: {
          ...NO_STORE_HEADERS,
          "Retry-After": "60",
        },
      }
    );
  }
  return null;
}

/**
 * Schedules at most one due collection after the response is sent. The
 * collector's database lease and cadence checks make repeated calls from many
 * visitors harmless: they do not translate into one provider request per
 * visitor.
 */
export function schedulePriceCollection(triggeredBy: string): void {
  try {
    after(async () => {
      try {
        if (await collectionIsDue()) {
          await collectPrices({ triggeredBy });
        }
      } catch (error) {
        console.error(`[pricing] background collection (${triggeredBy}) failed:`, (error as Error).message);
      }
    });
  } catch (error) {
    // `after` is only available inside a request/rendering context. A build-time
    // or test-time import must not break the route.
    console.warn("[pricing] could not schedule background collection:", (error as Error).message);
  }
}
