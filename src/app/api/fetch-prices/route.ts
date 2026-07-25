import { NextResponse } from "next/server";
import { initDb, seedDefaultData, fetchLivePrices } from "@/lib/db";
import { invalidateCache } from "@/lib/cache";

let initialized = false;

export async function GET() {
  if (!initialized) {
    await initDb();
    await seedDefaultData();
    initialized = true;
  }

  try {
    const result = await fetchLivePrices();
    invalidateCache();

    if (!result) {
      return NextResponse.json(
        {
          message: "Could not fetch live prices from external API. Using existing prices.",
          fetched: false,
        },
        {
          headers: {
            "Cache-Control": "no-store, max-age=0, s-maxage=0, must-revalidate",
          },
        }
      );
    }

    return NextResponse.json(
      {
        message: "Prices updated successfully",
        fetched: true,
      },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0, s-maxage=0, must-revalidate",
        },
      }
    );
  } catch (error) {
    console.error("fetch-prices route error:", error);
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
