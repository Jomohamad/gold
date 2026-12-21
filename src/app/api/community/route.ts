import { NextRequest, NextResponse } from "next/server";
import { getDb, ensureInitialized, getSetting } from "@/lib/db";
import { verifyTurnstileToken } from "@/lib/turnstile";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  POST_TITLE_MAX,
  sanitizeCommunityContent,
  sanitizeName,
  sanitizeTitle,
  AUTHOR_NAME_MAX,
} from "@/lib/community";
import { richContentToPlainText } from "@/lib/news-content";
import { getCurrentUser } from "@/lib/user-auth";
import { requirePageDataEnabled } from "@/lib/page-guard";
import { safeEnqueueAutomationJob } from "@/lib/automation/queue";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const denied = await requirePageDataEnabled(request, "community");
  if (denied) return denied;

  try {
    await ensureInitialized();
    const db = getDb();
    const { searchParams } = new URL(request.url);
    const page = Math.max(1, Number(searchParams.get("page")) || 1);
    const limit = Math.min(50, Math.max(1, Number(searchParams.get("limit")) || 20));
    const offset = (page - 1) * limit;

    const [itemsResult, countResult] = await Promise.all([
      db.execute(
        `SELECT id, title, author_name, report_count, is_hidden, created_at
         FROM community_posts
         WHERE status = 'approved' AND is_hidden = 0
         ORDER BY id DESC
         LIMIT ? OFFSET ?`,
        [limit, offset]
      ),
      db.execute(
        `SELECT COUNT(*) as count FROM community_posts WHERE status = 'approved' AND is_hidden = 0`
      ),
    ]);

    const items = itemsResult.rows.map((row) => ({
      id: Number(row.id),
      title: String(row.title),
      author_name: String(row.author_name),
      report_count: Number(row.report_count),
      created_at: String(row.created_at),
    }));

    return NextResponse.json({
      posts: items,
      total: Number((countResult.rows[0] as Record<string, unknown> | undefined)?.count ?? 0),
      page,
      limit,
    });
  } catch (error) {
    console.error("community GET error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const denied = await requirePageDataEnabled(request, "community");
  if (denied) return denied;

  const ip = getClientIp(request);
  if (!checkRateLimit(`community-create:${ip}`, 5, 15 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many posts. Try again later." }, { status: 429 });
  }

  try {
    await ensureInitialized();
    const db = getDb();

    const body = await request.json();
    const rawTitle = String(body.title ?? "").trim();
    const rawContent = String(body.content ?? "").trim();
    const rawAuthor = String(body.author_name ?? "").trim();
    const turnstileToken = typeof body.turnstileToken === "string" ? body.turnstileToken : undefined;

    const title = sanitizeTitle(rawTitle);
    const content = sanitizeCommunityContent(rawContent);
    const author0 = sanitizeName(rawAuthor);

    if (!title) {
      return NextResponse.json({ error: "Post title is required" }, { status: 400 });
    }
    if (title.length > POST_TITLE_MAX) {
      return NextResponse.json({ error: `Title is too long (max ${POST_TITLE_MAX} characters)` }, { status: 400 });
    }
    if (!content) {
      return NextResponse.json({ error: "Post content is required" }, { status: 400 });
    }
    if (richContentToPlainText(content).length < 5) {
      return NextResponse.json({ error: "Post content is too short" }, { status: 400 });
    }
    if (!author0) {
      return NextResponse.json({ error: "Name is required" }, { status: 400 });
    }
    if (author0.length > AUTHOR_NAME_MAX) {
      return NextResponse.json({ error: "Name is too long" }, { status: 400 });
    }

    const verify = await verifyTurnstileToken(turnstileToken, ip || undefined);
    if (!verify.ok) {
      return NextResponse.json({ error: verify.error || "Human verification failed." }, { status: 403 });
    }

    const moderationOn = (await getSetting("community_moderation_enabled")) === "1";
    const status = moderationOn ? "pending" : "approved";

    // When the visitor also has an account, the post is linked to it so it shows
    // up on their own dashboard. The account's display name is used as the
    // visible author, and anonymous posting keeps working exactly as before.
    const account = await getCurrentUser();
    const author = account ? sanitizeName(account.name) || author0 : author0;

    const result = await db.execute(
      `INSERT INTO community_posts (title, content, author_name, user_id, status, is_hidden, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 0, datetime('now'), datetime('now'))`,
      [title, content, author, account ? account.id : null, status]
    );

    // Queue for async classification; a queue failure never fails the post.
    await safeEnqueueAutomationJob("post", Number(result.lastInsertRowid), 5);

    return NextResponse.json(
      { id: Number(result.lastInsertRowid), status, message: moderationOn ? "Post submitted for review." : "Post published." },
      { status: 201 }
    );
  } catch (error) {
    console.error("community POST error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}