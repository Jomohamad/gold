import { z } from "zod";
import { roundMoney, roundGrams, type PriceSnapshot } from "@/lib/portfolio";

/**
 * Gold bar/coin manufacturer fee comparison.
 *
 * Every commercial figure is optional because most manufacturers only publish
 * one or two of them. The UI must show "not published" for missing data and
 * never derive a fee that the manufacturer did not state. The only derived
 * numbers are clearly labelled estimates (e.g. retail built from melt + making
 * charge when a retail price was not supplied).
 */

export const PRODUCT_TYPES = ["bar", "coin"] as const;
export type ProductType = (typeof PRODUCT_TYPES)[number];

export const VERIFICATION_STATUSES = ["verified", "unverified", "outdated"] as const;
export type VerificationStatus = (typeof VERIFICATION_STATUSES)[number];

export interface GoldManufacturer {
  id: number;
  slug: string;
  name_ar: string;
  name_en: string;
  logo_url: string;
  country: string;
  website_url: string;
  description_ar: string;
  description_en: string;
  is_active: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface GoldManufacturerProduct {
  id: number;
  manufacturer_id: number;
  name_ar: string;
  name_en: string;
  product_type: ProductType;
  weight_grams: number;
  karat: number;
  making_charge_egp_per_gram: number | null;
  making_charge_percent: number | null;
  cashback_percent: number | null;
  retail_price_egp_per_gram: number | null;
  buyback_price_egp_per_gram: number | null;
  conditions_ar: string;
  conditions_en: string;
  notes_ar: string;
  notes_en: string;
  source_url: string;
  verification_status: VerificationStatus;
  verified_at: string | null;
  is_public: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

export interface ProductMetrics {
  meltValue: number | null;
  meltPerGram: number | null;
  /** Fine-gold content: weight × karat / 24. */
  pureGrams: number;
  makingChargePerGram: number | null;
  /** True when `makingChargePerGram` was derived from a stated percentage. */
  makingChargeDerived: boolean;
  retailPerGram: number | null;
  /** True when retail was estimated as melt + making charge. */
  retailEstimated: boolean;
  premiumOverMeltPercent: number | null;
  buybackPerGram: number | null;
  buybackDifferencePerGram: number | null;
  spreadPerGram: number | null;
  cashbackPercent: number | null;
  priceSource: "live" | "derived" | "unavailable";
}

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const optionalPositive = z
  .union([z.coerce.number().positive().max(1_000_000_000), z.null()])
  .optional()
  .transform((value) => (value === undefined ? null : value));
const optionalPercent = z
  .union([z.coerce.number().min(0).max(1000), z.null()])
  .optional()
  .transform((value) => (value === undefined ? null : value));

export const manufacturerInputSchema = z.object({
  slug: z
    .string()
    .trim()
    .min(2)
    .max(80)
    .regex(slugPattern, "Use lowercase letters, numbers and dashes"),
  name_ar: z.string().trim().max(160).default(""),
  name_en: z.string().trim().max(160).default(""),
  logo_url: z.string().trim().max(500).default(""),
  country: z.string().trim().max(8).default("EG"),
  website_url: z.string().trim().max(500).default(""),
  description_ar: z.string().trim().max(3000).default(""),
  description_en: z.string().trim().max(3000).default(""),
  is_active: z.coerce.number().int().min(0).max(1).default(1),
  sort_order: z.coerce.number().int().min(0).max(1_000_000).default(0),
}).refine((value) => Boolean(value.name_ar || value.name_en), {
  message: "A manufacturer name is required",
  path: ["name_en"],
});

export const manufacturerProductInputSchema = z.object({
  manufacturer_id: z.coerce.number().int().positive(),
  name_ar: z.string().trim().max(160).default(""),
  name_en: z.string().trim().max(160).default(""),
  product_type: z.enum(PRODUCT_TYPES).default("bar"),
  weight_grams: z.coerce.number().positive().max(1_000_000),
  karat: z.coerce.number().int().min(1).max(24),
  making_charge_egp_per_gram: optionalPositive,
  making_charge_percent: optionalPercent,
  cashback_percent: optionalPercent,
  retail_price_egp_per_gram: optionalPositive,
  buyback_price_egp_per_gram: optionalPositive,
  conditions_ar: z.string().trim().max(3000).default(""),
  conditions_en: z.string().trim().max(3000).default(""),
  notes_ar: z.string().trim().max(3000).default(""),
  notes_en: z.string().trim().max(3000).default(""),
  source_url: z.string().trim().max(500).default(""),
  verification_status: z.enum(VERIFICATION_STATUSES).default("unverified"),
  verified_at: z
    .union([z.string().trim().max(40), z.null()])
    .optional()
    .transform((value) => (value ? value : null)),
  is_public: z.coerce.number().int().min(0).max(1).default(1),
  sort_order: z.coerce.number().int().min(0).max(1_000_000).default(0),
}).refine((value) => Boolean(value.name_ar || value.name_en), {
  message: "A product name is required",
  path: ["name_en"],
});

export type ManufacturerInput = z.infer<typeof manufacturerInputSchema>;
export type ManufacturerProductInput = z.infer<typeof manufacturerProductInputSchema>;

export function parseManufacturerBody(
  body: unknown
): { ok: true; value: ManufacturerInput } | { ok: false; error: string } {
  const parsed = manufacturerInputSchema.safeParse(body);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid manufacturer data" };
  }
  return { ok: true, value: parsed.data };
}

export function parseManufacturerProductBody(
  body: unknown
): { ok: true; value: ManufacturerProductInput } | { ok: false; error: string } {
  const parsed = manufacturerProductInputSchema.safeParse(body);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid product data" };
  }
  return { ok: true, value: parsed.data };
}

export function asManufacturer(row: Record<string, unknown>): GoldManufacturer {
  return {
    id: Number(row.id),
    slug: String(row.slug ?? ""),
    name_ar: String(row.name_ar ?? ""),
    name_en: String(row.name_en ?? ""),
    logo_url: String(row.logo_url ?? ""),
    country: String(row.country ?? "EG"),
    website_url: String(row.website_url ?? ""),
    description_ar: String(row.description_ar ?? ""),
    description_en: String(row.description_en ?? ""),
    is_active: Number(row.is_active ?? 1),
    sort_order: Number(row.sort_order ?? 0),
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

const numericOrNull = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
};

export function asManufacturerProduct(row: Record<string, unknown>): GoldManufacturerProduct {
  const type = String(row.product_type ?? "bar");
  const status = String(row.verification_status ?? "unverified");
  return {
    id: Number(row.id),
    manufacturer_id: Number(row.manufacturer_id),
    name_ar: String(row.name_ar ?? ""),
    name_en: String(row.name_en ?? ""),
    product_type: (PRODUCT_TYPES as readonly string[]).includes(type)
      ? (type as ProductType)
      : "bar",
    weight_grams: Number(row.weight_grams),
    karat: Number(row.karat),
    making_charge_egp_per_gram: numericOrNull(row.making_charge_egp_per_gram),
    making_charge_percent: numericOrNull(row.making_charge_percent),
    cashback_percent: numericOrNull(row.cashback_percent),
    retail_price_egp_per_gram: numericOrNull(row.retail_price_egp_per_gram),
    buyback_price_egp_per_gram: numericOrNull(row.buyback_price_egp_per_gram),
    conditions_ar: String(row.conditions_ar ?? ""),
    conditions_en: String(row.conditions_en ?? ""),
    notes_ar: String(row.notes_ar ?? ""),
    notes_en: String(row.notes_en ?? ""),
    source_url: String(row.source_url ?? ""),
    verification_status: (VERIFICATION_STATUSES as readonly string[]).includes(status)
      ? (status as VerificationStatus)
      : "unverified",
    verified_at: row.verified_at ? String(row.verified_at) : null,
    is_public: Number(row.is_public ?? 1),
    sort_order: Number(row.sort_order ?? 0),
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

/**
 * The 24K buy price is the pure-gold baseline. A product's melt value uses its
 * own karat, scaled from 24K when no exact row exists (flagged as derived).
 */
export function computeProductMetrics(
  product: GoldManufacturerProduct,
  snapshot: PriceSnapshot
): ProductMetrics {
  const weight = product.weight_grams;
  const pureGrams = weight * (product.karat / 24);
  const exact = snapshot.byKarat.get(`${product.karat}K`);
  const pure24 = snapshot.byKarat.get("24K");

  let priceSource: ProductMetrics["priceSource"] = "unavailable";
  let meltPerGram: number | null = null;
  if (exact && exact.buy > 0) {
    meltPerGram = roundMoney(exact.buy);
    priceSource = "live";
  } else if (pure24 && pure24.buy > 0) {
    meltPerGram = roundMoney(pure24.buy * (product.karat / 24));
    priceSource = "derived";
  }

  const meltValue =
    pure24 && pure24.buy > 0
      ? roundMoney(pureGrams * pure24.buy)
      : meltPerGram !== null
        ? roundMoney(weight * meltPerGram)
        : null;

  let makingChargePerGram: number | null = null;
  let makingChargeDerived = false;
  if (product.making_charge_egp_per_gram !== null) {
    makingChargePerGram = roundMoney(product.making_charge_egp_per_gram);
  } else if (product.making_charge_percent !== null && meltPerGram !== null) {
    makingChargePerGram = roundMoney((meltPerGram * product.making_charge_percent) / 100);
    makingChargeDerived = true;
  }

  let retailPerGram: number | null = null;
  let retailEstimated = false;
  if (product.retail_price_egp_per_gram !== null) {
    retailPerGram = roundMoney(product.retail_price_egp_per_gram);
  } else if (meltPerGram !== null && makingChargePerGram !== null) {
    retailPerGram = roundMoney(meltPerGram + makingChargePerGram);
    retailEstimated = true;
  }

  const premiumOverMeltPercent =
    retailPerGram !== null && meltPerGram !== null && meltPerGram > 0
      ? Math.round(((retailPerGram - meltPerGram) / meltPerGram) * 10_000) / 100
      : null;

  const buybackPerGram =
    product.buyback_price_egp_per_gram !== null
      ? roundMoney(product.buyback_price_egp_per_gram)
      : null;
  const buybackDifferencePerGram =
    buybackPerGram !== null && meltPerGram !== null
      ? roundMoney(buybackPerGram - meltPerGram)
      : null;
  const spreadPerGram =
    buybackPerGram !== null && retailPerGram !== null
      ? roundMoney(retailPerGram - buybackPerGram)
      : null;

  return {
    meltValue,
    meltPerGram,
    pureGrams: roundGrams(pureGrams),
    makingChargePerGram,
    makingChargeDerived,
    retailPerGram,
    retailEstimated,
    premiumOverMeltPercent,
    buybackPerGram,
    buybackDifferencePerGram,
    spreadPerGram,
    cashbackPercent: product.cashback_percent,
    priceSource,
  };
}

/** Product weight is validated on input; this keeps the total consistent. */
export function productTotalGrams(product: GoldManufacturerProduct): number {
  return roundGrams(product.weight_grams);
}
