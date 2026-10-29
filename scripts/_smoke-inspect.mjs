import { createClient } from "@libsql/client";

const url = "file:" + process.env.TEMP.replace(/\\/g, "/") + "/egold-smoke/smoke.db";
const db = createClient({ url });

const settings = await db.execute(
  "SELECT key, length(value) AS len FROM settings WHERE key LIKE '%currency%'"
);
console.log("currency settings:", settings.rows);

const reports = await db.execute(
  "SELECT report_date, status, news_id, length(data_json) AS len FROM daily_market_reports"
);
console.log("reports:", reports.rows);

const news = await db.execute(
  "SELECT id, title_en, published_at FROM news ORDER BY id DESC LIMIT 5"
);
console.log("news:", news.rows);
