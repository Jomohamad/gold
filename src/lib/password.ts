import { createHash, randomBytes, scryptSync, timingSafeEqual } from "crypto";

/**
 * Returns "salt:hash" so each password gets a unique salt and the raw value is
 * never persisted. scrypt is the built-in (no-dependency) KDF used here.
 */
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hash] = stored.split(":");
  if (!salt || !hash) return false;
  try {
    const candidate = scryptSync(password, salt, 64);
    const expected = Buffer.from(hash, "hex");
    return candidate.length === expected.length && timingSafeEqual(candidate, expected);
  } catch {
    return false;
  }
}

export function generateNonce(bytes = 24): string {
  return randomBytes(bytes).toString("hex");
}

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** Admin password policy, defined once so every entry point enforces the same rule. */
export const PASSWORD_MIN_LENGTH = 8;

export interface PasswordCheck {
  ok: boolean;
  error?: string;
}

export function validatePasswordStrength(password: string): PasswordCheck {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return {
      ok: false,
      error: `Password must be at least ${PASSWORD_MIN_LENGTH} characters and include letters and numbers.`,
    };
  }
  if (!/[a-zA-Z]/.test(password)) {
    return { ok: false, error: "Password must include letters and numbers." };
  }
  if (!/[0-9]/.test(password)) {
    return { ok: false, error: "Password must include letters and numbers." };
  }
  return { ok: true };
}