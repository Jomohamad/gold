import { NextRequest, NextResponse } from "next/server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import {
  recordPostView,
  postIsPublic,
  sanitizeVisitorKey,
  getPostEngagement,
} from "@/lib/community-engagement";
import { requirePageDataEnabled } from "@/lib/page-guard";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Records a real view for a post.
 *
 * The visitor key is a browser-generated id (the same one the analytics tracker
 * already uses), never an email or IP, and the unique index allows only one view
 * per visitor per post per day. Refreshing the page therefore counts once, while
 * a genuine return the next day counts again. The response always reports the
 * true stored total, whatever the request did.
 */
export async function POST(request: NextRequest, context: Ctx) {
  const denied = await requirePageDataEnabled(request, "community");
  if (denied) return denied;

  const ip = getClientIp(request);
  if (!checkRateLimit(`post-view:${ip}`, 120, 60 * 1000)) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const { id } = await context.params;
  const postId = Number(id);
  if (!Number.isInteger(postId) || postId <= 0) {
    return NextResponse.json({ error: "Invalid post" }, { status: 400 });
  }

  let visitorKey = "";
  try {
    const body = await request.json();
    visitorKey = sanitizeVisitorKey(typeof body.visitorKey === "string" ? body.visitorKey : "");
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }

  try {
    if (!(await postIsPublic(postId))) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    const counted = await recordPostView(postId, visitorKey);
    const engagement = await getPostEngagement(postId, null);
    return NextResponse.json({ counted, views: engagement.views });
  } catch (error) {
    console.error("post view error:", error);
    return NextResponse.json({ error: "Could not record the view" }, { status: 500 });
  }
}

/** Current recorded counts. Public: reading a post never requires an account. */
export async function GET(request: NextRequest, context: Ctx) {
  const denied = await requirePageDataEnabled(request, "community");
  if (denied) return denied;

  const { id } = await context.params;
  const postId = Number(id);
  if (!Number.isInteger(postId) || postId <= 0) {
    return NextResponse.json({ error: "Invalid post" }, { status: 400 });
  }

  try {
    // Hidden/unapproved posts must not be enumerable through their counters.
    if (!(await postIsPublic(postId))) {
      return NextResponse.json({ error: "Post not found" }, { status: 404 });
    }

    const engagement = await getPostEngagement(postId, null);
    return NextResponse.json(engagement);
  } catch (error) {
    console.error("post engagement error:", error);
    return NextResponse.json({ error: "Could not load engagement" }, { status: 500 });
  }
}