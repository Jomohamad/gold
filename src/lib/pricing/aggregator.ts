import {
  clamp,
  combineConfidence,
  computeConfidence,
  computeFreshness,
  median,
  validateObservations,
} from "./validation";
import type {
  AssetDefinition,
  AssetQuote,
  Confidence,
  ConfidenceLevel,
  Coverage,
  Freshness,
  NormalizedObservation,
  ObservationRejection,
  PriceDirection,
  SideQuote,
  SourceReference,
} from "./types";
import { roundPrice, assetByKey } from "./assets";

export interface AggregationContext {
  nowMs?: number;
  lastSuccessAt: string | null;
  maxQuoteAgeMs?: number;
  maxCollectionAgeMs?: number;
  /** Pure 24K gold spot converted to EGP per gram, reference only. */
  goldReferencePerGramEgp?: number | null;
  /** Pure silver spot converted to EGP per gram, reference only. */
  silverReferencePerGramEgp?: number | null;
  goldPerOzUsd?: number | null;
  usdEgp?: number | null;
  statisticalDeviationPct?: number;
}

function levelFromScore(score: number): ConfidenceLevel {
  return score >= 75 ? "high" : score >= 50 ? "normal" : score >= 25 ? "low" : "none";
}

function latestTimestamp(values: Array<string | null>): string | null {
  let latest: string | null = null;
  let latestMs = -Infinity;
  for (const value of values) {
    if (!value) continue;
    const ms = Date.parse(value);
    if (!Number.isFinite(ms)) continue;
    if (ms > latestMs) {
      latestMs = ms;
      latest = value;
    }
  }
  return latest;
}

function sourceRef(observation: NormalizedObservation, accepted: boolean): SourceReference {
  return {
    providerId: observation.providerId,
    providerName: observation.providerName,
    sellerName: observation.sellerName,
    direction: observation.direction,
    price: observation.price,
    currency: observation.currency,
    unit: observation.unit,
    observedAt: observation.observedAt,
    receivedAt: observation.receivedAt,
    sourceUrl: observation.sourceUrl,
    accepted,
  };
}

function dedupeSources(sources: readonly SourceReference[]): SourceReference[] {
  const seen = new Set<string>();
  const result: SourceReference[] = [];
  for (const source of sources) {
    const key = [
      source.providerId,
      source.sellerName.toLowerCase(),
      source.direction,
      source.price,
      source.currency,
      source.unit,
    ].join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(source);
  }
  return result;
}

function referenceForAsset(
  asset: AssetDefinition,
  context: AggregationContext,
  pricePerUnit: number | null
): AssetQuote["reference"] {
  const referencePerGram =
    asset.kind === "gold" ? context.goldReferencePerGramEgp : context.silverReferencePerGramEgp;
  if (!referencePerGram || referencePerGram <= 0) return null;
  if (pricePerUnit === null || pricePerUnit <= 0) return null;

  const theoreticalPerGram = referencePerGram * asset.purity;
  const servedPerGram = pricePerUnit / asset.gramsPerUnit;
  return {
    goldPerOzUsd: context.goldPerOzUsd ?? 0,
    usdEgp: context.usdEgp ?? 0,
    theoreticalGramEgp: roundPrice(theoreticalPerGram),
    deviationPct: roundPrice(((servedPerGram - theoreticalPerGram) / theoreticalPerGram) * 100) / 100,
    label: "international_reference_only",
  };
}

function buildSide(
  asset: AssetDefinition,
  direction: PriceDirection,
  candidates: readonly NormalizedObservation[],
  rejections: readonly ObservationRejection[],
  context: AggregationContext
): SideQuote | null {
  if (candidates.length === 0) return null;

  const validation = validateObservations(candidates, {
    nowMs: context.nowMs,
    maxQuoteAgeMs: context.maxQuoteAgeMs,
    statisticalDeviationPct: context.statisticalDeviationPct,
    referencePerGramEgp:
      asset.kind === "gold" ? context.goldReferencePerGramEgp : context.silverReferencePerGramEgp,
  });

  if (validation.accepted.length === 0) return null;

  const perGramValues = validation.accepted.map((observation) => observation.pricePerGramEgp);
  const perGram = median(perGramValues);
  if (perGram === null || perGram <= 0) return null;

  const price = roundPrice(perGram * asset.gramsPerUnit);
  const acceptedSet = new Set(validation.accepted);
  const sources = dedupeSources(
    candidates.map((observation) => sourceRef(observation, acceptedSet.has(observation)))
  );

  const observedAt = latestTimestamp(
    validation.accepted.map((observation) => observation.observedAt ?? observation.receivedAt)
  );
  const receivedAt = latestTimestamp(validation.accepted.map((observation) => observation.receivedAt));

  let providerFreshness: Freshness["state"] | null = null;
  if (validation.accepted.some((observation) => observation.providerFreshness === "stale")) {
    providerFreshness = "stale";
  } else if (
    validation.accepted.some((observation) => observation.providerFreshness === "unavailable")
  ) {
    providerFreshness = "unavailable";
  } else if (validation.accepted.some((observation) => observation.providerFreshness === "fresh")) {
    providerFreshness = "fresh";
  }

  const freshness = computeFreshness({
    observedAt,
    receivedAt,
    providerFreshness,
    lastSuccessAt: context.lastSuccessAt,
    nowMs: context.nowMs,
    maxQuoteAgeMs: context.maxQuoteAgeMs,
    maxCollectionAgeMs: context.maxCollectionAgeMs,
  });

  const coverage: Coverage = {
    providerCount: new Set(validation.accepted.map((observation) => observation.providerId)).size,
    sellerCount: new Set(
      validation.accepted.map((observation) => `${observation.providerId}:${observation.sellerId}`)
    ).size,
    observationCount: validation.accepted.length,
    rejectedCount: rejections.length + (candidates.length - validation.accepted.length),
  };

  const referencePerGram =
    asset.kind === "gold" ? context.goldReferencePerGramEgp : context.silverReferencePerGramEgp;
  const referenceDeviation =
    referencePerGram && referencePerGram > 0
      ? Math.abs(perGram - referencePerGram * asset.purity) / (referencePerGram * asset.purity)
      : null;

  const confidence = computeConfidence({
    coverage,
    freshness,
    referenceDeviationPct: referenceDeviation,
  });

  const status: SideQuote["status"] = validation.accepted.length >= 2 ? "aggregated" : "quoted";
  const methodology =
    status === "aggregated"
      ? "median_egp_per_gram_across_seller_quotes"
      : "single_seller_quote_egp_per_gram";

  return {
    direction,
    price,
    currency: "EGP",
    unit: asset.unit,
    status,
    methodology,
    observedAt,
    lastSuccessfulAt: context.lastSuccessAt,
    freshness,
    confidence,
    sources,
    rejectionCount: coverage.rejectedCount,
  };
}

export function emptyAssetQuote(asset: AssetDefinition, context: AggregationContext): AssetQuote {
  const freshness = computeFreshness({
    observedAt: null,
    receivedAt: null,
    providerFreshness: null,
    lastSuccessAt: context.lastSuccessAt,
    nowMs: context.nowMs,
    maxQuoteAgeMs: context.maxQuoteAgeMs,
    maxCollectionAgeMs: context.maxCollectionAgeMs,
  });
  return {
    assetKey: asset.key,
    kind: asset.kind,
    labelEn: asset.labelEn,
    labelAr: asset.labelAr,
    karat: asset.karat ?? null,
    unit: asset.unit,
    status: "unavailable",
    methodology: "no_verified_observations",
    buy: null,
    sell: null,
    invertedSpread: false,
    observedAt: null,
    lastSuccessfulAt: context.lastSuccessAt,
    freshness: { ...freshness, state: "unavailable", stale: true },
    confidence: {
      level: "none",
      score: 0,
      coverage: { providerCount: 0, sellerCount: 0, observationCount: 0, rejectedCount: 0 },
      notes: ["no_verified_observations"],
    },
    sources: [],
    rejectionCount: 0,
    derivedFrom: asset.derivedFrom ?? null,
    directQuote: false,
    reference: null,
  };
}

export function aggregateAssetQuote(
  asset: AssetDefinition,
  observations: readonly NormalizedObservation[],
  rejections: readonly ObservationRejection[],
  context: AggregationContext
): AssetQuote {
  const assetObservations = observations.filter((observation) => observation.assetKey === asset.key);
  const assetRejections = rejections.filter((rejection) => rejection.assetKey === asset.key);

  if (assetObservations.length === 0 && assetRejections.length === 0) {
    return emptyAssetQuote(asset, context);
  }

  const buy = buildSide(
    asset,
    "dealer_buy",
    assetObservations.filter((observation) => observation.direction === "dealer_buy"),
    assetRejections.filter((rejection) => rejection.direction === "dealer_buy"),
    context
  );
  const sell = buildSide(
    asset,
    "dealer_sell",
    assetObservations.filter((observation) => observation.direction === "dealer_sell"),
    assetRejections.filter((rejection) => rejection.direction === "dealer_sell"),
    context
  );

  if (!buy && !sell) {
    const empty = emptyAssetQuote(asset, context);
    return {
      ...empty,
      sources: dedupeSources(assetObservations.map((observation) => sourceRef(observation, false))),
      rejectionCount: assetRejections.length + assetObservations.length,
    };
  }

  const observedAt = latestTimestamp([buy?.observedAt ?? null, sell?.observedAt ?? null]);
  const providerFreshness =
    buy?.freshness.state === "stale" || sell?.freshness.state === "stale"
      ? "stale"
      : buy?.freshness.state === "unavailable" || sell?.freshness.state === "unavailable"
        ? "unavailable"
        : buy?.freshness.state === "fresh" || sell?.freshness.state === "fresh"
          ? "fresh"
          : null;

  const freshness = computeFreshness({
    observedAt,
    receivedAt: latestTimestamp(
      [buy, sell].filter((side): side is SideQuote => side !== null).flatMap((side) => side.sources.map((source) => source.receivedAt))
    ),
    providerFreshness,
    lastSuccessAt: context.lastSuccessAt,
    nowMs: context.nowMs,
    maxQuoteAgeMs: context.maxQuoteAgeMs,
    maxCollectionAgeMs: context.maxCollectionAgeMs,
  });

  const invertedSpread = Boolean(buy && sell && buy.price > sell.price);
  const confidence = combineConfidence(buy?.confidence ?? null, sell?.confidence ?? null, freshness, invertedSpread);
  const statuses = [buy?.status, sell?.status].filter((status): status is SideQuote["status"] => Boolean(status));
  const status: AssetQuote["status"] = statuses.includes("aggregated")
    ? "aggregated"
    : statuses.includes("quoted")
      ? "quoted"
      : "calculated";

  const representative = sell?.price ?? buy?.price ?? null;

  return {
    assetKey: asset.key,
    kind: asset.kind,
    labelEn: asset.labelEn,
    labelAr: asset.labelAr,
    karat: asset.karat ?? null,
    unit: asset.unit,
    status,
    methodology:
      status === "aggregated"
        ? "separate_direction_medians_of_dealer_quotes"
        : "separate_direction_single_dealer_quotes",
    buy,
    sell,
    invertedSpread,
    observedAt,
    lastSuccessfulAt: context.lastSuccessAt,
    freshness,
    confidence,
    sources: dedupeSources([...(buy?.sources ?? []), ...(sell?.sources ?? [])]),
    rejectionCount: (buy?.rejectionCount ?? 0) + (sell?.rejectionCount ?? 0),
    derivedFrom: null,
    directQuote: true,
    reference: referenceForAsset(asset, context, representative),
  };
}

/**
 * Derives a karat/coin from a verified base quote. The result is always marked
 * `calculated`; callers must never label it as a direct shop quote.
 */
export function deriveAssetQuote(
  asset: AssetDefinition,
  base: AssetQuote,
  context: AggregationContext
): AssetQuote {
  if (!asset.derivedFrom) {
    return emptyAssetQuote(asset, context);
  }
  if (!base || base.assetKey !== asset.derivedFrom || base.status === "unavailable") {
    const empty = emptyAssetQuote(asset, context);
    return { ...empty, derivedFrom: asset.derivedFrom };
  }

  const baseDefinition = assetByKey(base.assetKey);
  if (!baseDefinition) {
    return { ...emptyAssetQuote(asset, context), derivedFrom: asset.derivedFrom };
  }
  const purityRatio = baseDefinition.purity > 0 ? asset.purity / baseDefinition.purity : 1;
  const baseGramsPerUnit = baseDefinition.gramsPerUnit;

  const transform = (side: SideQuote | null, direction: PriceDirection): SideQuote | null => {
    if (!side) return null;
    const basePerGram = side.price / baseGramsPerUnit;
    const price = roundPrice(basePerGram * purityRatio * asset.gramsPerUnit);
    const score = Math.round(clamp(side.confidence.score - 10, 0, 100));
    const confidence: Confidence = {
      level: levelFromScore(score),
      score,
      coverage: side.confidence.coverage,
      notes: [...side.confidence.notes, `calculated_from_${base.assetKey}`],
    };
    return {
      ...side,
      direction,
      price,
      unit: asset.unit,
      status: "calculated",
      methodology: `derived_from_${base.assetKey}_using_purity_and_weight`,
      confidence,
    };
  };

  const buy = transform(base.buy, "dealer_buy");
  const sell = transform(base.sell, "dealer_sell");
  const observedAt = base.observedAt;
  const freshness = base.freshness;
  const invertedSpread = Boolean(buy && sell && buy.price > sell.price);
  const confidence = combineConfidence(buy?.confidence ?? null, sell?.confidence ?? null, freshness, invertedSpread);
  const representative = sell?.price ?? buy?.price ?? null;

  return {
    assetKey: asset.key,
    kind: asset.kind,
    labelEn: asset.labelEn,
    labelAr: asset.labelAr,
    karat: asset.karat ?? null,
    unit: asset.unit,
    status: buy || sell ? "calculated" : "unavailable",
    methodology: `derived_from_${base.assetKey}_using_purity_and_weight`,
    buy,
    sell,
    invertedSpread,
    observedAt,
    lastSuccessfulAt: context.lastSuccessAt,
    freshness,
    confidence,
    sources: base.sources,
    rejectionCount: base.rejectionCount,
    derivedFrom: base.assetKey,
    directQuote: false,
    reference: referenceForAsset(asset, context, representative),
  };
}
