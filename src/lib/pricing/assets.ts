import type { AssetDefinition } from "./types";

/** Troy ounce in grams, matching the legacy pricing code. */
export const TROY_OUNCE_GRAMS = 31.1035;

/** The Egyptian gold pound is an 8 g 21K coin. */
export const GOLD_POUND_GRAMS = 8;

export const KARAT_PURITY: Record<string, number> = {
  "24K": 1,
  "22K": 0.9167,
  "21K": 0.875,
  "18K": 0.75,
  "14K": 0.5833,
  "12K": 0.5,
  "10K": 0.4167,
  "9K": 0.375,
  "8K": 0.3333,
};

const GRAM_ASSET = (karat: string): AssetDefinition => ({
  key: `gold:${karat.toLowerCase()}`,
  kind: "gold",
  labelEn: `${karat} gold`,
  labelAr: `ذهب عيار ${karat.replace("K", "")}`,
  unit: "gram",
  purity: KARAT_PURITY[karat],
  gramsPerUnit: 1,
  legacyKarat: karat,
  karat,
  derivedFrom: karat === "24K" || karat === "21K" || karat === "18K" ? undefined : "gold:24k",
});

/**
 * Canonical assets served by the pricing engine.
 *
 * Daleelak currently publishes direct quotes for 24K, 21K, 18K, the gold pound
 * and several silver purities. The remaining karats/coin fractions are derived
 * from those base quotes and are always labelled `calculated`; they are never
 * presented as direct shop quotes.
 */
export const ASSET_DEFINITIONS: readonly AssetDefinition[] = [
  GRAM_ASSET("24K"),
  GRAM_ASSET("22K"),
  GRAM_ASSET("21K"),
  GRAM_ASSET("18K"),
  GRAM_ASSET("14K"),
  GRAM_ASSET("12K"),
  GRAM_ASSET("10K"),
  GRAM_ASSET("9K"),
  GRAM_ASSET("8K"),
  {
    key: "gold:pound",
    kind: "gold",
    labelEn: "Gold pound (8 g, 21K)",
    labelAr: "جنيه ذهب (8 جرام عيار 21)",
    unit: "coin",
    purity: KARAT_PURITY["21K"],
    gramsPerUnit: GOLD_POUND_GRAMS,
    legacyKarat: "pound",
    derivedFrom: undefined,
  },
  {
    key: "gold:half_pound",
    kind: "gold",
    labelEn: "Half gold pound (4 g, 21K)",
    labelAr: "نصف جنيه ذهب (4 جرام عيار 21)",
    unit: "coin",
    purity: KARAT_PURITY["21K"],
    gramsPerUnit: GOLD_POUND_GRAMS / 2,
    legacyKarat: "half_pound",
    derivedFrom: "gold:pound",
  },
  {
    key: "gold:quarter_pound",
    kind: "gold",
    labelEn: "Quarter gold pound (2 g, 21K)",
    labelAr: "ربع جنيه ذهب (2 جرام عيار 21)",
    unit: "coin",
    purity: KARAT_PURITY["21K"],
    gramsPerUnit: GOLD_POUND_GRAMS / 4,
    legacyKarat: "quarter_pound",
    derivedFrom: "gold:pound",
  },
  {
    key: "gold:ounce",
    kind: "gold",
    labelEn: "Gold ounce (24K)",
    labelAr: "أونصة ذهب (عيار 24)",
    unit: "ounce",
    purity: 1,
    gramsPerUnit: TROY_OUNCE_GRAMS,
    legacyKarat: "ounce",
    derivedFrom: "gold:24k",
  },
  {
    key: "silver:999",
    kind: "silver",
    labelEn: "Silver 999",
    labelAr: "فضة 999",
    unit: "gram",
    purity: 0.999,
    gramsPerUnit: 1,
    legacyKarat: "silver",
  },
  {
    key: "silver:925",
    kind: "silver",
    labelEn: "Silver 925",
    labelAr: "فضة 925",
    unit: "gram",
    purity: 0.925,
    gramsPerUnit: 1,
    legacyKarat: null,
  },
  {
    key: "silver:900",
    kind: "silver",
    labelEn: "Silver 900",
    labelAr: "فضة 900",
    unit: "gram",
    purity: 0.9,
    gramsPerUnit: 1,
    legacyKarat: null,
  },
  {
    key: "silver:800",
    kind: "silver",
    labelEn: "Silver 800",
    labelAr: "فضة 800",
    unit: "gram",
    purity: 0.8,
    gramsPerUnit: 1,
    legacyKarat: null,
  },
  {
    key: "silver:600",
    kind: "silver",
    labelEn: "Silver 600",
    labelAr: "فضة 600",
    unit: "gram",
    purity: 0.6,
    gramsPerUnit: 1,
    legacyKarat: null,
  },
  {
    key: "silver:pound",
    kind: "silver",
    labelEn: "Silver pound",
    labelAr: "جنيه فضة",
    unit: "coin",
    purity: 0.925,
    gramsPerUnit: GOLD_POUND_GRAMS,
    legacyKarat: null,
  },
];

const BY_KEY = new Map(ASSET_DEFINITIONS.map((asset) => [asset.key, asset]));

export function assetByKey(key: string): AssetDefinition | null {
  return BY_KEY.get(key) ?? null;
}

export function assetByLegacyKarat(karat: string): AssetDefinition | null {
  return ASSET_DEFINITIONS.find((asset) => asset.legacyKarat === karat) ?? null;
}

export function goldAssets(): AssetDefinition[] {
  return ASSET_DEFINITIONS.filter((asset) => asset.kind === "gold");
}

export function publicAssets(): AssetDefinition[] {
  return ASSET_DEFINITIONS.filter((asset) => asset.legacyKarat !== null);
}

/**
 * Parses user-facing karat/asset input (`21`, `21k`, `GOLD21K`, `gold-21k`,
 * `gold:21k`, `pound`) into a canonical asset. Returns null when unknown.
 */
export function resolveAssetInput(input: string): AssetDefinition | null {
  const raw = input.trim().toLowerCase();
  if (!raw) return null;

  if (BY_KEY.has(raw)) return BY_KEY.get(raw) ?? null;

  const normalized = raw
    .replace(/\s+/g, "")
    .replace(/^gold[-_:]?/, "")
    .replace(/^silver[-_:]?/, (prefix) => prefix)
    .replace(/k$/, "");

  const karatMatch = normalized.match(/^(\d{1,2})$/);
  if (karatMatch) {
    const key = `gold:${karatMatch[1]}k`;
    if (BY_KEY.has(key)) return BY_KEY.get(key) ?? null;
  }

  const silverMatch = raw.match(/^(?:silver[-_:]?)?(\d{3})$/);
  if (silverMatch) {
    const key = `silver:${silverMatch[1]}`;
    if (BY_KEY.has(key)) return BY_KEY.get(key) ?? null;
  }

  const aliases: Record<string, string> = {
    pound: "gold:pound",
    "gold-pound": "gold:pound",
    goldpound: "gold:pound",
    "half-pound": "gold:half_pound",
    halfpound: "gold:half_pound",
    "quarter-pound": "gold:quarter_pound",
    quarterpound: "gold:quarter_pound",
    "half_pound": "gold:half_pound",
    "quarter_pound": "gold:quarter_pound",
    ounce: "gold:ounce",
    oz: "gold:ounce",
    silver: "silver:999",
    "silver-999": "silver:999",
    "silver-925": "silver:925",
    "silver-900": "silver:900",
    "silver-800": "silver:800",
    "silver-600": "silver:600",
    "silver-pound": "silver:pound",
  };
  const alias = aliases[raw] ?? aliases[normalized];
  return alias ? BY_KEY.get(alias) ?? null : null;
}

/** Converts a published price to EGP per gram of the quoted unit. */
export function pricePerGram(
  price: number,
  gramsPerUnit: number
): number {
  if (!Number.isFinite(price) || price <= 0) return 0;
  if (!Number.isFinite(gramsPerUnit) || gramsPerUnit <= 0) return 0;
  return price / gramsPerUnit;
}

/** Converts an EGP-per-gram value back to the asset's published unit. */
export function priceFromPerGram(
  perGram: number,
  gramsPerUnit: number
): number {
  if (!Number.isFinite(perGram) || perGram <= 0) return 0;
  return perGram * gramsPerUnit;
}

/** Rounds to two decimals without float artefacts for typical EGP values. */
export function roundPrice(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}
