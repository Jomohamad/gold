import { getDb, ensureInitialized } from "./db";

/**
 * Admin security / access log.
 *
 * Reuses the existing `security_audit_log` table rather than introducing a new
 * one. Rows record who attempted an admin action, from where, with which client,
 * and whether it succeeded. Passwords and tokens are never stored.
 */

export type AdminRoleName = "owner" | "admin" | "moderator";

export interface AdminLoginAttempt {
  email: string;
  role: AdminRoleName | null;
  ip: string;
  userAgent: string;
  success: boolean;
  reason: string;
  /** Random first-party device id from the login cookie, when available. */
  deviceId?: string;
}

/** Device bucket from a raw user-agent string. */
export function classifyDevice(ua: string): string {
  if (!ua) return "unknown";
  if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(ua)) return "tablet";
  if (/mobi|iphone|ipod|android|blackberry|iemobile|opera mini/i.test(ua)) return "mobile";
  if (/bot|crawler|spider|crawling|slurp|bingpreview/i.test(ua)) return "bot";
  return "desktop";
}

/** Browser bucket from a raw user-agent string. */
export function classifyBrowser(ua: string): string {
  if (!ua) return "unknown";
  if (/edg\//i.test(ua)) return "edge";
  if (/opr\/|opera/i.test(ua)) return "opera";
  if (/samsungbrowser/i.test(ua)) return "samsung";
  if (/firefox|fxios/i.test(ua)) return "firefox";
  if (/chrome|crios/i.test(ua)) return "chrome";
  if (/safari/i.test(ua)) return "safari";
  if (/msie|trident/i.test(ua)) return "ie";
  return "other";
}

/** Operating-system bucket from a raw user-agent string. */
export function classifyOs(ua: string): string {
  if (!ua) return "unknown";
  if (/windows/i.test(ua)) return "windows";
  if (/android/i.test(ua)) return "android";
  if (/(iphone|ipad|ipod|ios)/i.test(ua)) return "ios";
  if (/mac os x|macintosh/i.test(ua)) return "macos";
  if (/cros/i.test(ua)) return "chromeos";
  if (/linux/i.test(ua)) return "linux";
  return "other";
}

/** Truncate a user-agent to a storable, bounded length. */
function cleanUserAgent(ua: string): string {
  return ua.replace(/\s+/g, " ").trim().slice(0, 300);
}

const SECRET_METADATA_KEY = /password|passwd|secret|token|hash|cookie|authorization|credential/i;

/**
 * Serializes non-secret metadata. Callers must already avoid credentials, and
 * this second layer strips any key that looks like secret material so a future
 * caller cannot accidentally persist a token or password in the audit log.
 */
function cleanMetadata(metadata: Record<string, unknown> | undefined): string {
  if (!metadata) return "{}";
  const safe: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (SECRET_METADATA_KEY.test(key)) continue;
    if (value === undefined || typeof value === "function" || typeof value === "symbol") continue;
    if (typeof value === "string") {
      safe[key] = value.slice(0, 300);
    } else if (typeof value === "number" || typeof value === "boolean" || value === null) {
      safe[key] = value;
    } else if (Array.isArray(value)) {
      safe[key] = value
        .filter((item) => typeof item === "string" || typeof item === "number" || typeof item === "boolean")
        .slice(0, 40)
        .map((item) => (typeof item === "string" ? item.slice(0, 120) : item));
    }
  }
  try {
    return JSON.stringify(safe).slice(0, 4000);
  } catch {
    return "{}";
  }
}

/**
 * Appends one security event. Never throws into the caller: an audit-log
 * failure must not turn a successful login into an error.
 */
export async function recordSecurityEvent(params: {
  eventType: string;
  actor: string;
  role?: AdminRoleName | null;
  ip?: string;
  userAgent?: string;
  success?: boolean;
  reason?: string;
  target?: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  try {
    await ensureInitialized();
    const db = getDb();
    const ua = cleanUserAgent(params.userAgent || "");
    await db.execute(
      `INSERT INTO security_audit_log
         (event_type, actor, target, role, ip_address, user_agent, device, browser, os, success, reason, metadata_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        params.eventType,
        String(params.actor || "").slice(0, 320),
        String(params.target || "").slice(0, 320),
        params.role ?? "",
        String(params.ip || "").slice(0, 64),
        ua,
        classifyDevice(ua),
        classifyBrowser(ua),
        classifyOs(ua),
        params.success ? 1 : 0,
        String(params.reason || "").slice(0, 120),
        cleanMetadata(params.metadata),
      ]
    );
  } catch (error) {
    console.error("[audit] failed to record security event:", error);
  }
}

/**
 * In-process recent-denial cache. A client retrying a forbidden request must not
 * be able to turn the audit log into a write-amplification vector, so the same
 * actor/permission/target combination is logged at most once per minute.
 * Entries hold no secret material (actor, permission name, path).
 */
const recentDenials = new Map<string, number>();
const DENIAL_LOG_WINDOW_MS = 60_000;
const DENIAL_CACHE_MAX = 500;

/**
 * Records an authenticated request that was refused for lack of permission.
 * Never throws: a logging failure must not change the 403 the caller receives.
 * Passwords, tokens, cookies and request bodies are never passed here.
 */
export async function recordAccessDenied(params: {
  actor: string;
  role: AdminRoleName | null;
  permission: string;
  target: string;
  ip?: string;
  userAgent?: string;
}): Promise<void> {
  try {
    const key = `${params.actor}|${params.permission}|${params.target}`;
    const now = Date.now();

    if (recentDenials.size > DENIAL_CACHE_MAX) recentDenials.clear();
    const last = recentDenials.get(key);
    if (last !== undefined && now - last < DENIAL_LOG_WINDOW_MS) return;
    recentDenials.set(key, now);

    await recordSecurityEvent({
      eventType: "access_denied",
      actor: params.actor,
      role: params.role,
      ip: params.ip,
      userAgent: params.userAgent,
      success: false,
      reason: `permission:${params.permission}`,
      target: params.target,
    });
  } catch {
    // recordSecurityEvent already swallows errors; this is belt-and-braces.
  }
}

/**
 * Checks whether this browser has ever completed a sign-in for this account.
 * Read-only: a failed attempt must never mark the device as known.
 */
async function deviceSeen(email: string, deviceId: string): Promise<boolean | null> {
  try {
    await ensureInitialized();
    const db = getDb();
    const result = await db.execute(
      "SELECT 1 AS seen FROM admin_login_devices WHERE device_id = ? AND email = ? LIMIT 1",
      [deviceId, email]
    );
    return result.rows.length > 0;
  } catch (error) {
    console.error("[audit] device lookup failed:", error);
    return null;
  }
}

/**
 * Marks this browser as known for this account after a successful sign-in.
 * Returns true when the device was seen for the first time, false when it was
 * already known, and null when the bookkeeping could not run.
 */
async function markDeviceSeen(email: string, deviceId: string): Promise<boolean | null> {
  try {
    await ensureInitialized();
    const db = getDb();
    const inserted = await db.execute(
      "INSERT OR IGNORE INTO admin_login_devices (device_id, email) VALUES (?, ?)",
      [deviceId, email]
    );
    if (inserted.rowsAffected > 0) return true;
    await db.execute(
      "UPDATE admin_login_devices SET last_seen_at = datetime('now') WHERE device_id = ? AND email = ?",
      [deviceId, email]
    );
    return false;
  } catch (error) {
    console.error("[audit] device bookkeeping failed:", error);
    return null;
  }
}

/** Records an admin sign-in attempt (success or failure). */
export async function recordAdminLoginAttempt(
  attempt: AdminLoginAttempt
): Promise<void> {
  const metadata: Record<string, unknown> = {};
  const deviceId = (attempt.deviceId || "").trim();
  const email = String(attempt.email || "").trim().toLowerCase();

  if (deviceId) {
    metadata.device_id = deviceId;
    if (email) {
      // Success marks the browser as known; failure only checks, so a failed
      // attempt can never pre-burn the "new device" signal of a real sign-in.
      const newDevice = attempt.success
        ? await markDeviceSeen(email, deviceId)
        : await deviceSeen(email, deviceId);
      if (newDevice !== null) metadata.new_device = newDevice;
    }
  }

  await recordSecurityEvent({
    eventType: "admin_login",
    actor: attempt.email,
    role: attempt.role,
    ip: attempt.ip,
    userAgent: attempt.userAgent,
    success: attempt.success,
    reason: attempt.reason,
    metadata: Object.keys(metadata).length > 0 ? metadata : undefined,
  });
}

export interface AccessLogRow {
  id: number;
  event_type: string;
  actor: string;
  target: string;
  role: string;
  ip_address: string;
  device: string;
  browser: string;
  os: string;
  user_agent: string;
  success: number;
  reason: string;
  metadata_json: string;
  created_at: string;
}

/** Reads the most recent access-log entries for the admin panel. */
export async function listSecurityEvents(
  limit = 100,
  eventType?: string
): Promise<AccessLogRow[]> {
  await ensureInitialized();
  const db = getDb();
  const capped = Math.min(Math.max(Number(limit) || 100, 1), 500);

  const columns = `id, event_type, actor, target, role, ip_address, device, browser, os,
              user_agent, success, reason, metadata_json, created_at`;

  if (eventType) {
    const result = await db.execute(
      `SELECT ${columns} FROM security_audit_log WHERE event_type = ? ORDER BY id DESC LIMIT ?`,
      [eventType, capped]
    );
    return result.rows as unknown as AccessLogRow[];
  }

  const result = await db.execute(
    `SELECT ${columns} FROM security_audit_log ORDER BY id DESC LIMIT ?`,
    [capped]
  );
  return result.rows as unknown as AccessLogRow[];
}

export type SecurityLogTab = "success" | "failed" | "all";

export interface SecurityEventFilters {
  /** The two login tabs plus the complete log. Defaults to "all". */
  tab?: SecurityLogTab;
  /** Free-text match on actor, target or IP address. */
  q?: string;
  /** Inclusive UTC lower bound, `YYYY-MM-DD HH:MM:SS`. */
  from?: string;
  /** Inclusive UTC upper bound, `YYYY-MM-DD HH:MM:SS`. */
  to?: string;
  /** Exact role match (owner | admin | moderator). */
  role?: string;
  page?: number;
  limit?: number;
}

/** One row as returned to the admin UI: metadata is mapped to typed fields. */
export interface SecurityLogEntryView {
  id: number;
  event_type: string;
  actor: string;
  target: string;
  role: string;
  ip_address: string;
  device: string;
  browser: string;
  os: string;
  user_agent: string;
  success: number;
  reason: string;
  /** Random first-party device id, when the event carried one. */
  device_id: string | null;
  /** True when this browser had never completed a sign-in for this account. */
  new_device: boolean | null;
  created_at: string;
}

export interface SecurityEventPage {
  entries: SecurityLogEntryView[];
  /** Total for the *active* tab (drives pagination). */
  total: number;
  /** admin_login successes matching the shared (q/from/to/role) filters. */
  successCount: number;
  /** admin_login failures matching the shared (q/from/to/role) filters. */
  failedCount: number;
  /** Every event matching the shared filters, ignoring the tab. */
  allCount: number;
  page: number;
  limit: number;
}

const STAMP_RE = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/;

function validStamp(value: string | undefined): string | null {
  const raw = String(value || "").trim();
  if (!raw) return null;
  const normalized = raw.replace("T", " ").slice(0, 19);
  return STAMP_RE.test(normalized) ? normalized : null;
}

/**
 * Reads one page of the access log with the filters the admin UI exposes.
 *
 * The success/failed counts are computed with the same shared filters but
 * without the tab condition, so the two tabs can show their totals side by
 * side. `metadata_json` never leaves this function: only the typed
 * `device_id` / `new_device` fields are surfaced.
 */
export async function querySecurityEvents(
  filters: SecurityEventFilters = {}
): Promise<SecurityEventPage> {
  await ensureInitialized();
  const db = getDb();

  const page = Math.max(1, Math.floor(Number(filters.page) || 1));
  const limit = Math.min(200, Math.max(1, Math.floor(Number(filters.limit) || 50)));

  const shared: string[] = [];
  const sharedArgs: Array<string | number> = [];

  const q = String(filters.q || "").trim().slice(0, 200);
  if (q) {
    // Escape LIKE wildcards so a literal % or _ is matched as itself.
    const escaped = q.replace(/[\\%_]/g, (c) => `\\${c}`);
    shared.push(
      "(actor LIKE ? ESCAPE '\\' OR target LIKE ? ESCAPE '\\' OR ip_address LIKE ? ESCAPE '\\')"
    );
    sharedArgs.push(`%${escaped}%`, `%${escaped}%`, `%${escaped}%`);
  }
  const from = validStamp(filters.from);
  if (from) {
    shared.push("created_at >= ?");
    sharedArgs.push(from);
  }
  const to = validStamp(filters.to);
  if (to) {
    shared.push("created_at <= ?");
    sharedArgs.push(to);
  }
  const role = String(filters.role || "");
  if (role === "owner" || role === "admin" || role === "moderator") {
    shared.push("role = ?");
    sharedArgs.push(role);
  }

  const whereOf = (extra: string[], extraArgs: Array<string | number>) => {
    const all = [...shared, ...extra];
    return {
      sql: all.length ? `WHERE ${all.join(" AND ")}` : "",
      args: [...sharedArgs, ...extraArgs],
    };
  };

  const tab: SecurityLogTab =
    filters.tab === "success" || filters.tab === "failed" ? filters.tab : "all";
  const tabWhere = whereOf(
    tab === "all" ? [] : ["event_type = ?", "success = ?"],
    tab === "all" ? [] : ["admin_login", tab === "success" ? 1 : 0]
  );
  const successWhere = whereOf(
    ["event_type = ?", "success = ?"],
    ["admin_login", 1]
  );
  const failedWhere = whereOf(
    ["event_type = ?", "success = ?"],
    ["admin_login", 0]
  );
  const allWhere = whereOf([], []);

  const columns = `id, event_type, actor, target, role, ip_address, device, browser, os,
              user_agent, success, reason, metadata_json, created_at`;

  const [rowsResult, totalResult, successResult, failedResult, allResult] = await Promise.all([
    db.execute(
      `SELECT ${columns} FROM security_audit_log ${tabWhere.sql}
        ORDER BY id DESC LIMIT ? OFFSET ?`,
      [...tabWhere.args, limit, (page - 1) * limit]
    ),
    db.execute(`SELECT COUNT(*) AS c FROM security_audit_log ${tabWhere.sql}`, tabWhere.args),
    db.execute(`SELECT COUNT(*) AS c FROM security_audit_log ${successWhere.sql}`, successWhere.args),
    db.execute(`SELECT COUNT(*) AS c FROM security_audit_log ${failedWhere.sql}`, failedWhere.args),
    db.execute(`SELECT COUNT(*) AS c FROM security_audit_log ${allWhere.sql}`, allWhere.args),
  ]);

  const entries = rowsResult.rows.map((row): SecurityLogEntryView => {
    const r = row as unknown as AccessLogRow;
    let deviceId: string | null = null;
    let newDevice: boolean | null = null;
    try {
      const meta = JSON.parse(r.metadata_json || "{}") as Record<string, unknown>;
      if (typeof meta.device_id === "string" && meta.device_id) deviceId = meta.device_id;
      if (typeof meta.new_device === "boolean") newDevice = meta.new_device;
    } catch {
      // A malformed metadata blob must not break the log view.
    }
    return {
      id: r.id,
      event_type: r.event_type,
      actor: r.actor,
      target: r.target,
      role: r.role,
      ip_address: r.ip_address,
      device: r.device,
      browser: r.browser,
      os: r.os,
      user_agent: r.user_agent,
      success: r.success,
      reason: r.reason,
      device_id: deviceId,
      new_device: newDevice,
      created_at: r.created_at,
    };
  });

  const countOf = (result: { rows: unknown[] }) =>
    Number((result.rows[0] as { c?: unknown } | undefined)?.c ?? 0);

  return {
    entries,
    total: countOf(totalResult),
    successCount: countOf(successResult),
    failedCount: countOf(failedResult),
    allCount: countOf(allResult),
    page,
    limit,
  };
}