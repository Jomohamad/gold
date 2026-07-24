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
      const timeout = setTimeout(() => controller.abort(), 10000);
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

interface MetalPrices {
  goldPerOzUsd: number;
  silverPerOzUsd: number;
  usdEgp: number;
}

async function fetchMetalPrices(): Promise<MetalPrices | null> {
  const url = "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json";

  try {
    const res = await fetchWithRetry(url);
    const data = await res.json() as Record<string, Record<string, number>>;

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
    const data = await res.json() as { rates?: { EGP?: number } };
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
    return elapsed > 10_000;
  } catch {
    return true;
  }
}

export async function fetchLivePrices(): Promise<boolean> {
  const db = getDb();

  try {
    if (!(await shouldFetchLivePrices())) {
      console.log("[fetchLivePrices] Skipping - prices updated less than 10s ago");
      return true;
    }

    const metals = await fetchMetalPrices();

    if (!metals) {
      console.error("[fetchLivePrices] Failed to obtain metal prices from any source");
      return false;
    }

    if (metals.goldPerOzUsd <= 0) {
      console.error("[fetchLivePrices] Gold price unavailable from primary source, using fallback EGP only");
    }

    const goldPerGramEgp = metals.goldPerOzUsd > 0
      ? (metals.goldPerOzUsd * metals.usdEgp) / TROY_OZ_GRAMS
      : 0;

    const silverPerGramEgp = metals.silverPerOzUsd > 0
      ? (metals.silverPerOzUsd * metals.usdEgp) / TROY_OZ_GRAMS
      : goldPerGramEgp * 0.01;

    if (goldPerGramEgp <= 0) {
      console.error("[fetchLivePrices] Computed gold/gram EGP is <= 0, aborting update");
      return false;
    }

    console.log("[fetchLivePrices] XAU/USD:", metals.goldPerOzUsd.toFixed(2), "USD/EGP:", metals.usdEgp.toFixed(2), "Gold/gram EGP:", goldPerGramEgp.toFixed(2));

    const now = new Date().toISOString();

    const currentPricesResult = await db.execute("SELECT karat, sell_price FROM gold_prices");
    const currentPrices = new Map<string, number>();
    for (const row of currentPricesResult.rows) {
      currentPrices.set(row.karat as string, Number(row.sell_price));
    }

    const updateStmts: { sql: string; args: (string | number)[] }[] = [];
    const historyStmts: { sql: string; args: (string | number)[] }[] = [];

    for (const [karat, purity] of Object.entries(KARAT_PURITY)) {
      const buy = Math.round(goldPerGramEgp * purity * 100) / 100;
      const sell = Math.round(buy * 1.01 * 100) / 100;

      updateStmts.push({
        sql: "UPDATE gold_prices SET buy_price = ?, sell_price = ?, updated_at = ? WHERE karat = ?",
        args: [buy, sell, now, karat]
      });

      const prevSell = currentPrices.get(karat);
      if (prevSell === undefined || Math.abs(prevSell - sell) > 0.01) {
        historyStmts.push({
          sql: "INSERT INTO price_history (karat, buy_price, sell_price, unit, recorded_at) VALUES (?, ?, ?, 'gram', ?)",
          args: [karat, buy, sell, now]
        });
      }
    }

    for (const [coin, weight] of Object.entries(COIN_WEIGHTS_GRAMS)) {
      const buy = Math.round(goldPerGramEgp * weight * 100) / 100;
      const sell = Math.round(buy * 1.01 * 100) / 100;

      updateStmts.push({
        sql: "UPDATE gold_prices SET buy_price = ?, sell_price = ?, updated_at = ? WHERE karat = ?",
        args: [buy, sell, now, coin]
      });

      const prevSell = currentPrices.get(coin);
      if (prevSell === undefined || Math.abs(prevSell - sell) > 0.01) {
        historyStmts.push({
          sql: "INSERT INTO price_history (karat, buy_price, sell_price, unit, recorded_at) VALUES (?, ?, ?, 'coin', ?)",
          args: [coin, buy, sell, now]
        });
      }
    }

    const silverBuy = Math.round(silverPerGramEgp * 100) / 100;
    const silverSell = Math.round(silverBuy * 1.05 * 100) / 100;

    updateStmts.push({
      sql: "UPDATE gold_prices SET buy_price = ?, sell_price = ?, updated_at = ? WHERE karat = 'silver'",
      args: [silverBuy, silverSell, now]
    });

    const prevSilverSell = currentPrices.get("silver");
    if (prevSilverSell === undefined || Math.abs(prevSilverSell - silverSell) > 0.01) {
      historyStmts.push({
        sql: "INSERT INTO price_history (karat, buy_price, sell_price, unit, recorded_at) VALUES ('silver', ?, ?, 'gram', ?)",
        args: [silverBuy, silverSell, now]
      });
    }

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
