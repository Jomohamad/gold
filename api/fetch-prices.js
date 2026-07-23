const { getDb, initDb, fetchLivePrices } = require("../lib/db");
const { invalidateCache } = require("../lib/cache");

let initialized = false;

async function ensureDb() {
  if (!initialized) {
    await initDb();
    initialized = true;
  }
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  await ensureDb();
  const db = getDb();

  try {
    const result = await fetchLivePrices(db);
    invalidateCache();

    if (!result) {
      return res.status(200).json({
        message: "Could not fetch live prices from external API. Using existing prices.",
        fetched: false,
      });
    }

    res.status(200).json({
      message: "Prices updated successfully",
      fetched: true,
      data: result,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
