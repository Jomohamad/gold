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
      const result = await db.execute("SELECT * FROM homepage_blocks ORDER BY sort_order ASC");
      return res.status(200).json({ blocks: result.rows });
    }

    if (req.method === "POST") {
      const { key, title_ar, title_en, content_ar, content_en, is_active, sort_order } = req.body;
      if (!key || !title_ar || !title_en) {
        return res.status(400).json({ error: "key, title_ar, title_en required" });
      }

      const result = await db.execute({
        sql: "INSERT INTO homepage_blocks (key, title_ar, title_en, content_ar, content_en, is_active, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)",
        args: [key, title_ar, title_en, content_ar || "", content_en || "", is_active !== undefined ? is_active : 1, sort_order || 0],
      });

      return res.status(201).json({ id: Number(result.lastInsertRowid), message: "Block added" });
    }

    if (req.method === "PUT") {
      const { id, key, title_ar, title_en, content_ar, content_en, is_active, sort_order } = req.body;
      if (!id) {
        return res.status(400).json({ error: "id required" });
      }

      await db.execute({
        sql: "UPDATE homepage_blocks SET key = ?, title_ar = ?, title_en = ?, content_ar = ?, content_en = ?, is_active = ?, sort_order = ? WHERE id = ?",
        args: [key, title_ar, title_en, content_ar || "", content_en || "", is_active, sort_order || 0, id],
      });

      return res.status(200).json({ message: "Block updated" });
    }

    if (req.method === "DELETE") {
      const { id } = req.query;
      if (!id) {
        return res.status(400).json({ error: "id required" });
      }

      await db.execute({ sql: "DELETE FROM homepage_blocks WHERE id = ?", args: [id] });
      return res.status(200).json({ message: "Block deleted" });
    }

    res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
