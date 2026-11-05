import { assetByKey, pricePerGram } from "./assets";
import type {
  AssetDefinition,
  FreshnessState,
  ConfidenceLevel,
  NormalizedObservation,
  ObservationRejection,
  PriceDirection,
} from "./types";
import {
  isConfidenceLevel,
  isFreshnessState,
  parseIsoTimestamp,
} from "./validation";

export const DALEELAK_PROVIDER_ID = "daleelak";
export const DALEELAK_PROVIDER_NAME = "Daleelak";
export const DALEELAK_FEED_URL = "https://getdaleelak.com/api/v1/feed.json";

/**
 * Daleelak asset ids mapped to our canonical assets. Only ids verified in the
 * published feed are listed. An unknown id is ignored, never guessed.
 */
export const DALEELAK_ASSET_MAP: Record<string, string> = {
  "GOLD24K-EGP": "gold:24k",
  "GOLD21K-EGP": "gold:21k",
  "GOLD18K-EGP": "gold:18k",
  "GOLDPOUND-EGP": "gold:pound",
  "SILVER999-EGP": "silver:999",
  "SILVER925-EGP": "silver:925",
  "SILVER900-EGP": "silver:900",
  "SILVER800-EGP": "silver:800",
  "SILVER600-EGP": "silver:600",
  "SILVERPOUND-EGP": "silver:pound",
};

interface RawBestQuote {
  seller?: unknown;
  value?: unknown;
}

interface RawSeller {
  seller?: unknown;
  sellerAr?: unknown;
  buy?: unknown;
  sell?: unknown;
}

interface RawDirections {
  buy?: { best?: RawBestQuote };
  sell?: { best?: RawBestQuote };
}

interface RawAsset {
  id?: unknown;
  slug?: unknown;
  category?: unknown;
  kind?: unknown;
  unit?: unknown;
  decimals?: unknown;
  defaultSide?: unknown;
  asOf?: unknown;
  observedAt?: unknown;
  freshness?: { state?: unknown; stale?: unknown };
  confidence?: { level?: unknown; checks?: unknown; providers?: unknown };
  directions?: RawDirections;
  sellers?: unknown;
}

interface RawFeed {
  schemaVersion?: unknown;
  generatedAt?: unknown;
  seriesWindowDays?: unknown;
  assets?: unknown;
}

export interface ParsedProviderFeed {
  providerId: string;
  providerName: string;
  generatedAt: string;
  observedAt: string | null;
  observations: NormalizedObservation[];
  rejections: ObservationRejection[];
  warnings: string[];
  assetIds: string[];
  schemaVersion: number | null;
}

function asPositiveNumber(value: unknown): number | null {
  const number = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(number) && number > 0 ? number : null;
}

function asNonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim() !== "" ? value.trim() : null;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 80) || "unnamed-seller";
}

function isDaleelakFeed(value: unknown): value is RawFeed {
  if (typeof value !== "object" || value === null) return false;
  const feed = value as RawFeed;
  return Array.isArray(feed.assets) && feed.schemaVersion !== undefined;
}

/**
 * Parses and normalises the public Daleelak feed.
 *
 * Direction mapping is fixed by the provider's own documentation and observed
 * payload: `seller.buy` / `directions.sell.best` are dealer bids (the dealer
 * buys from the customer), while `seller.sell` / `directions.buy.best` are
 * dealer asks (the dealer sells to the customer). The parser never uses
 * min/max to decide direction.
 */
export function parseDaleelakFeed(
  raw: unknown,
  options: { receivedAt?: string; sourceUrl?: string } = {}
): ParsedProviderFeed {
  if (!isDaleelakFeed(raw)) {
    throw new Error("Invalid Daleelak feed: missing schemaVersion or assets array");
  }

  const receivedAt = options.receivedAt ?? new Date().toISOString();
  const sourceUrl = options.sourceUrl ?? DALEELAK_FEED_URL;

  const generatedAtRaw = asNonEmptyString(raw.generatedAt);
  const generatedMs = parseIsoTimestamp(generatedAtRaw);
  const generatedAt = generatedMs === null ? receivedAt : new Date(generatedMs).toISOString();

  const warnings: string[] = [];
  if (generatedAtRaw === null || generatedMs === null) {
    warnings.push("missing_or_invalid_generated_at");
  }

  const schemaVersion =
    typeof raw.schemaVersion === "number" && Number.isFinite(raw.schemaVersion)
      ? raw.schemaVersion
      : null;
  if (schemaVersion === null) warnings.push("missing_schema_version");

  const observations: NormalizedObservation[] = [];
  const rejections: ObservationRejection[] = [];
  const assetIds: string[] = [];
  let feedObservedAt: string | null = null;

  for (const candidate of raw.assets as unknown[]) {
    if (typeof candidate !== "object" || candidate === null) continue;
    const asset = candidate as RawAsset;
    const sourceAssetId = asNonEmptyString(asset.id);
    if (!sourceAssetId) continue;

    const assetKey = DALEELAK_ASSET_MAP[sourceAssetId];
    if (!assetKey) {
      warnings.push(`unmapped_asset:${sourceAssetId}`);
      continue;
    }

    const definition = assetByKey(assetKey);
    if (!definition) {
      warnings.push(`missing_asset_definition:${assetKey}`);
      continue;
    }

    assetIds.push(sourceAssetId);

    const observedAt = resolveObservedAt(asset, generatedAt, warnings, sourceAssetId);
    if (observedAt && (!feedObservedAt || observedAt > feedObservedAt)) {
      feedObservedAt = observedAt;
    }

    const providerFreshness = resolveFreshness(asset, warnings, sourceAssetId);
    const providerConfidence = resolveConfidence(asset, warnings, sourceAssetId);

    const sellers = Array.isArray(asset.sellers)
      ? asset.sellers.filter((seller): seller is RawSeller => typeof seller === "object" && seller !== null)
      : [];

    if (sellers.length > 0) {
      const seenSellers = new Set<string>();
      for (const seller of sellers) {
        const sellerName = asNonEmptyString(seller.seller);
        if (!sellerName) {
          warnings.push(`seller_without_name:${sourceAssetId}`);
          continue;
        }
        const sellerKey = sellerName.toLowerCase();
        if (seenSellers.has(sellerKey)) {
          warnings.push(`duplicate_seller:${sourceAssetId}:${sellerName}`);
          continue;
        }
        seenSellers.add(sellerKey);

        const bid = asPositiveNumber(seller.buy);
        const ask = asPositiveNumber(seller.sell);

        if (bid !== null && ask !== null && bid > ask) {
          rejections.push({
            providerId: DALEELAK_PROVIDER_ID,
            assetKey,
            sellerName,
            direction: "dealer_buy",
            price: bid,
            reason: "invalid_spread",
            detail: `bid ${bid} > ask ${ask}`,
          });
          rejections.push({
            providerId: DALEELAK_PROVIDER_ID,
            assetKey,
            sellerName,
            direction: "dealer_sell",
            price: ask,
            reason: "invalid_spread",
            detail: `bid ${bid} > ask ${ask}`,
          });
          warnings.push(`inverted_seller_spread:${sourceAssetId}:${sellerName}`);
          continue;
        }

        if (bid === null && ask === null) {
          warnings.push(`seller_without_prices:${sourceAssetId}:${sellerName}`);
          continue;
        }

        const base = {
          providerId: DALEELAK_PROVIDER_ID,
          providerName: DALEELAK_PROVIDER_NAME,
          assetKey,
          sourceAssetId,
          sellerId: slugify(sellerName),
          sellerName,
          currency: "EGP",
          unit: definition.unit,
          observedAt,
          receivedAt,
          sourceUrl,
          providerFreshness,
          providerConfidence,
          metadata: {
            source: "seller_quote",
            sellerAr: asNonEmptyString(seller.sellerAr),
            assetUnit: asNonEmptyString(asset.unit),
            assetGramsPerUnit: definition.gramsPerUnit,
            observedAtSource: resolveObservedAtSource(asset),
            feedGeneratedAt: generatedAt,
          } satisfies Record<string, unknown>,
        };

        if (bid !== null) {
          observations.push({
            ...base,
            direction: "dealer_buy" as PriceDirection,
            price: bid,
            pricePerGramEgp: pricePerGram(bid, definition.gramsPerUnit),
          });
        }
        if (ask !== null) {
          observations.push({
            ...base,
            direction: "dealer_sell" as PriceDirection,
            price: ask,
            pricePerGramEgp: pricePerGram(ask, definition.gramsPerUnit),
          });
        }
      }
    } else {
      // Some assets (verified on the live feed: silver purities) publish no
      // seller list, only the best per direction. Use those values as a single
      // provider quote and never mix them with a seller list.
      const bid = asPositiveNumber(asset.directions?.sell?.best?.value);
      const ask = asPositiveNumber(asset.directions?.buy?.best?.value);
      const bestSeller =
        asNonEmptyString(asset.directions?.sell?.best?.seller) ??
        asNonEmptyString(asset.directions?.buy?.best?.seller) ??
        "Provider best quote";

      if (bid === null && ask === null) {
        warnings.push(`asset_without_prices:${sourceAssetId}`);
        continue;
      }

      if (bid !== null && ask !== null && bid > ask) {
        rejections.push({
          providerId: DALEELAK_PROVIDER_ID,
          assetKey,
          sellerName: bestSeller,
          direction: "dealer_buy",
          price: bid,
          reason: "invalid_spread",
          detail: `bid ${bid} > ask ${ask}`,
        });
        rejections.push({
          providerId: DALEELAK_PROVIDER_ID,
          assetKey,
          sellerName: bestSeller,
          direction: "dealer_sell",
          price: ask,
          reason: "invalid_spread",
          detail: `bid ${bid} > ask ${ask}`,
        });
        continue;
      }

      const base = {
        providerId: DALEELAK_PROVIDER_ID,
        providerName: DALEELAK_PROVIDER_NAME,
        assetKey,
        sourceAssetId,
        sellerId: "provider-best",
        sellerName: bestSeller,
        currency: "EGP",
        unit: definition.unit,
        observedAt,
        receivedAt,
        sourceUrl,
        providerFreshness,
        providerConfidence,
        metadata: {
          source: "directions_best",
          assetUnit: asNonEmptyString(asset.unit),
          assetGramsPerUnit: definition.gramsPerUnit,
          observedAtSource: resolveObservedAtSource(asset),
          feedGeneratedAt: generatedAt,
        } satisfies Record<string, unknown>,
      };

      if (bid !== null) {
        observations.push({
          ...base,
          direction: "dealer_buy",
          price: bid,
          pricePerGramEgp: pricePerGram(bid, definition.gramsPerUnit),
        });
      }
      if (ask !== null) {
        observations.push({
          ...base,
          direction: "dealer_sell",
          price: ask,
          pricePerGramEgp: pricePerGram(ask, definition.gramsPerUnit),
        });
      }
    }
  }

  if (observations.length === 0) {
    warnings.push("no_usable_observations");
  }

  return {
    providerId: DALEELAK_PROVIDER_ID,
    providerName: DALEELAK_PROVIDER_NAME,
    generatedAt,
    observedAt: feedObservedAt,
    observations,
    rejections,
    warnings,
    assetIds,
    schemaVersion,
  };
}

function resolveObservedAtSource(asset: RawAsset): string {
  if (asNonEmptyString(asset.observedAt) && parseIsoTimestamp(asset.observedAt) !== null) {
    return "asset_observed_at";
  }
  if (asNonEmptyString(asset.asOf) && parseIsoTimestamp(`${asset.asOf}T00:00:00.000Z`) !== null) {
    return "asset_as_of";
  }
  return "feed_generated_at";
}

function resolveObservedAt(
  asset: RawAsset,
  generatedAt: string,
  warnings: string[],
  sourceAssetId: string
): string | null {
  const observedAt = asNonEmptyString(asset.observedAt);
  const observedMs = parseIsoTimestamp(observedAt);
  if (observedMs !== null) return new Date(observedMs).toISOString();

  const asOf = asNonEmptyString(asset.asOf);
  const asOfMs = asOf ? parseIsoTimestamp(`${asOf}T00:00:00.000Z`) : null;
  if (asOfMs !== null) return new Date(asOfMs).toISOString();

  warnings.push(`missing_observed_at:${sourceAssetId}`);
  return generatedAt;
}

function resolveFreshness(
  asset: RawAsset,
  warnings: string[],
  sourceAssetId: string
): FreshnessState | null {
  const state = asset.freshness?.state;
  if (isFreshnessState(state)) {
    if (asset.freshness?.stale === true && state === "fresh") {
      warnings.push(`freshness_conflict:${sourceAssetId}`);
      return "stale";
    }
    return state;
  }
  if (asset.freshness?.stale === true) return "stale";
  if (asset.freshness?.stale === false) return "fresh";
  return null;
}

function resolveConfidence(
  asset: RawAsset,
  _warnings: string[],
  _sourceAssetId: string
): ConfidenceLevel | null {
  const level = asset.confidence?.level;
  return isConfidenceLevel(level) ? level : null;
}

/** Asset definition helper used by tests and the collector. */
export function daleelakAssetDefinition(sourceAssetId: string): AssetDefinition | null {
  const key = DALEELAK_ASSET_MAP[sourceAssetId];
  return key ? assetByKey(key) : null;
}
