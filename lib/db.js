const { createClient } = require("@libsql/client");

let db = null;

function getDb() {
  if (!db) {
    db = createClient({
      url: process.env.TURSO_DATABASE_URL,
      authToken: process.env.TURSO_AUTH_TOKEN,
    });
  }
  return db;
}

async function initDb() {
  const client = getDb();

  await client.executeMultiple(`
    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS gold_prices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      karat TEXT NOT NULL,
      name_ar TEXT NOT NULL,
      name_en TEXT NOT NULL,
      buy_price REAL NOT NULL,
      sell_price REAL NOT NULL,
      is_active INTEGER DEFAULT 1,
      sort_order INTEGER DEFAULT 0,
      updated_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS price_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      karat TEXT NOT NULL,
      buy_price REAL NOT NULL,
      sell_price REAL NOT NULL,
      recorded_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS announcements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title_ar TEXT NOT NULL,
      title_en TEXT NOT NULL,
      content_ar TEXT DEFAULT '',
      content_en TEXT DEFAULT '',
      is_active INTEGER DEFAULT 1,
      priority INTEGER DEFAULT 0,
      created_at TEXT DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS sections (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      key TEXT NOT NULL UNIQUE,
      title_ar TEXT NOT NULL,
      title_en TEXT NOT NULL,
      content_ar TEXT DEFAULT '',
      content_en TEXT DEFAULT '',
      is_active INTEGER DEFAULT 1,
      sort_order INTEGER DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS translations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      key TEXT NOT NULL UNIQUE,
      value_ar TEXT NOT NULL,
      value_en TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS homepage_blocks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      key TEXT NOT NULL UNIQUE,
      title_ar TEXT NOT NULL,
      title_en TEXT NOT NULL,
      content_ar TEXT DEFAULT '',
      content_en TEXT DEFAULT '',
      is_active INTEGER DEFAULT 1,
      sort_order INTEGER DEFAULT 0
    );
  `);

  await seedDefaultData(client);
}

async function seedDefaultData(client) {
  const existing = await client.execute("SELECT COUNT(*) as cnt FROM gold_prices");
  if (existing.rows[0].cnt > 0) return;

  await client.executeMultiple(`
    INSERT INTO settings (key, value) VALUES ('site_title_ar', 'اسعار الذهب في مصر');
    INSERT INTO settings (key, value) VALUES ('site_title_en', 'Gold Prices in Egypt');
    INSERT INTO settings (key, value) VALUES ('currency', 'EGP');
    INSERT INTO settings (key, value) VALUES ('auto_refresh', '60');
    INSERT INTO settings (key, value) VALUES ('gold_api_key', '');

    INSERT INTO gold_prices (karat, name_ar, name_en, buy_price, sell_price, sort_order) VALUES ('24K', 'ذهب عيار 24', '24K Gold', 4500, 4550, 1);
    INSERT INTO gold_prices (karat, name_ar, name_en, buy_price, sell_price, sort_order) VALUES ('21K', 'ذهب عيار 21', '21K Gold', 3937, 3980, 2);
    INSERT INTO gold_prices (karat, name_ar, name_en, buy_price, sell_price, sort_order) VALUES ('18K', 'ذهب عيار 18', '18K Gold', 3375, 3412, 3);
    INSERT INTO gold_prices (karat, name_ar, name_en, buy_price, sell_price, sort_order) VALUES ('14K', 'ذهب عيار 14', '14K Gold', 2625, 2655, 4);
    INSERT INTO gold_prices (karat, name_ar, name_en, buy_price, sell_price, sort_order) VALUES ('ounce', 'اونصة الذهب', 'Gold Ounce', 87000, 87500, 5);
    INSERT INTO gold_prices (karat, name_ar, name_en, buy_price, sell_price, sort_order) VALUES ('pound', 'جنيه الذهب', 'Gold Pound', 4800, 5100, 6);
  `);

  await client.executeMultiple(`
    INSERT INTO translations (key, value_ar, value_en) VALUES ('buy_price', 'سعر الشراء', 'Buy Price');
    INSERT INTO translations (key, value_ar, value_en) VALUES ('sell_price', 'سعر البيع', 'Sell Price');
    INSERT INTO translations (key, value_ar, value_en) VALUES ('last_update', 'آخر تحديث', 'Last Update');
    INSERT INTO translations (key, value_ar, value_en) VALUES ('price_chart', 'مخطط الأسعار', 'Price Chart');
    INSERT INTO translations (key, value_ar, value_en) VALUES ('dark_mode', 'الوضع الداكن', 'Dark Mode');
    INSERT INTO translations (key, value_ar, value_en) VALUES ('language', 'اللغة', 'Language');
    INSERT INTO translations (key, value_ar, value_en) VALUES ('announcements', 'الإعلانات', 'Announcements');
  `);

  await client.executeMultiple(`
    INSERT INTO announcements (title_ar, title_en, content_ar, content_en, is_active, priority) VALUES ('مرحباً بكم في موقع أسعار الذهب', 'Welcome to Gold Prices', ' موقع متابعة لأسعار الذهب في مصر بشكل مباشر', 'Live gold prices tracking in Egypt', 1, 1);
  `);

  await client.executeMultiple(`
    INSERT INTO sections (key, title_ar, title_en, content_ar, content_en, is_active, sort_order) VALUES ('about', 'عن الموقع', 'About', 'موقع لمتابعة أسعار الذهب في مصر', 'Track gold prices in Egypt', 1, 1);
  `);
}

async function fetchLivePrices(client) {
  try {
    const goldRes = await fetch("https://api.gold-api.com/price/XAU");
    if (!goldRes.ok) return null;
    const goldData = await goldRes.json();
    const goldPriceUSD = goldData.price;
    if (!goldPriceUSD) return null;

    const fxRes = await fetch("https://open.er-api.com/v6/latest/USD");
    if (!fxRes.ok) return null;
    const fxData = await fxRes.json();
    const usdToEGP = fxData.rates && fxData.rates.EGP;
    if (!usdToEGP) return null;

    const goldOunceEGP = goldPriceUSD * usdToEGP;
    const goldGram24K = goldOunceEGP / 31.1035;

    const karats = [
      { karat: "24K", purity: 1.0 },
      { karat: "21K", purity: 21 / 24 },
      { karat: "18K", purity: 18 / 24 },
      { karat: "14K", purity: 14 / 24 },
    ];

    for (const k of karats) {
      const base = goldGram24K * k.purity;
      const buyPrice = Math.round(base);
      const sellPrice = Math.round(base * 1.02);

      await client.execute({
        sql: "UPDATE gold_prices SET buy_price = ?, sell_price = ?, updated_at = datetime('now') WHERE karat = ?",
        args: [buyPrice, sellPrice, k.karat],
      });

      await client.execute({
        sql: "INSERT INTO price_history (karat, buy_price, sell_price, recorded_at) VALUES (?, ?, ?, datetime('now'))",
        args: [k.karat, buyPrice, sellPrice],
      });
    }

    const poundBuy = Math.round(goldGram24K * 8 * 0.875);
    const poundSell = Math.round(goldGram24K * 8 * 0.875 * 1.03);

    await client.execute({
      sql: "UPDATE gold_prices SET buy_price = ?, sell_price = ?, updated_at = datetime('now') WHERE karat = 'pound'",
      args: [poundBuy, poundSell],
    });

    await client.execute({
      sql: "INSERT INTO price_history (karat, buy_price, sell_price, recorded_at) VALUES (?, ?, ?, datetime('now'))",
      args: ["pound", poundBuy, poundSell],
    });

    await client.execute({
      sql: "UPDATE gold_prices SET buy_price = ?, sell_price = ?, updated_at = datetime('now') WHERE karat = 'ounce'",
      args: [Math.round(goldOunceEGP), Math.round(goldOunceEGP * 1.01)],
    });

    await client.execute({
      sql: "INSERT INTO price_history (karat, buy_price, sell_price, recorded_at) VALUES (?, ?, ?, datetime('now'))",
      args: ["ounce", Math.round(goldOunceEGP), Math.round(goldOunceEGP * 1.01)],
    });

    return { goldOunceEGP, usdToEGP, goldPriceUSD };
  } catch (err) {
    console.error("Failed to fetch live prices:", err.message);
    return null;
  }
}

module.exports = { getDb, initDb, fetchLivePrices };
