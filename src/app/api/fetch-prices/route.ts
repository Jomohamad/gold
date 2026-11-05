import { NextRequest, NextResponse } from "next/server";
import { initDb, seedDefaultData } from "@/lib/db";
import { fetchAndSyncPrices } from "@/lib/price-sync";
import { invalidateCache } from "@/lib/cache";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { safeEqual } from "@/lib/safe-compare";
import { authenticate } from "@/lib/admin-auth";

let initialized = false;

const NO_STORE = { "Cache-Control": "no-store, max-age=0, s-maxage=0, must-revalidate" };

export async function GET(request: NextRequest) {
  // This endpoint triggers an outbound API call and a database write. It must
  // only be callable by the deployment's own cron (shared secret) or by a
  // signed-in admin, otherwise any page on the internet can drive our upstream
  // feed budget with a plain <img src> tag.
  const isProduction = process.env.NODE_ENV === "production";
  let isCronRequest = false;

  if (isProduction) {
    const ip = getClientIp(request);

    const cronSecret = process.env.CRON_SECRET;
    const provided = request.headers.get("x-cron-secret") ?? "";
    const isCron = Boolean(cronSecret) && safeEqual(provided, cronSecret);
    isCronRequest = isCron;

    if (!isCron) {
      // Verify the JWT rather than trusting the Authorization header's shape:
      // any `Bearer <anything>` string used to pass this check. Authentication
      // alone is not authorisation: refreshing prices spends the upstream feed
      // budget, so the account must also hold the `prices` permission (the
      // OWNER holds every permission).
      const auth = await authenticate(request);
      if (auth instanceof NextResponse) {
        return NextResponse.json(
          { error: "Forbidden. This endpoint is restricted to the scheduled price refresh." },
          { status: 403, headers: NO_STORE }
        );
      }
      if (!auth.permissions.has("prices")) {
        return NextResponse.json(
          { error: "You do not have permission to refresh prices." },
          { status: 403, headers: NO_STORE }
        );
      }
    }

    if (!checkRateLimit(`fetch-prices:${ip}`, 6, 60 * 1000)) {
      return NextResponse.json(
        { error: "Too many refresh requests." },
        { status: 429, headers: NO_STORE }
      );
    }

    // Turnstile guards the browser-facing admin path. The scheduled cron has no
    // browser to solve a challenge, so requiring it there would make every
    // refresh fail with 403.
    if (!isCron) {
      const verify = await verifyTurnstileToken(
        request.headers.get("x-turnstile-token"),
        ip || undefined
      );
      if (!verify.ok) {
        return NextResponse.json(
          { error: verify.error || "Human verification failed." },
          { status: 403, headers: NO_STORE }
        );
      }
    }
  }

  if (!initialized) {
    await initDb();
    await seedDefaultData();
    initialized = true;
  }

  try {
    // An explicit admin refresh may bypass the cadence. The scheduled path keeps
    // the provider's published limits authoritative.
    const result = await fetchAndSyncPrices({
      force: !isCronRequest,
      triggeredBy: isCronRequest ? "fetch_prices_cron" : "fetch_prices_admin",
    });
    invalidateCache();

    if (!result.fetched) {
      return NextResponse.json(
        {
          message:
            result.collection.status === "locked"
              ? "A price collection is already running. Using existing prices."
              : "Could not fetch live prices from external API. Using existing prices.",
          fetched: false,
          collection: result.collection,
        },
        {
          headers: NO_STORE,
        }
      );
    }

    return NextResponse.json(
      {
        message: "Prices updated successfully",
        fetched: true,
        collection: result.collection,
      },
      {
        headers: NO_STORE,
      }
    );
  } catch (error) {
    console.error("fetch-prices route error:", error);
    return NextResponse.json({ error: "Failed to refresh prices" }, { status: 500 });
  }
}
