/**
 * Shared, serialisable types for the first-party pricing engine.
 *
 * Direction semantics are deliberately explicit and are never derived from
 * whether a number is numerically higher or lower:
 *
 *   dealer_buy  - the price a dealer pays when it buys gold from a customer
 *                 (the bid). A customer selling receives this price.
 *   dealer_sell - the price a dealer charges when it sells gold to a customer
 *                 (the ask). A customer buying pays this price.
 *
 * A dealer's ask should normally be >= its bid. The engine keeps the two
 * directions separate end-to-end so a legacy min/max mapping can never invert
 * them again.
 */

export type PriceDirection = "dealer_buy" | "dealer_sell";

/** How a served value was produced. */
export type QuoteStatus = "quoted" | "aggregated" | "calculated" | "unavailable";

export type FreshnessState = "fresh" | "stale" | "unavailable";

export type ConfidenceLevel = "high" | "normal" | "low" | "none";

/** Physical unit of the quoted value. */
export type PriceUnit = "gram" | "coin" | "ounce";

export type AssetKind = "gold" | "silver";

export interface AssetDefinition {
  /** Stable canonical key, e.g. `gold:21k`. */
  key: string;
  kind: AssetKind;
  labelEn: string;
  labelAr: string;
  /** Unit the price is published in. */
  unit: PriceUnit;
  /** Pure gold/silver fraction. */
  purity: number;
  /** Weight of one quoted unit in grams. */
  gramsPerUnit: number;
  /** Legacy `gold_prices.karat` key, when this asset feeds the legacy table. */
  legacyKarat: string | null;
  /** Modal weight in grams for a karat gram asset (always 1). */
  karat?: string;
  /**
   * When set, this asset has no direct provider quote and must be derived from
   * the referenced asset. Derived values are always labelled `calculated`.
   */
  derivedFrom?: string;
}

/** A provider's published limits/cadence. */
export interface ProviderDefinition {
  id: string;
  name: string;
  homepage: string;
  license: string;
  /** Minimum seconds between two upstream requests. */
  refreshIntervalSeconds: number;
  /** Documented daily request allowance, if any. */
  dailyLimit: number | null;
  /** Documented per-minute burst allowance, if any. */
  perMinuteLimit: number | null;
  /** Maximum age (seconds) of a quote before we stop calling it fresh. */
  maxQuoteAgeSeconds: number;
  /** Maximum age (seconds) of the last successful collection. */
  maxCollectionAgeSeconds: number;
  enabled: boolean;
}

/** One normalised quote from one seller at one provider. */
export interface NormalizedObservation {
  providerId: string;
  providerName: string;
  assetKey: string;
  sourceAssetId: string;
  sellerId: string;
  sellerName: string;
  direction: PriceDirection;
  /** Price in the provider's published unit. */
  price: number;
  currency: string;
  unit: PriceUnit;
  /** Price converted to EGP per gram for comparison/outlier detection. */
  pricePerGramEgp: number;
  /** Provider-reported observation time, when it publishes one. */
  observedAt: string | null;
  /** Time our collector received the value. */
  receivedAt: string;
  sourceUrl: string;
  providerFreshness: FreshnessState | null;
  providerConfidence: ConfidenceLevel | null;
  metadata: Record<string, unknown>;
}

export interface ObservationRejection {
  providerId: string;
  sellerName: string;
  direction: PriceDirection;
  price: number;
  /** Canonical asset, when the parser knows it. */
  assetKey?: string;
  reason:
    | "invalid_price"
    | "invalid_spread"
    | "stale_observation"
    | "statistical_outlier"
    | "reference_deviation";
  detail?: string;
}

export interface SourceReference {
  providerId: string;
  providerName: string;
  sellerName: string;
  direction: PriceDirection;
  price: number;
  currency: string;
  unit: PriceUnit;
  observedAt: string | null;
  receivedAt: string;
  sourceUrl: string;
  /** Whether this source survived validation for the served value. */
  accepted: boolean;
}

export interface Coverage {
  providerCount: number;
  sellerCount: number;
  observationCount: number;
  rejectedCount: number;
}

export interface Confidence {
  level: ConfidenceLevel;
  /** 0-100, deterministic and documented in the API. */
  score: number;
  coverage: Coverage;
  notes: string[];
}

export interface Freshness {
  state: FreshnessState;
  stale: boolean;
  /** Age of the underlying provider observation/generation time. */
  ageSeconds: number | null;
  /** Age of the last successful provider collection (including 304s). */
  lastSuccessAgeSeconds: number | null;
  observedAt: string | null;
  checkedAt: string;
  reasons: string[];
}

export interface SideQuote {
  direction: PriceDirection;
  price: number;
  currency: string;
  unit: PriceUnit;
  status: Exclude<QuoteStatus, "unavailable">;
  methodology: string;
  observedAt: string | null;
  lastSuccessfulAt: string | null;
  freshness: Freshness;
  confidence: Confidence;
  sources: SourceReference[];
  rejectionCount: number;
}

export interface AssetQuote {
  assetKey: string;
  kind: AssetKind;
  labelEn: string;
  labelAr: string;
  karat: string | null;
  unit: PriceUnit;
  status: QuoteStatus;
  methodology: string;
  buy: SideQuote | null;
  sell: SideQuote | null;
  /** True when the served bid is above the served ask. */
  invertedSpread: boolean;
  observedAt: string | null;
  lastSuccessfulAt: string | null;
  freshness: Freshness;
  confidence: Confidence;
  sources: SourceReference[];
  rejectionCount: number;
  /** Canonical asset this was derived from, when calculated. */
  derivedFrom: string | null;
  /** True when the value is a real provider quote for this asset. */
  directQuote: boolean;
  /** Reference-only context; never an Egyptian dealer quote. */
  reference?: {
    goldPerOzUsd: number;
    usdEgp: number;
    theoreticalGramEgp: number;
    deviationPct: number | null;
    label: string;
  } | null;
}

export interface MarketSnapshot {
  schemaVersion: string;
  generatedAt: string;
  lastSuccessfulCollectionAt: string | null;
  currency: string;
  quotes: AssetQuote[];
}

export interface CollectionRunSummary {
  runId: string;
  startedAt: string;
  finishedAt: string;
  status: "success" | "partial" | "failed" | "skipped" | "locked";
  triggeredBy: string;
  providers: Array<{
    providerId: string;
    status: "success" | "not_modified" | "failed" | "skipped";
    httpStatus: number | null;
    observationsAccepted: number;
    observationsRejected: number;
    error: string | null;
    retryAfterSeconds: number | null;
  }>;
  quotesUpdated: number;
  legacyRowsUpdated: number;
  message?: string;
}

export interface ProviderHealth {
  providerId: string;
  name: string;
  enabled: boolean;
  homepage: string;
  license: string;
  lastAttemptAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  consecutiveFailures: number;
  refreshIntervalSeconds: number;
  dailyLimit: number | null;
  perMinuteLimit: number | null;
  requestsToday: number;
  nextAllowedAt: string | null;
  hasEtag: boolean;
}
