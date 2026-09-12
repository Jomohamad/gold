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