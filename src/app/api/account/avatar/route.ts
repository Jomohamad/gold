import { NextRequest, NextResponse } from "next/server";
import { requireUser, findUserById } from "@/lib/user-auth";
import {
  AVATAR_MAX_BYTES,
  validateAvatarUpload,
} from "@/lib/avatar-image";
import { saveUserAvatar, removeUserAvatar } from "@/lib/user-avatars";
import { checkDurableRateLimit, getClientIp } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const WINDOW_MS = 10 * 60 * 1000;
/** Multipart framing is small; anything past this is not a 2 MB image. */
const REQUEST_MAX_BYTES = AVATAR_MAX_BYTES + 256 * 1024;

/**
 * Uploads the signed-in member's own avatar.
 *
 * Authorization comes only from the session cookie: there is no user id in the
 * request, so a member can never write another member's picture. The browser's
 * filename and MIME type are ignored for storage; the bytes are validated
 * against their real magic numbers before anything is written.
 */
export async function POST(request: NextRequest) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  const { user } = auth;

  const ip = getClientIp(request);
  if (
    !(await checkDurableRateLimit(`user-avatar:${user.id}`, 10, WINDOW_MS)) ||
    !(await checkDurableRateLimit(`user-avatar-ip:${ip}`, 30, WINDOW_MS))
  ) {
    return NextResponse.json(
      { error: "Too many uploads. Please try again later." },
      { status: 429 }
    );
  }

  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (Number.isFinite(declaredLength) && declaredLength > REQUEST_MAX_BYTES) {
    return NextResponse.json(
      { error: "The image is too large. Choose an image smaller than 2 MB." },
      { status: 413 }
    );
  }

  const form = await request.formData().catch(() => null);
  const file = form?.get("avatar");
  if (!file || typeof file === "string") {
    return NextResponse.json({ error: "Choose an image to upload." }, { status: 400 });
  }
  if (file.size > AVATAR_MAX_BYTES) {
    return NextResponse.json(
      { error: "The image is too large. Choose an image smaller than 2 MB." },
      { status: 413 }
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const validation = validateAvatarUpload(bytes, file.type);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const saved = await saveUserAvatar(user.id, bytes, validation.mime);
  if (!saved.ok) {
    return NextResponse.json({ error: saved.error }, { status: 500 });
  }

  const updated = await findUserById(user.id);
  if (!updated) {
    return NextResponse.json({ error: "Account not found" }, { status: 404 });
  }
  return NextResponse.json({ user: updated });
}

/** Removes the signed-in member's own avatar and restores the initials avatar. */
export async function DELETE(request: NextRequest) {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  const { user } = auth;

  const ip = getClientIp(request);
  if (
    !(await checkDurableRateLimit(`user-avatar-remove:${user.id}`, 20, WINDOW_MS)) ||
    !(await checkDurableRateLimit(`user-avatar-remove-ip:${ip}`, 40, WINDOW_MS))
  ) {
    return NextResponse.json(
      { error: "Too many attempts. Please try again later." },
      { status: 429 }
    );
  }

  const removed = await removeUserAvatar(user.id);
  if (!removed.ok) {
    return NextResponse.json({ error: removed.error }, { status: 500 });
  }

  const updated = await findUserById(user.id);
  if (!updated) {
    return NextResponse.json({ error: "Account not found" }, { status: 404 });
  }
  return NextResponse.json({ user: updated });
}
