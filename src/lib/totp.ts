import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

/**
 * Minimal RFC 6238 TOTP implementation using only node:crypto (no new
 * dependencies): HMAC-SHA1, base32 secrets, 6-digit codes, 30-second periods.
 * Keyed so tests can pass a fixed `now` and stay deterministic.
 */

const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** Random base32 secret (no padding). Default 160 bits, as RFC 4226 suggests. */
export function randomBase32Secret(bytes = 20): string {
  return encodeBase32(randomBytes(bytes));
}

export function encodeBase32(input: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let output = "";
  for (const byte of input) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function decodeBase32(input: string): Buffer {
  const clean = input.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index === -1) continue;
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export interface TotpOptions {
  /** Milliseconds since epoch. Defaults to `Date.now()`. */
  now?: number;
  period?: number;
  digits?: number;
}

/** RFC 6238 HOTP-based code for a base32 secret at the given time. */
export function totpToken(secret: string, options: TotpOptions = {}): string {
  const period = options.period ?? 30;
  const digits = options.digits ?? 6;
  const now = options.now ?? Date.now();

  const counter = Math.floor(now / 1000 / period);
  const key = decodeBase32(secret);

  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));

  const digest = createHmac("sha1", key).update(message).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    (digest[offset + 1] << 16) |
    (digest[offset + 2] << 8) |
    digest[offset + 3];

  const code = binary % 10 ** digits;
  return code.toString().padStart(digits, "0");
}

/**
 * Verifies a code allowing ±`window` steps around the current period, so small
 * client/skew tolerance is supported but the practical brute-force surface stays
 * tiny. Comparison is constant-time.
 */
export function verifyTotp(secret: string, token: string, options: TotpOptions & { window?: number } = {}): boolean {
  const window = options.window ?? 1;
  const period = options.period ?? 30;
  const digits = options.digits ?? 6;
  const now = options.now ?? Date.now();

  const normalized = String(token).replace(/\s+/g, "");
  if (!/^\d{4,10}$/.test(normalized)) return false;

  for (let offset = -window; offset <= window; offset += 1) {
    const candidate = totpToken(secret, { now: now + offset * period * 1000, period, digits });
    const a = Buffer.from(candidate);
    const b = Buffer.from(normalized);
    if (a.length === b.length && timingSafeEqual(a, b)) return true;
  }
  return false;
}