import { createClient, type Client } from "@libsql/client";

let db: any = null;

function normalizeRows(rows: any[]): any[] {
  return rows.map((row) => {
    const normalized: Record<string, any> = {};
    for (const [key, value] of Object.entries(row)) {
      normalized[key] = typeof value === "bigint" ? Number(value) : value;
    }
    return normalized;
  });
}

export function getDb(): any {
  if (!db) {
    const client = createClient({
      url: process.env.TURSO_DATABASE_URL!,
      authToken: process.env.TURSO_AUTH_TOKEN,
    });

    const originalExecute = client.execute.bind(client);
    (client as any).execute = async function (
      stmtOrSql: string | any,
      args?: any[]
    ) {
      const result = await originalExecute(stmtOrSql, args);
      return { ...result, rows: normalizeRows(result.rows) };
    };

    const originalBatch = client.batch.bind(client);
    (client as any).batch = async function (
      stmts: any[],
      mode?: "write" | "read" | "deferred"
    ) {
      const result = await originalBatch(stmts, mode);
      return result.map((r: any) => ({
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
}

export async function seedDefaultData(): Promise<void> {
  const db = getDb();

  const existing = await db.execute(
    "SELECT COUNT(*) as count FROM gold_prices"
  );
  if (existing.rows[0].count > 0) return;

  const now = new Date().toISOString();
  const prices = [
    { karat: "24K", name_ar: "عيار 24", name_en: "24K Gold", buy: 4500, sell: 4550 },
    { karat: "22K", name_ar: "عيار 22", name_en: "22K Gold", buy: 4125, sell: 4170.83 },
    { karat: "21K", name_ar: "عيار 21", name_en: "21K Gold", buy: 3937.5, sell: 3981.25 },
    { karat: "18K", name_ar: "عيار 18", name_en: "18K Gold", buy: 3375, sell: 3412.5 },
    { karat: "14K", name_ar: "عيار 14", name_en: "14K Gold", buy: 2625, sell: 2654.17 },
    { karat: "12K", name_ar: "عيار 12", name_en: "12K Gold", buy: 2250, sell: 2275 },
    { karat: "9K", name_ar: "عيار 9", name_en: "9K Gold", buy: 1687.5, sell: 1706.25 },
    { karat: "8K", name_ar: "عيار 8", name_en: "8K Gold", buy: 1500, sell: 1516.67 },
    { karat: "pound", name_ar: "جنيه ذهب", name_en: "Gold Pound", buy: 36000, sell: 36400 },
    { karat: "half_pound", name_ar: "نصف جنيه", name_en: "Half Pound", buy: 18000, sell: 18200 },
    { karat: "quarter_pound", name_ar: "ربع جنيه", name_en: "Quarter Pound", buy: 9000, sell: 9100 },
    { karat: "ounce", name_ar: "أونصة", name_en: "Ounce", buy: 140000, sell: 141500 },
    { karat: "silver", name_ar: "فضة", name_en: "Silver", buy: 80, sell: 82 },
  ];

  for (const p of prices) {
    await db.execute(
      "INSERT INTO gold_prices (karat, name_ar, name_en, buy_price, sell_price, unit, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'gram', ?, ?)",
      [p.karat, p.name_ar, p.name_en, p.buy, p.sell, now, now]
    );
  }
}

export async function fetchLivePrices(): Promise<boolean> {
  const db = getDb();

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    let goldData: any = null;
    try {
      const res = await fetch(
        "https://goldapi.io/api/XAU/EGP",
        {
          headers: { "x-access-token": "goldapi-demo" },
          signal: controller.signal,
        }
      );
      if (res.ok) goldData = await res.json();
    } catch {}

    let goldApiData: any = null;
    try {
      const res = await fetch(
        "https://www.goldapi.io/api/XAU/EGP",
        {
          headers: { "x-access-token": "goldapi-demo" },
          signal: controller.signal,
        }
      );
      if (res.ok) goldApiData = await res.json();
    } catch {}

    let erData: any = null;
    try {
      const res = await fetch(
        "https://api.exchangerate-api.com/v4/latest/USD",
        { signal: controller.signal }
      );
      if (res.ok) erData = await res.json();
    } catch {}

    clearTimeout(timeout);

    const usdEgp =
      erData?.rates?.EGP ||
      goldData?.price_24k
        ? undefined
        : 50;

    const price24k =
      goldData?.price ||
      goldApiData?.price ||
      (usdEgp ? usdEgp * 3000 / usdEgp : null);

    if (!price24k) return false;

    const now = new Date().toISOString();
    const karatMap: Record<string, number> = {
      "24K": 1,
      "22K": 0.9167,
      "21K": 0.875,
      "18K": 0.75,
      "14K": 0.5833,
      "12K": 0.5,
      "9K": 0.375,
      "8K": 0.3333,
    };

    const coinWeights: Record<string, number> = {
      pound: 8,
      half_pound: 4,
      quarter_pound: 2,
      ounce: 31.1035,
    };

    for (const [karat, purity] of Object.entries(karatMap)) {
      const buy = Math.round(price24k * purity * 100) / 100;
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

    for (const [coin, weight] of Object.entries(coinWeights)) {
      const buy = Math.round(price24k * (weight / 31.1035) * 100) / 100;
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

    const silverPrice = usdEgp
      ? Math.round(((erData?.rates?.XAG ? erData.rates.XAG : 0.035) * usdEgp * 100) / 100)
      : 3.5;
    await db.execute(
      "UPDATE gold_prices SET buy_price = ?, sell_price = ?, updated_at = ? WHERE karat = 'silver'",
      [silverPrice, Math.round(silverPrice * 1.05 * 100) / 100, now]
    );
    await db.execute(
      "INSERT INTO price_history (karat, buy_price, sell_price, unit, recorded_at) VALUES ('silver', ?, ?, 'gram', ?)",
      [silverPrice, Math.round(silverPrice * 1.05 * 100) / 100, now]
    );

    return true;
  } catch {
    return false;
  }
}
