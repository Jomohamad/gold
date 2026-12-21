import { NextRequest, NextResponse } from "next/server";
import { getDb, ensureInitialized } from "@/lib/db";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { SUGGESTION_CONTENT_MAX, sanitizeName, AUTHOR_NAME_MAX } from "@/lib/community";
import { safeEnqueueAutomationJob } from "@/lib/automation/queue";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const ip = getClientIp(request);
  if (!checkRateLimit(`suggestions-create:${ip}`, 5, 15 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many submissions. Try again later." }, { status: 429 });
  }

  try {
    await ensureInitialized();

    const { content, author_name, turnstileToken } = await request.json();

    const cleanContent = String(content ?? "").replace(/[<>]/g, "").trim().slice(0, SUGGESTION_CONTENT_MAX);
    const cleanAuthor = sanitizeName(String(author_name ?? ""));

    if (cleanContent.replace(/\s+/g, "").length < 5) {
      return NextResponse.json({ error: "Suggestion content is required" }, { status: 400 });
    }
    if (!cleanAuthor) {
      return NextResponse.json({ error: "Name is required" }, { status: 400 });
    }
    if (cleanAuthor.length > AUTHOR_NAME_MAX) {
      return NextResponse.json({ error: "Name is too long" }, { status: 400 });
    }

    const verify = await verifyTurnstileToken(
      typeof turnstileToken === "string" ? turnstileToken : undefined,
      ip || undefined
    );
    if (!verify.ok) {
      return NextResponse.json({ error: verify.error || "Human verification failed." }, { status: 403 });
    }

    const db = getDb();
    const suggestionInsert = await db.execute(
      `INSERT INTO suggestions (author_name, content, status, admin_note, created_at, updated_at)
       VALUES (?, ?, 'new', '', datetime('now'), datetime('now'))`,
      [cleanAuthor, cleanContent]
    );

    // Queue for async classification; a queue failure never fails the submit.
    await safeEnqueueAutomationJob("suggestion", Number(suggestionInsert.lastInsertRowid), 3);

    return NextResponse.json(
      { message: "Thank you! Your suggestion has been submitted for review." },
      { status: 201 }
    );
  } catch (error) {
    console.error("suggestions POST error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}