import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { safeEqual } from "@/lib/safe-compare";
import {
  consumeOAuthAttempt,
  exchangeGoogleCode,
  GOOGLE_STATE_COOKIE,
  googleOAuthConfig,
  sanitizeNextPath,
  signInWithGoogle,
  verifyGoogleIdToken,
} from "@/lib/google-oauth";
import {
  generateUserToken,
  getUserSessionVersion,
  USER_COOKIE,
  userCookieOptions,
} from "@/lib/user-auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = "no-store, max-age=0, s-maxage=0, must-revalidate";

function redirect(request: NextRequest, path: string, reason?: string): NextResponse {
  const destination = new URL(path, request.nextUrl.origin);
  if (reason) destination.searchParams.set("error", reason);
  const response = NextResponse.redirect(destination, 303);
  response.headers.set("Cache-Control", NO_STORE);
  // The handshake cookie is single-use; clear it on every outcome.
  response.cookies.set(GOOGLE_STATE_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/auth/google",
    maxAge: 0,
  });
  return response;
}

/**
 * Completes the Google flow. Any failure redirects to the sign-in page with a
 * short reason code; tokens, codes and provider errors are never placed in the
 * URL or echoed to the browser.
 */
export async function GET(request: NextRequest) {
  const ip = getClientIp(request) || "unknown";
  if (!checkRateLimit(`google-callback:${ip}`, 30, 60_000)) {
    return redirect(request, "/login", "google_rate_limited");
  }

  // Credentials are all the callback needs - the redirect URI it used was
  // resolved once by the start route and is stored with the attempt.
  if (!googleOAuthConfig().credentialsConfigured) {
    return redirect(request, "/login", "google_unconfigured");
  }

  const search = request.nextUrl.searchParams;
  if (search.get("error")) {
    return redirect(request, "/login", "google_cancelled");
  }

  const state = search.get("state") ?? "";
  const code = search.get("code") ?? "";
  if (!state || !code) {
    return redirect(request, "/login", "google_invalid_callback");
  }

  const cookieState = request.cookies.get(GOOGLE_STATE_COOKIE)?.value ?? "";
  if (!cookieState || !safeEqual(cookieState, state)) {
    return redirect(request, "/login", "google_state_mismatch");
  }

  try {
    const attempt = await consumeOAuthAttempt(state);
    if (!attempt) {
      return redirect(request, "/login", "google_state_expired");
    }

    const idToken = await exchangeGoogleCode({
      code,
      redirectUri: attempt.redirectUri,
      codeVerifier: attempt.codeVerifier,
    });
    const identity = await verifyGoogleIdToken(idToken, attempt.nonce);
    const result = await signInWithGoogle(identity);

    if (!result.ok) {
      const reason =
        result.code === "email_exists"
          ? "google_email_exists"
          : result.code === "account_blocked"
            ? "google_account_blocked"
            : result.code === "email_unverified"
              ? "google_email_unverified"
              : "google_invalid_identity";
      return redirect(request, "/login", reason);
    }

    const response = NextResponse.redirect(
      new URL(sanitizeNextPath(attempt.nextPath), request.nextUrl.origin),
      303
    );
    response.headers.set("Cache-Control", NO_STORE);
    response.cookies.set(
      USER_COOKIE,
      generateUserToken(result.user.id, await getUserSessionVersion(result.user.id)),
      userCookieOptions()
    );
    response.cookies.set(GOOGLE_STATE_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/api/auth/google",
      maxAge: 0,
    });
    return response;
  } catch (error) {
    console.error("[google-oauth] callback failed:", (error as Error).message);
    return redirect(request, "/login", "google_signin_failed");
  }
}
