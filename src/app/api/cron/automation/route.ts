import { NextRequest, NextResponse } from "next/server";
import { safeEqual } from "@/lib/safe-compare";
import { drainAutomationQueue } from "@/lib/automation/processor";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const NO_STORE = { "Cache-Control": "no-store, max-age=0, s-maxage=0, must-revalidate" };

/**
 * Scheduled drain for the Automation Center queue.
 *
 * Same CRON_SECRET bearer contract as the existing cron routes: the secret
 * is compared in constant time, production refuses to run without it, and
 * development (NODE_ENV !== production) allows local runs.
 *
 * The drain itself is bounded (configured batch size + wall-clock budget),
 * so a slow database can never hold this invocation open past maxDuration.
 */
function authorize(request: NextRequest): { ok: true } | { ok: false; status: number; error: string } {
  const secret = process.env.CRON_SECRET;
  const isProduction = process.env.NODE_ENV === "production";

  if (!secret) {
    if (isProduction) {
      return {
        ok: false,
        status: 503,
        error: "CRON_SECRET is not configured on this deployment.",
      };
    }
    return { ok: true };
  }

  const bearer = request.headers.get("authorization") ?? "";
  const headerSecret = bearer.toLowerCase().startsWith("bearer ")
    ? bearer.slice(7).trim()
    : request.headers.get("x-cron-secret") ?? "";

  if (!safeEqual(headerSecret, secret)) {
    return { ok: false, status: 401, error: "Unauthorized" };
  }
  return { ok: true };
}

export async function GET(request: NextRequest) {
  const auth = authorize(request);
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status, headers: NO_STORE });
  }

  try {
    const result = await drainAutomationQueue({ triggeredBy: "cron" });
    return NextResponse.json({ ok: true, ...result }, { headers: NO_STORE });
  } catch (error) {
    console.error("[automation cron] drain failed:", error);
    return NextResponse.json(
      { ok: false, error: "Drain failed" },
      { status: 500, headers: NO_STORE }
    );
  }
}

/** POST accepted too — some schedulers prefer it; identical handler. */
export const POST = GET;
