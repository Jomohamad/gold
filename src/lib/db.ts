import { createClient, type Client as LibsqlClient, type InArgs, type InStatement } from "@libsql/client";
import { hasExpired } from "./settings-utils";

type AnyRecord = Record<string, unknown>;
type RowData = Record<string, unknown>;

let db: LibsqlClient | null = null;

function normalizeRows(rows: RowData[]): AnyRecord[] {
  return rows.map((row) => {
    const normalized: AnyRecord = {};
    for (const [key, value] of Object.entries(row)) {
      normalized[key] = typeof value === "bigint" ? Number(value) : value;
    }
    return normalized;
  });
}

export function getDb(): LibsqlClient {
  if (!db) {
    const url = process.env.TURSO_DATABASE_URL;
    if (!url) {
      throw new Error(
        "Missing TURSO_DATABASE_URL environment variable. " +
        "Add it to your .env.local file or to Vercel project settings."
      );
    }
    const client = createClient({
      url,
      authToken: process.env.TURSO_AUTH_TOKEN || undefined,
    });

    const originalExecute = client.execute.bind(client);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ;(client as any).execute = async function (
      stmtOrSql: string | object,
      args?: InArgs
    ) {
      const result = await originalExecute(stmtOrSql as string, args);
      return { ...result, rows: normalizeRows(result.rows) };
    };

    const originalBatch = client.batch.bind(client);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ;(client as any).batch = async function (
      stmts: InStatement[],
      mode?: "write" | "read" | "deferred"
    ) {
      const result = await originalBatch(stmts, mode);
      return result.map((r) => ({
        ...r,
        rows: normalizeRows(r.rows),
      }));
    };

    db = client;
  }
  return db;
}

export async function initDb(): Promise<void> {
  const db = getDb();

  await db.execute(`CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    key TEXT UNIQUE NOT NULL,
    value TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS gold_prices (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    karat TEXT UNIQUE NOT NULL,
    name_ar TEXT NOT NULL DEFAULT '',
    name_en TEXT NOT NULL DEFAULT '',
    buy_price REAL NOT NULL DEFAULT 0,
    sell_price REAL NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    unit TEXT NOT NULL DEFAULT 'gram',
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS price_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    karat TEXT NOT NULL,
    buy_price REAL NOT NULL DEFAULT 0,
    sell_price REAL NOT NULL DEFAULT 0,
    unit TEXT NOT NULL DEFAULT 'gram',
    recorded_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS announcements (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title_ar TEXT NOT NULL DEFAULT '',
    title_en TEXT NOT NULL DEFAULT '',
    content_ar TEXT NOT NULL DEFAULT '',
    content_en TEXT NOT NULL DEFAULT '',
    is_active INTEGER NOT NULL DEFAULT 1,
    priority INTEGER NOT NULL DEFAULT 0,
    start_date TEXT,
    end_date TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS sections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    key TEXT UNIQUE NOT NULL,
    title_ar TEXT NOT NULL DEFAULT '',
    title_en TEXT NOT NULL DEFAULT '',
    content_ar TEXT NOT NULL DEFAULT '',
    content_en TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS translations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    key TEXT NOT NULL,
    lang TEXT NOT NULL,
    value TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(key, lang)
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS homepage_blocks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    key TEXT UNIQUE NOT NULL,
    type TEXT NOT NULL DEFAULT 'text',
    title_ar TEXT NOT NULL DEFAULT '',
    title_en TEXT NOT NULL DEFAULT '',
    content_ar TEXT NOT NULL DEFAULT '',
    content_en TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    config_json TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS news (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title_ar TEXT NOT NULL DEFAULT '',
    title_en TEXT NOT NULL DEFAULT '',
    summary_ar TEXT NOT NULL DEFAULT '',
    summary_en TEXT NOT NULL DEFAULT '',
    content_ar TEXT NOT NULL DEFAULT '',
    content_en TEXT NOT NULL DEFAULT '',
    image_url TEXT,
    source_url TEXT,
    is_active INTEGER NOT NULL DEFAULT 1,
    published_at TEXT NOT NULL DEFAULT (datetime('now')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS price_alerts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id TEXT NOT NULL,
    karat TEXT NOT NULL,
    target_price REAL NOT NULL,
    direction TEXT NOT NULL DEFAULT 'above',
    is_active INTEGER NOT NULL DEFAULT 1,
    notified INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS stores (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name_ar TEXT NOT NULL DEFAULT '',
    name_en TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL DEFAULT '',
    description_ar TEXT NOT NULL DEFAULT '',
    description_en TEXT NOT NULL DEFAULT '',
    is_active INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS store_products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    store_id INTEGER NOT NULL,
    name_ar TEXT NOT NULL DEFAULT '',
    name_en TEXT NOT NULL DEFAULT '',
    description_ar TEXT NOT NULL DEFAULT '',
    description_en TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL DEFAULT '',
    category_ar TEXT NOT NULL DEFAULT '',
    category_en TEXT NOT NULL DEFAULT '',
    price_type TEXT NOT NULL DEFAULT 'manual',
    price REAL NOT NULL DEFAULT 0,
    gold_karat TEXT NOT NULL DEFAULT '',
    gold_amount REAL NOT NULL DEFAULT 0,
    gold_markup_percent REAL NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  try {
    await db.execute("ALTER TABLE gold_prices ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1");
  } catch {}
  try {
    await db.execute("ALTER TABLE gold_prices ADD COLUMN sort_order INTEGER NOT NULL DEFAULT 0");
  } catch {}

  const blockTables = ["gold_prices", "announcements", "sections", "homepage_blocks"];
  for (const table of blockTables) {
    try {
      await db.execute(`ALTER TABLE ${table} ADD COLUMN block_mode TEXT NOT NULL DEFAULT 'none'`);
    } catch {}
    try {
      await db.execute(`ALTER TABLE ${table} ADD COLUMN block_start TEXT`);
    } catch {}
    try {
      await db.execute(`ALTER TABLE ${table} ADD COLUMN block_end TEXT`);
    } catch {}
  }

  try {
    await db.execute("ALTER TABLE announcements ADD COLUMN image_url TEXT NOT NULL DEFAULT ''");
  } catch {}

  await db.execute(`CREATE TABLE IF NOT EXISTS community_posts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL DEFAULT '',
    author_name TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'approved',
    report_count INTEGER NOT NULL DEFAULT 0,
    is_hidden INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS community_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id INTEGER NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    author_name TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (post_id) REFERENCES community_posts(id) ON DELETE CASCADE
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS suggestions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    author_name TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'new',
    admin_note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
}

let initPromise: Promise<void> | null = null;

/**
 * Runs initDb() + seedDefaultData() exactly once per process and returns the
 * same promise for every concurrent caller, so page loads and API polls no
 * longer re-run table creation and default seeding on each request.
 */
export function ensureInitialized(): Promise<void> {
  if (!initPromise) {
    initPromise = (async () => {
      await initDb();
      await seedDefaultData();
    })().catch((error) => {
      initPromise = null;
      throw error;
    });
  }
  return initPromise;
}

export async function getSetting(key: string): Promise<string | null> {
  const db = getDb();
  await ensureInitialized();
  const result = await db.execute("SELECT value FROM settings WHERE key = ?", [key]);
  const row = result.rows[0] as AnyRecord | undefined;
  return row ? (row.value as string) : null;
}

export async function setSetting(key: string, value: string): Promise<void> {
  const db = getDb();
  await ensureInitialized();
  await db.execute(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    [key, value]
  );
}

export async function getSecurityNonce(): Promise<string> {
  return (await getSetting("security_token_nonce")) ?? "";
}

export function contentBlockHiddenSql(nowParam: string): string {
  return `(block_mode = 'permanent' OR (block_mode = 'temporary' AND block_start IS NOT NULL AND block_start <= ${nowParam} AND block_end IS NOT NULL AND ${nowParam} < block_end))`;
}

export function normalizeBlockFields(body: Record<string, unknown>): {
  block_mode: string;
  block_start: string | null;
  block_end: string | null;
} {
  const mode =
    body.block_mode === "permanent" || body.block_mode === "temporary" ? body.block_mode : "none";
  const toIso = (v: unknown): string | null => {
    if (typeof v !== "string" || !v) return null;
    const d = new Date(v);
    return isNaN(d.getTime()) ? null : d.toISOString();
  };
  if (mode === "temporary") {
    return { block_mode: mode, block_start: toIso(body.block_start), block_end: toIso(body.block_end) };
  }
  return { block_mode: mode, block_start: null, block_end: null };
}

export const DEFAULT_SETTINGS: Record<string, string> = {
  site_title: "ذهب - أسعار الذهب في مصر",
  site_description: "أسعار الذهب المحدثة لحظة بلحظة في السوق المصري، بجميع العيارات والجنيه الذهب والأونصة والفضة.",
  site_keywords:
    "أسعار الذهب, الذهب في مصر, سعر الذهب, جرام الذهب, عيار 21, عيار 24, الجنيه الذهب, حاسبة الذهب",
  default_language: "ar",
  default_theme: "dark",
  maintenance_mode: "0",
  maintenance_message: "الموقع قيد الصيانة حالياً. يرجى المحاولة مرة أخرى لاحقاً.",
  robots_noindex: "0",
  announcements_scroll_enabled: "1",
  announcements_scroll_interval_value: "5",
  announcements_scroll_interval_unit: "seconds",
  price_refresh_interval_seconds: "10",
  favicon_url: "",
  maintenance_duration_value: "0",
  maintenance_duration_unit: "minutes",
  maintenance_started_at: "",
  maintenance_countdown_direction: "down",
  ticker_enabled: "1",
  ticker_temporarily_hidden: "0",
  ticker_temporarily_hidden_value: "0",
  ticker_temporarily_hidden_unit: "minutes",
  ticker_temporarily_hidden_started_at: "",
  ticker_speed_value: "30",
  ticker_content_mode: "prices",
  ticker_custom_text: "",
  home_show_prices: "1",
  home_show_ads: "1",
  home_show_quick_tools: "1",
  home_show_info_sections: "1",
  calculator_gold_enabled: "1",
  calculator_manufacturing_enabled: "1",
  calculator_used_enabled: "1",
  calculator_investment_enabled: "1",
  calculator_weight_enabled: "1",
  page_charts_enabled: "1",
  page_calculators_enabled: "1",
  page_news_enabled: "1",
  page_compare_enabled: "1",
  page_currency_enabled: "1",
  page_search_enabled: "1",
  page_store_enabled: "1",
  page_community_enabled: "1",
  page_suggestions_enabled: "1",
  community_moderation_enabled: "0",
  security_copy_protection_enabled: "1",
  security_screenshot_deterrence_enabled: "0",
  security_token_nonce: "",
};

export async function expireTransientSettings(db: LibsqlClient): Promise<void> {
  const result = await db.execute(
    `SELECT key, value FROM settings WHERE key IN (
      'maintenance_mode', 'maintenance_started_at', 'maintenance_duration_value', 'maintenance_duration_unit',
      'ticker_temporarily_hidden', 'ticker_temporarily_hidden_started_at', 'ticker_temporarily_hidden_value', 'ticker_temporarily_hidden_unit'
    )`
  );
  const map: Record<string, string> = {};
  result.rows.forEach((row: AnyRecord) => {
    map[row.key as string] = row.value as string;
  });

  const updates: Array<{ key: string; startedKey: string }> = [];
  if (
    map.maintenance_mode === "1" &&
    hasExpired(map.maintenance_started_at, map.maintenance_duration_value, map.maintenance_duration_unit)
  ) {
    updates.push({ key: "maintenance_mode", startedKey: "maintenance_started_at" });
  }
  if (
    map.ticker_temporarily_hidden === "1" &&
    hasExpired(map.ticker_temporarily_hidden_started_at, map.ticker_temporarily_hidden_value, map.ticker_temporarily_hidden_unit)
  ) {
    updates.push({ key: "ticker_temporarily_hidden", startedKey: "ticker_temporarily_hidden_started_at" });
  }

  for (const { key, startedKey } of updates) {
    await db.execute("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [key, "0"]);
    await db.execute("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [startedKey, ""]);
  }
}

export async function ensureSettings(): Promise<void> {
  const db = getDb();
  await db.execute("CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT UNIQUE NOT NULL, value TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL DEFAULT (datetime('now')))");

  const existingResult = await db.execute("SELECT key FROM settings");
  const existing = new Set<string>();
  for (const row of existingResult.rows) {
    existing.add(row.key as string);
  }

  const missing = Object.entries(DEFAULT_SETTINGS).filter(([key]) => !existing.has(key));
  if (missing.length === 0) return;

  await db.batch(
    missing.map(([key, value]) => ({
      sql: "INSERT INTO settings (key, value) VALUES (?, ?)",
      args: [key, value],
    })),
    "write"
  );
}

const HOME_SECTIONS: {
  key: string;
  title_ar: string;
  title_en: string;
  content_ar: string;
  content_en: string;
  sort_order: number;
}[] = [
  {
    key: "home-guide",
    title_ar: "أسعار الذهب في مصر اليوم",
    title_en: "Gold Prices in Egypt Today",
    content_ar:
      "تعرض هذه الصفحة أسعار الذهب المحدثة في السوق المصري، بما في ذلك أسعار الشراء والبيع لأشهر العيارات مثل عيار 21 وعيار 24، إضافة إلى الجنيه الذهب والأونصة والفضة. يمكنك متابعة الأسعار في الجدول والبطاقات أعلاه، أو استعراض تطورها الزمني عبر صفحة الرسوم البيانية.\n\nيتغير سعر الذهب باستمرار لأنه يتأثر بالسعر العالمي للأونصة، وسعر صرف الدولار مقابل الجنيه المصري، وحالة العرض والطلب المحلية. لذلك قد تلاحظ اختلاف الأسعار بين زيارة وأخرى خلال اليوم نفسه.\n\nيتم تحديث الأسعار المعروضة هنا تلقائياً وبشكل دوري من مصدر البيانات الحي الذي يعتمده الموقع، وتُحسب أسعار الجرام بالجنيه المصري وفق معادلة التحويل من السعر العالمي للأونصة.",
    content_en:
      "This page shows updated gold prices in the Egyptian market, including buy and sell prices for the most common karats such as 21K and 24K, in addition to the gold pound, ounce, and silver. You can follow prices in the table and cards above, or explore their history on the charts page.\n\nGold prices change constantly because they are affected by the global ounce price, the USD to EGP exchange rate, and local supply and demand. That is why you may notice price differences between visits on the same day.\n\nThe prices shown here are updated automatically and periodically from the live data source used by this website. Gram prices are calculated in Egyptian pounds by converting from the global ounce price.",
    sort_order: 1,
  },
  {
    key: "home-purity",
    title_ar: "دليل عيارات الذهب",
    title_en: "Gold Karat Guide",
    content_ar:
      "يشير عيار الذهب إلى نسبة الذهب الخالص داخل السبيكة؛ فكلما ارتفع العيار زادت نسبة الذهب الخالص فيه. إليك أشهر العيارات المتداولة في مصر:\n\nعيار 24: الذهب الخالص بنقاء 99.9%، وهو الأعلى قيمة ويُستخدم غالباً في السبائك والادخار والاستثمار.\nعيار 22: نقاء 91.67%، ويظهر في بعض المصاغات الفاخرة والسبائك الإقليمية.\nعيار 21: نقاء 87.5%، وهو العيار الأكثر انتشاراً في السوق المصري للمجوهرات والادخار على حد سواء.\nعيار 18: نقاء 75%، ويُستخدم كثيراً في المجوهرات التي تحتاج صلابة أكبر مثل الخواتم المزينة بالأحجار.",
    content_en:
      "A gold karat indicates the proportion of pure gold in the alloy; the higher the karat, the higher the pure gold content. Here are the most common karats traded in Egypt:\n\n24K: pure gold with 99.9% purity, the highest value, mostly used for bullion, saving, and investment.\n22K: 91.67% purity, found in some luxury jewelry and regional bullion.\n21K: 87.5% purity, the most widespread karat in the Egyptian market for both jewelry and saving.\n18K: 75% purity, commonly used for jewelry that needs more durability, such as stone-set rings.",
    sort_order: 2,
  },
  {
    key: "home-buy-sell",
    title_ar: "ما الفرق بين سعر الشراء وسعر البيع؟",
    title_en: "What is the difference between buy and sell price?",
    content_ar:
      "سعر البيع المعروض هو السعر الذي يشتري به التاجر أو الصائغ الذهب منك عندما تريد بيع جرام ذهب، بينما سعر الشراء هو المرجع الذي يُحتسب عليه الفرق عند المقارنة. بمعنى آخر: عندما تبيع ذهباً تحصل على سعر قريب من سعر البيع المعروض، وعندما تشتري تدفع سعر السوق مضافاً إليه هامش التاجر والمصنعية.\n\nالفرق بين السعرين يُعرف باسم «السبريد»، وهو هامش يغطي تكاليف التاجر ويختلف من محل لآخر ومن عيار لآخر. لهذا السبب يجد المستثمرون أن شراء الذهب ثم بيعه في اللحظة نفسها قد يكون مصحوباً بفقدان بسيط يعادل هذا الفرق.",
    content_en:
      "The displayed sell price is what a trader or goldsmith pays you when you sell a gram of gold, while the buy price is the reference used when comparing. In other words: when you sell gold you receive an amount close to the displayed sell price, and when you buy you pay the market price plus the trader's margin and manufacturing cost.\n\nThe difference between the two prices is known as the \"spread\" — a margin that covers the trader's costs and varies from one shop to another and from one karat to another. This is why investors may incur a small loss equal to this spread if they buy and sell gold at the same moment.",
    sort_order: 3,
  },
  {
    key: "home-calculator",
    title_ar: "كيف يتم حساب قيمة الذهب؟",
    title_en: "How is gold value calculated?",
    content_ar:
      "يعتمد الموقع في تسعير الجرام على السعر العالمي للأونصة (31.1035 جراماً) وسعر الدولار مقابل الجنيه المصري؛ فسعر جرام الذهب الخالص يساوي قيمة الأونصة بالجنيه المصري مقسومة على 31.1035.\n\nأما قيمة أي قطعة فتُحسب بضرب وزنها في نسبة نقاء عيارها في سعر الجرام، وهو المنطق نفسه الذي تعمل به حاسبات الذهب على هذا الموقع. يمكنك استخدام حاسبة الذهب أو حاسبة التصنيع للحصول على نتيجة فورية بأي وزن وعيار.",
    content_en:
      "The site prices the gram based on the global troy ounce price (31.1035 grams) and the USD to EGP exchange rate; the pure gold gram price equals the ounce value in Egyptian pounds divided by 31.1035.\n\nThe value of any piece is calculated by multiplying its weight by its karat purity ratio by the gram price — the same logic used by the calculators on this site. You can use the gold calculator or the manufacturing calculator to get an instant result for any weight and karat.",
    sort_order: 4,
  },
  {
    key: "home-manufacturing",
    title_ar: "المصنعية وتأثيرها على سعر الذهب",
    title_en: "Manufacturing cost and its effect on gold prices",
    content_ar:
      "سعر الجرام المعروض أعلاه يمثل قيمة الذهب نفسه فقط، أما عند شراء قطعة مجوهرات فعلياً فغالباً ما تدفع مبلغاً أعلى يشمل «المصنعية»، وهي تكلفة الشغل والتصنيع التي تختلف من صائغ لآخر وحسب دقة تصميم القطعة.\n\nقد تؤثر عوامل أخرى في المبلغ النهائي مثل ضريبة القيمة المضافة أو هوامش المحل أو عروض الاستبدال. لا يحدد الموقع أي نسبة مصنعية ثابتة؛ لكن يمكنك إدخال تكلفة التصنيع التي يعطك إياها البائع في حاسبة التصنيع لمعرفة السعر النهائي التقريبي.",
    content_en:
      "The gram price shown above represents the value of the gold itself only. When actually buying a piece of jewelry, you often pay a higher amount that includes the \"manufacturing cost\" — the workmanship charge that varies from one goldsmith to another and depends on the intricacy of the design.\n\nOther factors may affect the final amount, such as VAT, shop margins, or exchange offers. The site does not set any fixed manufacturing percentage; but you can enter the manufacturing cost quoted by your seller into the manufacturing calculator to estimate the final price.",
    sort_order: 5,
  },
  {
    key: "home-faq",
    title_ar: "أسئلة شائعة حول الذهب",
    title_en: "Common questions about gold",
    content_ar:
      "س: ما هو عيار 21؟\nج: عيار 21 هو سبيكة تحتوي على 87.5% ذهباً خالصاً، وهو العيار الأكثر تداولاً في الأسواق المصرية للجوهرات والادخار، ويوازن بين قيمة الذهب الخالص وصلابة القطعة.\n\nس: ما الفرق بين عيار 24 و21؟\nج: عيار 24 ذهب خالص بنقاء 99.9% بينما عيار 21 يحتوي على 87.5% ذهباً خالصاً مضافاً إليه معادن أخرى لزيادة الصلابة. لذلك سعر جرام عيار 24 أعلى، ويُفضل عادة للادخار والسبائك بينما يُستخدم عيار 21 للجوهرات اليومية.\n\nس: ما الفرق بين سعر الشراء وسعر البيع؟\nج: سعر البيع هو الذي تحصل عليه عندما تبيع ذهباً، وسعر الشراء هو مرجع السوق عند الاقتناء. الفرق بينهما (السبريد) يمثل هامش التاجر ويختلف من محل لآخر.\n\nس: هل سعر الذهب يتغير خلال اليوم؟\nج: نعم، يتغير سعر الذهب عدة مرات خلال اليوم تبعاً للسعر العالمي للأونصة وسعر صرف الدولار أمام الجنيه. لهذا يتم تحديث أسعار هذا الموقع تلقائياً بشكل دوري طوال اليوم.\n\nس: هل سعر الجرام يشمل المصنعية؟\nج: لا، سعر الجرام المعروض يمثل قيمة الذهب فقط. تُضاف المصنعية عند شراء قطعة مجوهرات محددة وتختلف حسب الصائغ والتصميم، ويمكنك حساب أثرها عبر حاسبة التصنيع على الموقع.\n\nس: ما هو الجنيه الذهب؟\nج: الجنيه الذهب عملة ذهبية متداولة في مصر وزنها 8 جرامات من عيار 21، ويُعتبر وسيلة شائعة للادخار والاستثمار، وسعره يتحرك مع سعر جرام عيار 21 مضروباً في وزنه.",
    content_en:
      "Q: What is 21K gold?\nA: 21K is an alloy containing 87.5% pure gold. It is the most traded karat in Egyptian markets for jewelry and saving, balancing pure gold value with durability.\n\nQ: What is the difference between 24K and 21K?\nA: 24K is pure gold with 99.9% purity, while 21K contains 87.5% pure gold mixed with other metals for extra hardness. That makes 24K grams more expensive, usually preferred for bullion and saving, while 21K is used for everyday jewelry.\n\nQ: What is the difference between buy and sell price?\nA: The sell price is what you receive when selling gold, and the buy price is the market reference when acquiring it. The difference between them (the spread) is the trader's margin and varies from one shop to another.\n\nQ: Does the gold price change during the day?\nA: Yes, gold prices change several times during the day following the global ounce price and the USD/EGP exchange rate. That is why prices on this site are refreshed automatically and periodically throughout the day.\n\nQ: Does the gram price include manufacturing cost?\nA: No, the displayed gram price represents the gold value only. Manufacturing cost is added when buying a specific piece of jewelry and varies by goldsmith and design. You can estimate its effect using the manufacturing calculator on the site.\n\nQ: What is the gold pound?\nA: The gold pound is a gold coin circulating in Egypt weighing 8 grams of 21K gold. It is a popular saving and investment vehicle, and its price moves with the 21K gram price multiplied by its weight.",
    sort_order: 6,
  },
];

export async function ensureSections(): Promise<void> {
  const db = getDb();
  const existing = await db.execute(
    "SELECT COUNT(*) as count FROM sections"
  );
  const count = (existing.rows[0] as AnyRecord | undefined)?.count ?? 0;
  if (Number(count) > 0) return;
  const now = new Date().toISOString();
  for (const s of HOME_SECTIONS) {
    await db.execute(
      "INSERT INTO sections (key, title_ar, title_en, content_ar, content_en, sort_order, is_active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)",
      [s.key, s.title_ar, s.title_en, s.content_ar, s.content_en, s.sort_order, now, now]
    );
  }
}

export async function seedDefaultData(): Promise<void> {
  const db = getDb();

  await ensureSections();
  await ensureSettings();

  const existing = await db.execute(
    "SELECT COUNT(*) as count FROM gold_prices"
  );
  const count = (existing.rows[0] as AnyRecord | undefined)?.count ?? 0;
  if (Number(count) > 0) return;

  const now = new Date().toISOString();
  const prices = [
    { karat: "24K", name_ar: "عيار 24", name_en: "24K Gold", buy: 4500, sell: 4550, sort: 1 },
    { karat: "22K", name_ar: "عيار 22", name_en: "22K Gold", buy: 4125, sell: 4170.83, sort: 2 },
    { karat: "21K", name_ar: "عيار 21", name_en: "21K Gold", buy: 3937.5, sell: 3981.25, sort: 3 },
    { karat: "18K", name_ar: "عيار 18", name_en: "18K Gold", buy: 3375, sell: 3412.5, sort: 4 },
    { karat: "14K", name_ar: "عيار 14", name_en: "14K Gold", buy: 2625, sell: 2654.17, sort: 5 },
    { karat: "12K", name_ar: "عيار 12", name_en: "12K Gold", buy: 2250, sell: 2275, sort: 6 },
    { karat: "10K", name_ar: "عيار 10", name_en: "10K Gold", buy: 1875, sell: 1895.83, sort: 7 },
    { karat: "9K", name_ar: "عيار 9", name_en: "9K Gold", buy: 1687.5, sell: 1706.25, sort: 8 },
    { karat: "8K", name_ar: "عيار 8", name_en: "8K Gold", buy: 1500, sell: 1516.67, sort: 9 },
    { karat: "pound", name_ar: "جنيه ذهب", name_en: "Gold Coin", buy: 36000, sell: 36400, sort: 10 },
    { karat: "half_pound", name_ar: "نصف جنيه", name_en: "Half Coin", buy: 18000, sell: 18200, sort: 11 },
    { karat: "quarter_pound", name_ar: "ربع جنيه", name_en: "Quarter Coin", buy: 9000, sell: 9100, sort: 12 },
    { karat: "ounce", name_ar: "أونصة ذهب", name_en: "Gold Ounce", buy: 140000, sell: 141500, sort: 13 },
    { karat: "silver", name_ar: "فضة", name_en: "Silver", buy: 80, sell: 82, sort: 14 },
  ];

  for (const p of prices) {
    await db.execute(
      "INSERT INTO gold_prices (karat, name_ar, name_en, buy_price, sell_price, is_active, sort_order, unit, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 1, ?, 'gram', ?, ?)",
      [p.karat, p.name_ar, p.name_en, p.buy, p.sell, p.sort, now, now]
    );
  }
}

const TROY_OZ_GRAMS = 31.1035;

const KARAT_PURITY: Record<string, number> = {
  "24K": 1,
  "22K": 0.9167,
  "21K": 0.875,
  "18K": 0.75,
  "14K": 0.5833,
  "12K": 0.5,
  "10K": 0.4167,
  "9K": 0.375,
  "8K": 0.3333,
};

const COIN_WEIGHTS_GRAMS: Record<string, number> = {
  pound: 8,
  half_pound: 4,
  quarter_pound: 2,
  ounce: 31.1035,
};

async function fetchWithRetry(
  url: string,
  options: RequestInit = {},
  retries = 2,
  backoffMs = 1000,
  timeoutMs = 8000
): Promise<Response> {
  let lastError: Error | null = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), timeoutMs);
      const res = await fetch(url, { ...options, signal: controller.signal });
      clearTimeout(timeout);

      console.log(`[fetchWithRetry] ${url} -> ${res.status} (attempt ${attempt + 1})`);

      if (res.ok) return res;

      const body = await res.text().catch(() => "<unreadable>");
      console.error(`[fetchWithRetry] ${url} returned ${res.status} (attempt ${attempt + 1}). Body: ${body.substring(0, 500)}`);
      lastError = new Error(`HTTP ${res.status} ${res.statusText}`);
    } catch (e) {
      lastError = e as Error;
      console.error(`[fetchWithRetry] ${url} failed (attempt ${attempt + 1}):`, (e as Error).message);
    }
    if (attempt < retries) {
      await new Promise((r) => setTimeout(r, backoffMs * Math.pow(2, attempt)));
    }
  }
  throw lastError ?? new Error(`Failed to fetch ${url}`);
}

interface DaleelakDirection {
  best?: { value?: unknown };
}

interface DaleelakAsset {
  id?: string;
  directions?: {
    buy?: DaleelakDirection;
    sell?: DaleelakDirection;
  };
}

interface DaleelakFeed {
  schemaVersion?: unknown;
  generatedAt?: string;
  assets?: DaleelakAsset[];
}

interface EgyptGoldPrices {
  gold24Buy: number;
  gold24Sell: number;
  gold21Buy: number;
  gold21Sell: number;
  gold22Buy: number;
  gold22Sell: number;
  goldPoundBuy: number;
  goldPoundSell: number;
  goldOunceBuy: number;
  goldOunceSell: number;
  silverPerGramEgp: number;
  karatPrices: Record<string, { buy: number; sell: number }>;
}

const DALEELAK_FEED_URL = "https://getdaleelak.com/api/v1/feed.json";

function directionValue(asset: DaleelakAsset | undefined, side: "buy" | "sell"): number | null {
  const value = asset?.directions?.[side]?.best?.value;
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  return value;
}

// Maps one Daleelak asset to the app's buy/sell pair. The best per-direction
// quotes can be lower or higher on either side depending on the asset, so the
// higher quote is kept as the app's sell price and the lower as the app's buy
// price (the app always presents sell price above buy price).
function daleelakQuote(asset: DaleelakAsset | undefined): { buy: number; sell: number } | null {
  const buy = directionValue(asset, "buy");
  const sell = directionValue(asset, "sell");
  if (buy === null || sell === null) return null;
  return { buy: Math.min(buy, sell), sell: Math.max(buy, sell) };
}

async function fetchEgyptGoldPrices(): Promise<EgyptGoldPrices | null> {
  try {
    const res = await fetchWithRetry(DALEELAK_FEED_URL);

    const json = (await res.json().catch(() => null)) as DaleelakFeed | null;

    if (json?.schemaVersion === undefined || !Array.isArray(json.assets)) {
      console.error("[fetchEgyptGoldPrices] Invalid Daleelak feed response");
      return null;
    }

    const assets = new Map<string, DaleelakAsset>();
    for (const asset of json.assets) {
      if (asset?.id) assets.set(asset.id, asset);
    }

    const q24 = daleelakQuote(assets.get("GOLD24K-EGP"));
    if (!q24) {
      console.error("[fetchEgyptGoldPrices] Required asset GOLD24K-EGP is missing or invalid");
      return null;
    }

    const gold24Buy = q24.buy;
    const gold24Sell = q24.sell;

    const q21 = daleelakQuote(assets.get("GOLD21K-EGP"));
    const gold21Buy = q21 ? q21.buy : Math.round(gold24Buy * KARAT_PURITY["21K"] * 100) / 100;
    const gold21Sell = q21 ? q21.sell : Math.round(gold24Sell * KARAT_PURITY["21K"] * 100) / 100;

    const q18 = daleelakQuote(assets.get("GOLD18K-EGP"));
    const gold18Buy = q18 ? q18.buy : Math.round(gold24Buy * KARAT_PURITY["18K"] * 100) / 100;
    const gold18Sell = q18 ? q18.sell : Math.round(gold24Sell * KARAT_PURITY["18K"] * 100) / 100;

    const gold22Buy = gold24Buy * (KARAT_PURITY["22K"] / KARAT_PURITY["24K"]);
    const gold22Sell = gold24Sell * (KARAT_PURITY["22K"] / KARAT_PURITY["24K"]);

    console.log(
      "[fetchEgyptGoldPrices] Daleelak 24K sell:", gold24Sell,
      "21K sell:", gold21Sell,
      "18K sell:", gold18Sell
    );

    const karatPrices: Record<string, { buy: number; sell: number }> = {};

    for (const [karat, purity] of Object.entries(KARAT_PURITY)) {
      if (karat === "24K") {
        karatPrices[karat] = { buy: gold24Buy, sell: gold24Sell };
      } else if (karat === "21K") {
        karatPrices[karat] = { buy: gold21Buy, sell: gold21Sell };
      } else if (karat === "18K") {
        karatPrices[karat] = { buy: gold18Buy, sell: gold18Sell };
      } else if (karat === "22K") {
        karatPrices[karat] = { buy: gold22Buy, sell: gold22Sell };
      } else {
        karatPrices[karat] = {
          buy: Math.round(gold24Buy * purity * 100) / 100,
          sell: Math.round(gold24Sell * purity * 100) / 100,
        };
      }
    }

    const qPound = daleelakQuote(assets.get("GOLDPOUND-EGP"));
    const poundSell = qPound ? qPound.sell : Math.round(gold21Sell * COIN_WEIGHTS_GRAMS.pound * 100) / 100;
    const poundBuy = qPound ? qPound.buy : Math.round(gold21Buy * COIN_WEIGHTS_GRAMS.pound * 100) / 100;

    const ounceSell = gold24Sell * TROY_OZ_GRAMS;
    const ounceBuy = gold24Buy * TROY_OZ_GRAMS;

    const qSilver = daleelakQuote(assets.get("SILVER999-EGP"));
    const silverPerGramEgp = qSilver ? qSilver.buy : Math.round(gold24Sell * 0.01 * 100) / 100;

    console.log(
      "[fetchEgyptGoldPrices] Daleelak pound sell:", poundSell,
      "ounce sell:", ounceSell.toFixed(2),
      "silver/gram buy:", silverPerGramEgp
    );

    return {
      gold24Buy,
      gold24Sell,
      gold21Buy,
      gold21Sell,
      gold22Buy,
      gold22Sell,
      goldPoundBuy: poundBuy,
      goldPoundSell: poundSell,
      goldOunceBuy: ounceBuy,
      goldOunceSell: ounceSell,
      silverPerGramEgp,
      karatPrices,
    };
  } catch (e) {
    console.error("[fetchEgyptGoldPrices] Daleelak API failed:", {
      url: DALEELAK_FEED_URL,
      message: (e as Error).message,
      timestamp: new Date().toISOString(),
    });
  }

  return null;
}

interface MetalPrices {
  goldPerOzUsd: number;
  silverPerOzUsd: number;
  usdEgp: number;
}

async function fetchMetalPrices(): Promise<MetalPrices | null> {
  const url = "https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json";

  try {
    const res = await fetchWithRetry(url);
    const data = (await res.json()) as Record<string, Record<string, number>>;

    const xau = data?.usd?.xau;
    const xag = data?.usd?.xag;
    const egp = data?.usd?.egp;

    console.log("[fetchMetalPrices] Raw response:", JSON.stringify({ xau, xag, egp }));

    if (typeof xau !== "number" || xau <= 0) {
      console.error("[fetchMetalPrices] Invalid XAU rate:", xau);
      return null;
    }
    if (typeof egp !== "number" || egp <= 0) {
      console.error("[fetchMetalPrices] Invalid EGP rate:", egp);
      return null;
    }

    const goldPerOzUsd = 1 / xau;
    const silverPerOzUsd = (typeof xag === "number" && xag > 0) ? 1 / xag : goldPerOzUsd * 0.01;

    console.log("[fetchMetalPrices] Gold/oz USD:", goldPerOzUsd.toFixed(2), "Silver/oz USD:", silverPerOzUsd.toFixed(2), "USD/EGP:", egp.toFixed(2));

    return { goldPerOzUsd, silverPerOzUsd, usdEgp: egp };
  } catch (e) {
    console.error("[fetchMetalPrices] Primary API failed:", {
      url,
      message: (e as Error).message,
      timestamp: new Date().toISOString(),
    });
  }

  const fallbackUrl = "https://open.er-api.com/v6/latest/USD";
  try {
    const res = await fetchWithRetry(fallbackUrl);
    const data = (await res.json()) as { rates?: { EGP?: number } };
    const egp = data?.rates?.EGP;

    if (typeof egp !== "number" || egp <= 0) {
      console.error("[fetchMetalPrices] Fallback EGP rate invalid:", egp);
      return null;
    }

    console.log("[fetchMetalPrices] Using fallback for USD/EGP only:", egp.toFixed(2));
    return { goldPerOzUsd: 0, silverPerOzUsd: 0, usdEgp: egp };
  } catch (e) {
    console.error("[fetchMetalPrices] Fallback API also failed:", {
      url: fallbackUrl,
      message: (e as Error).message,
      timestamp: new Date().toISOString(),
    });
  }

  return null;
}

export async function fetchHistoricalChartData(): Promise<boolean> {
  return true;
}

export async function shouldFetchLivePrices(): Promise<boolean> {
  const db = getDb();
  try {
    const result = await db.execute(
      "SELECT MAX(updated_at) as last_update FROM gold_prices"
    );
    const lastUpdate = (result.rows[0] as AnyRecord | undefined)?.last_update as string | null;
    if (!lastUpdate) return true;
    const elapsed = Date.now() - new Date(lastUpdate).getTime();
    return elapsed > 0;
  } catch {
    return true;
  }
}

let liveFetchInFlight: Promise<boolean> | null = null;

export function fetchLivePrices(): Promise<boolean> {
  if (liveFetchInFlight) return liveFetchInFlight;
  liveFetchInFlight = doFetchLivePrices().finally(() => {
    liveFetchInFlight = null;
  });
  return liveFetchInFlight;
}

async function doFetchLivePrices(): Promise<boolean> {
  const db = getDb();

  try {
    if (!(await shouldFetchLivePrices())) {
      console.log("[fetchLivePrices] Skipping - prices updated less than 10s ago");
      return true;
    }

    const egyptPrices = await fetchEgyptGoldPrices();

    let karatPrices: Record<string, { buy: number; sell: number }>;
    let poundBuy: number;
    let poundSell: number;
    let halfPoundBuy: number;
    let halfPoundSell: number;
    let quarterPoundBuy: number;
    let quarterPoundSell: number;
    let ounceBuy: number;
    let ounceSell: number;
    let silverPerGramEgp: number;

    if (egyptPrices) {
      console.log("[fetchLivePrices] Using Egyptian market prices from Daleelak (live feed)");
      karatPrices = egyptPrices.karatPrices;
      poundBuy = egyptPrices.goldPoundBuy;
      poundSell = egyptPrices.goldPoundSell;
      halfPoundBuy = Math.round(poundBuy * (COIN_WEIGHTS_GRAMS.half_pound / COIN_WEIGHTS_GRAMS.pound) * 100) / 100;
      halfPoundSell = Math.round(poundSell * (COIN_WEIGHTS_GRAMS.half_pound / COIN_WEIGHTS_GRAMS.pound) * 100) / 100;
      quarterPoundBuy = Math.round(poundBuy * (COIN_WEIGHTS_GRAMS.quarter_pound / COIN_WEIGHTS_GRAMS.pound) * 100) / 100;
      quarterPoundSell = Math.round(poundSell * (COIN_WEIGHTS_GRAMS.quarter_pound / COIN_WEIGHTS_GRAMS.pound) * 100) / 100;
      ounceBuy = egyptPrices.goldOunceBuy;
      ounceSell = egyptPrices.goldOunceSell;
      silverPerGramEgp = egyptPrices.silverPerGramEgp;
    } else {
      console.log("[fetchLivePrices] Daleelak unavailable, falling back to CDN API calculation");
      const metals = await fetchMetalPrices();
      if (!metals || metals.goldPerOzUsd <= 0) {
        console.error("[fetchLivePrices] All price sources failed, aborting update");
        return false;
      }

      const goldPerGramEgp = (metals.goldPerOzUsd * metals.usdEgp) / TROY_OZ_GRAMS;
      silverPerGramEgp = metals.silverPerOzUsd > 0
        ? (metals.silverPerOzUsd * metals.usdEgp) / TROY_OZ_GRAMS
        : goldPerGramEgp * 0.01;

      console.log("[fetchLivePrices] XAU/USD:", metals.goldPerOzUsd.toFixed(2), "USD/EGP:", metals.usdEgp.toFixed(2), "Gold/gram EGP:", goldPerGramEgp.toFixed(2));

      karatPrices = {};
      for (const [karat, purity] of Object.entries(KARAT_PURITY)) {
        const buy = Math.round(goldPerGramEgp * purity * 100) / 100;
        karatPrices[karat] = { buy, sell: Math.round(buy * 1.01 * 100) / 100 };
      }

      poundBuy = Math.round(goldPerGramEgp * COIN_WEIGHTS_GRAMS.pound * 100) / 100;
      poundSell = Math.round(poundBuy * 1.01 * 100) / 100;
      halfPoundBuy = Math.round(goldPerGramEgp * COIN_WEIGHTS_GRAMS.half_pound * 100) / 100;
      halfPoundSell = Math.round(halfPoundBuy * 1.01 * 100) / 100;
      quarterPoundBuy = Math.round(goldPerGramEgp * COIN_WEIGHTS_GRAMS.quarter_pound * 100) / 100;
      quarterPoundSell = Math.round(quarterPoundBuy * 1.01 * 100) / 100;
      ounceBuy = Math.round(goldPerGramEgp * TROY_OZ_GRAMS * 100) / 100;
      ounceSell = Math.round(ounceBuy * 1.01 * 100) / 100;
    }

    const now = new Date().toISOString();

    const currentPricesResult = await db.execute("SELECT karat, sell_price FROM gold_prices");
    const currentPrices = new Map<string, number>();
    for (const row of currentPricesResult.rows) {
      currentPrices.set(row.karat as string, Number(row.sell_price));
    }

    const updateStmts: { sql: string; args: (string | number)[] }[] = [];
    const historyStmts: { sql: string; args: (string | number)[] }[] = [];

    const lastHistoryResult = await db.execute(
      "SELECT karat, sell_price, recorded_at FROM price_history WHERE id IN (SELECT MAX(id) FROM price_history GROUP BY karat)"
    );
    const lastHistory = new Map<string, { sell: number; at: number }>();
    for (const row of lastHistoryResult.rows) {
      lastHistory.set(row.karat as string, {
        sell: Number(row.sell_price),
        at: new Date(row.recorded_at as string).getTime(),
      });
    }

    const nowMs = Date.now();

    function upsertPrice(karat: string, buy: number, sell: number, unit: string) {
      updateStmts.push({
        sql: "UPDATE gold_prices SET buy_price = ?, sell_price = ?, updated_at = ? WHERE karat = ?",
        args: [buy, sell, now, karat],
      });

      const prev = lastHistory.get(karat);
      const priceChanged = !prev || Math.abs(prev.sell - sell) > 0.01;
      const tooMuchTimePassed = !prev || (nowMs - prev.at) >= 60_000;

      if (priceChanged || tooMuchTimePassed) {
        historyStmts.push({
          sql: "INSERT INTO price_history (karat, buy_price, sell_price, unit, recorded_at) VALUES (?, ?, ?, ?, ?)",
          args: [karat, buy, sell, unit, now],
        });
      }
    }

    for (const [karat, prices] of Object.entries(karatPrices)) {
      upsertPrice(karat, prices.buy, prices.sell, "gram");
    }

    upsertPrice("pound", poundBuy, poundSell, "coin");
    upsertPrice("half_pound", halfPoundBuy, halfPoundSell, "coin");
    upsertPrice("quarter_pound", quarterPoundBuy, quarterPoundSell, "coin");
    upsertPrice("ounce", ounceBuy, ounceSell, "coin");

    const silverBuy = Math.round(silverPerGramEgp * 100) / 100;
    const silverSell = Math.round(silverBuy * 1.05 * 100) / 100;
    upsertPrice("silver", silverBuy, silverSell, "gram");

    if (updateStmts.length > 0) {
      await db.batch(updateStmts, "write");
    }

    if (historyStmts.length > 0) {
      await db.batch(historyStmts, "write");
      console.log("[fetchLivePrices] Inserted", historyStmts.length, "new price_history records (price changed)");
    } else {
      console.log("[fetchLivePrices] No price changes detected, skipping history insert");
    }

    console.log("[fetchLivePrices] Prices updated successfully at", now);
    return true;
  } catch (error) {
    console.error("[fetchLivePrices] Unexpected error:", (error as Error).message);
    return false;
  }
}
