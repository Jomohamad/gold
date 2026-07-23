const { getDb, initDb, fetchLivePrices } = require("../lib/db");
const { getCache, setCache } = require("../lib/cache");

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
  res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const cached = getCache();
  if (cached) {
    res.setHeader("X-Cache", "HIT");
    return res.status(200).json(cached);
  }

  await ensureDb();
  const db = getDb();

  try {
    const fetchResult = await fetchLivePrices(db);

    const result = await db.execute(
      "SELECT karat, name_ar, name_en, buy_price, sell_price, updated_at FROM gold_prices WHERE is_active = 1 ORDER BY sort_order ASC"
    );

    const response = {
      prices: result.rows,
      lastUpdate: new Date().toISOString(),
    };

    if (!fetchResult) {
      response.warning = "Using cached prices. Live API unavailable.";
    }

    setCache(response);
    res.setHeader("X-Cache", "MISS");
    res.status(200).json(response);
  } catch (error) {
    console.error("gold.js error:", error.message);
    try {
      const result = await db.execute(
        "SELECT karat, name_ar, name_en, buy_price, sell_price, updated_at FROM gold_prices WHERE is_active = 1 ORDER BY sort_order ASC"
      );
      const fallback = {
        prices: result.rows,
        lastUpdate: new Date().toISOString(),
        error: "Service temporarily unavailable",
      };
      setCache(fallback);
      res.status(200).json(fallback);
    } catch (dbErr) {
      res.status(503).json({ error: "Service unavailable" });
    }
  }
};
