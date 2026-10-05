import { NextRequest, NextResponse } from "next/server";
import { checkDurableRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  registerUser,
  generateUserToken,
  USER_COOKIE,
  userCookieOptions,
} from "@/lib/user-auth";

export const dynamic = "force-dynamic";

/**
 * Creates a real, persisted member account.
 *
 * Registration is entirely optional for visitors: nothing on the public site
 * requires it. The password is stored as a salted scrypt hash (never plain text)
 * and only the id, display name, email and join date are returned, so the hash
 * never reaches the browser.
 */
export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  if (!(await checkDurableRateLimit(`user-register:${ip}`, 5, 15 * 60 * 1000))) {
    return NextResponse.json(
      { error: "Too many attempts. Please try again later." },
      { status: 429 }
    );
  }

  let body: { name?: unknown; email?: unknown; password?: unknown };
  try {
    body = await request.json();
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
    const result = await registerUser({ name, email, password });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status });
    }

    const response = NextResponse.json({ user: result.user }, { status: 201 });
    response.cookies.set(
      USER_COOKIE,
      generateUserToken(result.user.id),
      userCookieOptions()
    );
    return response;
  } catch (error) {
    console.error("user register error:", error);
    return NextResponse.json({ error: "Could not create the account" }, { status: 500 });
  }
}