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
    const client = createClient({
      url: process.env.TURSO_DATABASE_URL!,
      authToken: process.env.TURSO_AUTH_TOKEN,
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

  // Migration: add missing columns to gold_prices for databases created before is_active/sort_order were added
  try {
    await db.execute("ALTER TABLE gold_prices ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1");
  } catch {}
  try {
    await db.execute("ALTER TABLE gold_prices ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0");
  } catch {}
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
  backoffMs = 1000
): Promise<Response> {
  let lastError: Error | null = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);
      const res = await fetch(url, { ...options, signal: controller.signal });
      clearTimeout(timeout);
      if (res.ok) return res;
      lastError = new Error(`HTTP ${res.status} ${res.statusText}`);
      console.error(`[fetchWithRetry] ${url} returned ${res.status} (attempt ${attempt + 1})`);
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

async function fetchYahooQuote(symbol: string): Promise<number | null> {
  try {
    const res = await fetchWithRetry(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?interval=1d&range=1d`,
      { headers: { "User-Agent": "Mozilla/5.0" } }
    );
    const data = await res.json() as {
      chart?: { result?: Array<{ meta?: { regularMarketPrice?: number } }> };
    };
    const price = data?.chart?.result?.[0]?.meta?.regularMarketPrice;
    if (typeof price === "number" && price > 0) {
      return price;
    }
    console.error(`[fetchYahooQuote] ${symbol}: price not found in response`);
    return null;
  } catch (e) {
    console.error(`[fetchYahooQuote] ${symbol} failed:`, (e as Error).message);
    return null;
  }
}

async function fetchUsdEgpRate(): Promise<number | null> {
  try {
    const res = await fetchWithRetry("https://api.exchangerate-api.com/v4/latest/USD");
    const data = await res.json() as { rates?: { EGP?: number } };
    const rate = data?.rates?.EGP;
    if (typeof rate === "number" && rate > 0) {
      return rate;
    }
    console.error("[fetchUsdEgpRate] EGP rate not found in response");
    return null;
  } catch (e) {
    console.error("[fetchUsdEgpRate] failed:", (e as Error).message);
    return null;
  }
}

export async function fetchHistoricalChartData(): Promise<boolean> {
  const db = getDb();

  try {
    const countResult = await db.execute("SELECT COUNT(*) as count FROM price_history");
    const count = Number(countResult.rows[0]?.count ?? 0);
    if (count > 100) {
      return true;
    }

    console.log("[fetchHistoricalChartData] price_history has", count, "rows — fetching 1y daily history");

    const [goldRes, silverRes, usdEgp] = await Promise.all([
      fetchWithRetry(
        "https://query1.finance.yahoo.com/v8/finance/chart/GC=F?range=1y&interval=1d",
        { headers: { "User-Agent": "Mozilla/5.0" } }
      ),
      fetchWithRetry(
        "https://query1.finance.yahoo.com/v8/finance/chart/SI=F?range=1y&interval=1d",
        { headers: { "User-Agent": "Mozilla/5.0" } }
      ).catch(() => null),
      fetchUsdEgpRate(),
    ]);

    if (!usdEgp) {
      console.error("[fetchHistoricalChartData] Failed to get USD/EGP rate");
      return false;
    }

    const goldData = await goldRes.json() as {
      chart?: { result?: Array<{
        timestamp?: number[];
        indicators?: { quote?: Array<{ close?: (number | null)[] }> };
      }> };
    };
    const goldTimestamps: number[] = goldData?.chart?.result?.[0]?.timestamp ?? [];
    const goldCloses: (number | null)[] = goldData?.chart?.result?.[0]?.indicators?.quote?.[0]?.close ?? [];

    let silverCloses: (number | null)[] = [];
    if (silverRes) {
      const silverData = await silverRes.json() as {
        chart?: { result?: Array<{
          indicators?: { quote?: Array<{ close?: (number | null)[] }> };
        }> };
      };
      silverCloses = silverData?.chart?.result?.[0]?.indicators?.quote?.[0]?.close ?? [];
    }

    if (goldTimestamps.length === 0) {
      console.error("[fetchHistoricalChartData] No historical timestamps received");
      return false;
    }

    const stmts: { sql: string; args: (string | number)[] }[] = [];

    for (let i = 0; i < goldTimestamps.length; i++) {
      const usdPrice = goldCloses[i];
      if (usdPrice == null || usdPrice <= 0) continue;

      const recordedAt = new Date(goldTimestamps[i] * 1000).toISOString();
      const goldPerGramEgp = (usdPrice * usdEgp) / TROY_OZ_GRAMS;

      for (const [karat, purity] of Object.entries(KARAT_PURITY)) {
        const buy = Math.round(goldPerGramEgp * purity * 100) / 100;
        const sell = Math.round(buy * 1.01 * 100) / 100;
        stmts.push({
          sql: "INSERT INTO price_history (karat, buy_price, sell_price, unit, recorded_at) VALUES (?, ?, ?, 'gram', ?)",
          args: [karat, buy, sell, recordedAt],
        });
      }

      for (const [coin, weight] of Object.entries(COIN_WEIGHTS_GRAMS)) {
        const buy = Math.round(goldPerGramEgp * weight * 100) / 100;
        const sell = Math.round(buy * 1.01 * 100) / 100;
        stmts.push({
          sql: "INSERT INTO price_history (karat, buy_price, sell_price, unit, recorded_at) VALUES (?, ?, ?, 'coin', ?)",
          args: [coin, buy, sell, recordedAt],
        });
      }

      const silverUsd = silverCloses[i];
      const silverPerGramEgp = silverUsd
        ? (silverUsd * usdEgp) / TROY_OZ_GRAMS
        : goldPerGramEgp * 0.01;
      const silverBuy = Math.round(silverPerGramEgp * 100) / 100;
      const silverSell = Math.round(silverBuy * 1.05 * 100) / 100;
      stmts.push({
        sql: "INSERT INTO price_history (karat, buy_price, sell_price, unit, recorded_at) VALUES ('silver', ?, ?, 'gram', ?)",
        args: [silverBuy, silverSell, recordedAt],
      });
    }

    const BATCH_SIZE = 500;
    for (let i = 0; i < stmts.length; i += BATCH_SIZE) {
      await db.batch(stmts.slice(i, i + BATCH_SIZE), "write");
    }

    console.log(`[fetchHistoricalChartData] Inserted ${goldTimestamps.length} daily data points (${stmts.length} rows)`);
    return true;
  } catch (error) {
    console.error("[fetchHistoricalChartData] Error:", (error as Error).message);
    return false;
  }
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
    return elapsed > 60_000;
  } catch {
    return true;
  }
}

export async function fetchLivePrices(): Promise<boolean> {
  const db = getDb();

  try {
    if (!(await shouldFetchLivePrices())) {
      console.log("[fetchLivePrices] Skipping - prices updated less than 60s ago");
      return true;
    }

    const [goldPerOzUsd, silverPerOzUsd, usdEgp] = await Promise.all([
      fetchYahooQuote("GC=F"),
      fetchYahooQuote("SI=F"),
      fetchUsdEgpRate(),
    ]);

    if (!goldPerOzUsd) {
      console.error("[fetchLivePrices] Failed to obtain gold price from any source");
      return false;
    }
    if (!usdEgp) {
      console.error("[fetchLivePrices] Failed to obtain USD/EGP exchange rate");
      return false;
    }

    const goldPerGramEgp = (goldPerOzUsd * usdEgp) / TROY_OZ_GRAMS;
    const silverPerGramEgp = silverPerOzUsd
      ? (silverPerOzUsd * usdEgp) / TROY_OZ_GRAMS
      : goldPerGramEgp * 0.01;

    console.log("[fetchLivePrices] XAU/USD:", goldPerOzUsd, "USD/EGP:", usdEgp, "Gold/gram EGP:", goldPerGramEgp.toFixed(2));

    const now = new Date().toISOString();

    for (const [karat, purity] of Object.entries(KARAT_PURITY)) {
      const buy = Math.round(goldPerGramEgp * purity * 100) / 100;
      const sell = Math.round(buy * 1.01 * 100) / 100;
      await db.execute(
        "UPDATE gold_prices SET buy_price = ?, sell_price = ?, updated_at = ? WHERE karat = ?",
        [buy, sell, now, karat]
      );
      await db.execute(
        "INSERT INTO price_history (karat, buy_price, sell_price, unit, recorded_at) VALUES (?, ?, ?, 'gram', ?)",
        [karat, buy, sell, now]
      );
    }

    for (const [coin, weight] of Object.entries(COIN_WEIGHTS_GRAMS)) {
      const buy = Math.round(goldPerGramEgp * weight * 100) / 100;
      const sell = Math.round(buy * 1.01 * 100) / 100;
      await db.execute(
        "UPDATE gold_prices SET buy_price = ?, sell_price = ?, updated_at = ? WHERE karat = ?",
        [buy, sell, now, coin]
      );
      await db.execute(
        "INSERT INTO price_history (karat, buy_price, sell_price, unit, recorded_at) VALUES (?, ?, ?, 'coin', ?)",
        [coin, buy, sell, now]
      );
    }

    const silverBuy = Math.round(silverPerGramEgp * 100) / 100;
    const silverSell = Math.round(silverBuy * 1.05 * 100) / 100;
    await db.execute(
      "UPDATE gold_prices SET buy_price = ?, sell_price = ?, updated_at = ? WHERE karat = 'silver'",
      [silverBuy, silverSell, now]
    );
    await db.execute(
      "INSERT INTO price_history (karat, buy_price, sell_price, unit, recorded_at) VALUES ('silver', ?, ?, 'gram', ?)",
      [silverBuy, silverSell, now]
    );

    console.log("[fetchLivePrices] Prices updated successfully at", now);
    return true;
  } catch (error) {
    console.error("[fetchLivePrices] Unexpected error:", (error as Error).message);
    return false;
  }
}
