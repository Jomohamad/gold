import { NextRequest, NextResponse } from "next/server";
import { checkDurableRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  authenticateUser,
  generateUserToken,
  normalizeEmail,
  USER_COOKIE,
  userCookieOptions,
} from "@/lib/user-auth";

export const dynamic = "force-dynamic";

/**
 * Signs a member in.
 *
 * Throttling is per IP and per account so one visitor cannot brute-force an
 * account. The failure message is identical for an unknown address and a wrong
 * password, so the endpoint cannot be used to discover which emails exist.
 */
export async function POST(request: NextRequest) {
  const ip = getClientIp(request);

  let email = "";
  let password = "";
  try {
    const body = await request.json();
    email = typeof body.email === "string" ? body.email : "";
    password = typeof body.password === "string" ? body.password : "";
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  if (!email.trim() || !password) {
    return NextResponse.json({ error: "Email and password are required" }, { status: 400 });
  }

  if (!(await checkDurableRateLimit(`user-login-ip:${ip}`, 20, 15 * 60 * 1000))) {
    return NextResponse.json(
      { error: "Too many attempts. Please try again later." },
      { status: 429 }
    );
  }
  if (!(await checkDurableRateLimit(`user-login:${normalizeEmail(email)}`, 10, 15 * 60 * 1000))) {
    return NextResponse.json(
      { error: "Too many attempts. Please try again later." },
      { status: 429 }
    );
  }

  try {
    const user = await authenticateUser(email, password);
    if (!user) {
      return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
    }

    const response = NextResponse.json({ user });
    response.cookies.set(USER_COOKIE, generateUserToken(user.id), userCookieOptions());
    return response;
  } catch (error) {
    console.error("user login error:", error);
    return NextResponse.json({ error: "Could not sign in" }, { status: 500 });
  }
}