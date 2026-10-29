import { NextRequest, NextResponse } from "next/server";
import {
  checkDurableRateLimit,
  getClientIp,
  recordDurableHit,
  resetDurableRateLimit,
  shouldRequireTurnstile,
} from "@/lib/rate-limit";
import { verifyTurnstileToken } from "@/lib/turnstile";
import {
  registerUser,
  generateUserToken,
  USER_COOKIE,
  userCookieOptions,
} from "@/lib/user-auth";

export const dynamic = "force-dynamic";

const WINDOW_MS = 15 * 60 * 1000;
const CAPTCHA_THRESHOLD = 3;

/**
 * Creates a real, persisted member account.
 *
 * Registration is entirely optional for visitors: nothing on the public site
 * requires it. The password is stored as a salted scrypt hash (never plain text)
 * and only the id, display name, email and join date are returned, so the hash
 * never reaches the browser. The password is also checked against known data
 * breaches (k-anonymity, fails open); a breached password is refused.
 *
 * Human verification is adaptive: after repeated failed registration attempts
 * from one IP a valid Turnstile token becomes mandatory.
 */
export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  let turnstileToken: unknown;
  if (!(await checkDurableRateLimit(`user-register:${ip}`, 5, WINDOW_MS))) {
    return NextResponse.json(
      { error: "Too many attempts. Please try again later." },
      { status: 429 }
    );
  }

  let body: { name?: unknown; email?: unknown; password?: unknown };
  try {
    body = await request.json();
    turnstileToken = (body as { turnstileToken?: unknown }).turnstileToken;
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  const name = typeof body.name === "string" ? body.name : "";
  const email = typeof body.email === "string" ? body.email : "";
  const password = typeof body.password === "string" ? body.password : "";

  if (!email.trim() || !password) {
    return NextResponse.json(
      { error: "Email and password are required" },
      { status: 400 }
    );
  }

  try {
    if (
      await shouldRequireTurnstile(`user-register-fail-ip:${ip}`, CAPTCHA_THRESHOLD, WINDOW_MS)
    ) {
      const verify = await verifyTurnstileToken(
        typeof turnstileToken === "string" ? turnstileToken : null,
        ip || undefined
      );
      if (!verify.ok) {
        return NextResponse.json(
          { error: verify.error || "Human verification failed." },
          { status: 403 }
        );
      }
    }

    const result = await registerUser({ name, email, password });
    if (!result.ok) {
      await recordDurableHit(`user-register-fail-ip:${ip}`, WINDOW_MS);
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const response = NextResponse.json({ user: result.user }, { status: 201 });
    response.cookies.set(
      USER_COOKIE,
      generateUserToken(result.user.id),
      userCookieOptions()
    );
    try {
      const { notifyWelcomeRegistered } = await import("@/lib/notifications-dual");
      const lang = (result.user as { lang?: string })?.lang === "en" ? "en" : "ar";
      await notifyWelcomeRegistered(result.user.id, lang);
    } catch {}
    await resetDurableRateLimit(`user-register:${ip}`, `user-register-fail-ip:${ip}`);
    return response;
  } catch (error) {
    console.error("user register error:", error);
    return NextResponse.json({ error: "Could not create the account" }, { status: 500 });
  }
}