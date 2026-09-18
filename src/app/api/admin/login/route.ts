import { NextRequest, NextResponse } from "next/server";
import { ensureDbInit } from "@/lib/admin-auth";
import { checkAdminCredentials, generateToken, getAdminEmail } from "@/lib/auth";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { getSecurityNonce } from "@/lib/db";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export async function POST(request: NextRequest) {
  try {
    await ensureDbInit();

    const ip = getClientIp(request);
    if (!checkRateLimit(`login:${ip}`, 10, 15 * 60 * 1000)) {
      return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
    }

    const { email, password, turnstileToken } = await request.json();

    if (!email || !password) {
      return NextResponse.json({ error: "Email and password required" }, { status: 400 });
    }

    const remoteIp = ip || undefined;
    const verify = await verifyTurnstileToken(turnstileToken, remoteIp);
    if (!verify.ok) {
      return NextResponse.json(
        { error: verify.error || "Human verification failed." },
        { status: 403 }
      );
    }

    const role = await checkAdminCredentials(email, password);
    if (!role) {
      return NextResponse.json({ error: "Invalid credentials" }, { status: 401 });
    }

    const nonce = await getSecurityNonce();
    const token = generateToken(email, role, nonce);

    return NextResponse.json({ token, email: getAdminEmail() });
  } catch (error) {
    console.error("login route error:", error);
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
