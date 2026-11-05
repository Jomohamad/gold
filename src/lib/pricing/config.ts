import type { ProviderDefinition } from "./types";

function numberFromEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function booleanFromEnv(name: string, fallback: boolean): boolean {
  const raw = process.env[name];
  if (raw === undefined) return fallback;
  return raw !== "0" && raw.toLowerCase() !== "false";
}

export interface PricingRuntimeConfig {
  collectionEnabled: boolean;
  collectionIntervalSeconds: number;
  leaseSeconds: number;
  maxQuoteAgeSeconds: number;
  maxCollectionAgeSeconds: number;
  referenceMaxDeviationPct: number;
  statisticalDeviationPct: number;
  publicRateLimitPerMinute: number;
  historyMaxDays: number;
  historyMaxRows: number;
}

export function pricingConfig(): PricingRuntimeConfig {
  return {
    collectionEnabled: booleanFromEnv("PRICE_COLLECTION_ENABLED", true),
    collectionIntervalSeconds: numberFromEnv("PRICE_COLLECTION_INTERVAL_SECONDS", 300),
    leaseSeconds: numberFromEnv("PRICE_COLLECTION_LEASE_SECONDS", 120),
    maxQuoteAgeSeconds: numberFromEnv("PRICE_MAX_QUOTE_AGE_SECONDS", 36 * 60 * 60),
    maxCollectionAgeSeconds: numberFromEnv("PRICE_MAX_COLLECTION_AGE_SECONDS", 6 * 60 * 60),
    referenceMaxDeviationPct: numberFromEnv("PRICE_REFERENCE_MAX_DEVIATION_PCT", 60) / 100,
    statisticalDeviationPct: numberFromEnv("PRICE_STATISTICAL_DEVIATION_PCT", 15) / 100,
    publicRateLimitPerMinute: numberFromEnv("PRICE_API_RATE_LIMIT_PER_MINUTE", 120),
    historyMaxDays: numberFromEnv("PRICE_HISTORY_MAX_DAYS", 90),
    historyMaxRows: numberFromEnv("PRICE_HISTORY_MAX_ROWS", 5000),
  };
}

/**
 * Provider catalogue. A provider may be added without touching the pricing
 * engine: implement a parser returning NormalizedObservation[] and register it
 * here plus in the collector adapter map.
 */
export const DALEELAK_DEFINITION: ProviderDefinition = {
  id: "daleelak",
  name: "Daleelak",
  homepage: "https://getdaleelak.com",
  license:
    "Free public API; link-back appreciated. Rates are indicative and for information only, not financial advice. Commercial licensing not currently offered.",
  refreshIntervalSeconds: numberFromEnv("DALEELAK_REFRESH_INTERVAL_SECONDS", 300),
  dailyLimit: 1000,
  perMinuteLimit: 240,
  maxQuoteAgeSeconds: numberFromEnv("DALEELAK_MAX_QUOTE_AGE_SECONDS", 36 * 60 * 60),
  maxCollectionAgeSeconds: numberFromEnv("DALEELAK_MAX_COLLECTION_AGE_SECONDS", 6 * 60 * 60),
  enabled: booleanFromEnv("DALEELAK_ENABLED", true),
};

export const PRICING_PROVIDERS: readonly ProviderDefinition[] = [DALEELAK_DEFINITION];

export function providerDefinition(id: string): ProviderDefinition | null {
  return PRICING_PROVIDERS.find((provider) => provider.id === id) ?? null;
}

/** Contact header requested by the provider; never a secret. */
export function providerContactHeader(): string {
  return (
    process.env.DALEELAK_CONTACT?.trim() ||
    process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
    "https://egoldlive.com"
  );
}
