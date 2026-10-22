import { z } from "zod";
import { getSetting } from "@/lib/db";
import {
  loadPriceSnapshot,
  roundGrams,
  roundMoney,
  type PriceSnapshot,
} from "@/lib/portfolio";

/**
 * Gold Zakat calculation.
 *
 * The default nisab is 85 grams of pure gold (the commonly used 20-mithqal
 * figure) and the rate is 2.5%. Both are read from settings on the server so an
 * admin change applies to every calculation; the browser cannot submit its own
 * nisab or rate.
 *
 * Pure-gold equivalent = weight x (karat / 24). It is shown separately from
 * physical weight so a 21K bracelet is not mistaken for 21 grams of pure gold.
 *
 * This is an estimate and not a fatwa: the page explains that scholars differ
 * about personal-use jewellery and about which price basis to use.
 */

export const ZAKAT_DEFAULT_NISAB_GRAMS = 85;
export const ZAKAT_DEFAULT_RATE_PERCENT = 2.5;

export const ZAKAT_BASIS = ["resale", "retail"] as const;
export type ZakatBasis = (typeof ZAKAT_BASIS)[number];

export const zakatItemSchema = z.object({
  label: z.string().trim().max(120).default(""),
  karat: z.coerce.number().int().min(1).max(24),
  weight_grams: z.coerce.number().positive().max(1_000_000),
  personal_use: z.coerce.boolean().default(false),
});

export const zakatInputSchema = z.object({
  items: z.array(zakatItemSchema).min(1).max(200),
  basis: z.enum(ZAKAT_BASIS).default("resale"),
  hawl_completed: z.coerce.boolean().default(false),
  include_personal_jewelry: z.coerce.boolean().default(false),
});

export type ZakatItemInput = z.infer<typeof zakatItemSchema>;
export type ZakatInput = z.infer<typeof zakatInputSchema>;

export interface ZakatConfig {
  nisabGrams: number;
  ratePercent: number;
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface ZakatItemResult {
  label: string;
  karat: number;
  weightGrams: number;
  pureGrams: number;
  pricePerGram: number | null;
  value: number | null;
  personalUse: boolean;
  priceSource: "live" | "derived" | "unavailable";
}

export interface ZakatResult {
  config: ZakatConfig;
  basis: ZakatBasis;
  hawlCompleted: boolean;
  includePersonalJewelry: boolean;
  items: ZakatItemResult[];
  excludedPersonalItems: number;
  totalWeightGrams: number;
  totalPureGrams: number;
  zakatableValue: number | null;
  amountAtRate: number | null;
  dueAmount: number | null;
  eligible: boolean;
  complete: boolean;
  missingPrices: number;
}

export function parseZakatBody(
  body: unknown
): { ok: true; value: ZakatInput } | { ok: false; error: string } {
  const parsed = zakatInputSchema.safeParse(body);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid Zakat input" };
  }
  return { ok: true, value: parsed.data };
}

function positiveSetting(raw: string | null, fallback: number): number {
  if (raw === null) return fallback;
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

export async function loadZakatConfig(): Promise<ZakatConfig> {
  const [nisabRaw, rateRaw, updatedAt, updatedBy] = await Promise.all([
    getSetting("zakat_nisab_grams"),
    getSetting("zakat_rate_percent"),
    getSetting("zakat_config_updated_at"),
    getSetting("zakat_config_updated_by"),
  ]);
  return {
    nisabGrams: positiveSetting(nisabRaw, ZAKAT_DEFAULT_NISAB_GRAMS),
    ratePercent: positiveSetting(rateRaw, ZAKAT_DEFAULT_RATE_PERCENT),
    updatedAt: updatedAt || null,
    updatedBy: updatedBy || null,
  };
}

/** Resolves a per-gram price for one karat under the chosen basis. */
function priceFor(
  karat: number,
  basis: ZakatBasis,
  snapshot: PriceSnapshot
): { price: number | null; source: "live" | "derived" | "unavailable" } {
  const exact = snapshot.byKarat.get(`${karat}K`);
  const pick = (row: { buy: number; sell: number }): number | null => {
    const value = basis === "resale" ? row.buy : row.sell;
    return Number.isFinite(value) && value > 0 ? value : null;
  };

  if (exact) {
    const value = pick(exact);
    if (value !== null) return { price: value, source: "live" };
  }

  const pure = snapshot.byKarat.get("24K");
  if (pure) {
    const base = pick(pure);
    if (base !== null) {
      return {
        price: roundMoney(base * (karat / 24)),
        source: "derived",
      };
    }
  }
  return { price: null, source: "unavailable" };
}

export function calculateZakat(
  input: ZakatInput,
  config: ZakatConfig,
  snapshot: PriceSnapshot
): ZakatResult {
  const included = input.include_personal_jewelry
    ? input.items
    : input.items.filter((item) => !item.personal_use);
  const excludedPersonalItems = input.items.length - included.length;

  const items: ZakatItemResult[] = included.map((item) => {
    const pureGrams = roundGrams(item.weight_grams * (item.karat / 24));
    const { price, source } = priceFor(item.karat, input.basis, snapshot);
    return {
      label: item.label,
      karat: item.karat,
      weightGrams: roundGrams(item.weight_grams),
      pureGrams,
      pricePerGram: price,
      value: price !== null ? roundMoney(item.weight_grams * price) : null,
      personalUse: item.personal_use,
      priceSource: source,
    };
  });

  let totalWeight = 0;
  let totalPure = 0;
  let totalValue = 0;
  let missingPrices = 0;

  for (const item of items) {
    totalWeight += item.weightGrams;
    totalPure += item.pureGrams;
    if (item.value === null) missingPrices += 1;
    else totalValue += item.value;
  }

  const complete = missingPrices === 0 && items.length > 0;
  const zakatableValue = complete ? roundMoney(totalValue) : null;
  const eligible = Math.round(totalPure * 10_000) / 10_000 >= config.nisabGrams;
  const amountAtRate =
    zakatableValue !== null
      ? roundMoney((zakatableValue * config.ratePercent) / 100)
      : null;
  const dueAmount =
    amountAtRate === null ? null : eligible && input.hawl_completed ? amountAtRate : 0;

  return {
    config,
    basis: input.basis,
    hawlCompleted: input.hawl_completed,
    includePersonalJewelry: input.include_personal_jewelry,
    items,
    excludedPersonalItems,
    totalWeightGrams: roundGrams(totalWeight),
    totalPureGrams: roundGrams(totalPure),
    zakatableValue,
    amountAtRate,
    dueAmount,
    eligible,
    complete,
    missingPrices,
  };
}

export async function runZakatCalculation(input: ZakatInput): Promise<ZakatResult> {
  const [config, snapshot] = await Promise.all([loadZakatConfig(), loadPriceSnapshot()]);
  return calculateZakat(input, config, snapshot);
}
