import { NextRequest, NextResponse } from "next/server";
import { getDb, ensureInitialized } from "@/lib/db";
import { getCurrentUser, isValidEmail, normalizeEmail } from "@/lib/user-auth";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  CONTACT_MESSAGE_MAX,
  CONTACT_SUBJECT_MAX,
  sanitizeName,
  AUTHOR_NAME_MAX,
} from "@/lib/community";
import { safeEnqueueAutomationJob } from "@/lib/automation/queue";

export const dynamic = "force-dynamic";

/** Window in which an identical resubmission is treated as a duplicate. */
const DUPLICATE_WINDOW_SECONDS = 120;

/**
 * Contact Us intake for the admin inbox.
 *
 * Identity rules:
 *  - A signed-in member's name/email always come from the server-side session;
 *    any client-submitted identity fields are ignored, never trusted.
 *  - Guests must provide their own name and email, validated server-side.
 *
 * Spam protection reuses the same Turnstile + rate-limit infrastructure as the
 * suggestions form. An identical repeat submission inside a short window is
 * acknowledged without inserting a second row (double-click / retry safety).
 */
export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  if (!checkRateLimit(`contact-create:${ip}`, 5, 15 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many messages. Try again later." }, { status: 429 });
  }

  try {
    await ensureInitialized();

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }

    const user = await getCurrentUser();

    const cleanMessage = String((body as Record<string, unknown>).message ?? "")
      .replace(/[<>]/g, "")
      .trim()
      .slice(0, CONTACT_MESSAGE_MAX);
    const cleanSubject = String((body as Record<string, unknown>).subject ?? "")
      .replace(/[<>]/g, "")
      .trim()
      .slice(0, CONTACT_SUBJECT_MAX);

    let name = "";
    let email = "";
    if (user) {
      // Trusted server-side session; the client cannot pick an identity.
      name = user.name;
      email = user.email;
    } else {
      name = sanitizeName(String((body as Record<string, unknown>).name ?? ""));
      email = normalizeEmail(String((body as Record<string, unknown>).email ?? "").trim());
      if (!name || name.length > AUTHOR_NAME_MAX) {
        return NextResponse.json({ error: "Name is required" }, { status: 400 });
      }
      if (!isValidEmail(email)) {
        return NextResponse.json({ error: "A valid email address is required" }, { status: 400 });
      }
    }

    if (cleanMessage.replace(/\s+/g, "").length < 5) {
      return NextResponse.json({ error: "Message is required" }, { status: 400 });
    }

    const verify = await verifyTurnstileToken(
      typeof (body as Record<string, unknown>).turnstileToken === "string"
        ? ((body as Record<string, unknown>).turnstileToken as string)
        : undefined,
      ip || undefined
    );
    if (!verify.ok) {
      return NextResponse.json({ error: verify.error || "Human verification failed." }, { status: 403 });
    }

    const db = getDb();

    // Idempotent duplicate guard: the same sender repeating the same message
    // within the window (double submit, impatient retry) is not stored twice.
    const existing = await db.execute(
      `SELECT id FROM contact_messages
        WHERE message = ?
          AND datetime(created_at) > datetime('now', ?)
          AND ${user ? "user_id = ?" : "email = ?"}
        LIMIT 1`,
      user
        ? [cleanMessage, `-${DUPLICATE_WINDOW_SECONDS} seconds`, user.id]
        : [cleanMessage, `-${DUPLICATE_WINDOW_SECONDS} seconds`, email]
    );
    if (existing.rows.length > 0) {
      return NextResponse.json({ ok: true, duplicate: true }, { status: 200 });
    }

    const contactInsert = await db.execute(
      `INSERT INTO contact_messages (user_id, name, email, subject, message, is_read, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 0, datetime('now'), datetime('now'))`,
      [user ? user.id : null, name, email, cleanSubject, cleanMessage]
    );

    // Queue for async classification + summary/draft; never blocks the send.
    await safeEnqueueAutomationJob("contact", Number(contactInsert.lastInsertRowid), 6);

    return NextResponse.json({ ok: true }, { status: 201 });
  } catch (error) {
    console.error("contact POST error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
