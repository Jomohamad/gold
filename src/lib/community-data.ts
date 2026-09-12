import { getDb, ensureInitialized } from "./db";
import type { CommunityPost } from "@/types";

export interface CommunityPostListItem {
  id: number;
  title: string;
  author_name: string;
  report_count: number;
  created_at: string;
}

export interface CommunityPostDetail extends CommunityPost {}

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

  return {
    posts: itemsResult.rows.map((row) => ({
      id: Number(row.id),
      title: String(row.title),
      author_name: String(row.author_name),
      report_count: Number(row.report_count),
      created_at: String(row.created_at),
    })),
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