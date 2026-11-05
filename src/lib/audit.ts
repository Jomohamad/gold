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

/** Records an admin sign-in attempt (success or failure). */
export async function recordAdminLoginAttempt(
  attempt: AdminLoginAttempt
): Promise<void> {
  await recordSecurityEvent({
    eventType: "admin_login",
    actor: attempt.email,
    role: attempt.role,
    ip: attempt.ip,
    userAgent: attempt.userAgent,
    success: attempt.success,
    reason: attempt.reason,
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