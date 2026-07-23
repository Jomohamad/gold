const { getDb, initDb } = require("../lib/db");

let initialized = false;

async function ensureDb() {
  if (!initialized) {
    await initDb();
    initialized = true;
  }
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  await ensureDb();
  const db = getDb();

  try {
    const [pricesResult, settingsResult, announcementsResult, sectionsResult, blocksResult, historyResult] = await Promise.all([
      db.execute("SELECT karat, name_ar, name_en, buy_price, sell_price, updated_at FROM gold_prices WHERE is_active = 1 ORDER BY sort_order ASC"),
      db.execute("SELECT * FROM settings"),
      db.execute("SELECT * FROM announcements WHERE is_active = 1 ORDER BY priority DESC, created_at DESC"),
      db.execute("SELECT * FROM sections WHERE is_active = 1 ORDER BY sort_order ASC"),
      db.execute("SELECT * FROM homepage_blocks WHERE is_active = 1 ORDER BY sort_order ASC"),
      db.execute("SELECT karat, buy_price, sell_price, recorded_at FROM price_history ORDER BY recorded_at DESC LIMIT 120"),
    ]);

    const settings = {};
    settingsResult.rows.forEach((row) => {
      settings[row.key] = row.value;
    });

    res.status(200).json({
      prices: pricesResult.rows,
      settings,
      announcements: announcementsResult.rows,
      sections: sectionsResult.rows,
      blocks: blocksResult.rows,
      priceHistory: historyResult.rows,
      lastUpdate: new Date().toISOString(),
    });
  } catch (error) {
    console.error("prices.js error:", error.message);
    res.status(500).json({ error: error.message });
  }
};
