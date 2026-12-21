import { cookies } from "next/headers";
import { randomBytes } from "node:crypto";

/**
 * First-party device identity for the admin access log.
 *
 * The value is random — it is never derived from any browser attribute — so it
 * cannot fingerprint the machine; it only tells apart browsers that sign in to
 * the same account. It is httpOnly so page script can neither read nor forge
 * it, and it is scoped to this site (no Domain attribute).
 */
export const ADMIN_DEVICE_COOKIE = "gold_admin_device";

const VALID_DEVICE_ID = /^[A-Za-z0-9_-]{20,64}$/;

/** Returns the validated device id already stored in the request cookies. */
export function readDeviceId(raw: string | undefined): string {
  return raw && VALID_DEVICE_ID.test(raw) ? raw : "";
}

/**
 * Returns this browser's device id, minting and setting the cookie on first
 * use. Called at the top of the login routes so every outcome — including
 * rate-limited and CAPTCHA failures — is attributable to the same browser.
 *
 * Returns "" when cookies are unavailable (outside a request scope); login
 * then proceeds and the event is simply recorded without a device id.
 */
export async function ensureDeviceId(): Promise<string> {
  try {
    const store = await cookies();
    const existing = readDeviceId(store.get(ADMIN_DEVICE_COOKIE)?.value);
    if (existing) return existing;

    const deviceId = randomBytes(16).toString("base64url");
    store.set(ADMIN_DEVICE_COOKIE, deviceId, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
    return deviceId;
  } catch {
    return "";
  }
}
