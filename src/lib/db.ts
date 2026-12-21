import { randomBytes } from "node:crypto";
import { createClient, type Client as LibsqlClient, type InArgs, type InStatement } from "@libsql/client";
import { hasExpired } from "./settings-utils";
import {
  DEFAULT_FOOTER_LINKS,
  FOOTER_SECTION_META,
  normalizeFooterIcon,
  normalizeFooterSectionKey,
  type FooterLink,
  type FooterLinkInput,
  type FooterSection,
  type FooterSectionInput,
  type FooterSectionKey,
} from "./footer";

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

/** Adds a missing column to an existing SQLite table. Safe to re-run. */
async function ensureColumn(
  db: LibsqlClient,
  table: string,
  column: string,
  ddl: string
): Promise<void> {
  const info = await db.execute(`PRAGMA table_info(${table})`);
  const exists = info.rows.some((row: AnyRecord) => row.name === column);
  if (!exists) {
    await db.execute(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
  }
}

export async function initDb(): Promise<void> {
  const db = getDb();

  await db.execute(`CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    key TEXT UNIQUE NOT NULL,
    value TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  // Dynamic footer. The three sections are fixed, but their titles, visibility,
  // links, labels, icons and ordering are all owner-managed at runtime.
  await db.execute(`CREATE TABLE IF NOT EXISTS footer_sections (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    key TEXT UNIQUE NOT NULL,
    title_ar TEXT NOT NULL DEFAULT '',
    title_en TEXT NOT NULL DEFAULT '',
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS footer_links (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    section_key TEXT NOT NULL,
    label_ar TEXT NOT NULL DEFAULT '',
    label_en TEXT NOT NULL DEFAULT '',
    url TEXT NOT NULL DEFAULT '',
    icon TEXT NOT NULL DEFAULT 'link',
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  await db.execute(
    `CREATE INDEX IF NOT EXISTS idx_footer_links_section_order ON footer_links (section_key, is_active, sort_order)`
  );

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

  // -------------------------------------------------------------------------
  // First-party pricing engine (additive).
  //
  // These tables never replace `gold_prices`/`price_history`. They add an
  // auditable observation layer, a current verified snapshot per asset, and
  // provider/collection health. Migrations only create or add; no existing row
  // is deleted, reset or rewritten by this block.
  // -------------------------------------------------------------------------
  await db.execute(`CREATE TABLE IF NOT EXISTS price_providers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    homepage TEXT NOT NULL DEFAULT '',
    license TEXT NOT NULL DEFAULT '',
    enabled INTEGER NOT NULL DEFAULT 1,
    refresh_interval_seconds INTEGER NOT NULL DEFAULT 300,
    daily_limit INTEGER,
    per_minute_limit INTEGER,
    max_quote_age_seconds INTEGER NOT NULL DEFAULT 129600,
    max_collection_age_seconds INTEGER NOT NULL DEFAULT 21600,
    last_attempt_at TEXT,
    last_success_at TEXT,
    last_error TEXT,
    consecutive_failures INTEGER NOT NULL DEFAULT 0,
    etag TEXT,
    last_modified TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS price_observations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    provider_id TEXT NOT NULL,
    asset_key TEXT NOT NULL,
    source_asset_id TEXT NOT NULL,
    seller_id TEXT NOT NULL DEFAULT '',
    seller_name TEXT NOT NULL DEFAULT '',
    direction TEXT NOT NULL CHECK (direction IN ('dealer_buy', 'dealer_sell')),
    price REAL NOT NULL,
    currency TEXT NOT NULL DEFAULT 'EGP',
    unit TEXT NOT NULL DEFAULT 'gram',
    price_per_gram_egp REAL NOT NULL,
    observed_at TEXT,
    received_at TEXT NOT NULL,
    source_url TEXT NOT NULL DEFAULT '',
    provider_freshness TEXT,
    provider_confidence TEXT,
    metadata_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  await db.execute(
    `CREATE INDEX IF NOT EXISTS idx_price_observations_asset_received
       ON price_observations (asset_key, direction, received_at DESC)`
  );
  await db.execute(
    `CREATE INDEX IF NOT EXISTS idx_price_observations_latest
       ON price_observations (provider_id, asset_key, seller_id, direction, id DESC)`
  );

  await db.execute(`CREATE TABLE IF NOT EXISTS price_snapshots (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    asset_key TEXT NOT NULL UNIQUE,
    kind TEXT NOT NULL DEFAULT 'gold',
    status TEXT NOT NULL DEFAULT 'unavailable',
    methodology TEXT NOT NULL DEFAULT '',
    buy_price REAL,
    sell_price REAL,
    currency TEXT NOT NULL DEFAULT 'EGP',
    unit TEXT NOT NULL DEFAULT 'gram',
    observed_at TEXT,
    last_success_at TEXT,
    freshness_state TEXT NOT NULL DEFAULT 'unavailable',
    confidence_level TEXT NOT NULL DEFAULT 'none',
    confidence_score INTEGER NOT NULL DEFAULT 0,
    provider_count INTEGER NOT NULL DEFAULT 0,
    seller_count INTEGER NOT NULL DEFAULT 0,
    observation_count INTEGER NOT NULL DEFAULT 0,
    payload_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  await db.execute(
    `CREATE INDEX IF NOT EXISTS idx_price_snapshots_freshness
       ON price_snapshots (freshness_state, updated_at DESC)`
  );

  await db.execute(`CREATE TABLE IF NOT EXISTS price_collection_state (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    lease_owner TEXT,
    lease_expires_at TEXT,
    last_run_id TEXT,
    last_attempt_at TEXT,
    last_success_at TEXT,
    last_error TEXT,
    consecutive_failures INTEGER NOT NULL DEFAULT 0,
    next_allowed_at TEXT,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS price_collection_runs (
    id TEXT PRIMARY KEY,
    provider_id TEXT NOT NULL DEFAULT '',
    started_at TEXT NOT NULL,
    finished_at TEXT,
    status TEXT NOT NULL DEFAULT 'running',
    http_status INTEGER,
    not_modified INTEGER NOT NULL DEFAULT 0,
    observations_accepted INTEGER NOT NULL DEFAULT 0,
    observations_rejected INTEGER NOT NULL DEFAULT 0,
    error TEXT,
    triggered_by TEXT NOT NULL DEFAULT '',
    duration_ms INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  await db.execute(
    `CREATE INDEX IF NOT EXISTS idx_price_collection_runs_provider_started
       ON price_collection_runs (provider_id, started_at DESC)`
  );

  // Additive audit metadata on the legacy history table. Existing inserts omit
  // these columns and keep their previous behaviour.
  await ensureColumn(db, "price_history", "source_provider", "source_provider TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "price_history", "methodology", "methodology TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "price_history", "quote_status", "quote_status TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "price_history", "freshness_state", "freshness_state TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "price_history", "confidence_level", "confidence_level TEXT NOT NULL DEFAULT ''");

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

  // FAQ entries the owner can manage from Admin -> FAQ. The public page used to
  // render ten hardcoded strings with no way to add, edit, reorder or disable
  // them; this table is the storage for the real management system.
  await db.execute(`CREATE TABLE IF NOT EXISTS faq_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    question_ar TEXT NOT NULL DEFAULT '',
    question_en TEXT NOT NULL DEFAULT '',
    answer_ar TEXT NOT NULL DEFAULT '',
    answer_en TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT 'gold_prices',
    sort_order INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    audience TEXT NOT NULL DEFAULT 'public',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  // Additive migration for databases created before the audience distinction.
  // Existing rows default to 'public', so nothing that was already visible to
  // visitors disappears; the owner can then mark internal entries as internal.
  await ensureColumn(db, "faq_items", "audience", "audience TEXT NOT NULL DEFAULT 'public'");
  await db.execute(
    `CREATE INDEX IF NOT EXISTS idx_faq_items_active_order ON faq_items (is_active, category, sort_order)`
  );

  await db.execute(`CREATE TABLE IF NOT EXISTS analytics_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    anon_id TEXT NOT NULL,
    session_key TEXT NOT NULL UNIQUE,
    started_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
    ended_at TEXT,
    page_views INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS analytics_events (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    session_key TEXT NOT NULL,
    anon_id TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL,
    path TEXT NOT NULL DEFAULT '',
    meta_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  await db.execute(`CREATE INDEX IF NOT EXISTS idx_analytics_events_name_created ON analytics_events (name, created_at)`);
  await db.execute(`CREATE INDEX IF NOT EXISTS idx_analytics_events_path_created ON analytics_events (path, created_at)`);
  await db.execute(`CREATE INDEX IF NOT EXISTS idx_analytics_sessions_last_seen ON analytics_sessions (last_seen_at)`);

  // Range scans for the admin analytics overview: every figure is filtered by
  // `created_at`, sessions are bucketed by `started_at`, and unique visitors
  // group on `anon_id` / `session_key`. Without these the overview runs full
  // table scans on every refresh.
  await db.execute(`CREATE INDEX IF NOT EXISTS idx_analytics_events_created ON analytics_events (created_at)`);
  await db.execute(`CREATE INDEX IF NOT EXISTS idx_analytics_events_session ON analytics_events (session_key, created_at)`);
  await db.execute(`CREATE INDEX IF NOT EXISTS idx_analytics_events_anon ON analytics_events (anon_id)`);
  await db.execute(`CREATE INDEX IF NOT EXISTS idx_analytics_sessions_started ON analytics_sessions (started_at)`);
  await db.execute(`CREATE INDEX IF NOT EXISTS idx_analytics_sessions_anon ON analytics_sessions (anon_id)`);

  await db.execute(`CREATE TABLE IF NOT EXISTS admin_password_requests (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    admin_email TEXT NOT NULL,
    new_password_hash TEXT NOT NULL,
    target_type TEXT NOT NULL DEFAULT 'legacy_admin',
    status TEXT NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING', 'APPROVED', 'REJECTED')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at TEXT NOT NULL DEFAULT (datetime('now', '+1 day')),
    reviewed_at TEXT,
    reviewed_by TEXT,
    UNIQUE(id)
  )`);
  // Additive migration for databases created before delegated (moderator)
  // password requests. Existing rows default to 'legacy_admin' so the original
  // second-admin approval behaviour is preserved.
  await ensureColumn(
    db,
    "admin_password_requests",
    "target_type",
    "target_type TEXT NOT NULL DEFAULT 'legacy_admin'"
  );
  await db.execute(`CREATE INDEX IF NOT EXISTS idx_admin_password_requests_status ON admin_password_requests (status, created_at)`);

  await db.execute(`CREATE TABLE IF NOT EXISTS security_audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    event_type TEXT NOT NULL,
    actor TEXT NOT NULL DEFAULT '',
    target TEXT NOT NULL DEFAULT '',
    request_id INTEGER,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  await db.execute(`CREATE INDEX IF NOT EXISTS idx_security_audit_created ON security_audit_log (created_at)`);

  // Additive, non-destructive migrations for the admin access log. The columns
  // are nullable/defaulted so existing rows are preserved untouched.
  const auditColumns: Record<string, string> = {
    role: "TEXT NOT NULL DEFAULT ''",
    ip_address: "TEXT NOT NULL DEFAULT ''",
    user_agent: "TEXT NOT NULL DEFAULT ''",
    device: "TEXT NOT NULL DEFAULT ''",
    browser: "TEXT NOT NULL DEFAULT ''",
    os: "TEXT NOT NULL DEFAULT ''",
    success: "INTEGER NOT NULL DEFAULT 0",
    reason: "TEXT NOT NULL DEFAULT ''",
    metadata_json: "TEXT NOT NULL DEFAULT '{}'",
  };
  for (const [column, definition] of Object.entries(auditColumns)) {
    try {
      await db.execute(
        `ALTER TABLE security_audit_log ADD COLUMN ${column} ${definition}`
      );
    } catch {
      // Column already exists on this database.
    }
  }
  await db.execute(
    `CREATE INDEX IF NOT EXISTS idx_security_audit_event ON security_audit_log (event_type, created_at)`
  );

  // ---------------------------------------------------------------------
  // Revocable admin sessions.
  //
  // Every newly issued admin token carries a random session id. Logout can
  // revoke exactly that session, while password changes rotate the account
  // nonce and revoke every session at once. Tokens issued before this table
  // existed have no sid and keep working through the legacy nonce check until
  // they expire, so no existing session is invalidated by the upgrade.
  // ---------------------------------------------------------------------
  await db.execute(`CREATE TABLE IF NOT EXISTS admin_sessions (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT '',
    nonce TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at INTEGER NOT NULL,
    revoked_at TEXT,
    revoked_reason TEXT NOT NULL DEFAULT '',
    ip_address TEXT NOT NULL DEFAULT '',
    user_agent TEXT NOT NULL DEFAULT ''
  )`);
  await db.execute(
    "CREATE INDEX IF NOT EXISTS idx_admin_sessions_email ON admin_sessions(email, expires_at)"
  );
  await db.execute(
    "CREATE INDEX IF NOT EXISTS idx_admin_sessions_expiry ON admin_sessions(expires_at)"
  );

  // ---------------------------------------------------------------------
  // Known admin sign-in devices (first-party, random id from a cookie).
  //
  // A row is inserted only when a sign-in *succeeds*, so a failed attempt
  // can never pre-burn the "new device" signal of a later real sign-in.
  // Rows are never deleted: first_seen_at / last_seen_at are the audit trail.
  // ---------------------------------------------------------------------
  await db.execute(`CREATE TABLE IF NOT EXISTS admin_login_devices (
    device_id TEXT NOT NULL,
    email TEXT NOT NULL,
    first_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_seen_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (device_id, email)
  )`);

  // ---------------------------------------------------------------------
  // Per-admin "reviewed up to here" cursors for the sidebar badges.
  //
  // One row per admin per scope. The cursor only ever moves through an
  // explicit POST to /api/admin/badges — reading a badge never marks it
  // reviewed. Rows are never deleted (reviewed_at is the audit trail).
  // ---------------------------------------------------------------------
  await db.execute(`CREATE TABLE IF NOT EXISTS admin_review_state (
    admin_email TEXT NOT NULL,
    scope TEXT NOT NULL,
    last_seen_id INTEGER NOT NULL DEFAULT 0,
    reviewed_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (admin_email, scope)
  )`);

  // ---------------------------------------------------------------------
  // One-time protected links / tokens.
  //
  // Only a SHA-256 hash of the secret is stored, never the token itself. Rows
  // are single-use, expire, and can be revoked. The public id is included in
  // the token so validation is a primary-key lookup instead of a table scan.
  // ---------------------------------------------------------------------
  await db.execute(`CREATE TABLE IF NOT EXISTS protected_tokens (
    id TEXT PRIMARY KEY,
    purpose TEXT NOT NULL,
    subject TEXT NOT NULL DEFAULT '',
    secret_hash TEXT NOT NULL,
    created_by TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at INTEGER NOT NULL,
    used_at TEXT,
    revoked_at TEXT,
    metadata_json TEXT NOT NULL DEFAULT '{}'
  )`);
  await db.execute(
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_protected_tokens_hash ON protected_tokens(secret_hash)"
  );
  await db.execute(
    "CREATE INDEX IF NOT EXISTS idx_protected_tokens_purpose ON protected_tokens(purpose, subject, expires_at)"
  );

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

  // Contact Us inbox. `user_id` is set only from the trusted server-side member
  // session; guests provide their own name/email. `is_read` is a shared inbox
  // flag: marking a message read is a team action, not a per-admin one.
  await db.execute(`CREATE TABLE IF NOT EXISTS contact_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    name TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '',
    subject TEXT NOT NULL DEFAULT '',
    message TEXT NOT NULL DEFAULT '',
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  await db.execute("CREATE INDEX IF NOT EXISTS idx_contact_messages_read ON contact_messages(is_read, created_at)");

  // Site-wide notifications for members and visitors. Content is stored in
  // both Arabic and English so each visitor sees it in their site language.
  await db.execute(`CREATE TABLE IF NOT EXISTS notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title_ar TEXT NOT NULL DEFAULT '',
    title_en TEXT NOT NULL DEFAULT '',
    body_ar TEXT NOT NULL DEFAULT '',
    body_en TEXT NOT NULL DEFAULT '',
    type TEXT NOT NULL DEFAULT 'general' CHECK (type IN ('new','update','warning','general')),
    is_published INTEGER NOT NULL DEFAULT 0,
    published_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  await db.execute("CREATE INDEX IF NOT EXISTS idx_notifications_published ON notifications(is_published, published_at)");

  // Read receipts keyed by a stable reader identifier (member id or anonymous
  // visitor id) so the unread count and "mark as read" behaviour stay correct
  // across devices and for guests.
  await db.execute(`CREATE TABLE IF NOT EXISTS user_notification_reads (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    reader_key TEXT NOT NULL,
    notification_id INTEGER NOT NULL,
    read_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(reader_key, notification_id)
  )`);
  await db.execute("CREATE INDEX IF NOT EXISTS idx_user_notification_reads_key ON user_notification_reads(reader_key)");

  // Per-user in-app notifications (for authenticated members)
  await db.execute(`CREATE TABLE IF NOT EXISTS user_notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    type TEXT NOT NULL DEFAULT 'info',
    title_ar TEXT NOT NULL DEFAULT '',
    title_en TEXT NOT NULL DEFAULT '',
    body_ar TEXT NOT NULL DEFAULT '',
    body_en TEXT NOT NULL DEFAULT '',
    url TEXT NOT NULL DEFAULT '/',
    lang TEXT NOT NULL DEFAULT 'ar',
    read_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    event_key TEXT UNIQUE
  )`);
  await db.execute("CREATE INDEX IF NOT EXISTS idx_user_notifications_user ON user_notifications(user_id, created_at)");
  await db.execute("CREATE INDEX IF NOT EXISTS idx_user_notifications_unread ON user_notifications(user_id, read_at)");

  // Web Push subscriptions per user/device
  await db.execute(`CREATE TABLE IF NOT EXISTS push_subscriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    endpoint TEXT NOT NULL UNIQUE,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    user_agent TEXT DEFAULT '',
    device_name TEXT DEFAULT '',
    enabled INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_sent_at TEXT,
    last_error_at TEXT
  )`);
  await db.execute("CREATE INDEX IF NOT EXISTS idx_push_subs_user ON push_subscriptions(user_id, enabled)");

  // ---------------------------------------------------------------------
  // Member gold portfolio.
  //
  // One row per holding the member entered themselves. Nothing here is priced
  // by the site: `purchase_price` is the amount the member reports having paid
  // (either as a total or per gram), and the live valuation is computed from
  // `gold_prices` at read time. `making_charges` is a breakdown of that amount,
  // never an extra cost added on top of it, so money is never double-counted.
  // ---------------------------------------------------------------------
  await db.execute(`CREATE TABLE IF NOT EXISTS portfolio_holdings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL DEFAULT '',
    asset_type TEXT NOT NULL DEFAULT 'other',
    brand TEXT NOT NULL DEFAULT '',
    karat INTEGER NOT NULL,
    weight_grams REAL NOT NULL,
    quantity INTEGER NOT NULL DEFAULT 1,
    purchase_basis TEXT NOT NULL DEFAULT 'total',
    purchase_price REAL NOT NULL DEFAULT 0,
    making_charges REAL NOT NULL DEFAULT 0,
    purchase_date TEXT,
    notes TEXT NOT NULL DEFAULT '',
    receipt_ref TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  await db.execute("CREATE INDEX IF NOT EXISTS idx_portfolio_holdings_user ON portfolio_holdings(user_id, created_at)");

  // ---------------------------------------------------------------------
  // Gold bar/coin manufacturers and their published fees.
  //
  // Fees are entered by an admin from a named source, with a verification date
  // and status, rather than scraped or inferred. Every commercial metric is a
  // separate nullable column so the UI can show "not published" instead of
  // guessing a number that was never provided.
  // ---------------------------------------------------------------------
  await db.execute(`CREATE TABLE IF NOT EXISTS gold_manufacturers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    name_ar TEXT NOT NULL DEFAULT '',
    name_en TEXT NOT NULL DEFAULT '',
    logo_url TEXT NOT NULL DEFAULT '',
    country TEXT NOT NULL DEFAULT 'EG',
    website_url TEXT NOT NULL DEFAULT '',
    description_ar TEXT NOT NULL DEFAULT '',
    description_en TEXT NOT NULL DEFAULT '',
    is_active INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  await db.execute("CREATE INDEX IF NOT EXISTS idx_gold_manufacturers_active ON gold_manufacturers(is_active, sort_order)");

  await db.execute(`CREATE TABLE IF NOT EXISTS gold_manufacturer_products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    manufacturer_id INTEGER NOT NULL,
    name_ar TEXT NOT NULL DEFAULT '',
    name_en TEXT NOT NULL DEFAULT '',
    product_type TEXT NOT NULL DEFAULT 'bar',
    weight_grams REAL NOT NULL,
    karat INTEGER NOT NULL,
    making_charge_egp_per_gram REAL,
    making_charge_percent REAL,
    cashback_percent REAL,
    retail_price_egp_per_gram REAL,
    buyback_price_egp_per_gram REAL,
    conditions_ar TEXT NOT NULL DEFAULT '',
    conditions_en TEXT NOT NULL DEFAULT '',
    notes_ar TEXT NOT NULL DEFAULT '',
    notes_en TEXT NOT NULL DEFAULT '',
    source_url TEXT NOT NULL DEFAULT '',
    verification_status TEXT NOT NULL DEFAULT 'unverified',
    verified_at TEXT,
    is_public INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  await db.execute("CREATE INDEX IF NOT EXISTS idx_gold_manufacturer_products_manufacturer ON gold_manufacturer_products(manufacturer_id, sort_order)");
  await db.execute("CREATE INDEX IF NOT EXISTS idx_gold_manufacturer_products_public ON gold_manufacturer_products(is_public, verification_status)");

  // Audit trail for the Zakat nisab/rate configuration. The live values also
  // live in `settings` (read by the calculator), but every admin change writes
  // an immutable row here so a past rate can always be explained.
  await db.execute(`CREATE TABLE IF NOT EXISTS zakat_nisab_history (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    nisab_grams REAL NOT NULL,
    rate_percent REAL NOT NULL DEFAULT 2.5,
    changed_by TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  // ---------------------------------------------------------------------
  // Optional visitor accounts.
  //
  // Accounts are never required to browse the site: every price, chart and
  // public page stays open to anonymous visitors. They exist so a member can
  // own their forum posts and see real engagement for them. Everything here is
  // additive (new tables, new nullable column), so no existing row is touched.
  // ---------------------------------------------------------------------
  await db.execute(`CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  // One account per address. `users.email` is only ever stored lowercase.
  await db.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email)");

  // Additive membership-state columns for the Admin -> Users screen. Existing
  // rows stay 'active', so this never touches a live account.
  await ensureColumn(db, "users", "status", "status TEXT NOT NULL DEFAULT 'active'");
  await ensureColumn(db, "users", "suspension_reason", "suspension_reason TEXT NOT NULL DEFAULT ''");
  await ensureColumn(db, "users", "suspension_expires_at", "suspension_expires_at TEXT");
  await ensureColumn(db, "users", "last_login_at", "last_login_at TEXT");
  // Session generation counter. Bumped whenever the password changes so every
  // other device's token (which carries the older value) is rejected, while the
  // current device is handed a freshly signed token. Existing rows default to 0,
  // so tokens issued before this column existed stay valid until the first
  // password change. Additive and non-destructive.
  await ensureColumn(db, "users", "session_version", "session_version INTEGER NOT NULL DEFAULT 0");
  // Google sign-in is additive and optional. `google_sub` stores Google's stable
  // subject claim (never the email), and `email_verified` records whether the
  // provider verified the address. Existing password accounts keep a NULL
  // google_sub and cannot be linked automatically by email.
  await ensureColumn(db, "users", "google_sub", "google_sub TEXT");
  await ensureColumn(
    db,
    "users",
    "email_verified",
    "email_verified INTEGER NOT NULL DEFAULT 0"
  );
  await db.execute(
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_sub ON users(google_sub) WHERE google_sub IS NOT NULL"
  );

  // Short-lived OAuth handshake rows. `state` binds the callback to the browser
  // that started the flow; `nonce` binds the ID token to this attempt; the PKCE
  // verifier is never exposed to the browser. Expired rows are deleted on use
  // and on every new attempt.
  await db.execute(`CREATE TABLE IF NOT EXISTS oauth_attempts (
    state TEXT PRIMARY KEY,
    provider TEXT NOT NULL DEFAULT 'google',
    code_verifier TEXT NOT NULL,
    nonce TEXT NOT NULL,
    redirect_uri TEXT NOT NULL,
    next_path TEXT NOT NULL DEFAULT '/account',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    expires_at TEXT NOT NULL
  )`);
  await db.execute(
    "CREATE INDEX IF NOT EXISTS idx_oauth_attempts_expires ON oauth_attempts(expires_at)"
  );

  await db.execute(`CREATE TABLE IF NOT EXISTS moderators (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    permissions_json TEXT NOT NULL DEFAULT '[]',
    is_active INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'active',
    suspension_reason TEXT NOT NULL DEFAULT '',
    suspension_expires_at TEXT,
    nonce TEXT NOT NULL DEFAULT '',
    last_login_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  await db.execute("CREATE UNIQUE INDEX IF NOT EXISTS idx_moderators_email ON moderators(email)");

  // ---------------------------------------------------------------------
  // Staff role tiers and opaque public identifiers.
  //
  // `role` is additive and defaults every pre-existing row to 'moderator', so
  // upgrading the schema can never silently promote an existing account. Only
  // the Owner can set 'admin' through the owner-only account API.
  //
  // `public_id` is the random identifier exposed to the panel. Numeric primary
  // keys stay internal so API responses/URLs never leak row counts or allow a
  // caller to enumerate sensitive administrative records.
  // ---------------------------------------------------------------------
  await ensureColumn(
    db,
    "moderators",
    "role",
    "role TEXT NOT NULL DEFAULT 'moderator'"
  );
  await ensureColumn(db, "moderators", "public_id", "public_id TEXT");
  const missingPublicIds = await db.execute(
    "SELECT id FROM moderators WHERE public_id IS NULL OR public_id = ''"
  );
  for (const row of missingPublicIds.rows as AnyRecord[]) {
    await db.execute("UPDATE moderators SET public_id = ? WHERE id = ?", [
      randomBytes(18).toString("hex"),
      Number(row.id),
    ]);
  }
  await db.execute(
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_moderators_public_id ON moderators(public_id)"
  );

  await db.execute(`CREATE TABLE IF NOT EXISTS post_comments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    parent_id INTEGER,
    content TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'approved',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  await db.execute("CREATE INDEX IF NOT EXISTS idx_post_comments_post ON post_comments(post_id)");
  await db.execute("CREATE INDEX IF NOT EXISTS idx_post_comments_user ON post_comments(user_id)");
  await db.execute("CREATE INDEX IF NOT EXISTS idx_post_comments_parent ON post_comments(parent_id)");

  // One like per account per post, enforced by the unique index rather than by
  // client state, so a repeated request cannot inflate the counter.
  await db.execute(`CREATE TABLE IF NOT EXISTS post_likes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  await db.execute(
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_post_likes_unique ON post_likes(post_id, user_id)"
  );

  // Views are deduplicated per visitor per day by a unique index, so refreshing
  // the page (or an accidental request loop) records one view, not many.
  await db.execute(`CREATE TABLE IF NOT EXISTS post_views (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id INTEGER NOT NULL,
    visitor_key TEXT NOT NULL,
    view_date TEXT NOT NULL DEFAULT (date('now')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  await db.execute(
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_post_views_unique ON post_views(post_id, visitor_key, view_date)"
  );
  await db.execute("CREATE INDEX IF NOT EXISTS idx_post_views_post ON post_views(post_id)");

  // Links a forum post to the account that published it. Existing posts keep a
  // NULL user_id and remain anonymous, so this never rewrites stored content.
  try {
    await db.execute("ALTER TABLE community_posts ADD COLUMN user_id INTEGER");
  } catch {}
  await db.execute("CREATE INDEX IF NOT EXISTS idx_community_posts_user ON community_posts(user_id)");

  // ---------------------------------------------------------------------
  // Durable rate limiting for the member endpoints.
  //
  // The in-memory limiter in `rate-limit.ts` cannot be trusted on Vercel,
  // because each serverless instance keeps its own map. Sign-in, registration
  // and comment writing therefore use this table instead. Only a SHA-256 hash of
  // the key is stored, never a raw IP address.
  // ---------------------------------------------------------------------
  await db.execute(`CREATE TABLE IF NOT EXISTS rate_limit_hits (
    hit_key TEXT PRIMARY KEY,
    hits INTEGER NOT NULL DEFAULT 0,
    reset_at INTEGER NOT NULL DEFAULT 0
  )`);
  await db.execute("CREATE INDEX IF NOT EXISTS idx_rate_limit_hits_reset ON rate_limit_hits(reset_at)");

  // ---------------------------------------------------------------------
  // Multi-factor authentication (TOTP, RFC 6238).
  //
  // Secrets are always stored ENCRYPTED (AES-256-GCM, `ADMIN_MFA_SECRET_KEY`).
  // Recovery codes are stored as SHA-256 hashes and are single-use. A row with
  // `enabled = 0` is a pending enrollment whose secret must still be confirmed
  // with one valid code before it becomes active. Challenges back the two-step
  // login flow: the password is verified first, a short-lived challenge is
  // issued, and only a correct TOTP/recovery code completes sign-in.
  // ---------------------------------------------------------------------
  await db.execute(`CREATE TABLE IF NOT EXISTS mfa_secrets (
    account_type TEXT NOT NULL,
    account_email TEXT NOT NULL,
    secret_encrypted TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (account_type, account_email)
  )`);

  await db.execute(`CREATE TABLE IF NOT EXISTS mfa_recovery_codes (
    account_type TEXT NOT NULL,
    account_email TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    used INTEGER NOT NULL DEFAULT 0,
    used_at TEXT,
    PRIMARY KEY (account_type, account_email, code_hash)
  )`);
  await db.execute(
    "CREATE INDEX IF NOT EXISTS idx_mfa_recovery_used ON mfa_recovery_codes(account_type, account_email, used)"
  );

  await db.execute(`CREATE TABLE IF NOT EXISTS mfa_challenges (
    id TEXT PRIMARY KEY,
    account_type TEXT NOT NULL,
    account_email TEXT NOT NULL,
    purpose TEXT NOT NULL DEFAULT 'verify' CHECK (purpose IN ('verify', 'enroll')),
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    used INTEGER NOT NULL DEFAULT 0,
    failed_attempts INTEGER NOT NULL DEFAULT 0
  )`);
  await db.execute(
    "CREATE INDEX IF NOT EXISTS idx_mfa_challenges_account ON mfa_challenges(account_type, account_email)"
  );

  // ---------------------------------------------------------------------
  // Member personalization (additive only).
  //
  // Everything below is new and defaults to safe values, so an existing
  // database keeps every row it already has. No column is dropped or renamed.
  // ---------------------------------------------------------------------

  // Optional avatar. The column stores either a legacy data URL (written before
  // the dedicated upload endpoint existed) or a same-origin `/api/avatar/<token>`
  // path. An empty string means "use initials".
  await ensureColumn(db, "users", "avatar_url", "avatar_url TEXT NOT NULL DEFAULT ''");

  // Uploaded avatar bytes live in the database, not on the serverless
  // filesystem. That keeps the image available across deployments and instances
  // on Vercel, and it is the only persistent store this project already has.
  // `token` is random and unguessable; the public URL is `/api/avatar/<token>`.
  // One row per account, so replacing an avatar cannot accumulate orphaned data.
  await db.execute(`CREATE TABLE IF NOT EXISTS user_avatars (
    user_id INTEGER PRIMARY KEY,
    token TEXT NOT NULL,
    mime TEXT NOT NULL,
    bytes BLOB NOT NULL,
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  await db.execute(
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_user_avatars_token ON user_avatars(token)"
  );

  await db.execute(`CREATE TABLE IF NOT EXISTS user_preferences (
    user_id INTEGER PRIMARY KEY,
    language TEXT NOT NULL DEFAULT '',
    theme TEXT NOT NULL DEFAULT '',
    notification_push INTEGER NOT NULL DEFAULT 1,
    notification_in_app INTEGER NOT NULL DEFAULT 1,
    notification_price_alerts INTEGER NOT NULL DEFAULT 1,
    privacy_show_activity INTEGER NOT NULL DEFAULT 1,
    privacy_show_profile INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);

  // Favourites and pinned shortcuts. `item_key` is the stable identifier from
  // the source page (e.g. "21K", "USD", "btc"), never a display label, so a
  // rename in one language cannot duplicate a saved item.
  //
  // `pinned` and `favorite` are independent: either one can be set on its own.
  await db.execute(`CREATE TABLE IF NOT EXISTS user_saved_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    item_type TEXT NOT NULL,
    item_key TEXT NOT NULL,
    label_ar TEXT NOT NULL DEFAULT '',
    label_en TEXT NOT NULL DEFAULT '',
    href TEXT NOT NULL DEFAULT '/',
    pinned INTEGER NOT NULL DEFAULT 0,
    favorite INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(user_id, item_type, item_key)
  )`);
  // Databases created before the split only stored favourites, so the default
  // of 1 keeps every existing row a favourite. Additive and non-destructive.
  await ensureColumn(db, "user_saved_items", "favorite", "favorite INTEGER NOT NULL DEFAULT 1");
  await db.execute(
    "CREATE INDEX IF NOT EXISTS idx_user_saved_items_user ON user_saved_items(user_id, pinned DESC, created_at DESC)"
  );

  // Delivery metadata for admin notifications. Keeping the push outcome next to
  // the notification lets the admin screen distinguish "stored" from "sent".
  const notificationColumns: Record<string, string> = {
    audience: "TEXT NOT NULL DEFAULT 'all'",
    send_push: "INTEGER NOT NULL DEFAULT 0",
    push_sent: "INTEGER NOT NULL DEFAULT 0",
    push_failed: "INTEGER NOT NULL DEFAULT 0",
    delivery_status: "TEXT NOT NULL DEFAULT 'not_requested'",
    delivered_at: "TEXT",
    created_by: "TEXT NOT NULL DEFAULT ''",
  };
  for (const [column, definition] of Object.entries(notificationColumns)) {
    // ensureColumn expects the full column definition, including its name.
    await ensureColumn(db, "notifications", column, `${column} ${definition}`);
  }

  // Stable key for generated articles (daily reports), so re-running the job
  // can never create a second article for the same date.
  await ensureColumn(db, "news", "external_key", "external_key TEXT");
  await db.execute(
    "CREATE UNIQUE INDEX IF NOT EXISTS idx_news_external_key ON news(external_key) WHERE external_key IS NOT NULL"
  );

  await db.execute(`CREATE TABLE IF NOT EXISTS daily_market_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    report_date TEXT NOT NULL UNIQUE,
    timezone TEXT NOT NULL DEFAULT 'Africa/Cairo',
    status TEXT NOT NULL DEFAULT 'complete',
    data_json TEXT NOT NULL DEFAULT '{}',
    news_id INTEGER,
    generated_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  await db.execute(
    "CREATE INDEX IF NOT EXISTS idx_daily_market_reports_date ON daily_market_reports(report_date DESC)"
  );

  // One persistent report per supported item (karat, coin, metal or currency).
  // The unique key is stable, so an update rewrites the same row instead of
  // creating a new report per day. Additive and non-destructive.
  await db.execute(`CREATE TABLE IF NOT EXISTS item_reports (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    kind TEXT NOT NULL,
    item_key TEXT NOT NULL,
    data_json TEXT NOT NULL DEFAULT '{}',
    generated_at TEXT NOT NULL DEFAULT (datetime('now')),
    source_updated_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(kind, item_key)
  )`);
  await db.execute(
    "CREATE INDEX IF NOT EXISTS idx_item_reports_kind ON item_reports(kind, updated_at DESC)"
  );

  // Price history is read by charts, comparisons and the daily report; these
  // indexes keep those reads bounded as the table grows.
  await db.execute(
    "CREATE INDEX IF NOT EXISTS idx_price_history_karat_recorded ON price_history(karat, recorded_at DESC)"
  );
  await db.execute(
    "CREATE INDEX IF NOT EXISTS idx_price_history_recorded ON price_history(recorded_at DESC)"
  );

  // ---------------------------------------------------------------------
  // AI Automation Center (additive only; no existing table is modified
  // beyond the two ensureColumn calls below).
  //
  // Everything here starts inert: SHADOW mode records decisions without
  // touching live content, and every switch lives in `settings` under an
  // `automation_*` key that is deliberately NOT in DEFAULT_SETTINGS so it
  // is never exposed to anonymous clients.
  // ---------------------------------------------------------------------

  // One row per classified subject. The UNIQUE key makes classification
  // idempotent: replaying the queue for the same subject + classifier
  // version can never create a duplicate decision.
  await db.execute(`CREATE TABLE IF NOT EXISTS automation_classifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    subject_type TEXT NOT NULL,
    subject_id INTEGER NOT NULL,
    category TEXT NOT NULL DEFAULT 'other',
    confidence REAL,
    reason TEXT NOT NULL DEFAULT '',
    signals_json TEXT NOT NULL DEFAULT '[]',
    classifier_type TEXT NOT NULL DEFAULT 'rule',
    classifier_version TEXT NOT NULL DEFAULT '1.0',
    proposed_action TEXT NOT NULL DEFAULT 'allow',
    final_action TEXT NOT NULL DEFAULT 'allow',
    status TEXT NOT NULL DEFAULT 'recorded',
    mode TEXT NOT NULL DEFAULT 'shadow',
    summary TEXT NOT NULL DEFAULT '',
    urgency TEXT NOT NULL DEFAULT 'normal',
    draft_response TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    processed_at TEXT,
    UNIQUE(subject_type, subject_id, classifier_version)
  )`);
  await db.execute(
    "CREATE INDEX IF NOT EXISTS idx_automation_classifications_subject ON automation_classifications (subject_type, subject_id)"
  );
  await db.execute(
    "CREATE INDEX IF NOT EXISTS idx_automation_classifications_created ON automation_classifications (created_at DESC)"
  );
  await db.execute(
    "CREATE INDEX IF NOT EXISTS idx_automation_classifications_category ON automation_classifications (category, created_at DESC)"
  );

  // Durable work queue. Rows are claimed with a status flip (pending ->
  // processing) so concurrent drains cannot double-process an item, and
  // `attempts` bounds retries before the row parks in `failed`.
  await db.execute(`CREATE TABLE IF NOT EXISTS automation_queue (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    subject_type TEXT NOT NULL,
    subject_id INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    attempts INTEGER NOT NULL DEFAULT 0,
    priority INTEGER NOT NULL DEFAULT 0,
    last_error TEXT NOT NULL DEFAULT '',
    available_at TEXT NOT NULL DEFAULT (datetime('now')),
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(subject_type, subject_id)
  )`);
  await db.execute(
    "CREATE INDEX IF NOT EXISTS idx_automation_queue_pending ON automation_queue (status, available_at, priority DESC, id)"
  );

  // Level-C review items: conservative decisions that need a human.
  await db.execute(`CREATE TABLE IF NOT EXISTS automation_review_queue (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    classification_id INTEGER NOT NULL UNIQUE,
    subject_type TEXT NOT NULL,
    subject_id INTEGER NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    resolved_action TEXT NOT NULL DEFAULT '',
    resolved_by TEXT NOT NULL DEFAULT '',
    resolution_note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    resolved_at TEXT
  )`);
  await db.execute(
    "CREATE INDEX IF NOT EXISTS idx_automation_review_status ON automation_review_queue (status, created_at DESC)"
  );

  // Append-only audit trail for every automation action. previous/resulting
  // state snapshots make each entry reversible; rows are never deleted.
  await db.execute(`CREATE TABLE IF NOT EXISTS automation_audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor TEXT NOT NULL DEFAULT '',
    action TEXT NOT NULL,
    subject_type TEXT NOT NULL DEFAULT '',
    subject_id INTEGER NOT NULL DEFAULT 0,
    previous_state TEXT NOT NULL DEFAULT '{}',
    resulting_state TEXT NOT NULL DEFAULT '{}',
    reversible INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
  await db.execute(
    "CREATE INDEX IF NOT EXISTS idx_automation_audit_created ON automation_audit_log (created_at DESC)"
  );

  // Which approved FAQ answer was sent where. The thread hash is what
  // prevents a duplicate auto-reply to the same conversation.
  await db.execute(`CREATE TABLE IF NOT EXISTS automation_faq_usage (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    faq_id INTEGER NOT NULL,
    subject_type TEXT NOT NULL DEFAULT '',
    subject_id INTEGER NOT NULL DEFAULT 0,
    thread_hash TEXT NOT NULL DEFAULT '',
    matched_question TEXT NOT NULL DEFAULT '',
    match_score REAL NOT NULL DEFAULT 0,
    source TEXT NOT NULL DEFAULT 'auto',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(faq_id, thread_hash)
  )`);
  await db.execute(
    "CREATE INDEX IF NOT EXISTS idx_automation_faq_usage_faq ON automation_faq_usage (faq_id, created_at DESC)"
  );

  // Questions the matcher could not answer, kept for manual KB expansion.
  await db.execute(`CREATE TABLE IF NOT EXISTS automation_unanswered (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    subject_type TEXT NOT NULL DEFAULT '',
    subject_id INTEGER NOT NULL DEFAULT 0,
    question TEXT NOT NULL DEFAULT '',
    lang TEXT NOT NULL DEFAULT 'ar',
    occurrences INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(subject_type, subject_id)
  )`);
  await db.execute(
    "CREATE INDEX IF NOT EXISTS idx_automation_unanswered_updated ON automation_unanswered (updated_at DESC)"
  );

  // One row per drain run: status, timing, counts and the failure message.
  // Mirrors price_collection_runs so ops reads feel identical.
  await db.execute(`CREATE TABLE IF NOT EXISTS automation_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    status TEXT NOT NULL DEFAULT 'running',
    processed INTEGER NOT NULL DEFAULT 0,
    succeeded INTEGER NOT NULL DEFAULT 0,
    failed INTEGER NOT NULL DEFAULT 0,
    mode TEXT NOT NULL DEFAULT 'shadow',
    triggered_by TEXT NOT NULL DEFAULT '',
    error TEXT NOT NULL DEFAULT '',
    started_at TEXT NOT NULL DEFAULT (datetime('now')),
    finished_at TEXT,
    duration_ms INTEGER
  )`);
  await db.execute(
    "CREATE INDEX IF NOT EXISTS idx_automation_runs_started ON automation_runs (started_at DESC)"
  );

  // FAQ knowledge-base extensions. Existing rows keep working untouched:
  // alternates default to empty, counters to zero.
  await ensureColumn(db, "faq_items", "alternates_json", "alternates_json TEXT NOT NULL DEFAULT '[]'");
  await ensureColumn(db, "faq_items", "used_count", "used_count INTEGER NOT NULL DEFAULT 0");
  await ensureColumn(db, "faq_items", "last_used_at", "last_used_at TEXT");

  await seedDefaultFooter(db);
  await seedVerifiedManufacturers(db);
}

/**
 * One-time, non-destructive seed of manufacturer identities that were checked
 * against their official websites. Only the manufacturer record is seeded:
 * no making charge, cashback, buyback or retail figure is invented here.
 * Commercial figures remain admin-entered with a per-product source URL.
 *
 * The `manufacturers_seed_v1` marker means an admin can delete or rename a
 * seeded row without it being recreated on the next boot.
 */
async function seedVerifiedManufacturers(db: LibsqlClient): Promise<void> {
  const marker = await db.execute(
    "SELECT value FROM settings WHERE key = 'manufacturers_seed_v1'"
  );
  if (marker.rows.length > 0) return;

  const manufacturers = [
    {
      slug: "gold-era-egypt",
      name_ar: "جولد إيرا مصر",
      name_en: "Gold Era Egypt",
      country: "EG",
      website_url: "https://gold-era.eg/",
      description_ar:
        "شركة مصرية لبيع سبائك الذهب والفضة والجنيهات الذهبية، تعرض سبائك 24 قيراطًا بأوزان تبدأ من ربع جرام وجنيهات 21 قيراطًا.",
      description_en:
        "Egyptian gold and silver bullion retailer offering 24K bars from 0.25 g, 21K gold coins and silver bars.",
      sort_order: 10,
    },
    {
      slug: "swiss-gold-egypt",
      name_ar: "سويس جولد",
      name_en: "Swiss Gold Egypt",
      country: "EG",
      website_url: "https://swissgold.com.eg/",
      description_ar:
        "متجر مصري للذهب والفضة يعرض سبائك ذهب 24 قيراطًا وعملات 21 قيراطًا وسبائك فضة، مع فروع في القاهرة والإسكندرية وطنطا.",
      description_en:
        "Egyptian gold and silver retailer offering 24K bars, 21K coins and silver bars, with branches across Cairo, Alexandria and Tanta.",
      sort_order: 20,
    },
    {
      slug: "selema-gold",
      name_ar: "سيليما",
      name_en: "Selema Gold",
      country: "EG",
      website_url: "https://selemagold.com/",
      description_ar:
        "علامة مصرية للمجوهرات تعرض أيضًا سبائك ذهب 24 قيراطًا وسبائك وعملات 21 قيراطًا ضمن أقسام السبائك والعملات.",
      description_en:
        "Egyptian jewellery brand that also lists 24K gold bars plus 21K bars and coins in its bullion section.",
      sort_order: 30,
    },
    {
      slug: "btc-bullion-trading-center",
      name_ar: "بي تي سي — مركز تجارة السبائك",
      name_en: "BTC — Bullion Trading Center",
      country: "EG",
      website_url: "https://bulliontradingcenter.com/",
      description_ar:
        "شركة مصرية لتجارة السبائك والمعادن النفيسة، تعرض سبائك وجنيهات ذهبية وفضية وتصف نفسها كأحد أكبر المصافي في أفريقيا والشرق الأوسط.",
      description_en:
        "Egyptian bullion and precious-metals company offering gold and silver bars and coins, describing itself as one of Africa and the Middle East's largest refineries.",
      sort_order: 40,
    },
    {
      slug: "sam-precious-metals",
      name_ar: "سام للمعادن الثمينة",
      name_en: "SAM Precious Metals",
      country: "AE",
      website_url: "https://sampreciousmetals.com/",
      description_ar:
        "مصفاة للمعادن الثمينة مقرها دبي ولها فرع في القاهرة، تقدم خدمات التكرير والسبك والدمغ وتنتج سبائك وعملات ذهبية وفضية.",
      description_en:
        "Dubai-headquartered precious-metals refinery with a Cairo branch, providing refining, minting and assaying and producing gold and silver bars and coins.",
      sort_order: 50,
    },
    {
      slug: "nagm-ad-din",
      name_ar: "نجم الدين",
      name_en: "Nagm Ad-din",
      country: "EG",
      website_url: "https://nagmadin.com/",
      description_ar:
        "علامة مصرية للذهب والفضة تعرض سبائك وعملات ذهبية وفضية، وتنشر على صفحات منتجاتها سياسة سعر موحد عند إعادة البيع واسترداد جزء من المصنعية.",
      description_en:
        "Egyptian gold and silver brand offering bullion bars and coins; its product pages state a unified resale price and a partial workmanship refund on resale.",
      sort_order: 60,
    },
    {
      slug: "dewan-al-dahab",
      name_ar: "ديوان الذهب",
      name_en: "Dewan Al Dahab",
      country: "AE",
      website_url: "https://dewanaldahab.com/",
      description_ar:
        "شركة لتجارة السبائك والمعادن النفيسة مقرها الإمارات، تعرض سبائك وعملات ذهبية وفضية بنقاوة منشورة على موقعها الرسمي.",
      description_en:
        "UAE-based bullion and precious-metals company listing gold and silver bars and coins with published purities on its official site.",
      sort_order: 70,
    },
    {
      slug: "mb-gold",
      name_ar: "إم بي جولد",
      name_en: "MB Gold",
      country: "EG",
      website_url: "https://mbgold1960.com/",
      description_ar:
        "علامة مصرية تأسست عام 1960 وتنتج سبائك ذهب 24 قيراطًا وجنيهات ذهبية 21 قيراطًا، وتقول إن منتجاتها متاحة في محافظات مصر.",
      description_en:
        "Egyptian brand established in 1960 producing 24K gold ingots and 21K gold coins, with products distributed across Egyptian governorates.",
      sort_order: 80,
    },
  ];

  const now = new Date().toISOString();
  for (const manufacturer of manufacturers) {
    await db.execute(
      `INSERT INTO gold_manufacturers
        (slug, name_ar, name_en, logo_url, country, website_url, description_ar, description_en, is_active, sort_order, created_at, updated_at)
       VALUES (?, ?, ?, '', ?, ?, ?, ?, 1, ?, ?, ?)
       ON CONFLICT(slug) DO NOTHING`,
      [
        manufacturer.slug,
        manufacturer.name_ar,
        manufacturer.name_en,
        manufacturer.country,
        manufacturer.website_url,
        manufacturer.description_ar,
        manufacturer.description_en,
        manufacturer.sort_order,
        now,
        now,
      ]
    );
  }

  await db.execute(
    "INSERT INTO settings (key, value) VALUES ('manufacturers_seed_v1', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    [now]
  );
}

let initPromise: Promise<void> | null = null;
let tablesReady = false;
let initialized = false;

/**
 * Runs initDb() + seedDefaultData() exactly once per process and returns the
 * same promise for every concurrent caller, so page loads and API polls no
 * longer re-run table creation and default seeding on each request.
 *
 * Re-entrancy: the seed phase itself reaches back into db helpers (e.g. the
 * second-admin migration uses getSetting/setSetting, which await
 * ensureInitialized). Awaiting the still-in-flight initPromise from inside the
 * init chain would deadlock the very first database access, so once initDb()
 * has created the tables, any nested call resolves immediately - the seed's
 * work only populates rows, it never needs to be awaited to make a query safe.
 */
export function ensureInitialized(): Promise<void> {
  if (initialized || tablesReady) return Promise.resolve();
  if (!initPromise) {
    initPromise = (async () => {
      try {
        await initDb();
        tablesReady = true;
        await seedDefaultData();
        initialized = true;
      } catch (error) {
        initPromise = null;
        tablesReady = false;
        initialized = false;
        throw error;
      }
    })();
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

/**
 * Reads several settings in a single query.
 *
 * The maintenance guard in `proxy.ts` needs six keys before it can decide
 * whether a request may proceed. Reading them one by one would mean six
 * round-trips on the hottest path of the site; this keeps it to one. Keys that
 * are absent from the table are simply omitted from the result.
 */
export async function getSettings(
  keys: readonly string[]
): Promise<Record<string, string>> {
  if (keys.length === 0) return {};
  const db = getDb();
  await ensureInitialized();
  const placeholders = keys.map(() => "?").join(", ");
  const result = await db.execute(
    `SELECT key, value FROM settings WHERE key IN (${placeholders})`,
    [...keys]
  );
  const values: Record<string, string> = {};
  result.rows.forEach((row: AnyRecord) => {
    values[row.key as string] = row.value as string;
  });
  return values;
}

export async function setSetting(key: string, value: string): Promise<void> {
  const db = getDb();
  await ensureInitialized();
  await db.execute(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
    [key, value]
  );
}

/** Removes a setting row entirely. Used when an account is revoked. */
export async function deleteSetting(key: string): Promise<void> {
  const db = getDb();
  await ensureInitialized();
  await db.execute("DELETE FROM settings WHERE key = ?", [key]);
}

/* ------------------------------------------------------------------ */
/* FAQ management                                                      */
/* ------------------------------------------------------------------ */

/**
 * Categories the owner can file an FAQ entry under. Every one maps to a feature
 * that really exists on the site; nothing here is aspirational.
 */
export const FAQ_CATEGORIES = [
  "gold_prices",
  "price_updates",
  "charts",
  "calculators",
  "currency",
  "compare",
  "news",
  "store",
  "accounts",
  "community",
  "privacy",
  "contact",
] as const;

export type FaqCategory = (typeof FAQ_CATEGORIES)[number];

/**
 * Where an FAQ entry is allowed to appear.
 *
 * - `public`: shown on the public FAQ page and the homepage FAQ section.
 * - `internal`: stored and edited in Admin -> FAQ, but never rendered to
 *   visitors. Used for administrative/security questions that should not be
 *   published merely because they exist in the admin panel.
 */
export const FAQ_AUDIENCES = ["public", "internal"] as const;
export type FaqAudience = (typeof FAQ_AUDIENCES)[number];

export interface FaqRow {
  id: number;
  question_ar: string;
  question_en: string;
  answer_ar: string;
  answer_en: string;
  category: string;
  sort_order: number;
  is_active: number;
  audience: string;
  /** JSON string array of alternate phrasings for matching; may be "[]". */
  alternates_json: string;
  used_count: number;
  last_used_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface FaqInput {
  question_ar: string;
  question_en: string;
  answer_ar: string;
  answer_en: string;
  category: string;
  sort_order: number;
  is_active: number;
  /** Optional so the shipped seed stays valid; defaults to "public". */
  audience?: string;
  /** Optional JSON array of alternate question phrasings for matching. */
  alternates_json?: string;
}

/** Longest single FAQ field, used to reject oversized payloads early. */
const MAX_FAQ_TEXT = 4000;

export function normalizeFaqCategory(value: unknown): string {
  return typeof value === "string" && FAQ_CATEGORIES.includes(value as FaqCategory)
    ? (value as FaqCategory)
    : "gold_prices";
}

export function normalizeFaqAudience(value: unknown): string {
  return typeof value === "string" && FAQ_AUDIENCES.includes(value as FaqAudience)
    ? (value as FaqAudience)
    : "public";
}

export function normalizeFaqText(value: unknown, max = MAX_FAQ_TEXT): string {
  if (typeof value !== "string") return "";
  return value.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max);
}

/**
 * Validates the alternate-question list before it reaches the matcher: a
 * bounded JSON array of non-empty strings, each capped at 300 chars. Any
 * malformed input degrades to an empty list instead of throwing, so a bad
 * admin payload can never break FAQ reads.
 */
export function normalizeFaqAlternates(value: unknown): string {
  if (typeof value !== "string" || value.trim() === "") return "[]";
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return "[]";
    const cleaned = parsed
      .filter((item): item is string => typeof item === "string")
      .map((item) => item.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 300))
      .filter(Boolean)
      .slice(0, 50);
    return JSON.stringify(cleaned);
  } catch {
    return "[]";
  }
}

function rowToFaq(row: AnyRecord): FaqRow {
  return {
    id: Number(row.id),
    question_ar: String(row.question_ar ?? ""),
    question_en: String(row.question_en ?? ""),
    answer_ar: String(row.answer_ar ?? ""),
    answer_en: String(row.answer_en ?? ""),
    category: String(row.category ?? "gold_prices"),
    sort_order: Number(row.sort_order ?? 0),
    is_active: Number(row.is_active ?? 1),
    audience: normalizeFaqAudience(row.audience),
    alternates_json: String(row.alternates_json ?? "[]"),
    used_count: Number(row.used_count ?? 0),
    last_used_at: row.last_used_at === null || row.last_used_at === undefined ? null : String(row.last_used_at),
    created_at: String(row.created_at ?? ""),
    updated_at: String(row.updated_at ?? ""),
  };
}

/** All FAQ rows, active or not. Used by the admin list. */
export async function listFaqItems(includeInactive = true): Promise<FaqRow[]> {
  await ensureInitialized();
  const db = getDb();
  const where = includeInactive ? "" : "WHERE is_active = 1";
  const result = await db.execute(
    `SELECT * FROM faq_items ${where} ORDER BY category ASC, sort_order ASC, id ASC`
  );
  return result.rows.map(rowToFaq);
}

/**
 * FAQ entries the public is allowed to see: active AND explicitly public.
 * Internal-only entries are never returned here, so they cannot leak to a
 * visitor through the public page or the homepage section.
 */
export async function listPublicFaqItems(): Promise<FaqRow[]> {
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute(
    `SELECT * FROM faq_items
     WHERE is_active = 1 AND audience = 'public'
     ORDER BY category ASC, sort_order ASC, id ASC`
  );
  return result.rows.map(rowToFaq);
}

/**
 * Seeds the shipped FAQ copy into the table the first time the admin opens the
 * FAQ screen. The public page previously rendered these exact strings, so
 * nothing that was visible before disappears; the admin can then edit them.
 */
export async function seedFaqItemsIfEmpty(seed: FaqInput[]): Promise<number> {
  await ensureInitialized();
  const db = getDb();
  const existing = await db.execute("SELECT COUNT(*) AS c FROM faq_items");
  if (Number((existing.rows[0] as AnyRecord | undefined)?.c ?? 0) > 0) return 0;

  for (const item of seed) {
    await db.execute(
      `INSERT INTO faq_items (question_ar, question_en, answer_ar, answer_en, category, sort_order, is_active, audience)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
      [
        item.question_ar,
        item.question_en,
        item.answer_ar,
        item.answer_en,
        item.category,
        item.sort_order,
        normalizeFaqAudience(item.audience),
      ]
    );
  }
  return seed.length;
}

export async function createFaqItem(input: FaqInput): Promise<number> {
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute(
    `INSERT INTO faq_items (question_ar, question_en, answer_ar, answer_en, category, sort_order, is_active, audience, alternates_json)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.question_ar,
      input.question_en,
      input.answer_ar,
      input.answer_en,
      input.category,
      input.sort_order,
      input.is_active,
      normalizeFaqAudience(input.audience),
      normalizeFaqAlternates(input.alternates_json),
    ]
  );
  return Number(result.lastInsertRowid);
}

export async function updateFaqItem(id: number, input: FaqInput): Promise<void> {
  await ensureInitialized();
  const db = getDb();
  // When the caller does not send alternates at all (legacy payloads), keep
  // the stored list instead of resetting it to "[]".
  const alternates =
    input.alternates_json !== undefined ? normalizeFaqAlternates(input.alternates_json) : null;
  await db.execute(
    `UPDATE faq_items SET
       question_ar = ?, question_en = ?, answer_ar = ?, answer_en = ?,
       category = ?, sort_order = ?, is_active = ?, audience = ?,
       alternates_json = COALESCE(?, alternates_json), updated_at = datetime('now')
     WHERE id = ?`,
    [
      input.question_ar,
      input.question_en,
      input.answer_ar,
      input.answer_en,
      input.category,
      input.sort_order,
      input.is_active,
      normalizeFaqAudience(input.audience),
      alternates,
      id,
    ]
  );
}

export async function deleteFaqItem(id: number): Promise<void> {
  await ensureInitialized();
  const db = getDb();
  await db.execute("DELETE FROM faq_items WHERE id = ?", [id]);
}

/** Persists a whole display order in one transaction-safe loop. */
export async function reorderFaqItems(orderedIds: number[]): Promise<void> {
  await ensureInitialized();
  const db = getDb();
  let order = 0;
  for (const id of orderedIds) {
    await db.execute("UPDATE faq_items SET sort_order = ?, updated_at = datetime('now') WHERE id = ?", [
      order++,
      id,
    ]);
  }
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
  default_theme: "light",
  maintenance_mode: "0",
  maintenance_message: "الموقع قيد الصيانة حالياً. يرجى المحاولة مرة أخرى لاحقاً.",
  maintenance_message_en: "The site is currently under maintenance. Please try again shortly.",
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
  page_portfolio_enabled: "1",
  page_manufacturers_enabled: "1",
  page_news_enabled: "1",
  page_compare_enabled: "1",
  page_currency_enabled: "1",
  page_search_enabled: "1",
  page_store_enabled: "1",
  page_community_enabled: "1",
  page_suggestions_enabled: "1",
  page_about_enabled: "1",
  page_contact_enabled: "1",
  page_privacy_enabled: "1",
  page_terms_enabled: "1",
  page_history_enabled: "1",
  page_faq_enabled: "1",
  page_analytics_enabled: "1",
  admin_analytics_enabled: "1",
  community_moderation_enabled: "0",
  // Legacy keys: kept for compatibility with existing rows, but MFA policy no
  // longer reads them — 2FA is opt-in for every role and can never be forced.
  mfa_required_for_moderators: "0",
  mfa_required_for_owner: "1",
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
      "The displayed sell price is what a trader or goldsmith pays you when you sell a gram of gold, while the buy price is the reference used when comparing. In other words: when you sell gold you receive an amount close to the displayed sell price, and when you buy you pay the market price plus the trader's margin and manufacturing cost.\n\nThe difference between the two prices is known as the \"spread\" â€” a margin that covers the trader's costs and varies from one shop to another and from one karat to another. This is why investors may incur a small loss equal to this spread if they buy and sell gold at the same moment.",
    sort_order: 3,
  },
  {
    key: "home-calculator",
    title_ar: "كيف يتم حساب قيمة الذهب؟",
    title_en: "How is gold value calculated?",
    content_ar:
      "يعتمد الموقع في تسعير الجرام على السعر العالمي للأونصة (31.1035 جراماً) وسعر الدولار مقابل الجنيه المصري؛ فسعر جرام الذهب الخالص يساوي قيمة الأونصة بالجنيه المصري مقسومة على 31.1035.\n\nأما قيمة أي قطعة فتُحسب بضرب وزنها في نسبة نقاء عيارها في سعر الجرام، وهو المنطق نفسه الذي تعمل به حاسبات الذهب على هذا الموقع. يمكنك استخدام حاسبة الذهب أو حاسبة التصنيع للحصول على نتيجة فورية بأي وزن وعيار.",
    content_en:
      "The site prices the gram based on the global troy ounce price (31.1035 grams) and the USD to EGP exchange rate; the pure gold gram price equals the ounce value in Egyptian pounds divided by 31.1035.\n\nThe value of any piece is calculated by multiplying its weight by its karat purity ratio by the gram price â€” the same logic used by the calculators on this site. You can use the gold calculator or the manufacturing calculator to get an instant result for any weight and karat.",
    sort_order: 4,
  },
  {
    key: "home-manufacturing",
    title_ar: "المصنعية وتأثيرها على سعر الذهب",
    title_en: "Manufacturing cost and its effect on gold prices",
    content_ar:
      "سعر الجرام المعروض أعلاه يمثل قيمة الذهب نفسه فقط، أما عند شراء قطعة مجوهرات فعلياً فغالباً ما تدفع مبلغاً أعلى يشمل «المصنعية»، وهي تكلفة الشغل والتصنيع التي تختلف من صائغ لآخر وحسب دقة تصميم القطعة.\n\nقد تؤثر عوامل أخرى في المبلغ النهائي مثل ضريبة القيمة المضافة أو هوامش المحل أو عروض الاستبدال. لا يحدد الموقع أي نسبة مصنعية ثابتة؛ لكن يمكنك إدخال تكلفة التصنيع التي يعطيك إياها البائع في حاسبة التصنيع لمعرفة السعر النهائي التقريبي.",
    content_en:
      "The gram price shown above represents the value of the gold itself only. When actually buying a piece of jewelry, you often pay a higher amount that includes the \"manufacturing cost\" â€” the workmanship charge that varies from one goldsmith to another and depends on the intricacy of the design.\n\nOther factors may affect the final amount, such as VAT, shop margins, or exchange offers. The site does not set any fixed manufacturing percentage; but you can enter the manufacturing cost quoted by your seller into the manufacturing calculator to estimate the final price.",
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

  // Convert the legacy single "second admin" (settings/env based) into the
  // moderators table once. Uses a dynamic import so `moderators.ts` can import
  // this module freely without a load-time cycle.
  try {
    const { migrateLegacyAdminAccounts } = await import("./moderators");
    await migrateLegacyAdminAccounts();
  } catch (error) {
    console.error("[db] second-admin migration failed (non-fatal):", error);
  }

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

// ---------------------------------------------------------------------------
// Daleelak feed rate budget - 240 requests/minute total (the external feed's
// own cap), split into 200 auto (background / cron / polling) + 40 manual
// (explicit user refreshes). Enforced in-process with a single shared sliding
// per-minute window routed through by EVERY caller of fetchLivePrices() via
// reserveFetchBudget(). This is a guard for the app's OWN traffic: when the
// per-minute budget is spent we skip the fetch (return false) WITHOUT
// consuming an external token. The external feed budget still applies on top.
// See /api/cron/refresh-prices for the Vercel-side cron notes (free tier fires
// 1 req/min, so 200 auto/min is only reachable from an always-on host).
// ---------------------------------------------------------------------------
const RATE_BUDGET_TOTAL_PER_MIN = 240;
const RATE_BUDGET_AUTO_PER_MIN = 200;
const RATE_BUDGET_MANUAL_PER_MIN = 40;
const RATE_MIN_INTERVAL_MS = 10_000; // min ms between two fetches of ANY kind

type RateKind = "auto" | "manual";
export type { RateKind };

interface RateWindow {
  start: number;
  auto: number;
  manual: number;
}

let rateWindow: RateWindow = { start: Date.now(), auto: 0, manual: 0 };

function slideRateWindow(): void {
  const now = Date.now();
  if (now - rateWindow.start > 60_000) {
    rateWindow = { start: now, auto: 0, manual: 0 };
  }
}

/**
 * Reserve one fetch against the sliding per-minute budget. Returns true when a
 * fetch of the given kind is allowed (reserving the slot); false when the
 * budget is exhausted - the caller should skip the fetch, NOT throw. Also
 * enforces a minimum 10s interval between any two fetches.
 */
export function reserveFetchBudget(kind: RateKind): boolean {
  slideRateWindow();

  if (kind === "auto" && rateWindow.auto >= RATE_BUDGET_AUTO_PER_MIN) {
    console.warn("[reserveFetchBudget] Auto budget exhausted (200/min) - skipping");
    return false;
  }
  if (kind === "manual" && rateWindow.manual >= RATE_BUDGET_MANUAL_PER_MIN) {
    console.warn("[reserveFetchBudget] Manual budget exhausted (40/min) - skipping");
    return false;
  }
  if (rateWindow.auto + rateWindow.manual >= RATE_BUDGET_TOTAL_PER_MIN) {
    console.warn("[reserveFetchBudget] Total budget exhausted (240/min) - skipping");
    return false;
  }
  if (kind === "auto" && rateWindow.auto + rateWindow.manual > 0 &&
      Date.now() - rateWindow.start < RATE_MIN_INTERVAL_MS) {
    console.warn("[reserveFetchBudget] Minimum interval (10s) not elapsed - skipping");
    return false;
  }

  rateWindow[kind] += 1;
  return true;
}

export function rateBudgetStatus(): {
  windowStart: string;
  used: { auto: number; manual: number };
  remaining: { auto: number; manual: number; total: number };
  intervalMsLeft: number;
} {
  slideRateWindow();
  const currentCount = rateWindow.auto + rateWindow.manual;
  return {
    windowStart: new Date(rateWindow.start).toISOString(),
    used: { auto: rateWindow.auto, manual: rateWindow.manual },
    remaining: {
      auto: Math.max(0, RATE_BUDGET_AUTO_PER_MIN - rateWindow.auto),
      manual: Math.max(0, RATE_BUDGET_MANUAL_PER_MIN - rateWindow.manual),
      total: Math.max(0, RATE_BUDGET_TOTAL_PER_MIN - currentCount),
    },
    intervalMsLeft: Math.max(0, RATE_MIN_INTERVAL_MS - (Date.now() - rateWindow.start)),
  };
}

// ---------------------------------------------------------------------------
// Manual refresh cooldown - caps how often the RefreshButton can fire so a
// single user can't spam the feed through the "manual refresh" path (which
// draws from the 40/min manual part of the budget).
// ---------------------------------------------------------------------------
let manualRefreshCooldownUntil = 0;

export function canManualRefresh(): boolean {
  return Date.now() >= manualRefreshCooldownUntil;
}

export function forceManualRefreshCooldown(ms: number = RATE_MIN_INTERVAL_MS): void {
  manualRefreshCooldownUntil = Date.now() + ms;
}

export function manualRefreshCooldownMsLeft(): number {
  return Math.max(0, manualRefreshCooldownUntil - Date.now());
}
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
    const [cachedEtag, cachedLastModified] = await Promise.all([
      getSetting("daleelak_feed_etag"),
      getSetting("daleelak_feed_last_modified"),
    ]);

    const conditionalHeaders: HeadersInit = {
      accept: "application/json",
      ...(cachedEtag ? { "if-none-match": cachedEtag } : {}),
      ...(cachedLastModified ? { "if-modified-since": cachedLastModified } : {}),
    };

    const res = await fetchWithRetry(DALEELAK_FEED_URL, {
      headers: conditionalHeaders,
      cache: "no-store",
    });

    // The official feed supports conditional requests. A 304 Not Modified means
    // our stored ETag/Last-Modified already match the server's content, so we
    // reuse the cached normalized data and do NOT spend a fetch from the
    // per-minute Daleelak budget.
    if (res.status === 304) {
      const cachedJson = await getSetting("daleelak_feed_cached_json");
      if (!cachedJson) return null;
      try {
        console.log("[fetchEgyptGoldPrices] 304 Not Modified - reusing cached Daleelak feed");
        return JSON.parse(cachedJson) as EgyptGoldPrices;
      } catch {
        return null;
      }
    }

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

    const snapshot: EgyptGoldPrices = {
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

    // Persist the validators and the normalized snapshot in durable storage
    // (settings table) so conditional requests keep working across Vercel
    // serverless instances and process restarts. Never rely on process memory
    // for this: it is wiped between invocations.
    const etag = res.headers.get("etag");
    const lastModified = res.headers.get("last-modified");
    await Promise.all([
      setSetting("daleelak_feed_cached_json", JSON.stringify(snapshot)),
      etag ? setSetting("daleelak_feed_etag", etag) : Promise.resolve(),
      lastModified
        ? setSetting("daleelak_feed_last_modified", lastModified)
        : Promise.resolve(),
    ]);

    return snapshot;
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

export async function fetchMetalPrices(): Promise<MetalPrices | null> {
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

    try {
      await setSetting("international_metals_json", JSON.stringify({
        goldPerOzUsd,
        silverPerOzUsd,
        usdEgp: egp,
        updated_at: new Date().toISOString(),
        source: "fawazahmed0/currency-api + er-api fallback"
      }));
    } catch {}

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
    try {
      await setSetting("international_metals_json", JSON.stringify({
        goldPerOzUsd: 0,
        silverPerOzUsd: 0,
        usdEgp: egp,
        updated_at: new Date().toISOString(),
        source: "er-api (fallback; goldPerOzUsd unavailable)"
      }));
    } catch {}
    return { goldPerOzUsd: 0, silverPerOzUsd: 0, usdEgp: egp };
  } catch (e) {
    console.error("[fetchMetalPrices] Fallback API also failed:", {
      url: fallbackUrl,
      message: (e as Error).message,
      timestamp: new Date().toISOString(),
    });
  }

  try {
    const cached = await getSetting("international_metals_json");
    if (cached) return JSON.parse(cached) as { goldPerOzUsd: number; silverPerOzUsd: number; usdEgp: number };
  } catch {}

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

/* ------------------------------------------------------------------ */
/* Footer management                                                   */
/* ------------------------------------------------------------------ */

function rowToFooterSection(row: AnyRecord): FooterSection {
  return {
    id: Number(row.id),
    key: normalizeFooterSectionKey(row.key) ?? "quick_links",
    title_ar: String(row.title_ar ?? ""),
    title_en: String(row.title_en ?? ""),
    sort_order: Number(row.sort_order ?? 0),
    is_active: Number(row.is_active ?? 1),
    created_at: row.created_at as string | undefined,
    updated_at: row.updated_at as string | undefined,
  };
}

function rowToFooterLink(row: AnyRecord): FooterLink {
  return {
    id: Number(row.id),
    section_key: normalizeFooterSectionKey(row.section_key) ?? "quick_links",
    label_ar: String(row.label_ar ?? ""),
    label_en: String(row.label_en ?? ""),
    url: String(row.url ?? ""),
    icon: normalizeFooterIcon(row.icon),
    sort_order: Number(row.sort_order ?? 0),
    is_active: Number(row.is_active ?? 1),
    created_at: row.created_at as string | undefined,
    updated_at: row.updated_at as string | undefined,
  };
}

/**
 * First-run seed only.
 *
 * The marker prevents deleted links from reappearing after a restart, and the
 * count checks mean an existing installation is never overwritten. The seeded
 * destinations are exactly the ones the footer rendered before this feature,
 * plus the three section shells.
 */
export async function seedDefaultFooter(db: LibsqlClient): Promise<void> {
  const marker = await db.execute("SELECT value FROM settings WHERE key = 'footer_seed_v1'");
  if (marker.rows.length > 0) return;

  const sectionCount = await db.execute("SELECT COUNT(*) AS c FROM footer_sections");
  if (Number((sectionCount.rows[0] as AnyRecord | undefined)?.c ?? 0) === 0) {
    let order = 0;
    for (const meta of FOOTER_SECTION_META) {
      await db.execute(
        `INSERT INTO footer_sections (key, title_ar, title_en, sort_order, is_active)
         VALUES (?, ?, ?, ?, 1)`,
        [meta.key, meta.defaultTitleAr, meta.defaultTitleEn, order++]
      );
    }
  }

  const linkCount = await db.execute("SELECT COUNT(*) AS c FROM footer_links");
  if (Number((linkCount.rows[0] as AnyRecord | undefined)?.c ?? 0) === 0) {
    const nextOrder = new Map<string, number>();
    for (const link of DEFAULT_FOOTER_LINKS) {
      const order = nextOrder.get(link.section_key) ?? 0;
      nextOrder.set(link.section_key, order + 1);
      await db.execute(
        `INSERT INTO footer_links
           (section_key, label_ar, label_en, url, icon, sort_order, is_active)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          link.section_key,
          link.label_ar,
          link.label_en,
          link.url,
          normalizeFooterIcon(link.icon),
          order,
          link.is_active,
        ]
      );
    }
  }

  await db.execute(
    `INSERT INTO settings (key, value) VALUES ('footer_seed_v1', '1')
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  );
}

export async function listFooterSections(includeInactive = true): Promise<FooterSection[]> {
  await ensureInitialized();
  const db = getDb();
  const where = includeInactive ? "" : "WHERE is_active = 1";
  const result = await db.execute(
    `SELECT * FROM footer_sections ${where} ORDER BY sort_order ASC, id ASC`
  );
  return result.rows.map(rowToFooterSection);
}

export async function listFooterLinks(includeInactive = true): Promise<FooterLink[]> {
  await ensureInitialized();
  const db = getDb();
  const where = includeInactive ? "" : "WHERE is_active = 1";
  const result = await db.execute(
    `SELECT * FROM footer_links ${where} ORDER BY section_key ASC, sort_order ASC, id ASC`
  );
  return result.rows.map(rowToFooterLink);
}

/** Only enabled sections and enabled links in enabled sections leave the server. */
export async function getPublicFooter(): Promise<{
  sections: FooterSection[];
  links: FooterLink[];
}> {
  await ensureInitialized();
  const db = getDb();
  const [sectionsResult, linksResult] = await Promise.all([
    db.execute(
      "SELECT * FROM footer_sections WHERE is_active = 1 ORDER BY sort_order ASC, id ASC"
    ),
    db.execute(
      `SELECT l.* FROM footer_links l
       INNER JOIN footer_sections s ON s.key = l.section_key
       WHERE l.is_active = 1 AND s.is_active = 1
       ORDER BY l.sort_order ASC, l.id ASC`
    ),
  ]);
  return {
    sections: sectionsResult.rows.map(rowToFooterSection),
    links: linksResult.rows.map(rowToFooterLink),
  };
}

export async function createFooterLink(input: FooterLinkInput): Promise<number> {
  await ensureInitialized();
  const db = getDb();
  const sectionKey = normalizeFooterSectionKey(input.section_key) ?? "quick_links";
  const max = await db.execute(
    "SELECT COALESCE(MAX(sort_order), -1) AS m FROM footer_links WHERE section_key = ?",
    [sectionKey]
  );
  const nextOrder = Number((max.rows[0] as AnyRecord | undefined)?.m ?? -1) + 1;
  const result = await db.execute(
    `INSERT INTO footer_links
       (section_key, label_ar, label_en, url, icon, sort_order, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      sectionKey,
      input.label_ar,
      input.label_en,
      input.url,
      normalizeFooterIcon(input.icon),
      nextOrder,
      input.is_active,
    ]
  );
  return Number(result.lastInsertRowid);
}

export async function updateFooterLink(id: number, input: FooterLinkInput): Promise<void> {
  await ensureInitialized();
  const db = getDb();
  await db.execute(
    `UPDATE footer_links SET
       section_key = ?, label_ar = ?, label_en = ?, url = ?, icon = ?,
       is_active = ?, updated_at = datetime('now')
     WHERE id = ?`,
    [
      normalizeFooterSectionKey(input.section_key) ?? "quick_links",
      input.label_ar,
      input.label_en,
      input.url,
      normalizeFooterIcon(input.icon),
      input.is_active,
      id,
    ]
  );
}

export async function deleteFooterLink(id: number): Promise<void> {
  await ensureInitialized();
  const db = getDb();
  await db.execute("DELETE FROM footer_links WHERE id = ?", [id]);
}

export async function updateFooterSection(
  id: number,
  input: FooterSectionInput
): Promise<void> {
  await ensureInitialized();
  const db = getDb();
  await db.execute(
    `UPDATE footer_sections SET
       title_ar = ?, title_en = ?, is_active = ?, updated_at = datetime('now')
     WHERE id = ?`,
    [input.title_ar, input.title_en, input.is_active, id]
  );
}

/** Persists one section's display order. Scoped by section_key on purpose. */
export async function reorderFooterLinks(
  sectionKey: FooterSectionKey,
  orderedIds: number[]
): Promise<void> {
  await ensureInitialized();
  const db = getDb();
  let order = 0;
  for (const id of orderedIds) {
    await db.execute(
      `UPDATE footer_links SET sort_order = ?, updated_at = datetime('now')
       WHERE id = ? AND section_key = ?`,
      [order++, id, sectionKey]
    );
  }
}
