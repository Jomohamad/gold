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
      const result = await db.execute("SELECT * FROM translations ORDER BY key ASC");
      return res.status(200).json({ translations: result.rows });
    }

    if (req.method === "POST") {
      const { key, value_ar, value_en } = req.body;
      if (!key || !value_ar || !value_en) {
        return res.status(400).json({ error: "key, value_ar, value_en required" });
      }

      await db.execute({
        sql: "INSERT OR REPLACE INTO translations (key, value_ar, value_en) VALUES (?, ?, ?)",
        args: [key, value_ar, value_en],
      });

      return res.status(201).json({ message: "Translation saved" });
    }

    if (req.method === "PUT") {
      const { key, value_ar, value_en } = req.body;
      if (!key) {
        return res.status(400).json({ error: "key required" });
      }

      await db.execute({
        sql: "UPDATE translations SET value_ar = ?, value_en = ? WHERE key = ?",
        args: [value_ar, value_en, key],
      });

      return res.status(200).json({ message: "Translation updated" });
    }

    if (req.method === "DELETE") {
      const { key } = req.query;
      if (!key) {
        return res.status(400).json({ error: "key required" });
      }

      await db.execute({ sql: "DELETE FROM translations WHERE key = ?", args: [key] });
      return res.status(200).json({ message: "Translation deleted" });
    }

    res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
