import { NextResponse } from "next/server";
import { USER_COOKIE } from "@/lib/user-auth";

export const dynamic = "force-dynamic";

/** Clears the member session cookie. Safe to call when already signed out. */
export async function POST() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(USER_COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  // mark logout to help detect returning login
  response.cookies.set("egold_last_logout", String(Date.now()), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return response;
}