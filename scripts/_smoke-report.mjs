import { createClient } from "@libsql/client";

const url = "file:" + process.env.TEMP.replace(/\\/g, "/") + "/egold-smoke/smoke.db";
const db = createClient({ url });

const reports = await db.execute(
  "SELECT report_date, status, news_id, data_json FROM daily_market_reports WHERE report_date = '2026-10-29'"
);
const row = reports.rows[0];
const data = JSON.parse(row.data_json);
console.log("status:", row.status, "news:", row.news_id);
console.log("currency_status:", data.currency_status);
console.log(
  "currency metrics:",
  data.currency_metrics.map((m) => [m.code, m.status, m.rate, m.observed_on, m.change])
);
console.log("series:", data.chart_series.map((s) => [s.unit, s.key, s.points.length]));
console.log("first/last:", data.first_at, data.last_at);

const news = await db.execute("SELECT content_ar, content_en FROM news WHERE id = ?", [row.news_id]);
const en = String(news.rows[0].content_en);
const ar = String(news.rows[0].content_ar);
console.log("EN has currency heading:", en.includes("Currency rates against the Egyptian pound"));
console.log("EN has facts section:", en.includes("Recorded facts"));
console.log("EN has interpretation:", en.includes("## Interpretation"));
console.log("AR has currency heading:", ar.includes("أسعار العملات مقابل الجنيه المصري"));
console.log("AR has facts section:", ar.includes("الوقائع المسجلة"));
console.log("AR has interpretation:", ar.includes("قراءة تحليلية"));
console.log("---- EN excerpt ----");
console.log(en.slice(0, 2200));
