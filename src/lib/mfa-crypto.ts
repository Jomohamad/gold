import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";

/**
 * MFA secret encryption: AES-256-GCM, secrets encrypted at rest.
 *
 * The encryption key comes from `ADMIN_MFA_SECRET_KEY`. In production the
 * startup guard in `src/lib/env.ts` requires it, so owner MFA can never be
 * silently stored under a guessable key. In development a key derived from
 * `JWT_SECRET` is used so the feature keeps working without an extra variable;
 * the production guard is what actually protects deployed data.
 */

const IS_PRODUCTION = process.env.NODE_ENV === "production";

function secretKeyMaterial(): string {
  const key = process.env.ADMIN_MFA_SECRET_KEY;
  if (key && key.trim().length > 0) return key.trim();
  if (IS_PRODUCTION) {
    throw new Error(
      "ADMIN_MFA_SECRET_KEY is not configured. TOTP secrets cannot be encrypted, so MFA must refuse to work. Set a 64-character hex value in the environment."
    );
  }
  const fallback = process.env.JWT_SECRET || "unsafe-development-mfa-key";
  console.warn(
    "[mfa] ADMIN_MFA_SECRET_KEY is not set; deriving an encryption key from JWT_SECRET for development only."
  );
  return fallback;
}

/** 32-byte AES-256 key. A 64-char hex value is used directly; anything else is hashed. */
function mfaEncryptionKey(): Buffer {
  const material = secretKeyMaterial();
  if (/^[0-9a-fA-F]{64}$/.test(material)) return Buffer.from(material, "hex");
  return createHash("sha256").update(material).digest();
}

/** Encrypts a plaintext TOTP secret. Stored payload: `iv:tag:ciphertext` (hex). */
export function encryptSecret(plaintext: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", mfaEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

/** Decrypts a payload from `encryptSecret`, or `null` on any failure (never throws). */
export function decryptSecret(payload: string): string | null {
  try {
    const [ivHex, tagHex, dataHex] = payload.split(":");
    if (!ivHex || !tagHex || !dataHex) return null;
    const decipher = createDecipheriv(
      "aes-256-gcm",
      mfaEncryptionKey(),
      Buffer.from(ivHex, "hex")
    );
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    return Buffer.concat([
      decipher.update(Buffer.from(dataHex, "hex")),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return null;
  }
}