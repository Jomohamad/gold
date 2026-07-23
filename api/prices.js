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

    res.status(200).json({
      prices: result.rows,
      settings,
      announcements: announcements.rows,
      lastUpdate: new Date().toISOString(),
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
