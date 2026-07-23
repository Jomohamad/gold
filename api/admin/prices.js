const { getDb, initDb } = require("../../lib/db");

let initialized = false;

async function ensureDb() {
  if (!initialized) {
    await initDb();
    initialized = true;
  }
}

module.exports = async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  await ensureDb();
  const db = getDb();

  try {
    const result = await db.execute(
      "SELECT * FROM gold_prices ORDER BY sort_order ASC"
    );
    res.status(200).json({ prices: result.rows });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
