import { NextResponse } from "next/server";
import { requireUser } from "@/lib/user-auth";
import {
  getUserArticles,
  getUserComments,
  getCommentsOnUserArticles,
  getEngagementTotals,
  getUserLikedPosts,
} from "@/lib/community-engagement";

export const dynamic = "force-dynamic";

/**
 * The member's own dashboard data.
 *
 * Every figure is counted from `community_posts`, `post_views`, `post_likes` and
 * `post_comments`, so an empty account reports zeros rather than invented
 * numbers. Requires the signed session cookie; no other member's data is exposed.
 */
export async function GET() {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  const { user } = auth;

  try {
    const [articles, comments, receivedComments, likedPosts, totals] = await Promise.all([
      getUserArticles(user.id),
      getUserComments(user.id),
      getCommentsOnUserArticles(user.id),
      getUserLikedPosts(user.id),
      getEngagementTotals(user.id),
    ]);

    return NextResponse.json({
      user,
      articles,
      comments,
      receivedComments,
      likedPosts,
      totals,
    });
  } catch (error) {
    console.error("account dashboard error:", error);
    return NextResponse.json({ error: "Could not load your activity" }, { status: 500 });
  }
}