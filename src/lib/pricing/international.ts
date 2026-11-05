import { fetchMetalPrices } from "@/lib/db";
import { getSetting } from "@/lib/db";
import { parseIsoTimestamp } from "./validation";

export interface InternationalReference {
  goldPerOzUsd: number;
  silverPerOzUsd: number;
  usdEgp: number;
  goldPerGramEgp: number;
  silverPerGramEgp: number;
  updatedAt: string | null;
  source: string;
  stale: boolean;
}

interface CachedMetals {
  goldPerOzUsd?: unknown;
  silverPerOzUsd?: unknown;
  usdEgp?: unknown;
  updated_at?: unknown;
  source?: unknown;
  stale?: unknown;
}

const TROY_OUNCE_GRAMS = 31.1035;

function toPositiveNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : 0;
}

function buildReference(
  cached: CachedMetals | null,
  fallbackStale: boolean
): InternationalReference | null {
  if (!cached) return null;
  const goldPerOzUsd = toPositiveNumber(cached.goldPerOzUsd);
  const silverPerOzUsd = toPositiveNumber(cached.silverPerOzUsd);
  const usdEgp = toPositiveNumber(cached.usdEgp);
  if (usdEgp <= 0) return null;

  const updatedAt = typeof cached.updated_at === "string" ? cached.updated_at : null;
  return {
    goldPerOzUsd,
    silverPerOzUsd,
    usdEgp,
    goldPerGramEgp:
      goldPerOzUsd > 0 ? (goldPerOzUsd * usdEgp) / TROY_OUNCE_GRAMS : 0,
    silverPerGramEgp:
      silverPerOzUsd > 0 ? (silverPerOzUsd * usdEgp) / TROY_OUNCE_GRAMS : 0,
    updatedAt,
    source: typeof cached.source === "string" ? cached.source : "cached",
    stale: fallbackStale,
  };
}

/**
 * Reads the cached international spot/FX reference used only for validation.
 * It is never served as an Egyptian dealer quote.
 */
export async function readInternationalReference(
  maxAgeMs = 6 * 60 * 60 * 1000
): Promise<InternationalReference | null> {
  let cached: CachedMetals | null = null;
  try {
    const raw = await getSetting("international_metals_json");
    cached = raw ? (JSON.parse(raw) as CachedMetals) : null;
  } catch {
    cached = null;
  }

  const reference = buildReference(cached, false);
  if (!reference) return null;

  const updatedMs = parseIsoTimestamp(reference.updatedAt);
  const stale = updatedMs === null || Date.now() - updatedMs > maxAgeMs;
  return { ...reference, stale };
}

/** Refreshes the reference only when the cached copy is missing or stale. */
export async function ensureInternationalReference(
  maxAgeMs = 6 * 60 * 60 * 1000
): Promise<InternationalReference | null> {
  const cached = await readInternationalReference(maxAgeMs);
  if (cached && !cached.stale) return cached;

  try {
    const fresh = await fetchMetalPrices();
    if (fresh && fresh.usdEgp > 0 && fresh.goldPerOzUsd > 0) {
      return {
        goldPerOzUsd: fresh.goldPerOzUsd,
        silverPerOzUsd: fresh.silverPerOzUsd,
        usdEgp: fresh.usdEgp,
        goldPerGramEgp: (fresh.goldPerOzUsd * fresh.usdEgp) / TROY_OUNCE_GRAMS,
        silverPerGramEgp:
          fresh.silverPerOzUsd > 0
            ? (fresh.silverPerOzUsd * fresh.usdEgp) / TROY_OUNCE_GRAMS
            : 0,
        updatedAt: new Date().toISOString(),
        source: "fetchMetalPrices",
        stale: false,
      };
    }
  } catch (error) {
    console.warn("[pricing] international reference refresh failed:", (error as Error).message);
  }

  // Keep the stale cached reference for validation only; it is flagged stale
  // and never presented as a live dealer quote.
  return cached ? { ...cached, stale: true } : null;
}
