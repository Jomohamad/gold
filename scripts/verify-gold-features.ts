/**
 * Pure-logic verification for the portfolio, Zakat and manufacturer features.
 *
 * The local DB is corrupted (SQLITE_NOTADB) and DB-backed HTTP requests stall
 * under libsql + Turbopack on Windows, so this harness exercises the exact
 * calculation/validation modules the routes use, with hand-checked numbers.
 *
 * Run with: npx tsx scripts/verify-gold-features.ts
 */
import {
  holdingInputSchema,
  purchaseCostOf,
  pureGoldGrams,
  resolveKaratPrices,
  summarizeValuations,
  valueHolding,
  type PortfolioHolding,
  type PriceSnapshot,
} from "../src/lib/portfolio";
import { calculateZakat, type ZakatConfig } from "../src/lib/zakat";
import {
  computeProductMetrics,
  manufacturerProductInputSchema,
  type GoldManufacturerProduct,
} from "../src/lib/manufacturers";

let failures = 0;
let checks = 0;

function check(label: string, condition: boolean, detail?: unknown) {
  checks += 1;
  if (!condition) {
    failures += 1;
    console.error(`FAIL  ${label}`, detail === undefined ? "" : detail);
  }
}

function near(label: string, actual: number | null, expected: number, tolerance = 0.01) {
  check(label, actual !== null && Math.abs(actual - expected) <= tolerance, { actual, expected });
}

function snapshot(rows: Array<[string, number, number]>): PriceSnapshot {
  const byKarat = new Map(
    rows.map(([karat, buy, sell]) => [
      karat,
      { karat, buy, sell, updatedAt: new Date().toISOString() },
    ])
  );
  return { byKarat, lastUpdate: new Date().toISOString(), stale: false };
}

function holding(overrides: Partial<PortfolioHolding>): PortfolioHolding {
  return {
    id: 1,
    user_id: 1,
    name: "Test",
    asset_type: "bar",
    brand: "",
    karat: 21,
    weight_grams: 10,
    quantity: 1,
    purchase_basis: "total",
    purchase_price: 40000,
    making_charges: 500,
    purchase_date: null,
    notes: "",
    receipt_ref: "",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  };
}

const MAIN = snapshot([
  ["24K", 4500, 4550],
  ["21K", 3937.5, 3981.25],
]);

// ---------------------------------------------------------------------------
// Portfolio math
// ---------------------------------------------------------------------------
check("pure grams 10g 21K", pureGoldGrams(10, 21) === 8.75, pureGoldGrams(10, 21));
near("24K melt value", valueHolding(holding({ karat: 24, weight_grams: 10 }), MAIN).meltValue, 45000);
near(
  "21K resale uses exact buy row",
  valueHolding(holding({}), MAIN).resaleValue,
  39375
);
near(
  "21K retail uses exact sell row",
  valueHolding(holding({}), MAIN).retailValue,
  39812.5
);
near("21K profit = resale - purchase cost", valueHolding(holding({}), MAIN).profit, -625);
near(
  "21K profit percent",
  valueHolding(holding({}), MAIN).profitPercent,
  -1.56,
  0.01
);

const derivedOnly = snapshot([["24K", 4500, 4550]]);
const derived = resolveKaratPrices(22, derivedOnly);
check("missing karat derives from 24K", derived.source === "derived", derived);
near("derived 22K buy", derived.buy, 4125);
near("derived 22K sell", derived.sell, 4170.83, 0.01);

const noPrices = snapshot([]);
const unavailable = valueHolding(holding({}), noPrices);
check("no prices -> unavailable", unavailable.priceSource === "unavailable", unavailable);
check("no prices -> resale null", unavailable.resaleValue === null);
check("no prices -> profit null", unavailable.profit === null);

const perGram = purchaseCostOf({
  purchase_basis: "per_gram",
  purchase_price: 4000,
  weight_grams: 12.5,
  quantity: 1,
});
near("per-gram purchase cost", perGram, 50000);
const perGramQuantity = purchaseCostOf({
  purchase_basis: "per_gram",
  purchase_price: 4000,
  weight_grams: 5,
  quantity: 3,
});
near("per-gram purchase cost multiplies quantity", perGramQuantity, 60000);
const totalBasis = purchaseCostOf({
  purchase_basis: "total",
  purchase_price: 50000,
  weight_grams: 12.5,
  quantity: 3,
});
near("total purchase cost is not multiplied by quantity", totalBasis, 50000);

const quantityValuation = valueHolding(holding({ weight_grams: 5, quantity: 3 }), MAIN);
near("quantity multiplies total weight", quantityValuation.weightGrams, 15);
near("quantity multiplies pure grams", quantityValuation.pureGrams, 13.125);
near("quantity multiplies resale value", quantityValuation.resaleValue, 59062.5);
near("quantity multiplies melt value", quantityValuation.meltValue, 59062.5);

const summary = summarizeValuations([
  valueHolding(holding({ id: 1 }), MAIN),
  valueHolding(holding({ id: 2, karat: 24, weight_grams: 5, purchase_price: 22000 }), MAIN),
  valueHolding(holding({ id: 3 }), noPrices),
]);
check("summary counts holdings", summary.holdings === 3, summary);
check("summary counts unpriced", summary.unpricedHoldings === 1, summary);
near("summary total weight", summary.totalWeightGrams, 25);
near("summary total pure", summary.totalPureGrams, 8.75 + 5 + 8.75);
near("summary resale only priced holdings", summary.totalResaleValue, 39375 + 22500);
near("summary purchase cost", summary.totalPurchaseCost, 40000 + 22000 + 40000);
near("summary profit", summary.totalProfit, 39375 + 22500 - 102000);

// Validation
check(
  "reject unsupported karat",
  !holdingInputSchema.safeParse({ karat: 16, weight_grams: 5, purchase_price: 1 }).success
);
check(
  "reject making charges above total",
  !holdingInputSchema.safeParse({
    karat: 21,
    weight_grams: 5,
    purchase_basis: "total",
    purchase_price: 1000,
    making_charges: 1200,
  }).success
);
check(
  "reject future purchase date",
  !holdingInputSchema.safeParse({
    karat: 21,
    weight_grams: 5,
    purchase_price: 1000,
    purchase_date: "2999-01-01",
  }).success
);
check(
  "accept valid holding defaults",
  holdingInputSchema.safeParse({ karat: 21, weight_grams: 5, purchase_price: 1000 }).success
);

// ---------------------------------------------------------------------------
// Zakat math
// ---------------------------------------------------------------------------
const config: ZakatConfig = {
  nisabGrams: 85,
  ratePercent: 2.5,
  updatedAt: null,
  updatedBy: null,
};

const zakatEligible = calculateZakat(
  {
    items: [{ label: "Bars", karat: 21, weight_grams: 100, personal_use: false }],
    basis: "resale",
    hawl_completed: true,
    include_personal_jewelry: false,
  },
  config,
  MAIN
);
check("100g 21K is above 85g nisab", zakatEligible.eligible, zakatEligible.totalPureGrams);
near("zakat pure grams", zakatEligible.totalPureGrams, 87.5);
near("zakat resale value", zakatEligible.zakatableValue, 393750);
near("zakat amount at rate", zakatEligible.amountAtRate, 9843.75);
near("zakat due when hawl completed", zakatEligible.dueAmount, 9843.75);

const noHawl = calculateZakat(
  {
    items: [{ label: "Bars", karat: 21, weight_grams: 100, personal_use: false }],
    basis: "resale",
    hawl_completed: false,
    include_personal_jewelry: false,
  },
  config,
  MAIN
);
check("no hawl -> due 0", noHawl.dueAmount === 0, noHawl.dueAmount);
near("no hawl still exposes amount at rate", noHawl.amountAtRate, 9843.75);

const personal = calculateZakat(
  {
    items: [
      { label: "Bars", karat: 21, weight_grams: 40, personal_use: false },
      { label: "Ring", karat: 21, weight_grams: 60, personal_use: true },
    ],
    basis: "resale",
    hawl_completed: true,
    include_personal_jewelry: false,
  },
  config,
  MAIN
);
check("personal jewelry excluded by default", personal.excludedPersonalItems === 1, personal);
near("excluded pure grams below nisab", personal.totalPureGrams, 35);
check("below nisab -> not eligible", !personal.eligible, personal.totalPureGrams);
near("below nisab -> due 0", personal.dueAmount, 0);

const included = calculateZakat(
  {
    items: [
      { label: "Bars", karat: 21, weight_grams: 40, personal_use: false },
      { label: "Ring", karat: 21, weight_grams: 60, personal_use: true },
    ],
    basis: "resale",
    hawl_completed: true,
    include_personal_jewelry: true,
  },
  config,
  MAIN
);
check("include personal jewelry", included.excludedPersonalItems === 0, included);
check("included pure grams above nisab", included.eligible, included.totalPureGrams);
near("included amount", included.amountAtRate, 9843.75);

const retailBasis = calculateZakat(
  {
    items: [{ label: "Coin", karat: 24, weight_grams: 10, personal_use: false }],
    basis: "retail",
    hawl_completed: true,
    include_personal_jewelry: false,
  },
  config,
  MAIN
);
near("retail basis uses sell price", retailBasis.zakatableValue, 45500);
near("retail basis amount", retailBasis.amountAtRate, 1137.5);

const incomplete = calculateZakat(
  {
    items: [{ label: "Odd", karat: 21, weight_grams: 100, personal_use: false }],
    basis: "resale",
    hawl_completed: true,
    include_personal_jewelry: false,
  },
  config,
  noPrices
);
check("missing prices -> incomplete", !incomplete.complete, incomplete);
check("missing prices -> due null", incomplete.dueAmount === null, incomplete.dueAmount);
check("missing prices counted", incomplete.missingPrices === 1);

const derivedZakat = calculateZakat(
  {
    items: [{ label: "22K", karat: 22, weight_grams: 100, personal_use: false }],
    basis: "resale",
    hawl_completed: true,
    include_personal_jewelry: false,
  },
  config,
  derivedOnly
);
check("zakat derived price flagged", derivedZakat.items[0]?.priceSource === "derived", derivedZakat.items);
near("zakat derived value", derivedZakat.zakatableValue, 412500);

// ---------------------------------------------------------------------------
// Manufacturer metrics
// ---------------------------------------------------------------------------
function product(overrides: Partial<GoldManufacturerProduct>): GoldManufacturerProduct {
  return {
    id: 1,
    manufacturer_id: 1,
    name_ar: "",
    name_en: "Test",
    product_type: "bar",
    weight_grams: 5,
    karat: 24,
    making_charge_egp_per_gram: null,
    making_charge_percent: null,
    cashback_percent: null,
    retail_price_egp_per_gram: null,
    buyback_price_egp_per_gram: null,
    conditions_ar: "",
    conditions_en: "",
    notes_ar: "",
    notes_en: "",
    source_url: "",
    verification_status: "unverified",
    verified_at: null,
    is_public: 1,
    sort_order: 0,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    ...overrides,
  };
}

const explicit = computeProductMetrics(
  product({
    making_charge_egp_per_gram: 100,
    buyback_price_egp_per_gram: 4400,
    cashback_percent: 1,
  }),
  MAIN
);
near("product melt per gram", explicit.meltPerGram, 4500);
near("product melt value", explicit.meltValue, 22500);
near("product making charge explicit", explicit.makingChargePerGram, 100);
check("explicit making charge not derived", !explicit.makingChargeDerived);
near("product retail derived from melt + making", explicit.retailPerGram, 4600);
check("derived retail flagged", explicit.retailEstimated);
near("premium over melt", explicit.premiumOverMeltPercent, 2.22);
near("buyback difference vs melt", explicit.buybackDifferencePerGram, -100);
near("spread retail - buyback", explicit.spreadPerGram, 200);
check("cashback passthrough", explicit.cashbackPercent === 1);
check("price source live", explicit.priceSource === "live");

const percent = computeProductMetrics(
  product({ karat: 21, making_charge_percent: 5 }),
  MAIN
);
near("21K melt per gram exact row", percent.meltPerGram, 3937.5);
near("making charge from percent", percent.makingChargePerGram, 196.88);
check("percent making charge flagged derived", percent.makingChargeDerived);
near("retail from percent", percent.retailPerGram, 4134.38);
check("retail from percent flagged estimated", percent.retailEstimated);
near("premium from percent", percent.premiumOverMeltPercent, 5, 0.01);

const missing = computeProductMetrics(product({}), noPrices);
check("no prices -> manufacturer metrics unavailable", missing.priceSource === "unavailable");
check("no prices -> melt null", missing.meltPerGram === null && missing.meltValue === null);
check("no prices -> retail null", missing.retailPerGram === null);

const derivedKarat = computeProductMetrics(product({ karat: 22 }), derivedOnly);
check("22K manufacturer price derived", derivedKarat.priceSource === "derived");
near("22K manufacturer melt", derivedKarat.meltPerGram, 4125);

check(
  "reject product type",
  !manufacturerProductInputSchema.safeParse({
    manufacturer_id: 1,
    name_ar: "x",
    product_type: "necklace",
    weight_grams: 5,
    karat: 21,
  }).success
);
const validProduct = manufacturerProductInputSchema.safeParse({
  manufacturer_id: 1,
  name_ar: "سبيكة",
  product_type: "bar",
  weight_grams: 5,
  karat: 21,
});
check("accept valid product", validProduct.success, validProduct.error?.issues);

console.log(`\n${checks - failures}/${checks} checks passed`);
if (failures > 0) {
  console.error(`${failures} check(s) failed`);
  process.exit(1);
}
