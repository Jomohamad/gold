const { authMiddleware } = require("../../lib/auth");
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
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");

  if (req.method === "OPTIONS") {
    return res.status(200).end();
  }

  const user = authMiddleware(req);
  if (!user) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  await ensureDb();
  const db = getDb();

  try {
    if (req.method === "GET") {
      const result = await db.execute("SELECT * FROM gold_prices ORDER BY sort_order ASC");
      return res.status(200).json({ prices: result.rows });
    }

    if (req.method === "POST") {
      const { karat, name_ar, name_en, buy_price, sell_price, is_active, sort_order } = req.body;
      if (!karat || !name_ar || !name_en) {
        return res.status(400).json({ error: "karat, name_ar, name_en required" });
      }

      const result = await db.execute({
        sql: "INSERT INTO gold_prices (karat, name_ar, name_en, buy_price, sell_price, is_active, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)",
        args: [karat, name_ar, name_en, buy_price || 0, sell_price || 0, is_active !== undefined ? is_active : 1, sort_order || 0],
      });

      return res.status(201).json({ id: Number(result.lastInsertRowid), message: "Price added" });
    }

    if (req.method === "PUT") {
      const { id, karat, name_ar, name_en, buy_price, sell_price, is_active, sort_order } = req.body;
      if (!id) {
        return res.status(400).json({ error: "id required" });
      }

      await db.execute({
        sql: "UPDATE gold_prices SET karat = ?, name_ar = ?, name_en = ?, buy_price = ?, sell_price = ?, is_active = ?, sort_order = ?, updated_at = datetime('now') WHERE id = ?",
        args: [karat, name_ar, name_en, buy_price, sell_price, is_active, sort_order, id],
      });

      return res.status(200).json({ message: "Price updated" });
    }

    if (req.method === "DELETE") {
      const { id } = req.query;
      if (!id) {
        return res.status(400).json({ error: "id required" });
      }

      await db.execute({ sql: "DELETE FROM gold_prices WHERE id = ?", args: [id] });
      return res.status(200).json({ message: "Price deleted" });
    }

    res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
