import { createHash } from "node:crypto";

/**
 * Password breach check against the Have I Been Pwned API using k-anonymity:
 * only the first five hex characters of the password's SHA-1 hash are sent, so
 * the full password (or its full hash) never leaves this server.
 *
 * Deliberately FAILS OPEN on any network/API error: registration or a password
 * change must not be blocked by an outage of a third-party service. The
 * strength policy in `./password` still applies regardless. Nothing here is
 * cached and no request input is logged.
 */

const PWNED_RANGE_URL = "https://api.pwnedpasswords.com/range/";

export interface BreachCheckResult {
  /** True when the password is in known breaches. */
  breached: boolean;
  /** Verbatim breach count (0 when unknown/unreachable). */
  count: number;
  /** Set when the check could not be performed (network failure). */
  unavailable?: boolean;
}

/**
 * Returns an error message when the password appears in known breaches, or
 * `null` when it is safe OR the check could not run (fail-open). Never throws.
 */
export async function breachErrorForPassword(password: string): Promise<string | null> {
  const result = await checkPasswordBreached(password);
  if (!result.breached) return null;
  return (
    "This password has appeared in known data breaches. " +
    `It was used ${
      result.count > 0 ? result.count.toLocaleString("en-US") + " times" : "multiple times"
    } before, so it cannot be chosen here. Pick a unique password.`
  );
}

/** k-anonymity range query. Returns {breached:false} on any failure (fail-open). */
export async function checkPasswordBreached(password: string): Promise<BreachCheckResult> {
  try {
    const hash = createHash("sha1").update(String(password)).digest("hex").toUpperCase();
    const prefix = hash.slice(0, 5);
    const suffix = hash.slice(5);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    let response: Response;
    try {
      response = await fetch(`${PWNED_RANGE_URL}${prefix}`, {
        headers: {
          // Encourages the API to include its padding response (anti-hashcat).
          "Add-Padding": "true",
          "User-Agent": "gold-prices-mfa-hardening",
        },
        cache: "no-store",
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    if (!response.ok) {
      return { breached: false, count: 0, unavailable: true };
    }

    const body = await response.text();
    let count = 0;
    // Format: <SUFFIX>:<COUNT> lines (empty line for explicit padding).
    for (const line of body.split(/\r?\n/)) {
      const colonIndex = line.indexOf(":");
      if (colonIndex === -1) continue;
      if (line.slice(0, colonIndex) === suffix) {
        count = Number(line.slice(colonIndex + 1)) || 0;
        break;
      }
    }

    return { breached: count > 0, count };
  } catch {
    // Fail open: connectivity or API issues must never lock a user out of their
    // own registration or password choice.
    return { breached: false, count: 0, unavailable: true };
  }
}