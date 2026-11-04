import { NextRequest, NextResponse } from "next/server";
import { decodePublicToken } from "@/lib/url-obfuscation";
import { normalizeInternalPath } from "@/lib/url-obfuscation-shared";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

/**
 * Resolves one opaque path back to its internal path.
 *
 * Used by the browser for analytics and active-navigation state, which must see
 * `/news/gold/21K` rather than the token in the address bar. This endpoint never
 * exposes the secret and does not grant access: it only reports the path a valid
 * authenticated token encodes.
 */

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const ip = getClientIp(request);
  if (!checkRateLimit(`url-resolve:${ip || "unknown"}`, 120, 60_000)) {
    return NextResponse.json(
      { error: "Too many requests" },
      { status: 429, headers: { "Cache-Control": "no-store" } }
    );
  }

  const raw = request.nextUrl.searchParams.get("path") ?? "";
  const normalized = normalizeInternalPath(raw);
  if (!normalized || !normalized.startsWith("/")) {
    return NextResponse.json(
      { error: "Invalid path" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const segment = normalized.slice(1);
  if (!segment || segment.includes("/")) {
    return NextResponse.json(
      { error: "Not an opaque path" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const path = decodePublicToken(segment);
  if (!path) {
    return NextResponse.json(
      { error: "Unknown path" },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json(
    { path },
    {
      headers: {
        "Cache-Control": "private, max-age=300",
        Vary: "Cookie",
      },
    }
  );
}
