import { timingSafeEqual } from "crypto";

/**
 * Constant-time string comparison for secret material (tokens, passwords, cron
 * secrets). Plain `===` and `!==` short-circuit on the first differing byte,
 * which leaks the length and prefix of the secret through timing.
 */
export function safeEqual(a: string, b: string | undefined): boolean {
  if (typeof b !== "string") return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");

  if (bufA.length !== bufB.length) {
    // Compare something of equal length anyway so a length mismatch is not
    // measurably faster than a same-length mismatch.
    timingSafeEqual(bufA, bufA);
    return false;
  }

  return timingSafeEqual(bufA, bufB);
}
