/**
 * Avatar upload validation.
 *
 * The browser-declared MIME type and filename are never trusted. The bytes are
 * inspected directly, and the declared type must agree with what the bytes
 * actually are. SVG is deliberately not accepted: it can carry script and would
 * execute when opened directly.
 */

export const AVATAR_MAX_BYTES = 2 * 1024 * 1024;

export const AVATAR_ALLOWED_MIMES = ["image/jpeg", "image/png", "image/webp"] as const;

export type AvatarMime = (typeof AVATAR_ALLOWED_MIMES)[number];

export type AvatarValidation =
  | { ok: true; mime: AvatarMime }
  | { ok: false; error: string };

/** Returns the image format actually encoded in the bytes, or null. */
export function detectAvatarMime(bytes: Uint8Array): AvatarMime | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 && // R
    bytes[1] === 0x49 && // I
    bytes[2] === 0x46 && // F
    bytes[3] === 0x46 && // F
    bytes[8] === 0x57 && // W
    bytes[9] === 0x45 && // E
    bytes[10] === 0x42 && // B
    bytes[11] === 0x50 // P
  ) {
    return "image/webp";
  }
  return null;
}

/** Validates size, declared MIME type and the real bytes before storage. */
export function validateAvatarUpload(
  bytes: Uint8Array,
  declaredMime: string
): AvatarValidation {
  if (bytes.length === 0) {
    return { ok: false, error: "The selected file is empty." };
  }
  if (bytes.length > AVATAR_MAX_BYTES) {
    return {
      ok: false,
      error: "The image is too large. Choose an image smaller than 2 MB.",
    };
  }

  const declared = declaredMime.toLowerCase().split(";")[0].trim();
  if (!(AVATAR_ALLOWED_MIMES as readonly string[]).includes(declared)) {
    return { ok: false, error: "Avatar must be a PNG, JPEG or WebP image." };
  }

  const actual = detectAvatarMime(bytes);
  if (!actual) {
    return { ok: false, error: "The selected file is not a valid PNG, JPEG or WebP image." };
  }
  if (actual !== declared) {
    return { ok: false, error: "The image type does not match its contents." };
  }
  return { ok: true, mime: actual };
}
