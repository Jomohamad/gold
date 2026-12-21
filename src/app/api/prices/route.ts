import { NextResponse } from "next/server";
import { buildPricesPayload } from "@/lib/pricing/payload";

export const dynamic = "force-dynamic";

/**
 * The payload itself lives in `@/lib/pricing/payload` so the homepage server
 * render and this endpoint answer from exactly the same query set. This route
 * only owns transport concerns: method, caching headers and error mapping.
 */
export async function GET() {
  try {
    const payload = await buildPricesPayload();

    // The response is never cached: a visitor must always receive the latest
    // valid stored price and the real collection/observation timestamps.
    return NextResponse.json(payload, {
      headers: {
        "Cache-Control": "no-store, max-age=0, s-maxage=0, must-revalidate",
      },
    });
  } catch (error) {
    console.error("[API /prices] Error:", {
      message: (error as Error).message,
      stack: (error as Error).stack,
      url: "/api/prices",
      timestamp: new Date().toISOString(),
    });
    return NextResponse.json(
      { error: "Failed to fetch prices" },
      { status: 500 }
    );
  }
}
