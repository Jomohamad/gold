import { NextResponse } from "next/server";
import { ADMIN_COOKIE_NAME, adminCookieOptions } from "@/lib/admin-cookie";

/**
 * Clears the httpOnly admin cookie.
 *
 * The Bearer token lives in localStorage and is removed by the client; this
 * endpoint exists because JavaScript cannot delete an httpOnly cookie. It is
 * intentionally unauthenticated: logging out must always succeed, and there is
 * nothing to leak by clearing an empty cookie.
 */
export async function POST() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(ADMIN_COOKIE_NAME, "", adminCookieOptions(0));
  return response;
}
