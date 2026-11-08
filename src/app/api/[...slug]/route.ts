import { NextResponse } from "next/server";

/**
 * Catch-all for unknown API paths.
 *
 * Without this route, an unknown `/api/...` call falls through to the page
 * catch-all (or the framework HTML 404). API clients expect a machine-readable
 * response, so every method returns a JSON 404 and never an HTML redirect.
 */
export const dynamic = "force-dynamic";

const NO_STORE = {
  "Cache-Control": "no-store, max-age=0, s-maxage=0, must-revalidate",
} as const;

function notFoundResponse() {
  return NextResponse.json(
    { error: "Not found", code: "not_found" },
    { status: 404, headers: NO_STORE }
  );
}

export const GET = notFoundResponse;
export const POST = notFoundResponse;
export const PUT = notFoundResponse;
export const PATCH = notFoundResponse;
export const DELETE = notFoundResponse;
export const OPTIONS = notFoundResponse;
export const HEAD = notFoundResponse;
