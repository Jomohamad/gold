import type {
  Confidence,
  ConfidenceLevel,
  Coverage,
  Freshness,
  FreshnessState,
  NormalizedObservation,
  ObservationRejection,
  PriceDirection,
} from "./types";

export const DEFAULT_MAX_QUOTE_AGE_MS = 36 * 60 * 60 * 1000; // 36 hours
export const DEFAULT_MAX_COLLECTION_AGE_MS = 6 * 60 * 60 * 1000; // 6 hours
export const DEFAULT_MAX_REFERENCE_DEVIATION_PCT = 0.6; // 60 %
export const DEFAULT_STATISTICAL_DEVIATION_PCT = 0.15; // 15 %

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

export function medianAbsoluteDeviation(
  values: readonly number[],
  centre = median(values)
): number | null {
  if (values.length === 0 || centre === null) return null;
  return median(values.map((value) => Math.abs(value - centre)));
}

export function parseIsoTimestamp(value: unknown): number | null {
  if (typeof value !== "string" || value.trim() === "") return null;
  const ms = Date.parse(value);
  return Number.isFinite(ms) ? ms : null;
}

export function isFreshnessState(value: unknown): value is FreshnessState {
  return value === "fresh" || value === "stale" || value === "unavailable";
}

export function isConfidenceLevel(value: unknown): value is ConfidenceLevel {
  return value === "high" || value === "normal" || value === "low" || value === "none";
}

export interface ValidationOptions {
  nowMs?: number;
  maxQuoteAgeMs?: number;
  maxReferenceDeviationPct?: number;
  statisticalDeviationPct?: number;
  /** Reference-only EGP/gram value (international spot converted to EGP). */
  referencePerGramEgp?: number | null;
}

export interface ValidatedObservations {
  accepted: NormalizedObservation[];
  rejected: ObservationRejection[];
}

/**
 * Rejects impossible, stale and statistically extreme observations.
 *
 * The reference value is used only as a guard rail. It never replaces a real
 * Egyptian quote; an observation that is merely expensive because of a local
 * premium is kept and only loses confidence.
 */
export function validateObservations(
  observations: readonly NormalizedObservation[],
  options: ValidationOptions = {}
): ValidatedObservations {
  const nowMs = options.nowMs ?? Date.now();
  const maxQuoteAgeMs = options.maxQuoteAgeMs ?? DEFAULT_MAX_QUOTE_AGE_MS;
  const maxReferenceDeviationPct =
    options.maxReferenceDeviationPct ?? DEFAULT_MAX_REFERENCE_DEVIATION_PCT;
  const statisticalDeviationPct =
    options.statisticalDeviationPct ?? DEFAULT_STATISTICAL_DEVIATION_PCT;

  const accepted: NormalizedObservation[] = [];
  const rejected: ObservationRejection[] = [];

  const reject = (observation: NormalizedObservation, reason: ObservationRejection["reason"], detail?: string) => {
    rejected.push({
      providerId: observation.providerId,
      sellerName: observation.sellerName,
      direction: observation.direction,
      price: observation.price,
      reason,
      detail,
    });
  };

  for (const observation of observations) {
    if (
      !Number.isFinite(observation.price) ||
      observation.price <= 0 ||
      !Number.isFinite(observation.pricePerGramEgp) ||
      observation.pricePerGramEgp <= 0
    ) {
      reject(observation, "invalid_price");
      continue;
    }

    const observedMs = parseIsoTimestamp(observation.observedAt) ?? parseIsoTimestamp(observation.receivedAt);
    if (observedMs === null || nowMs - observedMs > maxQuoteAgeMs) {
      reject(
        observation,
        "stale_observation",
        observedMs === null ? "missing timestamp" : `${Math.round((nowMs - observedMs) / 1000)}s old`
      );
      continue;
    }

    const reference = options.referencePerGramEgp;
    if (typeof reference === "number" && reference > 0) {
      const deviation = Math.abs(observation.pricePerGramEgp - reference) / reference;
      if (deviation > maxReferenceDeviationPct) {
        reject(
          observation,
          "reference_deviation",
          `${(deviation * 100).toFixed(1)}% from reference`
        );
        continue;
      }
    }

    accepted.push(observation);
  }

  // Robust per-direction outlier rejection. With fewer than four observations a
  // MAD calculation is too unstable, so only the absolute guards above apply.
  const byDirection = new Map<PriceDirection, NormalizedObservation[]>([
    ["dealer_buy", []],
    ["dealer_sell", []],
  ]);
  for (const observation of accepted) {
    byDirection.get(observation.direction)?.push(observation);
  }

  const kept: NormalizedObservation[] = [];
  for (const [, group] of byDirection) {
    if (group.length < 4) {
      kept.push(...group);
      continue;
    }

    const values = group.map((observation) => observation.pricePerGramEgp);
    const centre = median(values);
    const mad = medianAbsoluteDeviation(values, centre);
    if (centre === null || mad === null) {
      kept.push(...group);
      continue;
    }

    // 1.4826 scales MAD to a standard deviation for normally distributed data.
    const robustLimit = 3 * 1.4826 * mad;
    const percentageLimit = centre * statisticalDeviationPct;
    const limit = Math.max(robustLimit, percentageLimit);

    for (const observation of group) {
      const deviation = Math.abs(observation.pricePerGramEgp - centre);
      if (deviation > limit && deviation / centre > statisticalDeviationPct) {
        reject(observation, "statistical_outlier", `${(deviation / centre * 100).toFixed(1)}% from median`);
      } else {
        kept.push(observation);
      }
    }
  }

  return { accepted: kept, rejected };
}

export interface FreshnessInput {
  observedAt: string | null;
  receivedAt: string | null;
  providerFreshness: FreshnessState | null;
  lastSuccessAt: string | null;
  nowMs?: number;
  maxQuoteAgeMs?: number;
  maxCollectionAgeMs?: number;
}

export function computeFreshness(input: FreshnessInput): Freshness {
  const nowMs = input.nowMs ?? Date.now();
  const maxQuoteAgeMs = input.maxQuoteAgeMs ?? DEFAULT_MAX_QUOTE_AGE_MS;
  const maxCollectionAgeMs = input.maxCollectionAgeMs ?? DEFAULT_MAX_COLLECTION_AGE_MS;
  const reasons: string[] = [];

  const observedMs = parseIsoTimestamp(input.observedAt);
  const receivedMs = parseIsoTimestamp(input.receivedAt);
  const referenceMs = observedMs ?? receivedMs;
  const ageSeconds = referenceMs === null ? null : Math.max(0, Math.round((nowMs - referenceMs) / 1000));

  if (referenceMs === null) {
    reasons.push("missing_observation_timestamp");
  } else if (nowMs - referenceMs > maxQuoteAgeMs) {
    reasons.push("quote_age_exceeded");
  }

  const lastSuccessMs = parseIsoTimestamp(input.lastSuccessAt);
  const lastSuccessAgeSeconds =
    lastSuccessMs === null ? null : Math.max(0, Math.round((nowMs - lastSuccessMs) / 1000));
  if (lastSuccessMs === null) {
    reasons.push("no_successful_collection");
  } else if (nowMs - lastSuccessMs > maxCollectionAgeMs) {
    reasons.push("collection_age_exceeded");
  }

  if (input.providerFreshness === "stale") reasons.push("provider_reports_stale");
  if (input.providerFreshness === "unavailable") reasons.push("provider_reports_unavailable");

  const checkedAt = new Date(nowMs).toISOString();
  if (referenceMs === null && input.providerFreshness === null) {
    return {
      state: "unavailable",
      stale: true,
      ageSeconds,
      lastSuccessAgeSeconds,
      observedAt: input.observedAt,
      checkedAt,
      reasons: reasons.length > 0 ? reasons : ["no_data"],
    };
  }

  const stale = reasons.length > 0;
  return {
    state: stale ? "stale" : "fresh",
    stale,
    ageSeconds,
    lastSuccessAgeSeconds,
    observedAt: input.observedAt,
    checkedAt,
    reasons,
  };
}

export interface ConfidenceInput {
  coverage: Coverage;
  freshness: Freshness;
  invertedSpread?: boolean;
  referenceDeviationPct?: number | null;
}

export function computeConfidence(input: ConfidenceInput): Confidence {
  const { coverage, freshness } = input;
  const notes: string[] = [];

  if (coverage.observationCount === 0) {
    return {
      level: "none",
      score: 0,
      coverage,
      notes: ["no_accepted_observations"],
    };
  }

  let score =
    coverage.observationCount >= 5
      ? 55
      : coverage.observationCount >= 3
        ? 45
        : coverage.observationCount >= 2
          ? 35
          : 20;

  if (coverage.providerCount >= 2) {
    score += 25;
    notes.push("multiple_independent_providers");
  } else {
    score += 10;
    notes.push("single_provider");
  }

  score += Math.min(15, coverage.sellerCount * 3);

  if (freshness.state === "stale") {
    score -= 25;
    notes.push("stale_data");
  } else if (freshness.state === "unavailable") {
    score -= 50;
    notes.push("unavailable_data");
  }

  score -= Math.min(15, coverage.rejectedCount * 2);
  if (coverage.rejectedCount > 0) notes.push("observations_rejected");

  if (input.invertedSpread) {
    score -= 15;
    notes.push("inverted_spread");
  }

  if (typeof input.referenceDeviationPct === "number" && input.referenceDeviationPct > 0.15) {
    score -= 10;
    notes.push("high_reference_deviation");
  }

  const clamped = Math.round(clamp(score, 0, 100));
  const level: ConfidenceLevel =
    clamped >= 75 ? "high" : clamped >= 50 ? "normal" : clamped >= 25 ? "low" : "none";

  return { level, score: clamped, coverage, notes };
}

/** Combines the two side confidences into one asset-level confidence. */
export function combineConfidence(
  left: Confidence | null,
  right: Confidence | null,
  freshness: Freshness,
  invertedSpread: boolean
): Confidence {
  const sides = [left, right].filter((value): value is Confidence => value !== null);
  if (sides.length === 0) {
    return {
      level: "none",
      score: 0,
      coverage: { providerCount: 0, sellerCount: 0, observationCount: 0, rejectedCount: 0 },
      notes: ["no_accepted_observations"],
    };
  }

  const coverage: Coverage = {
    providerCount: Math.max(...sides.map((side) => side.coverage.providerCount)),
    sellerCount: Math.max(...sides.map((side) => side.coverage.sellerCount)),
    observationCount: sides.reduce((sum, side) => sum + side.coverage.observationCount, 0),
    rejectedCount: sides.reduce((sum, side) => sum + side.coverage.rejectedCount, 0),
  };

  return computeConfidence({
    coverage,
    freshness,
    invertedSpread,
    referenceDeviationPct: null,
  });
}
