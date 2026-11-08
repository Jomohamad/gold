import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  buildGoogleAuthUrl,
  createOAuthAttempt,
  GOOGLE_STATE_COOKIE,
  googleOAuthConfig,
  sanitizeNextPath,
} from "@/lib/google-oauth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const NO_STORE = {
  "Cache-Control": "no-store, max-age=0, s-maxage=0, must-revalidate",
} as const;

function errorRedirect(request: NextRequest, reason: string): NextResponse {
  const destination = new URL("/login", request.nextUrl.origin);
  destination.searchParams.set("error", reason);
  const response = NextResponse.redirect(destination, 303);
  response.headers.set("Cache-Control", NO_STORE["Cache-Control"]);
  return response;
}

/**
 * Starts the Google authorization-code flow.
 *
 * Unconfigured deployments fail gracefully: the button is hidden by the status
 * endpoint, and a direct visit is sent back to the sign-in page with a readable
 * message instead of a 500. A misconfigured callback URL (for example a
 * localhost `NEXT_PUBLIC_SITE_URL` left on the production deployment) is
 * reported as `google_misconfigured` and never resolves to a local redirect.
 */
export async function GET(request: NextRequest) {
  const ip = getClientIp(request) || "unknown";
  if (!checkRateLimit(`google-start:${ip}`, 20, 60_000)) {
    return errorRedirect(request, "google_rate_limited");
  }

  const config = googleOAuthConfig();
  if (!config.credentialsConfigured) {
    return errorRedirect(request, "google_unconfigured");
  }
  if (!config.redirectUri) {
    console.error(
      `[google-oauth] refusing to start the flow: unusable redirect URI (${config.redirectIssue}). ` +
        "Set NEXT_PUBLIC_SITE_URL (https, non-localhost) or a valid GOOGLE_REDIRECT_URI."
    );
    return errorRedirect(request, "google_misconfigured");
  }

  try {
    const nextPath = sanitizeNextPath(request.nextUrl.searchParams.get("next"));
    const redirectUri = config.redirectUri;
    const attempt = await createOAuthAttempt({ redirectUri, nextPath });
    const authUrl = buildGoogleAuthUrl({
      state: attempt.state,
      codeChallenge: attempt.codeChallenge,
      nonce: attempt.nonce,
      redirectUri,
    });

    const response = NextResponse.redirect(authUrl, 303);
    response.headers.set("Cache-Control", NO_STORE["Cache-Control"]);
    // Binding the state to this browser prevents a callback URL that was
    // captured from another browser/session from completing the flow.
    response.cookies.set(GOOGLE_STATE_COOKIE, attempt.state, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/api/auth/google",
      maxAge: 10 * 60,
    });
    return response;
  } catch (error) {
    console.error("[google-oauth] could not start flow:", (error as Error).message);
    return errorRedirect(request, "google_start_failed");
  }
}
