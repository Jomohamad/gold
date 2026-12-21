import { createHash } from "node:crypto";
import { type NextRequest } from "next/server";

const buckets = new Map<string, { count: number; resetAt: number }>();

let lastCleanup = 0;

/**
 * Simple sliding-window rate limiter stored in-memory.  Returns `true` when
 * the request is allowed and `false` when the limit has been exceeded.
 */
export function checkRateLimit(
  key: string,
  max: number,
  windowMs: number
): boolean {
  const now = Date.now();

  // Lazy cleanup: evict expired buckets every 10 000 ms.
  if (now - lastCleanup > 10_000) {
    lastCleanup = now;
    for (const [k, b] of buckets.entries()) {
      if (b.resetAt <= now) buckets.delete(k);
    }
  }

  const bucket = buckets.get(key);

  if (!bucket || bucket.resetAt <= now) {
    buckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }

  bucket.count += 1;
  return bucket.count <= max;
}

/** Strips brackets, a trailing IPv4 port and an IPv6 zone id, and lowercases. */
function normalizeCandidate(raw: string): string {
  let value = raw.trim();
  if (!value) return "";
  if (value.startsWith("[")) {
    const end = value.indexOf("]");
    value = end > 0 ? value.slice(1, end) : value;
  } else if (/^\d{1,3}(?:\.\d{1,3}){3}:\d+$/.test(value)) {
    value = value.slice(0, value.lastIndexOf(":"));
  }
  const zone = value.indexOf("%");
  if (zone > 0) value = value.slice(0, zone);
  return value.toLowerCase();
}

/** True for an IPv4 address that is routable on the public internet. */
function isPublicIpv4(ip: string): boolean {
  const parts = ip.split(".");
  if (parts.length !== 4) return false;
  const nums = parts.map(Number);
  if (nums.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false;
  const [a, b] = nums;
  if (a === 0 || a === 10 || a === 127) return false; // "this network", private, loopback
  if (a === 169 && b === 254) return false; // link-local
  if (a === 172 && b >= 16 && b <= 31) return false; // private
  if (a === 192 && b === 168) return false; // private
  if (a === 192 && b === 0 && nums[2] === 0) return false; // IETF protocol assignments
  if (a === 100 && b >= 64 && b <= 127) return false; // carrier-grade NAT
  if (a === 198 && (b === 18 || b === 19)) return false; // benchmarking
  if (a >= 224) return false; // multicast, reserved, broadcast
  return true;
}

/** True for a public (non-internal) IPv4 or IPv6 address. */
function isPublicIp(candidate: string): boolean {
  const ip = normalizeCandidate(candidate);
  if (!ip) return false;
  if (ip.includes(":")) {
    const mapped = ip.match(/^(?:::ffff:|::)(\d{1,3}(?:\.\d{1,3}){3})$/);
    if (mapped) return isPublicIpv4(mapped[1]);
    if (ip === "::" || ip === "::1") return false;
    const head = ip.split(":")[0];
    if (/^f[cd]/.test(head)) return false; // unique local fc00::/7
    if (/^fe[89ab]/.test(head)) return false; // link-local fe80::/10
    if (head.startsWith("ff")) return false; // multicast
    return true;
  }
  return isPublicIpv4(ip);
}

/**
 * Resolves the caller's public IP from trusted proxy headers only.
 *
 * Proxies append the address they observed to the right of `X-Forwarded-For`,
 * so the right-most entry is the only value written by the trusted layer —
 * every entry to its left was supplied by the client and is ignored. When the
 * proxy exposes only `x-real-ip` it is used as a fallback. Private, loopback
 * and link-local results are dropped rather than recorded: they are this
 * server's own address, not a public caller. Returns "" when no trusted header
 * yields a public address (e.g. a direct local connection), so the log never
 * stores a spoofable or meaningless value.
 */
export function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) {
    const entries = forwarded.split(",");
    const candidate = normalizeCandidate(entries[entries.length - 1]);
    return isPublicIp(candidate) ? candidate : "";
  }
  const realIp = request.headers.get("x-real-ip");
  if (realIp) {
    const candidate = normalizeCandidate(realIp);
    return isPublicIp(candidate) ? candidate : "";
  }
  return "";
}

/**
 * Serverless-safe rate limiter backed by the `rate_limit_hits` table.
 *
 * `checkRateLimit` above is per-process, so on Vercel every function instance
 * gets its own empty map and the real limit is roughly the instance count. This
 * variant counts in the database, so the limit is the same from every instance.
 * The key is hashed before it is stored, so no IP address or email is persisted.
 *
 * It fails open on a database error: a limiter outage must never take the site
 * down, and every endpoint using it also validates input server-side.
 */
export async function checkDurableRateLimit(
  key: string,
  max: number,
  windowMs: number
): Promise<boolean> {
  try {
    const { getDb, ensureInitialized } = await import("./db");
    await ensureInitialized();
    const db = getDb();

    const hitKey = createHash("sha256").update(key).digest("hex").slice(0, 48);
    const now = Date.now();

    const result = await db.execute(
      "SELECT hits, reset_at FROM rate_limit_hits WHERE hit_key = ?",
      [hitKey]
    );
    const row = result.rows[0] as Record<string, unknown> | undefined;

    if (!row || Number(row.reset_at ?? 0) <= now) {
      await db.execute(
        `INSERT INTO rate_limit_hits (hit_key, hits, reset_at) VALUES (?, 1, ?)
         ON CONFLICT(hit_key) DO UPDATE SET hits = 1, reset_at = excluded.reset_at`,
        [hitKey, now + windowMs]
      );
      return true;
    }

    const hits = Number(row.hits ?? 0) + 1;
    await db.execute("UPDATE rate_limit_hits SET hits = ? WHERE hit_key = ?", [hits, hitKey]);
    return hits <= max;
  } catch (error) {
    console.error("durable rate limit error:", error);
    return true;
  }
}

/**
 * Resets the stored buckets for the given keys. Called after a successful
 * login so the failed-attempt counters for that IP and account restart at zero.
 * Deletion is idempotent and fails open (a failed reset never blocks a login).
 */
export async function resetDurableRateLimit(...keys: string[]): Promise<void> {
  try {
    const { getDb, ensureInitialized } = await import("./db");
    await ensureInitialized();
    const db = getDb();
    const hashed = keys.map((key) => createHash("sha256").update(key).digest("hex").slice(0, 48));
    if (hashed.length === 0) return;
    await db.execute(
      `DELETE FROM rate_limit_hits WHERE hit_key IN (${hashed.map(() => "?").join(", ")})`,
      hashed
    );
  } catch (error) {
    console.error("durable rate limit reset error:", error);
  }
}

/**
 * Records one failed attempt (registration failure, failed login, invalid MFA
 * code, ...) against a key. Powers both adaptive CAPTCHA and, combined with
 * `resetDurableRateLimit`, the reset-on-success requirement.
 */
export async function recordDurableHit(key: string, windowMs: number): Promise<void> {
  try {
    const { getDb, ensureInitialized } = await import("./db");
    await ensureInitialized();
    const db = getDb();

    const hitKey = createHash("sha256").update(key).digest("hex").slice(0, 48);
    const now = Date.now();
    await db.execute(
      `INSERT INTO rate_limit_hits (hit_key, hits, reset_at) VALUES (?, 1, ?)
       ON CONFLICT(hit_key) DO UPDATE SET
         hits = CASE WHEN reset_at > ? THEN hits + 1 ELSE 1 END,
         reset_at = CASE WHEN reset_at > ? THEN reset_at ELSE ? END`,
      [hitKey, now + windowMs, now, now, now + windowMs]
    );
  } catch (error) {
    console.error("durable rate limit record error:", error);
  }
}

/** Current stored hit count for a key without mutating it. */
export async function countDurableHits(key: string): Promise<number> {
  try {
    const { getDb, ensureInitialized } = await import("./db");
    await ensureInitialized();
    const db = getDb();
    const hitKey = createHash("sha256").update(key).digest("hex").slice(0, 48);
    const result = await db.execute(
      "SELECT hits, reset_at FROM rate_limit_hits WHERE hit_key = ?",
      [hitKey]
    );
    const row = result.rows[0] as Record<string, unknown> | undefined;
    if (!row || Number(row.reset_at ?? 0) <= Date.now()) return 0;
    return Number(row.hits ?? 0);
  } catch (error) {
    console.error("durable rate limit count error:", error);
    return 0;
  }
}

/**
 * Adaptive human-verification gate. Returns `true` when the failed-attempt
 * counters for this key reached `threshold`, i.e. the next attempt must present
 * a valid CAPTCHA. A clean counter (no failures yet) returns `false`, so the
 * FIRST attempt is never blocked by a CAPTCHA.
 */
export async function shouldRequireTurnstile(
  key: string,
  threshold: number,
  _windowMs: number
): Promise<boolean> {
  try {
    return (await countDurableHits(key)) >= Math.max(threshold, 1);
  } catch (error) {
    console.error("turnstile gate error:", error);
    return false;
  }
}