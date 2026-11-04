import { NextRequest, NextResponse } from "next/server";
import { encodePublicPath } from "@/lib/url-obfuscation";
import {
  isPublicObfuscatablePath,
  normalizeInternalPath,
} from "@/lib/url-obfuscation-shared";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

/**
 * Batch token issuer for the browser link rewriter.
 *
 * The browser never receives the encryption secret. It sends internal paths and
 * receives their stable opaque form. Only public, obfuscatable paths are
 * answered; reserved paths (admin, API, auth, static) are omitted so they stay
 * readable. Each distinct path always resolves to the same token, which keeps
 * canonical URLs, history and shared links stable.
 */

export const dynamic = "force-dynamic";

const MAX_PATHS_PER_REQUEST = 200;
const MAX_BODY_BYTES = 32 * 1024;

interface TokenRequestBody {
  paths?: unknown;
}

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  if (!checkRateLimit(`url-token:${ip || "unknown"}`, 240, 60_000)) {
    return NextResponse.json(
      { error: "Too many requests" },
      { status: 429, headers: { "Cache-Control": "no-store" } }
    );
  }

  const contentLength = Number(request.headers.get("content-length") ?? 0);
  if (contentLength > MAX_BODY_BYTES) {
    return NextResponse.json(
      { error: "Request body too large" },
      { status: 413, headers: { "Cache-Control": "no-store" } }
    );
  }

  let body: TokenRequestBody;
  try {
    body = (await request.json()) as TokenRequestBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (!Array.isArray(body.paths)) {
    return NextResponse.json(
      { error: "Expected a paths array" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  if (body.paths.length > MAX_PATHS_PER_REQUEST) {
    return NextResponse.json(
      { error: "Too many paths" },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const paths: Record<string, string> = {};

  for (const raw of body.paths) {
    if (typeof raw !== "string") continue;
    const path = normalizeInternalPath(raw);
    if (!path || !isPublicObfuscatablePath(path)) continue;

    try {
      paths[path] = `/${encodePublicPath(path)}`;
    } catch {
      // A missing secret is a deployment error, not something a visitor can fix.
      // Leave the path unresolved so the readable link keeps working.
    }
  }

  return NextResponse.json(
    { paths },
    {
      headers: {
        "Cache-Control": "private, max-age=300",
        Vary: "Cookie",
      },
    }
  );
}
