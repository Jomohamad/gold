import { NextResponse } from "next/server";
import { initDb, seedDefaultData, fetchLivePrices, fetchHistoricalChartData } from "@/lib/db";
import { invalidateCache } from "@/lib/cache";

let initialized = false;

export async function GET() {
  if (!initialized) {
    await initDb();
    await seedDefaultData();
    initialized = true;
  }

  try {
    await fetchHistoricalChartData().catch((err) => {
      console.error("[fetch-prices] fetchHistoricalChartData failed:", (err as Error).message);
    });

    const result = await fetchLivePrices();
    invalidateCache();

    if (!result) {
      return NextResponse.json({
        message: "Could not fetch live prices from external API. Using existing prices.",
        fetched: false,
      });
    }

    return NextResponse.json({
      message: "Prices updated successfully",
      fetched: true,
    });
  } catch (error) {
    console.error("fetch-prices route error:", error);
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
