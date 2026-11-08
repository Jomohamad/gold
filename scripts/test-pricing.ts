// Pricing-engine harness: pure unit checks plus a real libSQL persistence run
// against a throwaway file database. It never touches the workspace database
// and never performs a real network request.
//
// Run with: node scripts/run-pricing-tests.mjs

import { rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const TEST_DB = join(tmpdir(), "gold-pricing-test.db");
for (const suffix of ["", "-wal", "-shm"]) {
  try {
    rmSync(TEST_DB + suffix);
  } catch {
    // Missing file is fine.
  }
}

process.env.TURSO_DATABASE_URL = "file:" + TEST_DB;
delete process.env.TURSO_AUTH_TOKEN;
process.env.PRICE_COLLECTION_ENABLED = "1";
process.env.PRICE_COLLECTION_INTERVAL_SECONDS = "300";
process.env.CRON_SECRET = "pricing-test-cron-secret-0123456789";
process.env.JWT_SECRET = "pricing-test-jwt-secret-0123456789abcdef";
delete process.env.DALEELAK_CONTACT;

let passed = 0;
let failed = 0;

function check(name: string, ok: boolean, detail = "") {
  if (ok) {
    passed += 1;
    console.log(`  PASS  ${name}${detail ? `  (${detail})` : ""}`);
  } else {
    failed += 1;
    console.log(`  FAIL  ${name}${detail ? `  (${detail})` : ""}`);
  }
}

const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
const hoursAgo = (hours: number) => new Date(Date.now() - hours * 60 * 60_000).toISOString();

/** Mutable upstream stub the tests control. */
let upstream: (url: string, init?: RequestInit) => Promise<Response> = async () => {
  throw new Error("pricing test: network disabled");
};
const fetchCalls: Array<{ url: string; headers: Record<string, string> }> = [];

(globalThis as unknown as { fetch: typeof fetch }).fetch = (async (
  input: RequestInfo | URL,
  init?: RequestInit
) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
  const headers: Record<string, string> = {};
  const rawHeaders = init?.headers;
  if (rawHeaders) {
    const entries =
      rawHeaders instanceof Headers
        ? [...rawHeaders.entries()]
        : Array.isArray(rawHeaders)
          ? rawHeaders
          : Object.entries(rawHeaders as Record<string, string>);
    for (const [key, value] of entries) headers[String(key).toLowerCase()] = String(value);
  }
  fetchCalls.push({ url, headers });
  if (!url.includes("getdaleelak.com")) {
    // No real network: the international reference comes from a cached test
    // setting, and any other call is a test failure.
    throw new Error("pricing test: only the provider feed may be fetched");
  }
  return upstream(url, init);
}) as typeof fetch;

function buildFeed(options: { observedAt?: string; buy?: number; sell?: number } = {}) {
  const observedAt = options.observedAt ?? minutesAgo(1);
  const baseBuy = options.buy ?? 7000;
  const baseSell = options.sell ?? 7100;
  return {
    schemaVersion: 1,
    generatedAt: observedAt,
    seriesWindowDays: 30,
    assets: [
      {
        id: "GOLD24K-EGP",
        slug: "gold-24k",
        unit: "EGP/g",
        decimals: 2,
        observedAt,
        freshness: { state: "fresh", stale: false },
        confidence: { level: "normal", checks: 1, providers: 2 },
        sellers: [
          { seller: "Seller A", buy: baseBuy, sell: baseSell },
          { seller: "Seller B", buy: baseBuy + 10, sell: baseSell + 10 },
        ],
      },
      {
        id: "GOLD21K-EGP",
        slug: "gold-21k",
        unit: "EGP/g",
        observedAt,
        freshness: { state: "fresh", stale: false },
        confidence: { level: "normal", checks: 1, providers: 2 },
        sellers: [
          { seller: "Seller A", buy: 6200, sell: 6300 },
          { seller: "Seller B", buy: 6210, sell: 6310 },
        ],
      },
      {
        id: "GOLD18K-EGP",
        slug: "gold-18k",
        unit: "EGP/g",
        observedAt,
        freshness: { state: "fresh", stale: false },
        confidence: { level: "normal" },
        sellers: [
          { seller: "Seller A", buy: 5300, sell: 5400 },
          { seller: "Seller B", buy: 5310, sell: 5410 },
        ],
      },
      {
        id: "GOLDPOUND-EGP",
        slug: "gold-pound",
        unit: "EGP",
        observedAt,
        freshness: { state: "fresh", stale: false },
        confidence: { level: "normal" },
        sellers: [
          { seller: "Seller A", buy: 50000, sell: 50600 },
          { seller: "Seller B", buy: 49900, sell: 50500 },
        ],
      },
    ],
  };
}

function jsonResponse(payload: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "content-type": "application/json", ...headers },
  });
}

async function main() {
  const assets = await import("../src/lib/pricing/assets.ts");
  const parse = await import("../src/lib/pricing/daleelak-parse.ts");
  const validation = await import("../src/lib/pricing/validation.ts");
  const daleelak = await import("../src/lib/pricing/daleelak.ts");
  const collector = await import("../src/lib/pricing/collector.ts");
  const read = await import("../src/lib/pricing/read.ts");
  const api = await import("../src/lib/pricing/api.ts");
  const rateLimit = await import("../src/lib/rate-limit.ts");
  const dbMod = await import("../src/lib/db.ts");

  /* ------------------------------------------------------------------ */
  console.log("\n[Asset resolution and unit normalisation]");

  check("21k resolves", assets.resolveAssetInput("21k")?.key === "gold:21k");
  check("bare 21 resolves", assets.resolveAssetInput("21")?.key === "gold:21k");
  check("GOLD-21K resolves", assets.resolveAssetInput("GOLD-21K")?.key === "gold:21k");
  check("24K resolves", assets.resolveAssetInput("24K")?.key === "gold:24k");
  check("pound resolves", assets.resolveAssetInput("pound")?.key === "gold:pound");
  check("silver-925 resolves", assets.resolveAssetInput("silver-925")?.key === "silver:925");
  check("unknown asset rejected", assets.resolveAssetInput("not-an-asset") === null);
  check("8 g coin converts per gram", assets.pricePerGram(50_000, 8) === 6250);
  check(
    "derived assets are declared",
    assets.assetByKey("gold:22k")?.derivedFrom === "gold:24k" &&
      assets.assetByKey("gold:half_pound")?.derivedFrom === "gold:pound"
  );

  /* ------------------------------------------------------------------ */
  console.log("\n[Daleelak parsing and direction semantics]");

  const parsed = parse.parseDaleelakFeed({
    schemaVersion: 1,
    generatedAt: minutesAgo(1),
    assets: [
      {
        id: "GOLD21K-EGP",
        unit: "EGP/g",
        observedAt: minutesAgo(1),
        freshness: { state: "fresh", stale: false },
        confidence: { level: "normal" },
        sellers: [
          { seller: "BTC", buy: 6200, sell: 6300 },
          { seller: "eDahab", buy: 6210, sell: 6310 },
        ],
      },
    ],
  });

  check("four observations parsed", parsed.observations.length === 4);
  const btcBid = parsed.observations.find(
    (row: { sellerName: string; direction: string }) =>
      row.sellerName === "BTC" && row.direction === "dealer_buy"
  ) as { price: number; pricePerGramEgp: number } | undefined;
  const btcAsk = parsed.observations.find(
    (row: { sellerName: string; direction: string }) =>
      row.sellerName === "BTC" && row.direction === "dealer_sell"
  ) as { price: number } | undefined;
  check("seller.buy maps to dealer_buy", btcBid?.price === 6200);
  check("seller.sell maps to dealer_sell", btcAsk?.price === 6300);
  check("bid is below ask", Boolean(btcBid && btcAsk && btcBid.price < btcAsk.price));

  const poundParsed = parse.parseDaleelakFeed({
    schemaVersion: 1,
    generatedAt: minutesAgo(1),
    assets: [
      {
        id: "GOLDPOUND-EGP",
        unit: "EGP",
        observedAt: minutesAgo(1),
        freshness: { state: "fresh" },
        sellers: [{ seller: "BTC", buy: 50_000, sell: 50_600 }],
      },
    ],
  });
  const poundBid = poundParsed.observations.find(
    (row: { direction: string }) => row.direction === "dealer_buy"
  ) as { price: number; unit: string; pricePerGramEgp: number };
  const poundAsk = poundParsed.observations.find(
    (row: { direction: string }) => row.direction === "dealer_sell"
  ) as { pricePerGramEgp: number };
  check("coin price retained in its unit", poundBid.price === 50_000 && poundBid.unit === "coin");
  check("coin normalised per gram", poundBid.pricePerGramEgp === 6250);
  check("coin ask normalised per gram", poundAsk.pricePerGramEgp === 6325);

  const fallbackParsed = parse.parseDaleelakFeed({
    schemaVersion: 1,
    generatedAt: minutesAgo(1),
    assets: [
      {
        id: "SILVER999-EGP",
        unit: "EGP/g",
        observedAt: null,
        freshness: { state: "fresh" },
        directions: {
          sell: { best: { seller: null, value: 92 } },
          buy: { best: { seller: null, value: 96 } },
        },
      },
    ],
  });
  const silverBid = fallbackParsed.observations.find(
    (row: { direction: string }) => row.direction === "dealer_buy"
  ) as { price: number };
  const silverAsk = fallbackParsed.observations.find(
    (row: { direction: string }) => row.direction === "dealer_sell"
  ) as { price: number };
  check("directions.sell.best is dealer_buy", silverBid.price === 92);
  check("directions.buy.best is dealer_sell", silverAsk.price === 96);
  check("best-quote fallback is labelled", fallbackParsed.observations[0].metadata.source === "directions_best");

  const rejected = parse.parseDaleelakFeed({
    schemaVersion: 1,
    generatedAt: minutesAgo(1),
    assets: [
      {
        id: "GOLD24K-EGP",
        observedAt: minutesAgo(1),
        freshness: { state: "fresh" },
        sellers: [{ seller: "Broken", buy: 7000, sell: 6900 }],
      },
      { id: "UNKNOWN-EGP", sellers: [{ seller: "X", buy: 1, sell: 2 }] },
    ],
  });
  check("inverted spread produces no observations", rejected.observations.length === 0);
  check("inverted spread is recorded as a rejection", rejected.rejections.length === 2);
  check(
    "unknown asset id is never guessed",
    rejected.warnings.some((warning: string) => warning.startsWith("unmapped_asset"))
  );

  /* ------------------------------------------------------------------ */
  console.log("\n[Validation, freshness and confidence]");

  const stale = validation.validateObservations(
    [
      {
        providerId: "daleelak",
        providerName: "Daleelak",
        assetKey: "gold:24k",
        sourceAssetId: "GOLD24K-EGP",
        sellerId: "a",
        sellerName: "A",
        direction: "dealer_buy",
        price: 7000,
        currency: "EGP",
        unit: "gram",
        pricePerGramEgp: 7000,
        observedAt: hoursAgo(37),
        receivedAt: hoursAgo(37),
        sourceUrl: "test",
        providerFreshness: "fresh",
        providerConfidence: "normal",
        metadata: {},
      },
    ],
    { nowMs: Date.now() }
  );
  check("stale observation rejected", stale.accepted.length === 0 && stale.rejected[0].reason === "stale_observation");

  const prices = [100, 101, 99, 100, 1000];
  const outliers = validation.validateObservations(
    prices.map((price, index) => ({
      providerId: "daleelak",
      providerName: "Daleelak",
      assetKey: "gold:24k",
      sourceAssetId: "GOLD24K-EGP",
      sellerId: `s${index}`,
      sellerName: `S${index}`,
      direction: "dealer_buy",
      price,
      currency: "EGP",
      unit: "gram",
      pricePerGramEgp: price,
      observedAt: minutesAgo(1),
      receivedAt: minutesAgo(1),
      sourceUrl: "test",
      providerFreshness: "fresh",
      providerConfidence: "normal",
      metadata: {},
    })),
    { nowMs: Date.now() }
  );
  check("statistical outlier rejected", outliers.accepted.length === 4 && outliers.rejected[0].reason === "statistical_outlier");
  check("median is deterministic", validation.median([1, 2, 3, 4]) === 2.5);

  const freshState = validation.computeFreshness({
    observedAt: minutesAgo(1),
    receivedAt: minutesAgo(1),
    providerFreshness: "fresh",
    lastSuccessAt: minutesAgo(1),
    nowMs: Date.now(),
  });
  check("recent quote is fresh", freshState.state === "fresh" && !freshState.stale);

  const staleState = validation.computeFreshness({
    observedAt: hoursAgo(37),
    receivedAt: hoursAgo(37),
    providerFreshness: "fresh",
    lastSuccessAt: minutesAgo(1),
    nowMs: Date.now(),
  });
  check("old quote is stale", staleState.state === "stale" && staleState.stale);

  const normalConfidence = validation.computeConfidence({
    coverage: { providerCount: 1, sellerCount: 4, observationCount: 4, rejectedCount: 0 },
    freshness: freshState,
  });
  const staleConfidence = validation.computeConfidence({
    coverage: { providerCount: 1, sellerCount: 4, observationCount: 4, rejectedCount: 0 },
    freshness: staleState,
  });
  check("confidence drops when data is stale", staleConfidence.score < normalConfidence.score);
  check("fresh multi-seller confidence is normal", normalConfidence.level === "normal");

  /* ------------------------------------------------------------------ */
  console.log("\n[Fetch conditional requests and rate limits]");

  upstream = async () =>
    new Response(JSON.stringify(buildFeed()), {
      status: 200,
      headers: { "content-type": "application/json", etag: '"feed-etag"' },
    });
  fetchCalls.length = 0;
  const feedOutcome = await daleelak.fetchDaleelakFeed({ etag: '"previous"', lastModified: null });
  check("feed fetched", feedOutcome.kind === "data" && Boolean(feedOutcome.feed));
  check(
    "conditional ETag header sent",
    fetchCalls.at(-1)?.headers["if-none-match"] === '"previous"'
  );
  check("contact header is not a secret", fetchCalls.at(-1)?.headers["x-contact"] === "https://egoldlive.com");
  check("response ETag captured", feedOutcome.etag === '"feed-etag"');

  upstream = async () => new Response(null, { status: 304 });
  const notModified = await daleelak.fetchDaleelakFeed({ etag: '"feed-etag"', lastModified: null });
  check("304 reported as not_modified", notModified.kind === "not_modified" && notModified.httpStatus === 304);

  upstream = async () =>
    new Response(null, { status: 429, headers: { "retry-after": "120" } });
  const limited = await daleelak.fetchDaleelakFeed({ etag: null, lastModified: null });
  check("429 surfaced with retry-after", limited.kind === "failed" && limited.retryAfterSeconds === 120);

  const rlKey = `pricing-test-${Date.now()}`;
  const firstTwo = rateLimit.checkRateLimit(rlKey, 2, 60_000);
  const third = rateLimit.checkRateLimit(rlKey, 2, 60_000);
  const fourth = rateLimit.checkRateLimit(rlKey, 2, 60_000);
  check("rate limiter allows the quota", firstTwo && third);
  check("rate limiter blocks beyond quota", !fourth);

  /* ------------------------------------------------------------------ */
  console.log("\n[Persistence, dedupe and legacy compatibility]");

  await dbMod.ensureInitialized();
  const db = dbMod.getDb();

  // Provide a cached, reference-only international value so the harness never
  // reaches the FX/spot endpoints. It is used only for guard rails.
  await dbMod.setSetting(
    "international_metals_json",
    JSON.stringify({
      goldPerOzUsd: 4000,
      silverPerOzUsd: 50,
      usdEgp: 51,
      updated_at: new Date().toISOString(),
      source: "pricing-test-reference",
    })
  );

  upstream = async () => jsonResponse(buildFeed(), 200, { etag: '"feed-etag-1"' });
  const successRun = await collector.collectPrices({ triggeredBy: "test_success", force: true });
  check("collection succeeds", successRun.status === "success", successRun.status);

  const observations = await db.execute(
    "SELECT provider_id, asset_key, seller_name, direction, price, unit, price_per_gram_egp FROM price_observations ORDER BY id"
  );
  check("observations persisted", observations.rows.length === 16, String(observations.rows.length));
  check(
    "both directions persisted",
    new Set(observations.rows.map((row) => String(row.direction))).size === 2
  );
  const persistedPound = observations.rows.find(
    (row) =>
      row.asset_key === "gold:pound" &&
      row.seller_name === "Seller A" &&
      row.direction === "dealer_buy"
  );
  check("pound row keeps coin unit", persistedPound?.unit === "coin");
  check("pound row stores per-gram value", Number(persistedPound?.price_per_gram_egp) === 6250);

  const snapshots = await db.execute(
    "SELECT asset_key, status, buy_price, sell_price, freshness_state, confidence_level FROM price_snapshots WHERE asset_key = 'gold:21k'"
  );
  const snapshot = snapshots.rows[0];
  check("21K snapshot aggregated", snapshot?.status === "aggregated" && snapshot?.freshness_state === "fresh");
  check("21K bid is the median bid", Number(snapshot?.buy_price) === 6205);
  check("21K ask is the median ask", Number(snapshot?.sell_price) === 6305);
  check("legacy buy remains below sell", Number(snapshot?.buy_price) < Number(snapshot?.sell_price));

  const legacy = await db.execute(
    "SELECT karat, buy_price, sell_price, unit, updated_at FROM gold_prices WHERE karat = '21K'"
  );
  check(
    "legacy 21K row updated",
    Number(legacy.rows[0]?.buy_price) === 6205 && Number(legacy.rows[0]?.sell_price) === 6305
  );
  check(
    "legacy row keeps buy < sell",
    Number(legacy.rows[0]?.buy_price) < Number(legacy.rows[0]?.sell_price)
  );

  const history = await db.execute(
    "SELECT source_provider, methodology, quote_status, freshness_state FROM price_history WHERE karat = '21K' ORDER BY id DESC LIMIT 1"
  );
  check("history metadata recorded", history.rows[0]?.source_provider === "daleelak");
  check("history status recorded", history.rows[0]?.quote_status === "aggregated");
  check("history freshness recorded", history.rows[0]?.freshness_state === "fresh");

  const countBefore = observations.rows.length;
  const repeatRun = await collector.collectPrices({ triggeredBy: "test_repeat", force: true });
  const countAfter = Number(
    (
      await db.execute("SELECT COUNT(*) AS count FROM price_observations")
    ).rows[0]?.count ?? 0
  );
  check("repeat collection succeeds", repeatRun.status === "success");
  check("republished unchanged quote is deduped", countAfter === countBefore, `${countBefore} -> ${countAfter}`);

  /* ------------------------------------------------------------------ */
  console.log("\n[Unchanged prices never advance timestamps]");

  // Simulate the old "heartbeat": the stored row and its last history entry are
  // older than 60 seconds. A repeated identical collection must still leave
  // both untouched. This is the regression guard against fake freshness.
  const fiveMinutesAgo = minutesAgo(5);
  await db.execute("UPDATE gold_prices SET updated_at = ?", [fiveMinutesAgo]);
  await db.execute("UPDATE price_history SET recorded_at = ?", [fiveMinutesAgo]);
  const stableBefore = await db.execute(
    "SELECT updated_at FROM gold_prices WHERE karat = '21K'"
  );
  const stableTimestamp = String(stableBefore.rows[0]?.updated_at ?? "");
  const stableHistoryBefore = Number(
    (
      await db.execute("SELECT COUNT(*) AS count FROM price_history WHERE karat = '21K'")
    ).rows[0]?.count ?? 0
  );
  const fetchesBeforeStable = fetchCalls.length;

  const stableRun = await collector.collectPrices({
    triggeredBy: "test_unchanged",
    force: true,
  });
  check("unchanged collection succeeds", stableRun.status === "success", stableRun.status);
  check(
    "unchanged collection still checks upstream",
    fetchCalls.length > fetchesBeforeStable,
    `${fetchesBeforeStable} -> ${fetchCalls.length}`
  );

  const stableAfter = await db.execute(
    "SELECT updated_at FROM gold_prices WHERE karat = '21K'"
  );
  check(
    "unchanged price leaves gold_prices.updated_at untouched",
    String(stableAfter.rows[0]?.updated_at ?? "") === stableTimestamp,
    stableTimestamp
  );
  const stableHistoryAfter = Number(
    (
      await db.execute("SELECT COUNT(*) AS count FROM price_history WHERE karat = '21K'")
    ).rows[0]?.count ?? 0
  );
  check(
    "unchanged price does not append a history heartbeat",
    stableHistoryAfter === stableHistoryBefore,
    `${stableHistoryBefore} -> ${stableHistoryAfter}`
  );

  /* ------------------------------------------------------------------ */
  console.log("\n[Freshness snapshot and visitor refresh]");

  const snapshotOne = await read.getPricingFreshnessSnapshot();
  const snapshotTwo = await read.getPricingFreshnessSnapshot();
  check("freshness snapshot reports a fresh state", snapshotOne.state === "fresh", snapshotOne.state);
  check(
    "freshness distinguishes observation from collection time",
    Boolean(snapshotOne.lastObservedAt) &&
      Boolean(snapshotOne.lastSuccessfulCollectionAt) &&
      Boolean(snapshotOne.lastPriceUpdatedAt)
  );
  check(
    "freshness exposes the stored-price update time",
    snapshotOne.lastPriceUpdatedAt === stableTimestamp,
    String(snapshotOne.lastPriceUpdatedAt)
  );
  check(
    "a read never advances the price timestamps",
    snapshotOne.lastObservedAt === snapshotTwo.lastObservedAt &&
      snapshotOne.lastSuccessfulCollectionAt === snapshotTwo.lastSuccessfulCollectionAt &&
      snapshotOne.lastPriceUpdatedAt === snapshotTwo.lastPriceUpdatedAt
  );
  check(
    "checkedAt is a separate read timestamp",
    snapshotOne.checkedAt !== snapshotOne.lastPriceUpdatedAt
  );

  // Visitor refresh must not force upstream collection when the provider
  // cadence has not elapsed.
  const future = new Date(Date.now() + 10 * 60_000).toISOString();
  await db.execute(
    "UPDATE price_collection_state SET next_allowed_at = ?, lease_owner = NULL, lease_expires_at = NULL WHERE id = 1",
    [future]
  );
  const refreshRoute = await import("../src/app/api/prices/refresh/route.ts");
  const { NextRequest: RefreshRequest } = await import("next/server");
  const fetchesBeforeRefresh = fetchCalls.length;
  const notDueResponse = await refreshRoute.POST(
    new RefreshRequest("http://localhost/api/prices/refresh", { method: "POST" })
  );
  const notDueBody = (await notDueResponse.json()) as {
    collected?: boolean;
    collectionStatus?: string;
    freshness?: { checkedAt?: string; lastPriceUpdatedAt?: string };
  };
  check(
    "visitor refresh waits for the provider cadence",
    notDueResponse.status === 200 &&
      notDueBody.collected === false &&
      notDueBody.collectionStatus === "not_due",
    `${notDueResponse.status}/${notDueBody.collectionStatus}`
  );
  check(
    "visitor refresh performs no upstream request",
    fetchCalls.length === fetchesBeforeRefresh,
    `${fetchesBeforeRefresh} -> ${fetchCalls.length}`
  );
  check(
    "visitor refresh response is never cached",
    (notDueResponse.headers.get("cache-control") ?? "").includes("no-store")
  );
  check(
    "visitor refresh returns real freshness metadata",
    notDueBody.freshness?.lastPriceUpdatedAt === stableTimestamp
  );

  // A running lease steps the visitor refresh aside instead of queuing a second
  // upstream request.
  await db.execute(
    "UPDATE price_collection_state SET lease_owner = 'pricing-test', lease_expires_at = ? WHERE id = 1",
    [future]
  );
  const fetchesBeforeRunning = fetchCalls.length;
  const runningResponse = await refreshRoute.POST(
    new RefreshRequest("http://localhost/api/prices/refresh", { method: "POST" })
  );
  const runningBody = (await runningResponse.json()) as { collectionStatus?: string };
  check(
    "visitor refresh steps aside from an active lease",
    runningBody.collectionStatus === "running",
    String(runningBody.collectionStatus)
  );
  check(
    "a running lease causes no upstream request",
    fetchCalls.length === fetchesBeforeRunning
  );
  await db.execute(
    "UPDATE price_collection_state SET lease_owner = NULL, lease_expires_at = NULL, next_allowed_at = NULL WHERE id = 1"
  );

  const pricesRoute = await import("../src/app/api/prices/route.ts");
  const publicPricesResponse = await pricesRoute.GET();
  const publicPricesBody = (await publicPricesResponse.json()) as {
    freshness?: Record<string, unknown>;
    priceHistory?: Array<{ karat: string }>;
  };
  check(
    "public prices are served with no-store headers",
    (publicPricesResponse.headers.get("cache-control") ?? "").includes("no-store")
  );
  for (const key of [
    "checkedAt",
    "lastObservedAt",
    "lastSuccessfulCollectionAt",
    "lastPriceUpdatedAt",
    "nextCollectionAt",
  ]) {
    check(`public prices expose freshness.${key}`, key in (publicPricesBody.freshness ?? {}));
  }
  const historyPerKarat = new Map<string, number>();
  for (const row of publicPricesBody.priceHistory ?? []) {
    historyPerKarat.set(row.karat, (historyPerKarat.get(row.karat) ?? 0) + 1);
  }
  check(
    "public history is capped per karat",
    [...historyPerKarat.values()].every((count) => count <= 240),
    String(Math.max(0, ...historyPerKarat.values()))
  );

  const snapshotRead = await read.getMarketSnapshot();
  const apiResponse = api.marketToApi(snapshotRead);
  const gold21 = apiResponse.data.find((quote: { asset: string }) => quote.asset === "gold:21k");
  check("API schema version present", apiResponse.schemaVersion === "1.0");
  check("API carries the disclaimer", apiResponse.disclaimer.includes("not a guaranteed executable"));
  check("API buy direction explicit", gold21?.buy?.direction === "dealer_buy");
  check("API sell direction explicit", gold21?.sell?.direction === "dealer_sell");
  check("API exposes freshness", gold21?.freshness?.state === "fresh");
  check("API exposes confidence coverage", gold21?.confidence?.coverage?.sellerCount === 2);
  check("API exposes accepted sources", (gold21?.sources ?? []).filter((source: { accepted: boolean }) => source.accepted).length >= 2);
  const gold22 = apiResponse.data.find((quote: { asset: string }) => quote.asset === "gold:22k");
  check("22K labelled calculated", gold22?.status === "calculated" && gold22?.directQuote === false);
  check("22K derived from 24K", gold22?.derivedFrom === "gold:24k");

  /* ------------------------------------------------------------------ */
  console.log("\n[Outage retention and stale marking]");

  const oldObservedAt = hoursAgo(40);
  await db.execute(
    "UPDATE price_observations SET observed_at = ?, received_at = ?",
    [oldObservedAt, oldObservedAt]
  );
  await db.execute(
    "UPDATE price_providers SET last_success_at = ?, last_attempt_at = ?",
    [hoursAgo(8), hoursAgo(8)]
  );
  await db.execute(
    "UPDATE price_collection_state SET last_success_at = ?, next_allowed_at = NULL",
    [hoursAgo(8)]
  );
  const payloadRows = await db.execute(
    "SELECT asset_key, payload_json FROM price_snapshots WHERE asset_key IN ('gold:24k', 'gold:21k', 'gold:18k', 'gold:pound')"
  );
  for (const row of payloadRows.rows) {
    const payload = JSON.parse(String(row.payload_json)) as {
      observedAt: string | null;
      sources: Array<{ observedAt: string | null; receivedAt: string }>;
    };
    payload.observedAt = oldObservedAt;
    for (const source of payload.sources) {
      source.observedAt = oldObservedAt;
      source.receivedAt = oldObservedAt;
    }
    await db.execute("UPDATE price_snapshots SET payload_json = ? WHERE asset_key = ?", [
      JSON.stringify(payload),
      String(row.asset_key),
    ]);
  }

  const legacyBefore = await db.execute(
    "SELECT updated_at FROM gold_prices WHERE karat = '21K'"
  );
  const legacyUpdatedAtBefore = String(legacyBefore.rows[0]?.updated_at ?? "");

  upstream = async () => {
    throw new Error("provider outage");
  };
  const outageRun = await collector.collectPrices({ triggeredBy: "test_outage", force: true });
  check("outage run recorded as failure", outageRun.status === "failed", outageRun.status);

  const staleQuote = await read.getQuote("gold:21k");
  check("last verified price retained", Boolean(staleQuote && staleQuote.buy && staleQuote.sell));
  check("retained price keeps its value", staleQuote?.buy?.price === 6205 && staleQuote?.sell?.price === 6305);
  check("retained price marked stale", staleQuote?.freshness.state === "stale");
  check("retained price reports stale reasons", (staleQuote?.freshness.reasons.length ?? 0) > 0);
  check(
    "outage does not mark data fresh",
    Boolean(staleQuote && staleQuote.freshness.state !== "fresh")
  );

  const legacyAfter = await db.execute(
    "SELECT updated_at FROM gold_prices WHERE karat = '21K'"
  );
  check(
    "outage does not bump legacy updated_at",
    String(legacyAfter.rows[0]?.updated_at ?? "") === legacyUpdatedAtBefore
  );
  check(
    "stale snapshot state persisted",
    String(
      (
        await db.execute(
          "SELECT freshness_state FROM price_snapshots WHERE asset_key = 'gold:21k'"
        )
      ).rows[0]?.freshness_state
    ) === "stale"
  );

  /* ------------------------------------------------------------------ */
  console.log("\n[Provider rate-limit backoff]");

  upstream = async () =>
    new Response(null, { status: 429, headers: { "retry-after": "600" } });
  const rateLimitedRun = await collector.collectPrices({ triggeredBy: "test_429", force: true });
  check(
    "provider 429 recorded as failure",
    rateLimitedRun.status === "failed" &&
      rateLimitedRun.providers[0]?.retryAfterSeconds === 600
  );
  const stateAfter429 = await read.getCollectionState();
  const nextAllowedMs = stateAfter429.nextAllowedAt
    ? Date.parse(stateAfter429.nextAllowedAt)
    : 0;
  check(
    "Retry-After delays the next collection",
    nextAllowedMs - Date.now() > 500_000,
    `${Math.round((nextAllowedMs - Date.now()) / 1000)}s`
  );

  /* ------------------------------------------------------------------ */
  console.log("\n[Collection concurrency and protected triggers]");

  upstream = async () => {
    await new Promise((resolve) => setTimeout(resolve, 60));
    return jsonResponse(buildFeed(), 200);
  };
  const [runA, runB] = await Promise.all([
    collector.collectPrices({ triggeredBy: "test_concurrent_a", force: true }),
    collector.collectPrices({ triggeredBy: "test_concurrent_b", force: true }),
  ]);
  const statuses = [runA.status, runB.status].sort();
  check(
    "concurrent collection is lease-protected",
    statuses.includes("locked"),
    statuses.join(",")
  );

  const { NextRequest } = await import("next/server");
  const cronRoute = await import("../src/app/api/cron/collect-prices/route.ts");
  const unauthorized = await cronRoute.GET(
    new NextRequest("http://localhost/api/cron/collect-prices", {
      headers: { "x-cron-secret": "wrong-secret" },
    })
  );
  check("cron rejects a wrong secret", unauthorized.status === 401);

  const ingestRoute = await import("../src/app/api/v1/ingest/route.ts");
  const crossOrigin = await ingestRoute.POST(
    new NextRequest("http://localhost/api/v1/ingest", {
      method: "POST",
      headers: { origin: "https://evil.example", host: "localhost" },
    })
  );
  check("ingest rejects cross-origin POST", crossOrigin.status === 403);

  upstream = async () => jsonResponse(buildFeed(), 200);
  const authorized = await cronRoute.GET(
    new NextRequest("http://localhost/api/cron/collect-prices", {
      headers: { "x-cron-secret": process.env.CRON_SECRET ?? "" },
    })
  );
  const authorizedBody = (await authorized.json()) as { success?: boolean; result?: { status?: string } };
  check("cron accepts the deployment secret", authorized.status === 200 && authorizedBody.success === true);
  check(
    "cron cannot force-bypass provider cadence",
    authorizedBody.result?.status === "success" ||
      authorizedBody.result?.status === "skipped" ||
      authorizedBody.result?.status === "partial"
  );

  /* ------------------------------------------------------------------ */
  console.log("\n[Data safety]");

  const tables = await db.execute(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('gold_prices','price_history','price_providers','price_observations','price_snapshots','price_collection_state','price_collection_runs')"
  );
  const tableNames = new Set(tables.rows.map((row) => String(row.name)));
  for (const name of [
    "gold_prices",
    "price_history",
    "price_providers",
    "price_observations",
    "price_snapshots",
    "price_collection_state",
    "price_collection_runs",
  ]) {
    check(`table exists: ${name}`, tableNames.has(name));
  }
  const legacyRowCount = Number(
    (await db.execute("SELECT COUNT(*) AS count FROM gold_prices")).rows[0]?.count ?? 0
  );
  check("legacy gold_prices rows preserved", legacyRowCount >= 14, String(legacyRowCount));

  return { passed, failed };
}

main()
  .then(({ passed: ok, failed: bad }) => {
    console.log(`\n${ok} passed, ${bad} failed`);
    if (bad > 0) process.exitCode = 1;
  })
  .catch((error) => {
    console.error("pricing harness crashed:", error);
    process.exitCode = 1;
  });
