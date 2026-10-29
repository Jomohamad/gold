import { NextResponse } from "next/server";
import { requireUser } from "@/lib/user-auth";
import { getUserPreferences } from "@/lib/user-preferences";
import { listSavedItems } from "@/lib/user-saved-items";
import {
  getUserArticles,
  getUserComments,
  getCommentsOnUserArticles,
  getEngagementTotals,
  getUserLikedPosts,
} from "@/lib/community-engagement";

export const dynamic = "force-dynamic";

/**
 * Exports the signed-in member's own data as a JSON download.
 *
 * The payload contains only rows keyed by this account: profile, preferences,
 * saved items, own posts/comments, likes, and aggregate totals. Password hashes,
 * sessions, MFA secrets and other members' data are never included.
 */
export async function GET() {
  const auth = await requireUser();
  if (auth instanceof NextResponse) return auth;
  const { user } = auth;

  try {
    const [preferences, savedItems, articles, comments, receivedComments, likedPosts, totals] =
      await Promise.all([
        getUserPreferences(user.id),
        listSavedItems(user.id),
        getUserArticles(user.id),
        getUserComments(user.id),
        getCommentsOnUserArticles(user.id),
        getUserLikedPosts(user.id),
        getEngagementTotals(user.id),
      ]);

    const payload = {
      exported_at: new Date().toISOString(),
      format_version: 1,
      account: {
        id: user.id,
        name: user.name,
        email: user.email,
        status: user.status,
        created_at: user.created_at,
      },
      preferences,
      saved_items: savedItems,
      community: {
        articles,
        comments,
        received_comments: receivedComments,
        liked_posts: likedPosts,
        totals,
      },
    };

    return new NextResponse(JSON.stringify(payload, null, 2), {
      status: 200,
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="egoldlive-account-${user.id}.json"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("account export error:", error);
    return NextResponse.json({ error: "Could not prepare your export" }, { status: 500 });
  }
}
