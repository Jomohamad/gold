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
      const result = await db.execute("SELECT * FROM announcements ORDER BY priority DESC, created_at DESC");
      return res.status(200).json({ announcements: result.rows });
    }

    if (req.method === "POST") {
      const { title_ar, title_en, content_ar, content_en, is_active, priority } = req.body;
      if (!title_ar || !title_en) {
        return res.status(400).json({ error: "title_ar and title_en required" });
      }

      const result = await db.execute({
        sql: "INSERT INTO announcements (title_ar, title_en, content_ar, content_en, is_active, priority) VALUES (?, ?, ?, ?, ?, ?)",
        args: [title_ar, title_en, content_ar || "", content_en || "", is_active !== undefined ? is_active : 1, priority || 0],
      });

      return res.status(201).json({ id: Number(result.lastInsertRowid), message: "Announcement added" });
    }

    if (req.method === "PUT") {
      const { id, title_ar, title_en, content_ar, content_en, is_active, priority } = req.body;
      if (!id) {
        return res.status(400).json({ error: "id required" });
      }

      await db.execute({
        sql: "UPDATE announcements SET title_ar = ?, title_en = ?, content_ar = ?, content_en = ?, is_active = ?, priority = ? WHERE id = ?",
        args: [title_ar, title_en, content_ar || "", content_en || "", is_active, priority || 0, id],
      });

      return res.status(200).json({ message: "Announcement updated" });
    }

    if (req.method === "DELETE") {
      const { id } = req.query;
      if (!id) {
        return res.status(400).json({ error: "id required" });
      }

      await db.execute({ sql: "DELETE FROM announcements WHERE id = ?", args: [id] });
      return res.status(200).json({ message: "Announcement deleted" });
    }

    res.status(405).json({ error: "Method not allowed" });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};
