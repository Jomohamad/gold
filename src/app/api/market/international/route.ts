import { NextResponse } from "next/server";
import { getSetting } from "@/lib/db";
import { fetchMetalPrices } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    // ensure fresh if possible
    await fetchMetalPrices().catch(() => {});
    const cached = await getSetting("international_metals_json");
    if (cached) {
      try {
        const metals = JSON.parse(cached);
        return NextResponse.json({ metals });
      } catch {}
    }
    return NextResponse.json({ metals: null }, { status: 200 });
  } catch {
    return NextResponse.json({ metals: null }, { status: 200 });
  }
}
