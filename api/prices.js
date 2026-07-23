const { getDb, initDb, fetchLivePrices } = require("../lib/db");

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
    await fetchLivePrices(db);

    const result = await db.execute(
      "SELECT * FROM gold_prices WHERE is_active = 1 ORDER BY sort_order ASC"
    );

    const settingsResult = await db.execute("SELECT * FROM settings");
    const settings = {};
    settingsResult.rows.forEach((row) => {
      settings[row.key] = row.value;
    });

    const announcements = await db.execute(
      "SELECT * FROM announcements WHERE is_active = 1 ORDER BY priority DESC, created_at DESC"
    );

    const sections = await db.execute(
      "SELECT * FROM sections WHERE is_active = 1 ORDER BY sort_order ASC"
    );

    const blocks = await db.execute(
      "SELECT * FROM homepage_blocks WHERE is_active = 1 ORDER BY sort_order ASC"
    );

    const historyResult = await db.execute(
      "SELECT karat, buy_price, sell_price, recorded_at FROM price_history ORDER BY recorded_at DESC LIMIT 120"
    );

    res.status(200).json({
      prices: result.rows,
      settings,
      announcements: announcements.rows,
      sections: sections.rows,
      blocks: blocks.rows,
      priceHistory: historyResult.rows,
      lastUpdate: new Date().toISOString(),
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
