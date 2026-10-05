import { getDb, ensureInitialized } from "./db";
import { getEngagementForPosts, type PostEngagementCounts } from "./community-engagement";
import type { CommunityPost } from "@/types";

export interface CommunityPostListItem {
  id: number;
  title: string;
  author_name: string;
  report_count: number;
  created_at: string;
  /** Real recorded counts, read from the engagement tables. */
  views: number;
  likes: number;
  comments: number;
  replies: number;
}

export type CommunityPostDetail = CommunityPost;

export async function getCommunityPosts(
  page = 1,
  limit = 20
): Promise<{ posts: CommunityPostListItem[]; total: number }> {
  const db = getDb();
  await ensureInitialized();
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

  const ids = itemsResult.rows.map((row) => Number(row.id));
  const engagement = await getEngagementForPosts(ids);
  const empty: PostEngagementCounts = { views: 0, likes: 0, comments: 0, replies: 0 };

  return {
    posts: itemsResult.rows.map((row) => {
      const id = Number(row.id);
      const counts = engagement.get(id) ?? empty;
      return {
        id,
        title: String(row.title),
        author_name: String(row.author_name),
        report_count: Number(row.report_count),
        created_at: String(row.created_at),
        views: counts.views,
        likes: counts.likes,
        comments: counts.comments,
        replies: counts.replies,
      };
    }),
    total: Number((countResult.rows[0] as Record<string, unknown> | undefined)?.count ?? 0),
  };
}

export async function getCommunityPost(id: number): Promise<CommunityPostDetail | null> {
  const db = getDb();
  await ensureInitialized();
  const result = await db.execute(
    `SELECT id, title, content, author_name, status, is_hidden, report_count, created_at, updated_at
     FROM community_posts WHERE id = ?`,
    [id]
  );
  const row = result.rows[0] as Record<string, unknown> | undefined;
  if (!row) return null;
  if (String(row.status) !== "approved" || Number(row.is_hidden) !== 0) return null;

  return {
    id: Number(row.id),
    title: String(row.title),
    content: String(row.content),
    author_name: String(row.author_name),
    status: String(row.status),
    is_hidden: Number(row.is_hidden),
    report_count: Number(row.report_count),
    created_at: String(row.created_at),
    updated_at: String(row.updated_at),
  };
}