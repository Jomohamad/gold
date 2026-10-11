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

/** Returns the first IP from x-forwarded-for or an empty string. */
export function getClientIp(request: NextRequest): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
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