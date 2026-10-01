const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

const IS_PRODUCTION = process.env.NODE_ENV === "production";

export interface TurnstileVerifyResult {
  configured: boolean;
  ok: boolean;
  error?: string;
}

export function isTurnstileConfigured(): boolean {
  return Boolean(process.env.TURNSTILE_SECRET_KEY);
}

/**
 * Verifies a Cloudflare Turnstile token server-side using Cloudflare's
 * official siteverify endpoint. The secret key is only ever read here on the
 * server and is never exposed to the client.
 *
 * - If Turnstile is not configured (no secret set) the flow is SKIPPED so local
 *   development keeps working. In production this is fatal instead: the startup
 *   guard in src/instrumentation.ts refuses to boot without the key, because
 *   silently skipping verification would leave every protected endpoint open to
 *   bots. The check below is the in-request backstop.
 * - If a token is missing or invalid while Turnstile IS configured, the flow
 *   is rejected (fail-closed).
 */
export async function verifyTurnstileToken(
  token: string | null | undefined,
  remoteIp?: string
): Promise<TurnstileVerifyResult> {
  if (!isTurnstileConfigured()) {
    if (IS_PRODUCTION) {
      console.error(
        "[turnstile] TURNSTILE_SECRET_KEY is missing in production; refusing to skip verification."
      );
      return {
        configured: false,
        ok: false,
        error: "Human verification is unavailable.",
      };
    }
    return { configured: false, ok: true };
  }

  if (!token) {
    return { configured: true, ok: false, error: "Verification token is missing." };
  }

  try {
    const res = await fetch(TURNSTILE_VERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        secret: process.env.TURNSTILE_SECRET_KEY as string,
        response: token,
        ...(remoteIp ? { remoteip: remoteIp } : {}),
      }),
    });

    if (!res.ok) {
      console.error("[turnstile] siteverify request failed:", res.status);
      return { configured: true, ok: false, error: "Verification service unavailable." };
    }

    const data = (await res.json()) as {
      success?: boolean;
      "error-codes"?: string[];
      hostname?: string;
    };

    if (!data.success) {
      console.error("[turnstile] verification failed:", data["error-codes"]);
      return { configured: true, ok: false, error: "Human verification failed." };
    }

    // Hostname is bound to the site key; log any mismatch for observability but
    // do not reject here. The authoritative gate is `success` (the token was
    // issued for this site key and is valid). This keeps legit multi-domain and
    // always-pass test flows working.
    if (data.hostname) {
      console.log("[turnstile] verification succeeded for hostname:", data.hostname);
    }

    return { configured: true, ok: true };
  } catch (error) {
    console.error("[turnstile] verification error:", (error as Error).message);
    return { configured: true, ok: false, error: "Verification service unavailable." };
  }
}
