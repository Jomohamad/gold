import { randomUUID } from "node:crypto";
import { ensureInitialized, getDb } from "@/lib/db";
import {
  ASSET_DEFINITIONS,
  roundPrice,
} from "./assets";
import { aggregateAssetQuote, deriveAssetQuote, emptyAssetQuote, type AggregationContext } from "./aggregator";
import { DALEELAK_PROVIDER_ID, type ParsedProviderFeed } from "./daleelak-parse";
import { fetchDaleelakFeed } from "./daleelak";
import { PRICING_PROVIDERS, pricingConfig, type PricingRuntimeConfig } from "./config";
import { ensureInternationalReference } from "./international";
import { combineConfidence, computeConfidence, computeFreshness } from "./validation";
import type {
  AssetQuote,
  CollectionRunSummary,
  NormalizedObservation,
  ObservationRejection,
  ProviderDefinition,
  SourceReference,
} from "./types";

type Row = Record<string, unknown>;

interface CollectionOptions {
  triggeredBy?: string;
  force?: boolean;
  providerId?: string;
}

interface ProviderRunResult {
  providerId: string;
  status: "success" | "not_modified" | "failed" | "skipped";
  httpStatus: number | null;
  observationsAccepted: number;
  observationsRejected: number;
  error: string | null;
  retryAfterSeconds: number | null;
}

interface ProviderRow {
  id: string;
  enabled: number;
  refresh_interval_seconds: number;
  daily_limit: number | null;
  per_minute_limit: number | null;
  last_attempt_at: string | null;
  last_success_at: string | null;
  last_error: string | null;
  consecutive_failures: number;
  etag: string | null;
  last_modified: string | null;
}

function nowIso(): string {
  return new Date().toISOString();
}

function parseMs(value: unknown): number | null {
  if (typeof value !== "string" || value === "") return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

function startOfUtcDayIso(nowMs = Date.now()): string {
  const date = new Date(nowMs);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())).toISOString();
}

async function ensureProviderRows(): Promise<void> {
  const db = getDb();
  const stmts = PRICING_PROVIDERS.map((provider) => ({
    sql: `INSERT INTO price_providers
            (id, name, homepage, license, enabled, refresh_interval_seconds, daily_limit,
             per_minute_limit, max_quote_age_seconds, max_collection_age_seconds, updated_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          ON CONFLICT(id) DO UPDATE SET
            name = excluded.name,
            homepage = excluded.homepage,
            license = excluded.license,
            enabled = excluded.enabled,
            refresh_interval_seconds = excluded.refresh_interval_seconds,
            daily_limit = excluded.daily_limit,
            per_minute_limit = excluded.per_minute_limit,
            max_quote_age_seconds = excluded.max_quote_age_seconds,
            max_collection_age_seconds = excluded.max_collection_age_seconds,
            updated_at = excluded.updated_at`,
    args: [
      provider.id,
      provider.name,
      provider.homepage,
      provider.license,
      provider.enabled ? 1 : 0,
      provider.refreshIntervalSeconds,
      provider.dailyLimit,
      provider.perMinuteLimit,
      provider.maxQuoteAgeSeconds,
      provider.maxCollectionAgeSeconds,
      nowIso(),
    ],
  }));
  await db.batch(stmts, "write");
}

async function ensureStateRow(): Promise<void> {
  const db = getDb();
  await db.execute(
    `INSERT OR IGNORE INTO price_collection_state (id, updated_at) VALUES (1, ?)`,
    [nowIso()]
  );
}

async function loadProviderRow(providerId: string): Promise<ProviderRow | null> {
  const db = getDb();
  const result = await db.execute("SELECT * FROM price_providers WHERE id = ?", [providerId]);
  const row = result.rows[0] as Row | undefined;
  if (!row) return null;
  return {
    id: String(row.id),
    enabled: Number(row.enabled ?? 0),
    refresh_interval_seconds: Number(row.refresh_interval_seconds ?? 300),
    daily_limit: row.daily_limit === null || row.daily_limit === undefined ? null : Number(row.daily_limit),
    per_minute_limit:
      row.per_minute_limit === null || row.per_minute_limit === undefined
        ? null
        : Number(row.per_minute_limit),
    last_attempt_at: typeof row.last_attempt_at === "string" ? row.last_attempt_at : null,
    last_success_at: typeof row.last_success_at === "string" ? row.last_success_at : null,
    last_error: typeof row.last_error === "string" ? row.last_error : null,
    consecutive_failures: Number(row.consecutive_failures ?? 0),
    etag: typeof row.etag === "string" ? row.etag : null,
    last_modified: typeof row.last_modified === "string" ? row.last_modified : null,
  };
}

async function countProviderRequestsSince(providerId: string, sinceIso: string): Promise<number> {
  const db = getDb();
  const result = await db.execute(
    `SELECT COUNT(*) AS count FROM price_collection_runs
      WHERE provider_id = ? AND started_at >= ? AND status != 'skipped'`,
    [providerId, sinceIso]
  );
  return Number((result.rows[0] as Row | undefined)?.count ?? 0);
}

async function providerIsDue(
  provider: ProviderDefinition,
  row: ProviderRow,
  config: PricingRuntimeConfig,
  nowMs: number
): Promise<{ due: boolean; reason?: string }> {
  if (!row.enabled) return { due: false, reason: "provider_disabled" };

  const lastAttemptMs = parseMs(row.last_attempt_at);
  if (lastAttemptMs !== null && nowMs - lastAttemptMs < provider.refreshIntervalSeconds * 1000) {
    return { due: false, reason: "refresh_interval_not_elapsed" };
  }

  if (provider.dailyLimit !== null) {
    const used = await countProviderRequestsSince(provider.id, startOfUtcDayIso(nowMs));
    if (used >= provider.dailyLimit) return { due: false, reason: "daily_limit_reached" };
  }

  if (provider.perMinuteLimit !== null) {
    const used = await countProviderRequestsSince(provider.id, new Date(nowMs - 60_000).toISOString());
    if (used >= provider.perMinuteLimit) return { due: false, reason: "per_minute_limit_reached" };
  }

  // Collection interval is a global floor even when a provider allows faster
  // refresh; it keeps our polling cadence predictable and provider-friendly.
  const lastSuccessMs = parseMs(row.last_success_at);
  if (
    lastSuccessMs !== null &&
    nowMs - lastSuccessMs < config.collectionIntervalSeconds * 1000
  ) {
    return { due: false, reason: "collection_interval_not_elapsed" };
  }

  return { due: true };
}

async function acquireLease(runId: string, leaseSeconds: number): Promise<boolean> {
  const db = getDb();
  const now = nowIso();
  const expires = new Date(Date.now() + leaseSeconds * 1000).toISOString();
  const result = await db.execute(
    `UPDATE price_collection_state
        SET lease_owner = ?, lease_expires_at = ?, updated_at = ?
      WHERE id = 1
        AND (lease_expires_at IS NULL OR lease_expires_at < ? OR lease_owner = ?)`,
    [runId, expires, now, now, runId]
  );
  return Number(result.rowsAffected ?? 0) > 0;
}

async function releaseLease(runId: string): Promise<void> {
  const db = getDb();
  await db.execute(
    `UPDATE price_collection_state
        SET lease_owner = NULL, lease_expires_at = NULL, updated_at = ?
      WHERE id = 1 AND lease_owner = ?`,
    [nowIso(), runId]
  );
}

async function recordRunStart(runId: string, providerId: string, triggeredBy: string): Promise<void> {
  const db = getDb();
  await db.execute(
    `INSERT INTO price_collection_runs
       (id, provider_id, started_at, status, triggered_by)
     VALUES (?, ?, ?, 'running', ?)`,
    [runId, providerId, nowIso(), triggeredBy]
  );
}

async function recordRunFinish(
  runId: string,
  providerId: string,
  patch: {
    status: string;
    httpStatus: number | null;
    notModified: boolean;
    accepted: number;
    rejected: number;
    error: string | null;
    durationMs: number;
  }
): Promise<void> {
  const db = getDb();
  await db.execute(
    `UPDATE price_collection_runs
        SET finished_at = ?, status = ?, http_status = ?, not_modified = ?,
            observations_accepted = ?, observations_rejected = ?, error = ?, duration_ms = ?
      WHERE id = ? AND provider_id = ?`,
    [
      nowIso(),
      patch.status,
      patch.httpStatus,
      patch.notModified ? 1 : 0,
      patch.accepted,
      patch.rejected,
      patch.error,
      patch.durationMs,
      runId,
      providerId,
    ]
  );
}

async function markProviderAttempt(
  providerId: string,
  outcome: {
    success: boolean;
    error: string | null;
    etag: string | null;
    lastModified: string | null;
    notModified: boolean;
  }
): Promise<void> {
  const db = getDb();
  const now = nowIso();
  if (outcome.success) {
    await db.execute(
      `UPDATE price_providers
          SET last_attempt_at = ?, last_success_at = ?, last_error = NULL,
              consecutive_failures = 0, etag = COALESCE(?, etag),
              last_modified = COALESCE(?, last_modified), updated_at = ?
        WHERE id = ?`,
      [
        now,
        outcome.notModified ? now : now,
        outcome.etag,
        outcome.lastModified,
        now,
        providerId,
      ]
    );
  } else {
    await db.execute(
      `UPDATE price_providers
          SET last_attempt_at = ?, last_error = ?, consecutive_failures = consecutive_failures + 1,
              updated_at = ?
        WHERE id = ?`,
      [now, outcome.error ?? "unknown_error", now, providerId]
    );
  }
}

async function loadLatestObservations(): Promise<NormalizedObservation[]> {
  const db = getDb();
  const result = await db.execute(
    `SELECT o.* FROM price_observations o
       JOIN (
         SELECT MAX(id) AS id FROM price_observations
          GROUP BY provider_id, asset_key, seller_id, direction
       ) latest ON latest.id = o.id
      ORDER BY o.asset_key, o.direction, o.id`
  );

  return result.rows.map((row) => {
    const record = row as Row;
    const metadata = parseJsonObject(record.metadata_json);
    return {
      providerId: String(record.provider_id),
      providerName: String(metadata.providerName ?? record.provider_id),
      assetKey: String(record.asset_key),
      sourceAssetId: String(record.source_asset_id),
      sellerId: String(record.seller_id ?? ""),
      sellerName: String(record.seller_name ?? ""),
      direction: record.direction === "dealer_sell" ? "dealer_sell" : "dealer_buy",
      price: Number(record.price),
      currency: String(record.currency ?? "EGP"),
      unit: record.unit === "coin" || record.unit === "ounce" ? record.unit : "gram",
      pricePerGramEgp: Number(record.price_per_gram_egp),
      observedAt: typeof record.observed_at === "string" ? record.observed_at : null,
      receivedAt: String(record.received_at ?? nowIso()),
      sourceUrl: String(record.source_url ?? ""),
      providerFreshness:
        record.provider_freshness === "fresh" ||
        record.provider_freshness === "stale" ||
        record.provider_freshness === "unavailable"
          ? record.provider_freshness
          : null,
      providerConfidence:
        record.provider_confidence === "high" ||
        record.provider_confidence === "normal" ||
        record.provider_confidence === "low" ||
        record.provider_confidence === "none"
          ? record.provider_confidence
          : null,
      metadata,
    };
  });
}

function parseJsonObject(value: unknown): Record<string, unknown> {
  if (typeof value !== "string" || value.trim() === "") return {};
  try {
    const parsed = JSON.parse(value);
    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

async function persistObservations(
  feed: ParsedProviderFeed,
  provider: ProviderDefinition
): Promise<{ inserted: number; refreshed: number }> {
  if (feed.observations.length === 0) return { inserted: 0, refreshed: 0 };
  const db = getDb();

  const latestResult = await db.execute(
    `SELECT id, provider_id, asset_key, seller_id, direction, price, unit, currency
       FROM price_observations
      WHERE id IN (
        SELECT MAX(id) FROM price_observations
         GROUP BY provider_id, asset_key, seller_id, direction
      )`
  );
  const latest = new Map<string, Row>();
  for (const raw of latestResult.rows) {
    const row = raw as Row;
    latest.set(
      observationKey(
        String(row.provider_id),
        String(row.asset_key),
        String(row.seller_id),
        row.direction === "dealer_sell" ? "dealer_sell" : "dealer_buy"
      ),
      row
    );
  }

  const statements: Array<{ sql: string; args: Array<string | number | null> }> = [];
  let inserted = 0;
  let refreshed = 0;

  for (const observation of feed.observations) {
    const key = observationKey(
      observation.providerId,
      observation.assetKey,
      observation.sellerId,
      observation.direction
    );
    const previous = latest.get(key);
    const metadata = JSON.stringify({
      ...observation.metadata,
      providerName: provider.name,
    });

    if (
      previous &&
      Number(previous.price) === observation.price &&
      String(previous.unit) === observation.unit &&
      String(previous.currency) === observation.currency
    ) {
      // Same quote republished: refresh timestamps in place. This keeps the
      // observation history free of duplicate unchanged rows.
      statements.push({
        sql: `UPDATE price_observations
                 SET observed_at = ?, received_at = ?, provider_freshness = ?,
                     provider_confidence = ?, metadata_json = ?
               WHERE id = ?`,
        args: [
          observation.observedAt,
          observation.receivedAt,
          observation.providerFreshness,
          observation.providerConfidence,
          metadata,
          Number(previous.id),
        ],
      });
      refreshed += 1;
      continue;
    }

    statements.push({
      sql: `INSERT INTO price_observations
              (provider_id, asset_key, source_asset_id, seller_id, seller_name, direction,
               price, currency, unit, price_per_gram_egp, observed_at, received_at,
               source_url, provider_freshness, provider_confidence, metadata_json)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        observation.providerId,
        observation.assetKey,
        observation.sourceAssetId,
        observation.sellerId,
        observation.sellerName,
        observation.direction,
        observation.price,
        observation.currency,
        observation.unit,
        observation.pricePerGramEgp,
        observation.observedAt,
        observation.receivedAt,
        observation.sourceUrl,
        observation.providerFreshness,
        observation.providerConfidence,
        metadata,
      ],
    });
    inserted += 1;
  }

  if (statements.length > 0) await db.batch(statements, "write");
  return { inserted, refreshed };
}

function observationKey(
  providerId: string,
  assetKey: string,
  sellerId: string,
  direction: string
): string {
  return `${providerId}|${assetKey}|${sellerId}|${direction}`;
}

async function collectFromProvider(
  provider: ProviderDefinition,
  row: ProviderRow,
  runId: string,
  triggeredBy: string,
  config: PricingRuntimeConfig,
  force: boolean
): Promise<ProviderRunResult> {
  const due = force ? { due: true as const } : await providerIsDue(provider, row, config, Date.now());
  if (!due.due) {
    return {
      providerId: provider.id,
      status: "skipped",
      httpStatus: null,
      observationsAccepted: 0,
      observationsRejected: 0,
      error: due.reason ?? "not_due",
      retryAfterSeconds: null,
    };
  }

  await recordRunStart(runId, provider.id, triggeredBy);

  const db = getDb();
  const hasObservations =
    Number(
      (
        await db.execute(
          "SELECT COUNT(*) AS count FROM price_observations WHERE provider_id = ?",
          [provider.id]
        )
      ).rows[0]?.count ?? 0
    ) > 0;

  if (provider.id !== DALEELAK_PROVIDER_ID) {
    await recordRunFinish(runId, provider.id, {
      status: "skipped",
      httpStatus: null,
      notModified: false,
      accepted: 0,
      rejected: 0,
      error: "no_adapter_registered",
      durationMs: 0,
    });
    return {
      providerId: provider.id,
      status: "skipped",
      httpStatus: null,
      observationsAccepted: 0,
      observationsRejected: 0,
      error: "no_adapter_registered",
      retryAfterSeconds: null,
    };
  }

  const outcome = await fetchDaleelakFeed(
    { etag: row.etag, lastModified: row.last_modified },
    { conditional: !force && hasObservations }
  );

  if (outcome.kind === "failed") {
    await markProviderAttempt(provider.id, {
      success: false,
      error: outcome.error,
      etag: outcome.etag,
      lastModified: outcome.lastModified,
      notModified: false,
    });
    await recordRunFinish(runId, provider.id, {
      status: "failed",
      httpStatus: outcome.httpStatus,
      notModified: false,
      accepted: 0,
      rejected: 0,
      error: outcome.error,
      durationMs: outcome.durationMs,
    });
    return {
      providerId: provider.id,
      status: "failed",
      httpStatus: outcome.httpStatus,
      observationsAccepted: 0,
      observationsRejected: 0,
      error: outcome.error,
      retryAfterSeconds: outcome.retryAfterSeconds,
    };
  }

  if (outcome.kind === "not_modified") {
    await markProviderAttempt(provider.id, {
      success: true,
      error: null,
      etag: outcome.etag,
      lastModified: outcome.lastModified,
      notModified: true,
    });
    await recordRunFinish(runId, provider.id, {
      status: "not_modified",
      httpStatus: 304,
      notModified: true,
      accepted: 0,
      rejected: 0,
      error: null,
      durationMs: outcome.durationMs,
    });
    return {
      providerId: provider.id,
      status: "not_modified",
      httpStatus: 304,
      observationsAccepted: 0,
      observationsRejected: 0,
      error: null,
      retryAfterSeconds: null,
    };
  }

  const feed = outcome.feed;
  if (!feed) {
    await markProviderAttempt(provider.id, {
      success: false,
      error: "missing_feed",
      etag: outcome.etag,
      lastModified: outcome.lastModified,
      notModified: false,
    });
    await recordRunFinish(runId, provider.id, {
      status: "failed",
      httpStatus: outcome.httpStatus,
      notModified: false,
      accepted: 0,
      rejected: 0,
      error: "missing_feed",
      durationMs: outcome.durationMs,
    });
    return {
      providerId: provider.id,
      status: "failed",
      httpStatus: outcome.httpStatus,
      observationsAccepted: 0,
      observationsRejected: 0,
      error: "missing_feed",
      retryAfterSeconds: null,
    };
  }

  await persistObservations(feed, provider);
  await markProviderAttempt(provider.id, {
    success: true,
    error: null,
    etag: outcome.etag,
    lastModified: outcome.lastModified,
    notModified: false,
  });
  await recordRunFinish(runId, provider.id, {
    status: "success",
    httpStatus: outcome.httpStatus,
    notModified: false,
    accepted: feed.observations.length,
    rejected: feed.rejections.length,
    error: feed.warnings.length > 0 ? feed.warnings.join(",") : null,
    durationMs: outcome.durationMs,
  });

  return {
    providerId: provider.id,
    status: "success",
    httpStatus: outcome.httpStatus,
    observationsAccepted: feed.observations.length,
    observationsRejected: feed.rejections.length,
    error: null,
    retryAfterSeconds: null,
  };
}

async function latestProviderSuccess(): Promise<string | null> {
  const db = getDb();
  const result = await db.execute(
    "SELECT MAX(last_success_at) AS last_success_at FROM price_providers"
  );
  const value = (result.rows[0] as Row | undefined)?.last_success_at;
  return typeof value === "string" && value !== "" ? value : null;
}

interface AggregationResult {
  quotes: Map<string, AssetQuote>;
  context: AggregationContext;
}

async function aggregateCurrentObservations(
  config: PricingRuntimeConfig
): Promise<AggregationResult> {
  const reference = await ensureInternationalReference();
  const lastSuccessAt = await latestProviderSuccess();
  const nowMs = Date.now();

  const context: AggregationContext = {
    nowMs,
    lastSuccessAt,
    maxQuoteAgeMs: config.maxQuoteAgeSeconds * 1000,
    maxCollectionAgeMs: config.maxCollectionAgeSeconds * 1000,
    goldReferencePerGramEgp: reference && !reference.stale ? reference.goldPerGramEgp : null,
    silverReferencePerGramEgp: reference && !reference.stale ? reference.silverPerGramEgp : null,
    goldPerOzUsd: reference?.goldPerOzUsd ?? null,
    usdEgp: reference?.usdEgp ?? null,
    statisticalDeviationPct: config.statisticalDeviationPct,
  };

  const observations = await loadLatestObservations();
  const rejections: ObservationRejection[] = [];
  const quotes = new Map<string, AssetQuote>();

  // First pass: direct assets.
  for (const asset of ASSET_DEFINITIONS.filter((candidate) => !candidate.derivedFrom)) {
    quotes.set(asset.key, aggregateAssetQuote(asset, observations, rejections, context));
  }

  // Second pass: derived assets, from a verified base quote.
  for (const asset of ASSET_DEFINITIONS.filter((candidate) => candidate.derivedFrom)) {
    const base = asset.derivedFrom ? quotes.get(asset.derivedFrom) : null;
    quotes.set(
      asset.key,
      base ? deriveAssetQuote(asset, base, context) : emptyAssetQuote(asset, context)
    );
  }

  return { quotes, context };
}

async function loadStoredSnapshots(): Promise<Map<string, AssetQuote>> {
  const db = getDb();
  const result = await db.execute("SELECT asset_key, payload_json FROM price_snapshots");
  const stored = new Map<string, AssetQuote>();
  for (const raw of result.rows) {
    const row = raw as Row;
    const assetKey = String(row.asset_key ?? "");
    const payload = parseJsonObject(row.payload_json);
    if (!assetKey || typeof payload.assetKey !== "string") continue;
    stored.set(assetKey, payload as unknown as AssetQuote);
  }
  return stored;
}

function maxReceivedAt(sources: readonly SourceReference[]): string | null {
  let latest: string | null = null;
  let latestMs = -Infinity;
  for (const source of sources) {
    const ms = parseMs(source.receivedAt);
    if (ms !== null && ms > latestMs) {
      latestMs = ms;
      latest = source.receivedAt;
    }
  }
  return latest;
}

/**
 * Recomputes freshness/confidence for a stored snapshot at read/collection time.
 * This is what stops a price collected days ago from still being labelled fresh
 * during a provider outage.
 */
export function refreshStoredQuote(quote: AssetQuote, context: AggregationContext): AssetQuote {
  const freshness = computeFreshness({
    observedAt: quote.observedAt,
    receivedAt: maxReceivedAt(quote.sources),
    providerFreshness: null,
    lastSuccessAt: context.lastSuccessAt,
    nowMs: context.nowMs,
    maxQuoteAgeMs: context.maxQuoteAgeMs,
    maxCollectionAgeMs: context.maxCollectionAgeMs,
  });

  const refreshSide = (side: AssetQuote["buy"]): AssetQuote["buy"] => {
    if (!side) return null;
    const sideFreshness = computeFreshness({
      observedAt: side.observedAt,
      receivedAt: maxReceivedAt(side.sources),
      providerFreshness: null,
      lastSuccessAt: context.lastSuccessAt,
      nowMs: context.nowMs,
      maxQuoteAgeMs: context.maxQuoteAgeMs,
      maxCollectionAgeMs: context.maxCollectionAgeMs,
    });
    return {
      ...side,
      lastSuccessfulAt: context.lastSuccessAt,
      freshness: sideFreshness,
      confidence: computeConfidence({
        coverage: side.confidence.coverage,
        freshness: sideFreshness,
      }),
    };
  };

  const buy = refreshSide(quote.buy);
  const sell = refreshSide(quote.sell);
  const confidence = combineConfidence(buy?.confidence ?? null, sell?.confidence ?? null, freshness, quote.invertedSpread);

  return {
    ...quote,
    buy,
    sell,
    observedAt: quote.observedAt,
    lastSuccessfulAt: context.lastSuccessAt,
    freshness,
    confidence,
  };
}

async function persistSnapshots(quotes: Map<string, AssetQuote>, context: AggregationContext): Promise<number> {
  const db = getDb();
  const stored = await loadStoredSnapshots();
  const statements: Array<{ sql: string; args: Array<string | number | null> }> = [];
  let updated = 0;

  for (const asset of ASSET_DEFINITIONS) {
    const fresh = quotes.get(asset.key) ?? emptyAssetQuote(asset, context);
    let chosen = fresh;

    if (fresh.status === "unavailable") {
      const previous = stored.get(asset.key);
      if (previous) {
        // Keep the last verified value; only its freshness/confidence changes.
        chosen = refreshStoredQuote(previous, context);
      }
    }

    quotes.set(asset.key, chosen);

    const payload = JSON.stringify(chosen);
    const args: Array<string | number | null> = [
      asset.key,
      asset.kind,
      chosen.status,
      chosen.methodology,
      chosen.buy?.price ?? null,
      chosen.sell?.price ?? null,
      "EGP",
      chosen.unit,
      chosen.observedAt,
      chosen.lastSuccessfulAt,
      chosen.freshness.state,
      chosen.confidence.level,
      chosen.confidence.score,
      chosen.confidence.coverage.providerCount,
      chosen.confidence.coverage.sellerCount,
      chosen.confidence.coverage.observationCount,
      payload,
      nowIso(),
    ];

    statements.push({
      sql: `INSERT INTO price_snapshots
              (asset_key, kind, status, methodology, buy_price, sell_price, currency, unit,
               observed_at, last_success_at, freshness_state, confidence_level, confidence_score,
               provider_count, seller_count, observation_count, payload_json, updated_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON CONFLICT(asset_key) DO UPDATE SET
              kind = excluded.kind,
              status = excluded.status,
              methodology = excluded.methodology,
              buy_price = excluded.buy_price,
              sell_price = excluded.sell_price,
              currency = excluded.currency,
              unit = excluded.unit,
              observed_at = excluded.observed_at,
              last_success_at = excluded.last_success_at,
              freshness_state = excluded.freshness_state,
              confidence_level = excluded.confidence_level,
              confidence_score = excluded.confidence_score,
              provider_count = excluded.provider_count,
              seller_count = excluded.seller_count,
              observation_count = excluded.observation_count,
              payload_json = excluded.payload_json,
              updated_at = excluded.updated_at`,
      args,
    });
    updated += 1;
  }

  if (statements.length > 0) await db.batch(statements, "write");
  return updated;
}

function legacyUnitFor(assetKey: string): string {
  return assetKey.startsWith("gold:") &&
    ["gold:pound", "gold:half_pound", "gold:quarter_pound", "gold:ounce"].includes(assetKey)
    ? "coin"
    : "gram";
}

/**
 * Updates the legacy `gold_prices` / `price_history` contract used by the
 * existing UI. Only fresh, verified quotes are written, so an outage can never
 * make old data look updated.
 */
async function updateLegacyTables(quotes: Map<string, AssetQuote>): Promise<number> {
  const db = getDb();
  const now = nowIso();
  const updates: Array<{ sql: string; args: Array<string | number | null> }> = [];
  const history: Array<{ sql: string; args: Array<string | number | null> }> = [];
  let updated = 0;

  const [currentResult, lastHistoryResult] = await Promise.all([
    db.execute("SELECT karat, buy_price, sell_price, unit FROM gold_prices"),
    db.execute(
      "SELECT karat, buy_price, sell_price FROM price_history WHERE id IN (SELECT MAX(id) FROM price_history GROUP BY karat)"
    ),
  ]);

  const currentPrices = new Map<string, { buy: number; sell: number; unit: string }>();
  for (const raw of currentResult.rows) {
    const row = raw as Row;
    currentPrices.set(String(row.karat), {
      buy: Number(row.buy_price),
      sell: Number(row.sell_price),
      unit: String(row.unit ?? ""),
    });
  }

  const lastHistory = new Map<string, { buy: number; sell: number }>();
  for (const raw of lastHistoryResult.rows) {
    const row = raw as Row;
    lastHistory.set(String(row.karat), {
      buy: Number(row.buy_price),
      sell: Number(row.sell_price),
    });
  }

  for (const asset of ASSET_DEFINITIONS) {
    if (!asset.legacyKarat) continue;
    const quote = quotes.get(asset.key);
    if (!quote || quote.freshness.state !== "fresh") continue;
    if (!quote.buy || !quote.sell) continue;
    if (quote.buy.price > quote.sell.price) continue;

    const buy = roundPrice(quote.buy.price);
    const sell = roundPrice(quote.sell.price);
    const unit = legacyUnitFor(asset.key);

    // `gold_prices.updated_at` is the "stored price changed" timestamp the UI
    // shows. A collection that returns the same value must not advance it: that
    // would make an unchanged price look newer than it is.
    const current = currentPrices.get(asset.legacyKarat);
    const priceChanged =
      !current ||
      Math.abs(current.buy - buy) > 0.01 ||
      Math.abs(current.sell - sell) > 0.01 ||
      current.unit !== unit;

    if (priceChanged) {
      updates.push({
        sql: `UPDATE gold_prices
                 SET buy_price = ?, sell_price = ?, unit = ?, updated_at = ?
               WHERE karat = ?`,
        args: [buy, sell, unit, now, asset.legacyKarat],
      });
      updated += 1;
    }

    // History is an event log, not a heartbeat: a row is appended only when a
    // price actually changes. Repeated identical collections never add rows.
    const previous = lastHistory.get(asset.legacyKarat);
    const changed =
      !previous ||
      Math.abs(previous.buy - buy) > 0.01 ||
      Math.abs(previous.sell - sell) > 0.01;
    if (changed) {
      history.push({
        sql: `INSERT INTO price_history
                (karat, buy_price, sell_price, unit, recorded_at, source_provider,
                 methodology, quote_status, freshness_state, confidence_level)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        args: [
          asset.legacyKarat,
          buy,
          sell,
          unit,
          now,
          quote.sources.map((source) => source.providerId).filter((value, index, all) => all.indexOf(value) === index).join(","),
          quote.methodology,
          quote.status,
          quote.freshness.state,
          quote.confidence.level,
        ],
      });
    }
  }

  if (updates.length > 0) await db.batch(updates, "write");
  if (history.length > 0) await db.batch(history, "write");
  return updated;
}

async function updateCollectionState(patch: {
  lastAttemptAt: string;
  lastSuccessAt: string | null;
  lastError: string | null;
  success: boolean;
  runId: string;
  nextAllowedAt: string;
}): Promise<void> {
  const db = getDb();
  await db.execute(
    `UPDATE price_collection_state
        SET last_attempt_at = ?, last_success_at = COALESCE(?, last_success_at),
            last_error = ?, consecutive_failures = CASE WHEN ? THEN 0 ELSE consecutive_failures + 1 END,
            last_run_id = ?, next_allowed_at = ?, updated_at = ?
      WHERE id = 1`,
    [
      patch.lastAttemptAt,
      patch.lastSuccessAt,
      patch.lastError,
      patch.success ? 1 : 0,
      patch.runId,
      patch.nextAllowedAt,
      nowIso(),
    ]
  );
}

/**
 * Centralised collection entry point. At most one collection runs at a time
 * across instances thanks to the database lease; per-provider cadence and
 * documented limits are enforced before any upstream request.
 */
export async function collectPrices(options: CollectionOptions = {}): Promise<CollectionRunSummary> {
  const config = pricingConfig();
  const triggeredBy = options.triggeredBy ?? "manual";
  const runId = randomUUID();
  const startedAt = nowIso();

  if (!config.collectionEnabled) {
    return {
      runId,
      startedAt,
      finishedAt: nowIso(),
      status: "skipped",
      triggeredBy,
      providers: [],
      quotesUpdated: 0,
      legacyRowsUpdated: 0,
      message: "collection_disabled",
    };
  }

  await ensureInitialized();
  await ensureProviderRows();
  await ensureStateRow();

  const db = getDb();
  const stateResult = await db.execute(
    "SELECT next_allowed_at, lease_expires_at FROM price_collection_state WHERE id = 1"
  );
  const state = (stateResult.rows[0] as Row | undefined) ?? {};
  const nextAllowedMs = parseMs(state.next_allowed_at);
  if (!options.force && nextAllowedMs !== null && nextAllowedMs > Date.now()) {
    return {
      runId,
      startedAt,
      finishedAt: nowIso(),
      status: "skipped",
      triggeredBy,
      providers: [],
      quotesUpdated: 0,
      legacyRowsUpdated: 0,
      message: "collection_interval_not_elapsed",
    };
  }

  const leaseAcquired = await acquireLease(runId, config.leaseSeconds);
  if (!leaseAcquired) {
    return {
      runId,
      startedAt,
      finishedAt: nowIso(),
      status: "locked",
      triggeredBy,
      providers: [],
      quotesUpdated: 0,
      legacyRowsUpdated: 0,
      message: "another_collection_is_running",
    };
  }

  const results: ProviderRunResult[] = [];

  try {
    const providers = PRICING_PROVIDERS.filter(
      (provider) => !options.providerId || provider.id === options.providerId
    );

    for (const provider of providers) {
      const row = await loadProviderRow(provider.id);
      if (!row) {
        results.push({
          providerId: provider.id,
          status: "skipped",
          httpStatus: null,
          observationsAccepted: 0,
          observationsRejected: 0,
          error: "provider_row_missing",
          retryAfterSeconds: null,
        });
        continue;
      }
      results.push(
        await collectFromProvider(provider, row, runId, triggeredBy, config, options.force === true)
      );
    }

    const anySuccess = results.some(
      (result) => result.status === "success" || result.status === "not_modified"
    );

    // Recompute snapshots even when every provider failed: this is how stored
    // values get marked stale as time passes, without inventing new prices.
    const aggregation = await aggregateCurrentObservations(config);
    const quotesUpdated = await persistSnapshots(aggregation.quotes, aggregation.context);
    const legacyRowsUpdated = await updateLegacyTables(aggregation.quotes);

    const lastSuccessAt = await latestProviderSuccess();
    const failures = results.filter((result) => result.status === "failed");
    const status: CollectionRunSummary["status"] =
      failures.length === 0
        ? anySuccess
          ? "success"
          : "skipped"
        : anySuccess
          ? "partial"
          : "failed";

    await updateCollectionState({
      lastAttemptAt: nowIso(),
      lastSuccessAt: anySuccess ? lastSuccessAt : null,
      lastError: failures.map((result) => `${result.providerId}:${result.error ?? "error"}`).join("; ") || null,
      success: anySuccess,
      runId,
      // Respect a provider's Retry-After on 429: never retry sooner than it
      // asks, even if our own cadence would allow it.
      nextAllowedAt: new Date(
        Date.now() +
          Math.max(
            config.collectionIntervalSeconds,
            ...results.map((result) => result.retryAfterSeconds ?? 0)
          ) *
            1000
      ).toISOString(),
    });

    return {
      runId,
      startedAt,
      finishedAt: nowIso(),
      status,
      triggeredBy,
      providers: results,
      quotesUpdated,
      legacyRowsUpdated,
    };
  } catch (error) {
    console.error("[pricing] collection failed:", (error as Error).message);
    await updateCollectionState({
      lastAttemptAt: nowIso(),
      lastSuccessAt: null,
      lastError: (error as Error).message,
      success: false,
      runId,
      nextAllowedAt: new Date(Date.now() + config.collectionIntervalSeconds * 1000).toISOString(),
    }).catch(() => undefined);

    return {
      runId,
      startedAt,
      finishedAt: nowIso(),
      status: "failed",
      triggeredBy,
      providers: results,
      quotesUpdated: 0,
      legacyRowsUpdated: 0,
      message: (error as Error).message,
    };
  } finally {
    await releaseLease(runId).catch(() => undefined);
  }
}

/** True when a collection would be attempted now, without acquiring a lease. */
export async function collectionIsDue(): Promise<boolean> {
  await ensureInitialized();
  await ensureStateRow();
  const db = getDb();
  const result = await db.execute(
    "SELECT next_allowed_at, lease_expires_at FROM price_collection_state WHERE id = 1"
  );
  const row = (result.rows[0] as Row | undefined) ?? {};
  const nextAllowedMs = parseMs(row.next_allowed_at);
  const leaseMs = parseMs(row.lease_expires_at);
  if (leaseMs !== null && leaseMs > Date.now()) return false;
  return nextAllowedMs === null || nextAllowedMs <= Date.now();
}

/** Exported for tests: parse a provider row into a typed shape. */
export function normalizeProviderRowForTest(row: Row): ProviderRow {
  return {
    id: String(row.id ?? ""),
    enabled: Number(row.enabled ?? 0),
    refresh_interval_seconds: Number(row.refresh_interval_seconds ?? 300),
    daily_limit: row.daily_limit === null || row.daily_limit === undefined ? null : Number(row.daily_limit),
    per_minute_limit:
      row.per_minute_limit === null || row.per_minute_limit === undefined
        ? null
        : Number(row.per_minute_limit),
    last_attempt_at: typeof row.last_attempt_at === "string" ? row.last_attempt_at : null,
    last_success_at: typeof row.last_success_at === "string" ? row.last_success_at : null,
    last_error: typeof row.last_error === "string" ? row.last_error : null,
    consecutive_failures: Number(row.consecutive_failures ?? 0),
    etag: typeof row.etag === "string" ? row.etag : null,
    last_modified: typeof row.last_modified === "string" ? row.last_modified : null,
  };
}
