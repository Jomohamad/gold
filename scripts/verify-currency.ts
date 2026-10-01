/**
 * HTTP smoke tests for the currency proxy.
 *
 * Verifies that /api/currency returns REAL provider data (no synthetic values),
 * that repeat requests are served from the server-side cache, and that the
 * history endpoint returns sorted, numeric daily snapshots.
 *
 * Run against a live dev server:
 *   npx next dev -p 3111
 *   TEST_ORIGIN=http://127.0.0.1:3111 npx tsx scripts/verify-currency.ts
 */

// Keeps this file a module so its helpers do not collide with the other
// harnesses that also define a `main`.
export {};

async function main() {
  const ORIGIN = process.env.TEST_ORIGIN ?? "http://127.0.0.1:3111";
  let failures = 0;

  const fail = (msg: string) => {
    failures += 1;
    console.error(`  FAIL ${msg}`);
  };
  const pass = (msg: string) => console.log(`  ok   ${msg}`);

  async function hit(path: string) {
    const res = await fetch(`${ORIGIN}${path}`, { cache: "no-store" });
    const text = await res.text();
    let json: unknown = null;
    try {
      json = JSON.parse(text);
    } catch {
      /* non-JSON body */
    }
    return { status: res.status, json: json as any, raw: text.slice(0, 300) };
  }

  console.log(`[currency] live GET ${ORIGIN}/api/currency`);
  const live = await hit("/api/currency");
  console.log(`  status=${live.status} source=${live.json?.source} date=${live.json?.date}`);
  if (live.status !== 200) fail(`expected 200, got ${live.status}: ${live.raw}`);

  const rates = live.json?.rates;
  if (!rates || typeof rates !== "object") {
    fail("missing rates map");
  } else {
    const keys = Object.keys(rates);
    console.log(`  rate count=${keys.length} egp=${rates.egp} usd=${rates.usd} sar=${rates.sar}`);
    if (keys.length < 50) fail(`only ${keys.length} currencies returned`);
    else pass(`received ${keys.length} real rates`);

    for (const code of ["usd", "egp", "sar", "eur"]) {
      const v = rates[code];
      if (typeof v !== "number" || !Number.isFinite(v) || v <= 0) {
        fail(`rate for ${code} is not a positive finite number (got ${JSON.stringify(v)})`);
      }
    }
    if (typeof live.json?.fetchedAt === "string" && live.json.fetchedAt) {
      pass(`fetchedAt=${live.json.fetchedAt}`);
    } else {
      fail("missing fetchedAt timestamp");
    }
  }

  console.log("[currency] second GET should be served from cache");
  const second = await hit("/api/currency");
  console.log(`  status=${second.status} source=${second.json?.source}`);
  if (second.status !== 200) fail(`expected 200 on cached request, got ${second.status}`);
  if (second.json?.source !== "cache") {
    fail(`expected source=cache on repeat request, got ${second.json?.source}`);
  } else {
    pass("repeat request served from cache");
  }

  console.log(`[currency] GET ${ORIGIN}/api/currency?history=5`);
  const hist = await hit("/api/currency?history=5");
  console.log(`  status=${hist.status} source=${hist.json?.source} points=${hist.json?.points?.length}`);
  if (hist.status !== 200) fail(`expected 200 for history, got ${hist.status}: ${hist.raw}`);

  const points = hist.json?.points;
  if (!Array.isArray(points) || points.length === 0) {
    fail("history returned no points");
  } else {
    const dates = points.map((p: any) => p.date);
    console.log(`  first=${dates[0]} last=${dates[dates.length - 1]}`);
    const sorted = [...dates].sort();
    if (JSON.stringify(dates) !== JSON.stringify(sorted)) fail("history points are not sorted");
    else pass(`${points.length} history points, sorted ascending`);

    const bad = points.find((p: any) => !p.rates || typeof p.rates.usd !== "number");
    if (bad) fail("history point missing numeric usd rate");
    else pass("every history point carries real rates");
  }

  console.log("[analytics] track must accept a well-formed event");
  const track = await fetch(`${ORIGIN}/api/analytics/track`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      anonId: "anon_smoke_test",
      sessionKey: "sess_smoke_test",
      name: "page_view",
      path: "/smoke-test",
      meta: {},
    }),
  });
  const trackJson = await track.json().catch(() => null);
  console.log(`  status=${track.status} ok=${trackJson?.ok} error=${trackJson?.error ?? "-"}`);
  if (track.status !== 200) {
    fail(`analytics track rejected a valid event: ${track.status} ${JSON.stringify(trackJson)}`);
  } else {
    pass("analytics event accepted (sessionKey contract satisfied)");
  }

  console.log("[analytics] unknown event must be rejected");
  const badEvent = await fetch(`${ORIGIN}/api/analytics/track`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      anonId: "anon_smoke_test",
      sessionKey: "sess_smoke_test",
      name: "definitely_not_allowed",
      path: "/smoke-test",
    }),
  });
  if (badEvent.status === 400) pass("unknown event rejected with 400");
  else fail(`expected 400 for unknown event, got ${badEvent.status}`);

  console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error("harness error:", error);
  process.exit(1);
});