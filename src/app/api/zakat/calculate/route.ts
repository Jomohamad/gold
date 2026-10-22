import { NextRequest, NextResponse } from "next/server";
import { parseZakatBody, runZakatCalculation } from "@/lib/zakat";
import { checkDurableRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const ip = getClientIp(request) || "unknown";
  if (!(await checkDurableRateLimit(`zakat:calc:${ip}`, 120, 60_000))) {
    return NextResponse.json({ error: "Too many requests. Try again shortly." }, { status: 429 });
  }

  const body = await request.json().catch(() => null);
  const parsed = parseZakatBody(body);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  try {
    const result = await runZakatCalculation(parsed.value);
    return NextResponse.json(result);
  } catch (error) {
    console.error("zakat calculate error:", error);
    return NextResponse.json({ error: "Failed to calculate Zakat" }, { status: 500 });
  }
}
