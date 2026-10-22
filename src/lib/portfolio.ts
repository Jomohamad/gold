import { z } from "zod";
import { ensureInitialized, getDb } from "@/lib/db";

/**
 * Member portfolio maths.
 *
 * All valuations are derived from the site's own live `gold_prices` rows. A
 * holding stores only what the member told us (weight, karat, what they paid);
 * the market value is never persisted, so a stale stored price can never be
 * presented as live.
 *
 * Terms used consistently:
 *  - "buy price"  = the market price a dealer pays when buying gold from you
 *                   (the resale / liquidation estimate).
 *  - "sell price" = the market price a dealer charges when selling gold to you
 *                   (the retail / replacement estimate).
 *  - "melt value" = the pure-gold content (weight x karat / 24) valued at the
 *                   24K buy price. It is the gold content only: no making
 *                   charges and no VAT are included.
 */

export const PORTFOLIO_ASSET_TYPES = ["bar", "coin", "jewelry", "other"] as const;
export type PortfolioAssetType = (typeof PORTFOLIO_ASSET_TYPES)[number];

export const SUPPORTED_KARATS = [8, 9, 10, 12, 14, 18, 21, 22, 24] as const;

export const PURCHASE_BASES = ["total", "per_gram"] as const;
export type PurchaseBasis = (typeof PURCHASE_BASES)[number];

export interface PortfolioHolding {
  id: number;
  user_id: number;
  name: string;
  asset_type: PortfolioAssetType;
  brand: string;
  karat: number;
  weight_grams: number;
  quantity: number;
  purchase_basis: PurchaseBasis;
  purchase_price: number;
  making_charges: number;
  purchase_date: string | null;
  notes: string;
  receipt_ref: string;
  created_at: string;
  updated_at: string;
}

export interface LivePriceRow {
  karat: string;
  buy: number;
  sell: number;
  updatedAt: string;
}

export interface PriceSnapshot {
  byKarat: Map<string, LivePriceRow>;
  lastUpdate: string | null;
  stale: boolean;
}

export interface HoldingValuation {
  holdingId: number;
  weightGrams: number;
  pureGrams: number;
  karat: number;
  buyPerGram: number | null;
  sellPerGram: number | null;
  meltValue: number | null;
  resaleValue: number | null;
  retailValue: number | null;
  purchaseCost: number;
  makingCharges: number;
  profit: number | null;
  profitPercent: number | null;
  /** "live" = exact karat row, "derived" = scaled from 24K, "unavailable". */
  priceSource: "live" | "derived" | "unavailable";
}

export interface PortfolioSummary {
  holdings: number;
  totalWeightGrams: number;
  totalPureGrams: number;
  totalPurchaseCost: number;
  totalResaleValue: number | null;
  totalRetailValue: number | null;
  totalProfit: number | null;
  totalProfitPercent: number | null;
  pricedHoldings: number;
  unpricedHoldings: number;
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function roundGrams(value: number): number {
  return Math.round((value + Number.EPSILON) * 10_000) / 10_000;
}

/** Pure-gold equivalent: weight x (karat / 24). Documented on the page itself. */
export function pureGoldGrams(weightGrams: number, karat: number): number {
  if (!Number.isFinite(weightGrams) || !Number.isFinite(karat) || weightGrams <= 0) return 0;
  return roundGrams(weightGrams * (karat / 24));
}

export function karatKey(karat: number): string {
  return `${karat}K`;
}

const HOLDING_DATE = /^\d{4}-\d{2}-\d{2}$/;

const optionalDate = z
  .union([z.string().regex(HOLDING_DATE, "Use YYYY-MM-DD"), z.literal(""), z.null()])
  .optional()
  .transform((value) => (value ? value : null))
  .refine((value) => {
    if (!value) return true;
    const parsed = new Date(`${value}T00:00:00Z`);
    if (Number.isNaN(parsed.getTime())) return false;
    return parsed.getTime() <= Date.now() + 24 * 60 * 60 * 1000;
  }, "Purchase date cannot be in the future");

export const holdingInputSchema = z.object({
  name: z.string().trim().max(120).default(""),
  asset_type: z.enum(PORTFOLIO_ASSET_TYPES).default("other"),
  brand: z.string().trim().max(120).default(""),
  karat: z.coerce
    .number()
    .int()
    .refine((value) => (SUPPORTED_KARATS as readonly number[]).includes(value), "Unsupported karat"),
  weight_grams: z.coerce.number().positive().max(1_000_000),
  quantity: z.coerce.number().int().min(1).max(100_000).default(1),
  purchase_basis: z.enum(PURCHASE_BASES).default("total"),
  purchase_price: z.coerce.number().min(0).max(1_000_000_000_000),
  making_charges: z.coerce.number().min(0).max(1_000_000_000_000).default(0),
  purchase_date: optionalDate,
  notes: z.string().trim().max(2000).default(""),
  receipt_ref: z.string().trim().max(200).default(""),
}).refine(
  (value) =>
    value.purchase_basis !== "total" ||
    value.making_charges <= value.purchase_price + 0.01,
  {
    message: "Making charges are part of the total paid and cannot exceed it",
    path: ["making_charges"],
  }
);

export type HoldingInput = z.infer<typeof holdingInputSchema>;

export function parseHoldingBody(
  body: unknown
): { ok: true; value: HoldingInput } | { ok: false; error: string } {
  const parsed = holdingInputSchema.safeParse(body);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    return { ok: false, error: first?.message ?? "Invalid holding data" };
  }
  return { ok: true, value: parsed.data };
}

export function purchaseCostOf(
  holding: Pick<PortfolioHolding, "purchase_basis" | "purchase_price" | "weight_grams" | "quantity">
): number {
  const quantity =
    Number.isFinite(holding.quantity) && holding.quantity > 0 ? holding.quantity : 1;
  const total =
    holding.purchase_basis === "per_gram"
      ? holding.purchase_price * holding.weight_grams * quantity
      : holding.purchase_price;
  return roundMoney(Number.isFinite(total) ? total : 0);
}

/**
 * Resolves the per-gram prices for a karat. Exact rows win. When a karat has no
 * active row we scale the 24K row by karat/24 and report `derived` so the UI can
 * label the value as an estimate instead of pretending it is quoted.
 */
export function resolveKaratPrices(
  karat: number,
  snapshot: PriceSnapshot
): { buy: number | null; sell: number | null; source: "live" | "derived" | "unavailable" } {
  const exact = snapshot.byKarat.get(karatKey(karat));
  if (exact && Number.isFinite(exact.buy) && exact.buy > 0) {
    return {
      buy: exact.buy,
      sell: Number.isFinite(exact.sell) && exact.sell > 0 ? exact.sell : null,
      source: "live",
    };
  }
  const pure = snapshot.byKarat.get("24K");
  if (pure && Number.isFinite(pure.buy) && pure.buy > 0) {
    const factor = karat / 24;
    return {
      buy: roundMoney(pure.buy * factor),
      sell: Number.isFinite(pure.sell) && pure.sell > 0 ? roundMoney(pure.sell * factor) : null,
      source: "derived",
    };
  }
  return { buy: null, sell: null, source: "unavailable" };
}

export function valueHolding(holding: PortfolioHolding, snapshot: PriceSnapshot): HoldingValuation {
  const quantity =
    Number.isFinite(holding.quantity) && holding.quantity > 0 ? holding.quantity : 1;
  const weight = roundGrams(holding.weight_grams * quantity);
  const pure = pureGoldGrams(weight, holding.karat);
  const { buy, sell, source } = resolveKaratPrices(holding.karat, snapshot);
  const pure24 = snapshot.byKarat.get("24K");

  const meltValue =
    pure24 && Number.isFinite(pure24.buy) && pure24.buy > 0 ? roundMoney(pure * pure24.buy) : null;
  const resaleValue = buy !== null ? roundMoney(weight * buy) : null;
  const retailValue = sell !== null ? roundMoney(weight * sell) : null;
  const purchaseCost = purchaseCostOf(holding);
  const profit = resaleValue !== null ? roundMoney(resaleValue - purchaseCost) : null;
  const profitPercent =
    profit !== null && purchaseCost > 0 ? Math.round((profit / purchaseCost) * 10_000) / 100 : null;

  return {
    holdingId: holding.id,
    weightGrams: roundGrams(weight),
    pureGrams: pure,
    karat: holding.karat,
    buyPerGram: buy,
    sellPerGram: sell,
    meltValue,
    resaleValue,
    retailValue,
    purchaseCost,
    makingCharges: roundMoney(holding.making_charges),
    profit,
    profitPercent,
    priceSource: source,
  };
}

export function summarizeValuations(valuations: HoldingValuation[]): PortfolioSummary {
  let totalWeight = 0;
  let totalPure = 0;
  let totalCost = 0;
  let totalResale = 0;
  let totalRetail = 0;
  let resaleCount = 0;
  let retailCount = 0;
  let priced = 0;

  for (const item of valuations) {
    totalWeight += item.weightGrams;
    totalPure += item.pureGrams;
    totalCost += item.purchaseCost;
    if (item.resaleValue !== null) {
      totalResale += item.resaleValue;
      resaleCount += 1;
      priced += 1;
    }
    if (item.retailValue !== null) {
      totalRetail += item.retailValue;
      retailCount += 1;
    }
  }

  const resale = resaleCount > 0 ? roundMoney(totalResale) : null;
  const retail = retailCount > 0 ? roundMoney(totalRetail) : null;
  const cost = roundMoney(totalCost);
  const profit = resale !== null ? roundMoney(resale - cost) : null;

  return {
    holdings: valuations.length,
    totalWeightGrams: roundGrams(totalWeight),
    totalPureGrams: roundGrams(totalPure),
    totalPurchaseCost: cost,
    totalResaleValue: resale,
    totalRetailValue: retail,
    totalProfit: profit,
    totalProfitPercent:
      profit !== null && cost > 0 ? Math.round((profit / cost) * 10_000) / 100 : null,
    pricedHoldings: priced,
    unpricedHoldings: valuations.length - priced,
  };
}

/** Prices are considered stale after five minutes without an update. */
export const PRICE_STALE_MS = 5 * 60 * 1000;

export async function loadPriceSnapshot(): Promise<PriceSnapshot> {
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute(
    "SELECT karat, buy_price, sell_price, updated_at FROM gold_prices WHERE is_active = 1"
  );
  const byKarat = new Map<string, LivePriceRow>();
  let lastUpdate: string | null = null;

  for (const row of result.rows) {
    const karat = String(row.karat ?? "");
    if (!karat) continue;
    const updatedAt = String(row.updated_at ?? "");
    const buy = Number(row.buy_price);
    const sell = Number(row.sell_price);
    if (!Number.isFinite(buy) || buy <= 0) continue;
    byKarat.set(karat, {
      karat,
      buy,
      sell: Number.isFinite(sell) && sell > 0 ? sell : 0,
      updatedAt,
    });
    if (updatedAt && (!lastUpdate || updatedAt > lastUpdate)) lastUpdate = updatedAt;
  }

  const staleMs = lastUpdate ? Date.now() - new Date(lastUpdate).getTime() : Infinity;
  return { byKarat, lastUpdate, stale: staleMs > PRICE_STALE_MS };
}

export function asHolding(row: Record<string, unknown>): PortfolioHolding {
  const assetType = String(row.asset_type ?? "other");
  const basis = String(row.purchase_basis ?? "total");
  return {
    id: Number(row.id),
    user_id: Number(row.user_id),
    name: String(row.name ?? ""),
    asset_type: (PORTFOLIO_ASSET_TYPES as readonly string[]).includes(assetType)
      ? (assetType as PortfolioAssetType)
      : "other",
    brand: String(row.brand ?? ""),
    karat: Number(row.karat),
    weight_grams: Number(row.weight_grams),
    quantity: Number(row.quantity ?? 1),
    purchase_basis: (PURCHASE_BASES as readonly string[]).includes(basis)
      ? (basis as PurchaseBasis)
      : "total",
    purchase_price: Number(row.purchase_price ?? 0),
    making_charges: Number(row.making_charges ?? 0),
    purchase_date: row.purchase_date ? String(row.purchase_date) : null,
    notes: String(row.notes ?? ""),
    receipt_ref: String(row.receipt_ref ?? ""),
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}
