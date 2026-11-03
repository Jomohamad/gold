import { NextResponse } from "next/server";
import { getUserAvatar } from "@/lib/user-avatars";

export const dynamic = "force-dynamic";

/**
 * Serves an uploaded avatar by its random token.
 *
 * Only the image bytes selected by `getUserAvatar` are returned, always with a
 * fixed image content type and `nosniff`, so a stored file can never be treated
 * as HTML or script. Unknown or malformed tokens are a plain 404.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const avatar = await getUserAvatar(token);
  if (!avatar) {
    return new NextResponse("Not found", { status: 404 });
  }

  return new NextResponse(avatar.bytes.slice().buffer, {
    status: 200,
    headers: {
      "Content-Type": avatar.mime,
      "Content-Length": String(avatar.bytes.length),
      "X-Content-Type-Options": "nosniff",
      // Avatars can be replaced or removed; never let a cached response keep
      // serving bytes that no longer exist in the database.
      "Cache-Control": "no-store",
    },
  });
}
