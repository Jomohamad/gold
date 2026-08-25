import { createClient, type Client as LibsqlClient, type InArgs, type InStatement } from "@libsql/client";

type AnyRecord = Record<string, unknown>;
type RowData = Record<string, unknown>;

let db: LibsqlClient | null = null;

function normalizeRows(rows: RowData[]): AnyRecord[] {
  return rows.map((row) => {
    const normalized: AnyRecord = {};
    for (const [key, value] of Object.entries(row)) {
      normalized[key] = typeof value === "bigint" ? Number(value) : value;
    }
    return normalized;
  });
}

export function getDb(): LibsqlClient {
  if (!db) {
    const url = process.env.TURSO_DATABASE_URL;
    if (!url) {
      throw new Error(
        "Missing TURSO_DATABASE_URL environment variable. " +
        "Add it to your .env.local file or to Vercel project settings."
      );
    }
    const client = createClient({
      url,
      authToken: process.env.TURSO_AUTH_TOKEN || undefined,
    });

    const originalExecute = client.execute.bind(client);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ;(client as any).execute = async function (
      stmtOrSql: string | object,
      args?: InArgs
    ) {
      const result = await originalExecute(stmtOrSql as string, args);
      return { ...result, rows: normalizeRows(result.rows) };
    };

    const originalBatch = client.batch.bind(client);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ;(client as any).batch = async function (
      stmts: InStatement[],
      mode?: "write" | "read" | "deferred"
    ) {
      const result = await originalBatch(stmts, mode);
      return result.map((r) => ({
        ...r,
        rows: normalizeRows(r.rows),
      }));
    };

    db = client;
  }
  return db;
}

export async function initDb(): Promise<void> {
  const db = getDb();

  await db.execute(`CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    key TEXT UNIQUE NOT NULL,
    value TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS gold_prices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    karat TEXT UNIQUE NOT NULL,
    name_ar TEXT NOT NULL DEFAULT '',
    name_en TEXT NOT NULL DEFAULT '',
    buy_price REAL NOT NULL DEFAULT 0,
    sell_price REAL NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    unit TEXT NOT NULL DEFAULT 'gram',
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS price_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    karat TEXT NOT NULL,
    buy_price REAL NOT NULL DEFAULT 0,
    sell_price REAL NOT NULL DEFAULT 0,
    unit TEXT NOT NULL DEFAULT 'gram',
    recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS announcements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title_ar TEXT NOT NULL DEFAULT '',
    title_en TEXT NOT NULL DEFAULT '',
    content_ar TEXT NOT NULL DEFAULT '',
    content_en TEXT NOT NULL DEFAULT '',
    is_active INTEGER NOT NULL DEFAULT 1,
    priority INTEGER NOT NULL DEFAULT 0,
    start_date TEXT,
    end_date TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS sections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    key TEXT UNIQUE NOT NULL,
    title_ar TEXT NOT NULL DEFAULT '',
    title_en TEXT NOT NULL DEFAULT '',
    content_ar TEXT NOT NULL DEFAULT '',
    content_en TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS translations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    key TEXT NOT NULL,
    lang TEXT NOT NULL,
    value TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(key, lang)
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS homepage_blocks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    key TEXT UNIQUE NOT NULL,
    type TEXT NOT NULL DEFAULT 'text',
    title_ar TEXT NOT NULL DEFAULT '',
    title_en TEXT NOT NULL DEFAULT '',
    content_ar TEXT NOT NULL DEFAULT '',
    content_en TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    config_json TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS news (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title_ar TEXT NOT NULL DEFAULT '',
    title_en TEXT NOT NULL DEFAULT '',
    summary_ar TEXT NOT NULL DEFAULT '',
    summary_en TEXT NOT NULL DEFAULT '',
    content_ar TEXT NOT NULL DEFAULT '',
    content_en TEXT NOT NULL DEFAULT '',
    image_url TEXT,
    source_url TEXT,
    is_active INTEGER NOT NULL DEFAULT 1,
    published_at TEXT NOT NULL DEFAULT (datetime('now')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS price_alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    karat TEXT NOT NULL,
    target_price REAL NOT NULL,
    direction TEXT NOT NULL DEFAULT 'above',
    is_active INTEGER NOT NULL DEFAULT 1,
    notified INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  try {
    await db.execute("ALTER TABLE gold_prices ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1");
  } catch {}
  try {
    await db.execute("ALTER TABLE gold_prices ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0");
  } catch {}

  const blockTables = ["gold_prices", "announcements", "sections", "homepage_blocks"];
  for (const table of blockTables) {
    try {
      await db.execute(`ALTER TABLE ${table} ADD COLUMN block_mode TEXT NOT NULL DEFAULT 'none'`);
    } catch {}
    try {
      await db.execute(`ALTER TABLE ${table} ADD COLUMN block_start TEXT`);
    } catch {}
    try {
      await db.execute(`ALTER TABLE ${table} ADD COLUMN block_end TEXT`);
    } catch {}
  }
}

export function contentBlockHiddenSql(nowParam: string): string {
  return `(block_mode = 'permanent' OR (block_mode = 'temporary' AND block_start IS NOT NULL AND block_start <= ${nowParam} AND block_end IS NOT NULL AND ${nowParam} < block_end))`;
}

export function normalizeBlockFields(body: Record<string, unknown>): {
  block_mode: string;
  block_start: string | null;
  block_end: string | null;
} {
  const mode =
    body.block_mode === "permanent" || body.block_mode === "temporary" ? body.block_mode : "none";
  const toIso = (v: unknown): string | null => {
    if (typeof v !== "string" || !v) return null;
    const d = new Date(v);
    return isNaN(d.getTime()) ? null : d.toISOString();
  };
  if (mode === "temporary") {
    return { block_mode: mode, block_start: toIso(body.block_start), block_end: toIso(body.block_end) };
  }
  return { block_mode: mode, block_start: null, block_end: null };
}

export async function seedDefaultData(): Promise<void> {
  const db = getDb();

  const existing = await db.execute(
    "SELECT COUNT(*) as count FROM gold_prices"
  );
  const count = (existing.rows[0] as AnyRecord | undefined)?.count ?? 0;
  if (Number(count) > 0) return;

  const now = new Date().toISOString();
  const prices = [
    { karat: "24K", name_ar: "عيار 24", name_en: "24K Gold", buy: 4500, sell: 4550, sort: 1 },
    { karat: "22K", name_ar: "عيار 22", name_en: "22K Gold", buy: 4125, sell: 4170.83, sort: 2 },
    { karat: "21K", name_ar: "عيار 21", name_en: "21K Gold", buy: 3937.5, sell: 3981.25, sort: 3 },
    { karat: "18K", name_ar: "عيار 18", name_en: "18K Gold", buy: 3375, sell: 3412.5, sort: 4 },
    { karat: "14K", name_ar: "عيار 14", name_en: "14K Gold", buy: 2625, sell: 2654.17, sort: 5 },
    { karat: "12K", name_ar: "عيار 12", name_en: "12K Gold", buy: 2250, sell: 2275, sort: 6 },
    { karat: "10K", name_ar: "عيار 10", name_en: "10K Gold", buy: 1875, sell: 1895.83, sort: 7 },
    { karat: "9K", name_ar: "عيار 9", name_en: "9K Gold", buy: 1687.5, sell: 1706.25, sort: 8 },
    { karat: "8K", name_ar: "عيار 8", name_en: "8K Gold", buy: 1500, sell: 1516.67, sort: 9 },
    { karat: "pound", name_ar: "جنيه ذهب", name_en: "Gold Coin", buy: 36000, sell: 36400, sort: 10 },
    { karat: "half_pound", name_ar: "نصف جنيه", name_en: "Half Coin", buy: 18000, sell: 18200, sort: 11 },
    { karat: "quarter_pound", name_ar: "ربع جنيه", name_en: "Quarter Coin", buy: 9000, sell: 9100, sort: 12 },
    { karat: "ounce", name_ar: "أونصة ذهب", name_en: "Gold Ounce", buy: 140000, sell: 141500, sort: 13 },
    { karat: "silver", name_ar: "فضة", name_en: "Silver", buy: 80, sell: 82, sort: 14 },
  ];

  for (const p of prices) {
    await db.execute(
      "INSERT INTO gold_prices (karat, name_ar, name_en, buy_price, sell_price, is_active, sort_order, unit, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, 'gram', ?, ?)",
      [p.karat, p.name_ar, p.name_en, p.buy, p.sell, p.sort, now, now]
    );
  }
}

const TROY_OZ_GRAMS = 31.1035;

const KARAT_PURITY: Record<string, number> = {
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

const COIN_WEIGHTS_GRAMS: Record<string, number> = {
  pound: 8,
  half_pound: 4,
  quarter_pound: 2,
  ounce: 31.1035,
};

async function fetchWithRetry(
  url: string,
  options: RequestInit = {},
  retries = 2,
  backoffMs = 1000,
  timeoutMs = 8000
): Promise<Response> {
  let lastError: Error | null = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), timeoutMs);
      const res = await fetch(url, { ...options, signal: controller.signal });
      clearTimeout(timeout);

      console.log(`[fetchWithRetry] ${url} -> ${res.status} (attempt ${attempt + 1})`);

      if (res.ok) return res;

      const body = await res.text().catch(() => "<unreadable>");
      console.error(`[fetchWithRetry] ${url} returned ${res.status} (attempt ${attempt + 1}). Body: ${body.substring(0, 500)}`);
      lastError = new Error(`HTTP ${res.status} ${res.statusText}`);
    } catch (e) {
      lastError = e as Error;
      console.error(`[fetchWithRetry] ${url} failed (attempt ${attempt + 1}):`, (e as Error).message);
    }
    if (attempt < retries) {
      await new Promise((r) => setTimeout(r, backoffMs * Math.pow(2, attempt)));
    }
  }
  throw lastError ?? new Error(`Failed to fetch ${url}`);
}

interface BtcTableItem {
  id: number;
  formatted_name: string;
  ask: string;
  bid: string;
}

interface BtcApiResponse {
  success?: boolean;
  msg?: string;
  data?: {
    obj?: {
      table?: BtcTableItem[];
      table_heads?: {
        gold?: { ask: string };
        silver?: { ask: string };
      };
      updated_date?: string;
      updated_time?: string;
    };
  };
}

interface EgyptGoldPrices {
  gold24Buy: number;
  gold24Sell: number;
  gold21Buy: number;
  gold21Sell: number;
  gold22Buy: number;
  gold22Sell: number;
  goldPoundBuy: number;
  goldPoundSell: number;
  goldOunceBuy: number;
  goldOunceSell: number;
  silverPerGramEgp: number;
  karatPrices: Record<string, { buy: number; sell: number }>;
}

async function fetchEgyptGoldPrices(): Promise<EgyptGoldPrices | null> {
  const url = "https://bulliontradingcenter.com/wp-admin/admin-ajax.php";

  try {
    const res = await fetchWithRetry(
      url,
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "action=btc_get_stock_ajax",
      },
      0,
      0,
      4000
    );

    console.log("[fetchEgyptGoldPrices] BTC API ->", res.status);

    if (!res.ok) return null;

    const json = (await res.json()) as BtcApiResponse;

    if (!json.success || !json.data?.obj?.table) return null;

    const table = json.data.obj.table;
    const heads = json.data.obj.table_heads;

    const gold24Item = table.find((i) => i.formatted_name.includes("24K"));
    const gold21Item = table.find((i) => i.formatted_name.includes("21K"));
    const poundItem = table.find((i) => i.formatted_name === "Gold Pound");
    const ounceItem = table.find((i) => i.formatted_name === "Gold Ounce");

    const silverSpotUsd = parseFloat(heads?.silver?.ask ?? "0");

    if (!gold24Item) {
      console.error("[fetchEgyptGoldPrices] 24K item not found in BTC response");
      return null;
    }

    const gold24Sell = parseFloat(gold24Item.ask);
    const gold24Buy = parseFloat(gold24Item.bid);
    const gold21Sell = gold21Item ? parseFloat(gold21Item.ask) : gold24Sell * KARAT_PURITY["21K"];
    const gold21Buy = gold21Item ? parseFloat(gold21Item.bid) : gold24Buy * KARAT_PURITY["21K"];
    const gold22Sell = gold24Sell * (KARAT_PURITY["22K"] / KARAT_PURITY["24K"]);
    const gold22Buy = gold24Buy * (KARAT_PURITY["22K"] / KARAT_PURITY["24K"]);

    console.log("[fetchEgyptGoldPrices] 24K sell:", gold24Sell, "21K sell:", gold21Sell, "22K sell:", gold22Sell.toFixed(2));

    const karatPrices: Record<string, { buy: number; sell: number }> = {};

    for (const [karat, purity] of Object.entries(KARAT_PURITY)) {
      if (karat === "24K") {
        karatPrices[karat] = { buy: gold24Buy, sell: gold24Sell };
      } else if (karat === "21K") {
        karatPrices[karat] = { buy: gold21Buy, sell: gold21Sell };
      } else if (karat === "22K") {
        karatPrices[karat] = { buy: gold22Buy, sell: gold22Sell };
      } else {
        karatPrices[karat] = {
          buy: Math.round(gold24Buy * purity * 100) / 100,
          sell: Math.round(gold24Sell * purity * 100) / 100,
        };
      }
    }

    const poundSell = poundItem ? parseFloat(poundItem.ask) : gold21Sell * COIN_WEIGHTS_GRAMS.pound;
    const poundBuy = poundItem ? parseFloat(poundItem.bid) : gold21Buy * COIN_WEIGHTS_GRAMS.pound;

    const ounceSell = ounceItem ? parseFloat(ounceItem.ask) : gold24Sell * TROY_OZ_GRAMS;
    const ounceBuy = ounceItem ? parseFloat(ounceItem.bid) : gold24Buy * TROY_OZ_GRAMS;

    let silverPerGramEgp: number;
    if (silverSpotUsd > 0) {
      const goldSpotUsd = parseFloat(heads?.gold?.ask ?? "0");
      if (goldSpotUsd > 0) {
        const egpRate = (gold24Sell * TROY_OZ_GRAMS) / goldSpotUsd;
        silverPerGramEgp = Math.round((silverSpotUsd * egpRate / TROY_OZ_GRAMS) * 100) / 100;
      } else {
        silverPerGramEgp = Math.round(gold24Sell * 0.01 * 100) / 100;
      }
    } else {
      silverPerGramEgp = Math.round(gold24Sell * 0.01 * 100) / 100;
    }

    console.log("[fetchEgyptGoldPrices] Pound sell:", poundSell, "Ounce sell:", ounceSell, "Silver/gram:", silverPerGramEgp);

    return {
      gold24Buy,
      gold24Sell,
      gold21Buy,
      gold21Sell,
      gold22Buy,
      gold22Sell,
      goldPoundBuy: poundBuy,
      goldPoundSell: poundSell,
      goldOunceBuy: ounceBuy,
      goldOunceSell: ounceSell,
      silverPerGramEgp,
      karatPrices,
    };
  } catch (e) {
    console.error("[fetchEgyptGoldPrices] BTC API failed:", {
      url,
      message: (e as Error).message,
      timestamp: new Date().toISOString(),
    });
  }

  return null;
}

interface MetalPrices {
  goldPerOzUsd: number;
  silverPerOzUsd: number;
  usdEgp: number;
}

async function fetchMetalPrices(): Promise<MetalPrices | null> {
  const url = "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json";

  try {
    const res = await fetchWithRetry(url);
    const data = (await res.json()) as Record<string, Record<string, number>>;

    const xau = data?.usd?.xau;
    const xag = data?.usd?.xag;
    const egp = data?.usd?.egp;

    console.log("[fetchMetalPrices] Raw response:", JSON.stringify({ xau, xag, egp }));

    if (typeof xau !== "number" || xau <= 0) {
      console.error("[fetchMetalPrices] Invalid XAU rate:", xau);
      return null;
    }
    if (typeof egp !== "number" || egp <= 0) {
      console.error("[fetchMetalPrices] Invalid EGP rate:", egp);
      return null;
    }

    const goldPerOzUsd = 1 / xau;
    const silverPerOzUsd = (typeof xag === "number" && xag > 0) ? 1 / xag : goldPerOzUsd * 0.01;

    console.log("[fetchMetalPrices] Gold/oz USD:", goldPerOzUsd.toFixed(2), "Silver/oz USD:", silverPerOzUsd.toFixed(2), "USD/EGP:", egp.toFixed(2));

    return { goldPerOzUsd, silverPerOzUsd, usdEgp: egp };
  } catch (e) {
    console.error("[fetchMetalPrices] Primary API failed:", {
      url,
      message: (e as Error).message,
      timestamp: new Date().toISOString(),
    });
  }

  const fallbackUrl = "https://open.er-api.com/v6/latest/USD";
  try {
    const res = await fetchWithRetry(fallbackUrl);
    const data = (await res.json()) as { rates?: { EGP?: number } };
    const egp = data?.rates?.EGP;

    if (typeof egp !== "number" || egp <= 0) {
      console.error("[fetchMetalPrices] Fallback EGP rate invalid:", egp);
      return null;
    }

    console.log("[fetchMetalPrices] Using fallback for USD/EGP only:", egp.toFixed(2));
    return { goldPerOzUsd: 0, silverPerOzUsd: 0, usdEgp: egp };
  } catch (e) {
    console.error("[fetchMetalPrices] Fallback API also failed:", {
      url: fallbackUrl,
      message: (e as Error).message,
      timestamp: new Date().toISOString(),
    });
  }

  return null;
}

export async function fetchHistoricalChartData(): Promise<boolean> {
  return true;
}

export async function shouldFetchLivePrices(): Promise<boolean> {
  const db = getDb();
  try {
    const result = await db.execute(
      "SELECT MAX(updated_at) as last_update FROM gold_prices"
    );
    const lastUpdate = (result.rows[0] as AnyRecord | undefined)?.last_update as string | null;
    if (!lastUpdate) return true;
    const elapsed = Date.now() - new Date(lastUpdate).getTime();
    return elapsed > 0;
  } catch {
    return true;
  }
}

let liveFetchInFlight: Promise<boolean> | null = null;

export function fetchLivePrices(): Promise<boolean> {
  if (liveFetchInFlight) return liveFetchInFlight;
  liveFetchInFlight = doFetchLivePrices().finally(() => {
    liveFetchInFlight = null;
  });
  return liveFetchInFlight;
}

async function doFetchLivePrices(): Promise<boolean> {
  const db = getDb();

  try {
    if (!(await shouldFetchLivePrices())) {
      console.log("[fetchLivePrices] Skipping - prices updated less than 10s ago");
      return true;
    }

    const egyptPrices = await fetchEgyptGoldPrices();

    let karatPrices: Record<string, { buy: number; sell: number }>;
    let poundBuy: number;
    let poundSell: number;
    let halfPoundBuy: number;
    let halfPoundSell: number;
    let quarterPoundBuy: number;
    let quarterPoundSell: number;
    let ounceBuy: number;
    let ounceSell: number;
    let silverPerGramEgp: number;

    if (egyptPrices) {
      console.log("[fetchLivePrices] Using Egyptian market prices from BTC (Bullion Trading Center)");
      karatPrices = egyptPrices.karatPrices;
      poundBuy = egyptPrices.goldPoundBuy;
      poundSell = egyptPrices.goldPoundSell;
      halfPoundBuy = Math.round(poundBuy * (COIN_WEIGHTS_GRAMS.half_pound / COIN_WEIGHTS_GRAMS.pound) * 100) / 100;
      halfPoundSell = Math.round(poundSell * (COIN_WEIGHTS_GRAMS.half_pound / COIN_WEIGHTS_GRAMS.pound) * 100) / 100;
      quarterPoundBuy = Math.round(poundBuy * (COIN_WEIGHTS_GRAMS.quarter_pound / COIN_WEIGHTS_GRAMS.pound) * 100) / 100;
      quarterPoundSell = Math.round(poundSell * (COIN_WEIGHTS_GRAMS.quarter_pound / COIN_WEIGHTS_GRAMS.pound) * 100) / 100;
      ounceBuy = egyptPrices.goldOunceBuy;
      ounceSell = egyptPrices.goldOunceSell;
      silverPerGramEgp = egyptPrices.silverPerGramEgp;
    } else {
      console.log("[fetchLivePrices] BTC unavailable, falling back to CDN API calculation");
      const metals = await fetchMetalPrices();
      if (!metals || metals.goldPerOzUsd <= 0) {
        console.error("[fetchLivePrices] All price sources failed, aborting update");
        return false;
      }

      const goldPerGramEgp = (metals.goldPerOzUsd * metals.usdEgp) / TROY_OZ_GRAMS;
      silverPerGramEgp = metals.silverPerOzUsd > 0
        ? (metals.silverPerOzUsd * metals.usdEgp) / TROY_OZ_GRAMS
        : goldPerGramEgp * 0.01;

      console.log("[fetchLivePrices] XAU/USD:", metals.goldPerOzUsd.toFixed(2), "USD/EGP:", metals.usdEgp.toFixed(2), "Gold/gram EGP:", goldPerGramEgp.toFixed(2));

      karatPrices = {};
      for (const [karat, purity] of Object.entries(KARAT_PURITY)) {
        const buy = Math.round(goldPerGramEgp * purity * 100) / 100;
        karatPrices[karat] = { buy, sell: Math.round(buy * 1.01 * 100) / 100 };
      }

      poundBuy = Math.round(goldPerGramEgp * COIN_WEIGHTS_GRAMS.pound * 100) / 100;
      poundSell = Math.round(poundBuy * 1.01 * 100) / 100;
      halfPoundBuy = Math.round(goldPerGramEgp * COIN_WEIGHTS_GRAMS.half_pound * 100) / 100;
      halfPoundSell = Math.round(halfPoundBuy * 1.01 * 100) / 100;
      quarterPoundBuy = Math.round(goldPerGramEgp * COIN_WEIGHTS_GRAMS.quarter_pound * 100) / 100;
      quarterPoundSell = Math.round(quarterPoundBuy * 1.01 * 100) / 100;
      ounceBuy = Math.round(goldPerGramEgp * TROY_OZ_GRAMS * 100) / 100;
      ounceSell = Math.round(ounceBuy * 1.01 * 100) / 100;
    }

    const now = new Date().toISOString();

    const currentPricesResult = await db.execute("SELECT karat, sell_price FROM gold_prices");
    const currentPrices = new Map<string, number>();
    for (const row of currentPricesResult.rows) {
      currentPrices.set(row.karat as string, Number(row.sell_price));
    }

    const updateStmts: { sql: string; args: (string | number)[] }[] = [];
    const historyStmts: { sql: string; args: (string | number)[] }[] = [];

    const lastHistoryResult = await db.execute(
      "SELECT karat, sell_price, recorded_at FROM price_history WHERE id IN (SELECT MAX(id) FROM price_history GROUP BY karat)"
    );
    const lastHistory = new Map<string, { sell: number; at: number }>();
    for (const row of lastHistoryResult.rows) {
      lastHistory.set(row.karat as string, {
        sell: Number(row.sell_price),
        at: new Date(row.recorded_at as string).getTime(),
      });
    }

    const nowMs = Date.now();

    function upsertPrice(karat: string, buy: number, sell: number, unit: string) {
      updateStmts.push({
        sql: "UPDATE gold_prices SET buy_price = ?, sell_price = ?, updated_at = ? WHERE karat = ?",
        args: [buy, sell, now, karat],
      });

      const prev = lastHistory.get(karat);
      const priceChanged = !prev || Math.abs(prev.sell - sell) > 0.01;
      const tooMuchTimePassed = !prev || (nowMs - prev.at) >= 60_000;

      if (priceChanged || tooMuchTimePassed) {
        historyStmts.push({
          sql: "INSERT INTO price_history (karat, buy_price, sell_price, unit, recorded_at) VALUES (?, ?, ?, ?, ?)",
          args: [karat, buy, sell, unit, now],
        });
      }
    }

    for (const [karat, prices] of Object.entries(karatPrices)) {
      upsertPrice(karat, prices.buy, prices.sell, "gram");
    }

    upsertPrice("pound", poundBuy, poundSell, "coin");
    upsertPrice("half_pound", halfPoundBuy, halfPoundSell, "coin");
    upsertPrice("quarter_pound", quarterPoundBuy, quarterPoundSell, "coin");
    upsertPrice("ounce", ounceBuy, ounceSell, "coin");

    const silverBuy = Math.round(silverPerGramEgp * 100) / 100;
    const silverSell = Math.round(silverBuy * 1.05 * 100) / 100;
    upsertPrice("silver", silverBuy, silverSell, "gram");

    if (updateStmts.length > 0) {
      await db.batch(updateStmts, "write");
    }

    if (historyStmts.length > 0) {
      await db.batch(historyStmts, "write");
      console.log("[fetchLivePrices] Inserted", historyStmts.length, "new price_history records (price changed)");
    } else {
      console.log("[fetchLivePrices] No price changes detected, skipping history insert");
    }

    console.log("[fetchLivePrices] Prices updated successfully at", now);
    return true;
  } catch (error) {
    console.error("[fetchLivePrices] Unexpected error:", (error as Error).message);
    return false;
  }
}
