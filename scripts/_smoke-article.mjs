import { createClient } from "@libsql/client";

const url = "file:" + process.env.TEMP.replace(/\\/g, "/") + "/egold-smoke/smoke.db";
const db = createClient({ url });

const news = await db.execute("SELECT content_ar, content_en FROM news WHERE id = 2");
const ar = String(news.rows[0].content_ar);
const en = String(news.rows[0].content_en);
console.log("--- AR lines 1-30 ---");
console.log(ar.split("\n").slice(0, 30).join("\n"));
console.log("--- EN lines 1-14 ---");
console.log(en.split("\n").slice(0, 14).join("\n"));
