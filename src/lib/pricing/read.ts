import { ensureInitialized, getDb } from "@/lib/db";
import { ASSET_DEFINITIONS, assetByKey, assetByLegacyKarat } from "./assets";
import { emptyAssetQuote, deriveAssetQuote, type AggregationContext } from "./aggregator";
import { refreshStoredQuote } from "./collector";
import { pricingConfig } from "./config";
import { readInternationalReference } from "./international";
import type {
  AssetQuote,
  CollectionRunSummary,
  Freshness,
  MarketSnapshot,
  ProviderHealth,
} from "./types";
import { parseIsoTimestamp } from "./validation";

type Row = Record<string, unknown>;

export const PRICING_SCHEMA_VERSION = "1.0";

function parseJsonObject(value: unknown): Record<string, unknown> {
  if (typeof value !== "string" || value.trim() === "") return {};
  try {
    const parsed = JSON.parse(value);
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function loadLastSuccessfulAt(): Promise<string | null> {
  const db = getDb();
  const [providers, state, snapshots] = await Promise.all([
    db.execute("SELECT MAX(last_success_at) AS at FROM price_providers"),
    db.execute("SELECT last_success_at AS at FROM price_collection_state WHERE id = 1"),
    db.execute("SELECT MAX(last_success_at) AS at FROM price_snapshots"),
  ]);
  const values = [providers, state, snapshots]
    .map((result) => (result.rows[0] as Row | undefined)?.at)
    .filter((value): value is string => typeof value === "string" && value !== "");
  if (values.length === 0) return null;
  return values.sort().at(-1) ?? null;
}

export interface LoadedQuotes {
  quotes: Map<string, AssetQuote>;
  context: AggregationContext;
}

/**
 * Loads the current snapshot rows and re-evaluates freshness against the wall
 * clock. A stored price is never assumed fresh just because it was written
 * recently; the provider observation time and last successful collection time
 * decide.
 */
export async function loadCurrentQuotes(nowMs = Date.now()): Promise<LoadedQuotes> {
  await ensureInitialized();
  const db = getDb();
  const config = pricingConfig();
  const lastSuccessAt = await loadLastSuccessfulAt();
  const context: AggregationContext = {
    nowMs,
    lastSuccessAt,
    maxQuoteAgeMs: config.maxQuoteAgeSeconds * 1000,
    maxCollectionAgeMs: config.maxCollectionAgeSeconds * 1000,
  };

  const result = await db.execute("SELECT asset_key, payload_json FROM price_snapshots");
  const stored = new Map<string, AssetQuote>();
  for (const raw of result.rows) {
    const row = raw as Row;
    const assetKey = String(row.asset_key ?? "");
    const payload = parseJsonObject(row.payload_json);
    if (!assetKey || typeof payload.assetKey !== "string") continue;
    stored.set(assetKey, refreshStoredQuote(payload as unknown as AssetQuote, context));
  }

  const quotes = new Map<string, AssetQuote>();
  for (const asset of ASSET_DEFINITIONS) {
    const quote = stored.get(asset.key);
    quotes.set(asset.key, quote ?? emptyAssetQuote(asset, context));
  }

  // If an additive snapshot row was never written (for example immediately
  // after deployment), derive calculated assets from whichever base quotes are
  // available rather than returning a gap.
  for (const asset of ASSET_DEFINITIONS.filter((candidate) => candidate.derivedFrom)) {
    const current = quotes.get(asset.key);
    if (current && current.status !== "unavailable") continue;
    const base = asset.derivedFrom ? quotes.get(asset.derivedFrom) : null;
    if (base && base.status !== "unavailable") {
      quotes.set(asset.key, deriveAssetQuote(asset, base, context));
    }
  }

  return { quotes, context };
}

export async function getMarketSnapshot(nowMs = Date.now()): Promise<MarketSnapshot> {
  const { quotes, context } = await loadCurrentQuotes(nowMs);
  return {
    schemaVersion: PRICING_SCHEMA_VERSION,
    generatedAt: new Date(nowMs).toISOString(),
    lastSuccessfulCollectionAt: context.lastSuccessAt,
    currency: "EGP",
    quotes: ASSET_DEFINITIONS.map((asset) => quotes.get(asset.key) ?? emptyAssetQuote(asset, context)),
  };
}

export async function getQuote(assetKey: string, nowMs = Date.now()): Promise<AssetQuote | null> {
  const asset = assetByKey(assetKey);
  if (!asset) return null;
  const { quotes } = await loadCurrentQuotes(nowMs);
  return quotes.get(asset.key) ?? null;
}

export interface HistoryOptions {
  assetKey?: string | null;
  karat?: string | null;
  direction?: "dealer_buy" | "dealer_sell" | null;
  from?: string | null;
  to?: string | null;
  limit?: number;
}

export interface HistoryResult {
  assetKey: string | null;
  source: "price_observations" | "price_history";
  observations: Array<{
    id: number;
    assetKey: string;
    providerId: string;
    sellerName: string;
    direction: "dealer_buy" | "dealer_sell";
    price: number;
    currency: string;
    unit: string;
    pricePerGramEgp: number;
    observedAt: string | null;
    receivedAt: string;
  }>;
  legacy: Array<{
    karat: string;
    buyPrice: number;
    sellPrice: number;
    unit: string;
    recordedAt: string;
    quoteStatus: string | null;
    freshnessState: string | null;
    confidenceLevel: string | null;
  }>;
}

export async function getPriceHistory(options: HistoryOptions = {}): Promise<HistoryResult> {
  await ensureInitialized();
  const db = getDb();
  const config = pricingConfig();
  const limit = Math.min(
    Math.max(Math.trunc(options.limit ?? 500), 1),
    config.historyMaxRows
  );

  let assetKey = options.assetKey ?? null;
  if (!assetKey && options.karat) {
    assetKey = assetByLegacyKarat(options.karat)?.key ?? null;
  }
  const asset = assetKey ? assetByKey(assetKey) : null;

  const from = options.from ?? null;
  const to = options.to ?? null;
  const direction = options.direction ?? null;

  const where: string[] = [];
  const args: Array<string | number> = [];
  if (asset) {
    where.push("asset_key = ?");
    args.push(asset.key);
  }
  if (direction) {
    where.push("direction = ?");
    args.push(direction);
  }
  if (from) {
    where.push("COALESCE(observed_at, received_at) >= ?");
    args.push(from);
  }
  if (to) {
    where.push("COALESCE(observed_at, received_at) <= ?");
    args.push(to);
  }
  args.push(limit);

  const result = await db.execute(
    `SELECT id, asset_key, provider_id, seller_name, direction, price, currency, unit,
            price_per_gram_egp, observed_at, received_at
       FROM price_observations
      ${where.length > 0 ? `WHERE ${where.join(" AND ")}` : ""}
      ORDER BY COALESCE(observed_at, received_at) DESC, id DESC
      LIMIT ?`,
    args
  );

  const observations = result.rows.map((raw) => {
    const row = raw as Row;
    return {
      id: Number(row.id),
      assetKey: String(row.asset_key),
      providerId: String(row.provider_id),
      sellerName: String(row.seller_name ?? ""),
      direction: (row.direction === "dealer_sell" ? "dealer_sell" : "dealer_buy") as
        | "dealer_buy"
        | "dealer_sell",
      price: Number(row.price),
      currency: String(row.currency ?? "EGP"),
      unit: String(row.unit ?? "gram"),
      pricePerGramEgp: Number(row.price_per_gram_egp),
      observedAt: typeof row.observed_at === "string" ? row.observed_at : null,
      receivedAt: String(row.received_at ?? ""),
    };
  });

  // Compatibility fallback: before the first successful collection the legacy
  // history table still has the site's historical series.
  const legacy: HistoryResult["legacy"] = [];
  if (observations.length === 0) {
    const legacyWhere: string[] = [];
    const legacyArgs: Array<string | number> = [];
    if (asset?.legacyKarat) {
      legacyWhere.push("karat = ?");
      legacyArgs.push(asset.legacyKarat);
    }
    if (from) {
      legacyWhere.push("recorded_at >= ?");
      legacyArgs.push(from);
    }
    if (to) {
      legacyWhere.push("recorded_at <= ?");
      legacyArgs.push(to);
    }
    legacyArgs.push(limit);
    const legacyResult = await db.execute(
      `SELECT karat, buy_price, sell_price, unit, recorded_at, quote_status, freshness_state, confidence_level
         FROM price_history
        ${legacyWhere.length > 0 ? `WHERE ${legacyWhere.join(" AND ")}` : ""}
        ORDER BY recorded_at DESC
        LIMIT ?`,
      legacyArgs
    );
    for (const raw of legacyResult.rows) {
      const row = raw as Row;
      legacy.push({
        karat: String(row.karat),
        buyPrice: Number(row.buy_price),
        sellPrice: Number(row.sell_price),
        unit: String(row.unit ?? "gram"),
        recordedAt: String(row.recorded_at ?? ""),
        quoteStatus: typeof row.quote_status === "string" ? row.quote_status : null,
        freshnessState: typeof row.freshness_state === "string" ? row.freshness_state : null,
        confidenceLevel: typeof row.confidence_level === "string" ? row.confidence_level : null,
      });
    }
  }

  return {
    assetKey: asset?.key ?? null,
    source: observations.length > 0 ? "price_observations" : "price_history",
    observations,
    legacy,
  };
}

export interface CollectionState {
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  consecutiveFailures: number;
  nextAllowedAt: string | null;
  leaseOwner: string | null;
  leaseExpiresAt: string | null;
  lastRunId: string | null;
}

export async function getCollectionState(): Promise<CollectionState> {
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute("SELECT * FROM price_collection_state WHERE id = 1");
  const row = (result.rows[0] as Row | undefined) ?? {};
  return {
    lastAttemptAt: typeof row.last_attempt_at === "string" ? row.last_attempt_at : null,
    lastSuccessAt: typeof row.last_success_at === "string" ? row.last_success_at : null,
    lastError: typeof row.last_error === "string" ? row.last_error : null,
    consecutiveFailures: Number(row.consecutive_failures ?? 0),
    nextAllowedAt: typeof row.next_allowed_at === "string" ? row.next_allowed_at : null,
    leaseOwner: typeof row.lease_owner === "string" ? row.lease_owner : null,
    leaseExpiresAt: typeof row.lease_expires_at === "string" ? row.lease_expires_at : null,
    lastRunId: typeof row.last_run_id === "string" ? row.last_run_id : null,
  };
}

export async function getProviderHealth(): Promise<ProviderHealth[]> {
  await ensureInitialized();
  const db = getDb();
  const since = (() => {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString();
  })();

  const [providers, runs] = await Promise.all([
    db.execute("SELECT * FROM price_providers ORDER BY name ASC"),
    db.execute(
      `SELECT provider_id, COUNT(*) AS count FROM price_collection_runs
        WHERE started_at >= ? AND status != 'skipped'
        GROUP BY provider_id`,
      [since]
    ),
  ]);

  const counts = new Map<string, number>();
  for (const raw of runs.rows) {
    const row = raw as Row;
    counts.set(String(row.provider_id), Number(row.count ?? 0));
  }

  return providers.rows.map((raw) => {
    const row = raw as Row;
    const id = String(row.id);
    return {
      providerId: id,
      name: String(row.name ?? id),
      enabled: Number(row.enabled ?? 0) === 1,
      homepage: String(row.homepage ?? ""),
      license: String(row.license ?? ""),
      lastAttemptAt: typeof row.last_attempt_at === "string" ? row.last_attempt_at : null,
      lastSuccessAt: typeof row.last_success_at === "string" ? row.last_success_at : null,
      lastError: typeof row.last_error === "string" ? row.last_error : null,
      consecutiveFailures: Number(row.consecutive_failures ?? 0),
      refreshIntervalSeconds: Number(row.refresh_interval_seconds ?? 0),
      dailyLimit: row.daily_limit === null || row.daily_limit === undefined ? null : Number(row.daily_limit),
      perMinuteLimit:
        row.per_minute_limit === null || row.per_minute_limit === undefined
          ? null
          : Number(row.per_minute_limit),
      requestsToday: counts.get(id) ?? 0,
      nextAllowedAt: typeof row.last_attempt_at === "string" && Number(row.refresh_interval_seconds ?? 0) > 0
        ? new Date(
            (parseIsoTimestamp(row.last_attempt_at) ?? Date.now()) +
              Number(row.refresh_interval_seconds) * 1000
          ).toISOString()
        : null,
      hasEtag: typeof row.etag === "string" && row.etag !== "",
    };
  });
}

export interface RecentRun {
  id: string;
  providerId: string;
  startedAt: string;
  finishedAt: string | null;
  status: string;
  httpStatus: number | null;
  notModified: boolean;
  error: string | null;
  triggeredBy: string;
  durationMs: number | null;
}

export async function getRecentRuns(limit = 20): Promise<RecentRun[]> {
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute(
    `SELECT * FROM price_collection_runs ORDER BY started_at DESC LIMIT ?`,
    [Math.min(Math.max(limit, 1), 100)]
  );
  return result.rows.map((raw) => {
    const row = raw as Row;
    return {
      id: String(row.id),
      providerId: String(row.provider_id ?? ""),
      startedAt: String(row.started_at ?? ""),
      finishedAt: typeof row.finished_at === "string" ? row.finished_at : null,
      status: String(row.status ?? ""),
      httpStatus: row.http_status === null || row.http_status === undefined ? null : Number(row.http_status),
      notModified: Number(row.not_modified ?? 0) === 1,
      error: typeof row.error === "string" ? row.error : null,
      triggeredBy: String(row.triggered_by ?? ""),
      durationMs: row.duration_ms === null || row.duration_ms === undefined ? null : Number(row.duration_ms),
    };
  });
}

export interface StatusSnapshot {
  schemaVersion: string;
  generatedAt: string;
  lastSuccessfulCollectionAt: string | null;
  collection: CollectionState;
  providers: ProviderHealth[];
  freshness: {
    fresh: number;
    stale: number;
    unavailable: number;
  };
  assets: Array<{
    assetKey: string;
    status: string;
    freshness: Freshness["state"];
    observedAt: string | null;
    providerCount: number;
    sellerCount: number;
    confidence: string;
  }>;
  reference: {
    available: boolean;
    stale: boolean;
    goldPerOzUsd: number;
    silverPerOzUsd: number;
    usdEgp: number;
    updatedAt: string | null;
    note: string;
  };
}

export async function getStatusSnapshot(): Promise<StatusSnapshot> {
  const { quotes, context } = await loadCurrentQuotes();
  const [collection, providers, reference] = await Promise.all([
    getCollectionState(),
    getProviderHealth(),
    readInternationalReference(),
  ]);

  const values = ASSET_DEFINITIONS.map((asset) => quotes.get(asset.key)).filter(
    (quote): quote is AssetQuote => Boolean(quote)
  );

  return {
    schemaVersion: PRICING_SCHEMA_VERSION,
    generatedAt: new Date().toISOString(),
    lastSuccessfulCollectionAt: context.lastSuccessAt,
    collection,
    providers,
    freshness: {
      fresh: values.filter((quote) => quote.freshness.state === "fresh").length,
      stale: values.filter((quote) => quote.freshness.state === "stale").length,
      unavailable: values.filter((quote) => quote.freshness.state === "unavailable").length,
    },
    assets: values.map((quote) => ({
      assetKey: quote.assetKey,
      status: quote.status,
      freshness: quote.freshness.state,
      observedAt: quote.observedAt,
      providerCount: quote.confidence.coverage.providerCount,
      sellerCount: quote.confidence.coverage.sellerCount,
      confidence: quote.confidence.level,
    })),
    reference: {
      available: Boolean(reference),
      stale: reference?.stale ?? true,
      goldPerOzUsd: reference?.goldPerOzUsd ?? 0,
      silverPerOzUsd: reference?.silverPerOzUsd ?? 0,
      usdEgp: reference?.usdEgp ?? 0,
      updatedAt: reference?.updatedAt ?? null,
      note: "International spot/FX reference only. Never an Egyptian dealer quote.",
    },
  };
}

/** True when at least one legacy price is currently fresh. */
export async function marketHasFreshQuotes(): Promise<boolean> {
  const { quotes } = await loadCurrentQuotes();
  return ASSET_DEFINITIONS.some((asset) => quotes.get(asset.key)?.freshness.state === "fresh");
}

/**
 * Returns the pricing freshness flag, or null when no snapshot has ever been
 * written (callers then fall back to the legacy 60-second heuristic).
 */
export async function getPricingFreshnessIndicator(): Promise<boolean | null> {
  const snapshot = await getPricingFreshnessSnapshot();
  return snapshot.state === "legacy" ? null : snapshot.state !== "stale" && snapshot.state !== "unavailable";
}

/**
 * Everything the public UI needs to describe freshness without guessing.
 *
 * The four timestamps are deliberately separate:
 *
 *  - `lastObservedAt` is when the provider said the price was observed.
 *  - `lastSuccessfulCollectionAt` is when our collector last completed a
 *    successful upstream run (including an ETag 304).
 *  - `lastPriceUpdatedAt` is when the stored legacy value actually changed.
 *  - `checkedAt` is when this response was generated, i.e. the browser's
 *    refresh completed. It is NOT a price time.
 *
 * A frontend poll must never advance any of the first three.
 */
export interface PricingFreshnessSnapshot {
  state: "fresh" | "stale" | "unavailable" | "legacy";
  stale: boolean;
  checkedAt: string;
  lastObservedAt: string | null;
  lastSuccessfulCollectionAt: string | null;
  lastCollectionAttemptAt: string | null;
  lastPriceUpdatedAt: string | null;
  nextCollectionAt: string | null;
  collectionRunning: boolean;
  leaseExpiresAt: string | null;
  collectionError: string | null;
  consecutiveFailures: number;
}

export async function getPricingFreshnessSnapshot(
  nowMs = Date.now()
): Promise<PricingFreshnessSnapshot> {
  await ensureInitialized();
  const db = getDb();
  const [{ quotes }, collection, snapshotCountResult] = await Promise.all([
    loadCurrentQuotes(nowMs),
    getCollectionState(),
    db.execute("SELECT COUNT(*) AS count FROM price_snapshots"),
  ]);

  const values = ASSET_DEFINITIONS.map((asset) => quotes.get(asset.key)).filter(
    (quote): quote is AssetQuote => Boolean(quote)
  );

  const observed = values
    .map((quote) => quote.observedAt)
    .filter((value): value is string => typeof value === "string" && value !== "")
    .sort();

  const legacyUpdateResult = await db.execute("SELECT MAX(updated_at) AS at FROM gold_prices");
  const lastPriceUpdatedAt =
    typeof (legacyUpdateResult.rows[0] as Row | undefined)?.at === "string"
      ? String((legacyUpdateResult.rows[0] as Row).at)
      : null;

  const hasSnapshots = Number((snapshotCountResult.rows[0] as Row | undefined)?.count ?? 0) > 0;
  const freshCount = values.filter((quote) => quote.freshness.state === "fresh").length;
  const staleCount = values.filter((quote) => quote.freshness.state === "stale").length;

  const state: PricingFreshnessSnapshot["state"] = !hasSnapshots
    ? "legacy"
    : freshCount > 0
      ? "fresh"
      : staleCount > 0
        ? "stale"
        : "unavailable";

  const leaseMs = collection.leaseExpiresAt
    ? (parseIsoTimestamp(collection.leaseExpiresAt) ?? 0)
    : 0;

  return {
    state,
    stale: state !== "fresh" && state !== "legacy",
    checkedAt: new Date(nowMs).toISOString(),
    lastObservedAt: observed.at(-1) ?? null,
    lastSuccessfulCollectionAt: collection.lastSuccessAt,
    lastCollectionAttemptAt: collection.lastAttemptAt,
    lastPriceUpdatedAt,
    nextCollectionAt: collection.nextAllowedAt,
    collectionRunning: leaseMs > nowMs,
    leaseExpiresAt: collection.leaseExpiresAt,
    collectionError: collection.lastError,
    consecutiveFailures: collection.consecutiveFailures,
  };
}

/** The last collection summary stored by a run (not a provider quote). */
export async function lastCollectionSummary(): Promise<CollectionRunSummary | null> {
  const runs = await getRecentRuns(1);
  if (runs.length === 0) return null;
  const run = runs[0];
  return {
    runId: run.id,
    startedAt: run.startedAt,
    finishedAt: run.finishedAt ?? run.startedAt,
    status:
      run.status === "success"
        ? "success"
        : run.status === "not_modified"
          ? "success"
          : run.status === "failed"
            ? "failed"
            : "skipped",
    triggeredBy: run.triggeredBy,
    providers: [],
    quotesUpdated: 0,
    legacyRowsUpdated: 0,
  };
}
