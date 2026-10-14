import { getDb, ensureInitialized } from "./db";
import { postIsVisible } from "./community";

/**
 * Real engagement data for forum posts.
 *
 * Every number returned here is counted from the `post_views`, `post_likes` and
 * `post_comments` tables. Nothing is cached in the browser and no counter is
 * incremented by the client, so the figures an author or admin sees are exactly
 * what was recorded.
 */

export const COMMENT_MAX = 4_000;
export const COMMENT_MIN = 2;
export const VISITOR_KEY_MAX = 128;

export interface PostComment {
  id: number;
  post_id: number;
  parent_id: number | null;
  content: string;
  status: string;
  created_at: string;
  updated_at: string;
  author_name: string;
  author_id: number;
  replies: number;
}

export interface PostEngagement {
  views: number;
  likes: number;
  comments: number;
  replies: number;
  likedByViewer: boolean;
}

export function sanitizeVisitorKey(raw: string): string {
  return raw.replace(/[^A-Za-z0-9_.:-]/g, "").slice(0, VISITOR_KEY_MAX);
}

/**
 * Records one view for a visitor.
 *
 * The unique index on (post_id, visitor_key, view_date) means a refresh, a
 * double render, or a retry cannot inflate the counter: the second insert of the
 * same visitor on the same day is simply ignored. Returns `true` when a new view
 * row was actually stored.
 */
export async function recordPostView(postId: number, visitorKey: string): Promise<boolean> {
  if (!visitorKey) return false;
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute({
    sql: "INSERT OR IGNORE INTO post_views (post_id, visitor_key, view_date, created_at) VALUES (?, ?, date('now'), datetime('now'))",
    args: [postId, visitorKey],
  });
  return Number(result.rowsAffected ?? 0) > 0;
}

/** Toggles the viewer's like. One like per account, enforced by a unique index. */
export async function togglePostLike(
  postId: number,
  userId: number
): Promise<{ liked: boolean; likes: number }> {
  await ensureInitialized();
  const db = getDb();

  const existing = await db.execute(
    "SELECT id FROM post_likes WHERE post_id = ? AND user_id = ?",
    [postId, userId]
  );

  if (existing.rows.length > 0) {
    await db.execute("DELETE FROM post_likes WHERE post_id = ? AND user_id = ?", [postId, userId]);
    return { liked: false, likes: await countLikes(postId) };
  }

  await db.execute({
    sql: "INSERT OR IGNORE INTO post_likes (post_id, user_id, created_at) VALUES (?, ?, datetime('now'))",
    args: [postId, userId],
  });
  return { liked: true, likes: await countLikes(postId) };
}

export async function countLikes(postId: number): Promise<number> {
  const db = getDb();
  const result = await db.execute("SELECT COUNT(*) AS count FROM post_likes WHERE post_id = ?", [
    postId,
  ]);
  return Number((result.rows[0] as Record<string, unknown> | undefined)?.count ?? 0);
}

export async function hasLiked(postId: number, userId: number | null): Promise<boolean> {
  if (userId === null) return false;
  const db = getDb();
  const result = await db.execute(
    "SELECT id FROM post_likes WHERE post_id = ? AND user_id = ?",
    [postId, userId]
  );
  return result.rows.length > 0;
}

export async function getPostEngagement(
  postId: number,
  viewerId: number | null
): Promise<PostEngagement> {
  await ensureInitialized();
  const db = getDb();

  const result = await db.execute(
    `SELECT
       (SELECT COUNT(*) FROM post_views    WHERE post_id = ?) AS views,
       (SELECT COUNT(*) FROM post_likes    WHERE post_id = ?) AS likes,
       (SELECT COUNT(*) FROM post_comments WHERE post_id = ? AND parent_id IS NULL AND status = 'approved') AS comments,
       (SELECT COUNT(*) FROM post_comments WHERE post_id = ? AND parent_id IS NOT NULL AND status = 'approved') AS replies`,
    [postId, postId, postId, postId]
  );

  const row = (result.rows[0] ?? {}) as Record<string, unknown>;
  return {
    views: Number(row.views ?? 0),
    likes: Number(row.likes ?? 0),
    comments: Number(row.comments ?? 0),
    replies: Number(row.replies ?? 0),
    likedByViewer: await hasLiked(postId, viewerId),
  };
}

/** Approved comments for a post, oldest first. Replies carry their parent id. */
export async function getPostComments(postId: number): Promise<PostComment[]> {
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute(
    `SELECT c.id, c.post_id, c.parent_id, c.content, c.status, c.created_at, c.updated_at,
            COALESCE(u.name, '') AS author_name,
            COALESCE(c.user_id, 0) AS author_id,
            (SELECT COUNT(*) FROM post_comments r WHERE r.parent_id = c.id AND r.status = 'approved') AS replies
     FROM post_comments c
     LEFT JOIN users u ON u.id = c.user_id
     WHERE c.post_id = ? AND c.status = 'approved'
     ORDER BY c.created_at ASC, c.id ASC`,
    [postId]
  );

  return result.rows.map((raw) => {
    const row = raw as Record<string, unknown>;
    return {
      id: Number(row.id),
      post_id: Number(row.post_id),
      parent_id: row.parent_id === null || row.parent_id === undefined ? null : Number(row.parent_id),
      content: String(row.content ?? ""),
      status: String(row.status ?? "approved"),
      created_at: String(row.created_at ?? ""),
      updated_at: String(row.updated_at ?? ""),
      author_name: String(row.author_name ?? ""),
      author_id: Number(row.author_id ?? 0),
      replies: Number(row.replies ?? 0),
    };
  });
}

export interface PostEngagementCounts {
  views: number;
  likes: number;
  comments: number;
  replies: number;
}

/**
 * Per-post counts for a list of posts in one query, so a list page does not run
 * a query per row.
 */
export async function getEngagementForPosts(
  postIds: number[]
): Promise<Map<number, PostEngagementCounts>> {
  const map = new Map<number, PostEngagementCounts>();
  if (postIds.length === 0) return map;
  for (const id of postIds) {
    map.set(id, { views: 0, likes: 0, comments: 0, replies: 0 });
  }

  await ensureInitialized();
  const db = getDb();

  const placeholders = postIds.map(() => "?").join(", ");
  const args = [...postIds];

  const views = await db.execute(
    `SELECT post_id, COUNT(*) AS count FROM post_views WHERE post_id IN (${placeholders}) GROUP BY post_id`,
    args
  );
  for (const row of views.rows as Array<Record<string, unknown>>) {
    const entry = map.get(Number(row.post_id));
    if (entry) entry.views = Number(row.count ?? 0);
  }

  const likes = await db.execute(
    `SELECT post_id, COUNT(*) AS count FROM post_likes WHERE post_id IN (${placeholders}) GROUP BY post_id`,
    args
  );
  for (const row of likes.rows as Array<Record<string, unknown>>) {
    const entry = map.get(Number(row.post_id));
    if (entry) entry.likes = Number(row.count ?? 0);
  }

  const comments = await db.execute(
    `SELECT post_id,
            SUM(CASE WHEN parent_id IS NULL THEN 1 ELSE 0 END) AS top_level,
            SUM(CASE WHEN parent_id IS NOT NULL THEN 1 ELSE 0 END) AS replies
     FROM post_comments
     WHERE status = 'approved' AND post_id IN (${placeholders})
     GROUP BY post_id`,
    args
  );
  for (const row of comments.rows as Array<Record<string, unknown>>) {
    const entry = map.get(Number(row.post_id));
    if (entry) {
      entry.comments = Number(row.top_level ?? 0);
      entry.replies = Number(row.replies ?? 0);
    }
  }

  return map;
}

/** True when the post exists and is publicly visible (approved and not hidden). */
export async function postIsPublic(postId: number): Promise<boolean> {
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute(
    "SELECT status, is_hidden FROM community_posts WHERE id = ?",
    [postId]
  );
  const row = result.rows[0] as Record<string, unknown> | undefined;
  if (!row) return false;
  return postIsVisible(String(row.status), Number(row.is_hidden));
}

export interface UserArticle {
  id: number;
  title: string;
  status: string;
  created_at: string;
  updated_at: string;
  views: number;
  likes: number;
  comments: number;
  replies: number;
}

/** Posts published by one account, each with its real engagement numbers. */
export async function getUserArticles(userId: number): Promise<UserArticle[]> {
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute(
    `SELECT p.id, p.title, p.status, p.created_at, p.updated_at,
            (SELECT COUNT(*) FROM post_views    WHERE post_id = p.id) AS views,
            (SELECT COUNT(*) FROM post_likes    WHERE post_id = p.id) AS likes,
            (SELECT COUNT(*) FROM post_comments WHERE post_id = p.id AND parent_id IS NULL AND status = 'approved') AS comments,
            (SELECT COUNT(*) FROM post_comments WHERE post_id = p.id AND parent_id IS NOT NULL AND status = 'approved') AS replies
     FROM community_posts p
     WHERE p.user_id = ?
     ORDER BY p.id DESC`,
    [userId]
  );

  return result.rows.map((raw) => {
    const row = raw as Record<string, unknown>;
    return {
      id: Number(row.id),
      title: String(row.title ?? ""),
      status: String(row.status ?? ""),
      created_at: String(row.created_at ?? ""),
      updated_at: String(row.updated_at ?? ""),
      views: Number(row.views ?? 0),
      likes: Number(row.likes ?? 0),
      comments: Number(row.comments ?? 0),
      replies: Number(row.replies ?? 0),
    };
  });
}

export interface UserComment {
  id: number;
  post_id: number;
  post_title: string;
  parent_id: number | null;
  content: string;
  created_at: string;
  reply_count: number;
}

/** Comments and replies written by one account, newest first. */
export async function getUserComments(userId: number): Promise<UserComment[]> {
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute(
    `SELECT c.id, c.post_id, c.parent_id, c.content, c.created_at,
            COALESCE(p.title, '') AS post_title,
            (SELECT COUNT(*) FROM post_comments r WHERE r.parent_id = c.id) AS reply_count
     FROM post_comments c
     LEFT JOIN community_posts p ON p.id = c.post_id
     WHERE c.user_id = ?
     ORDER BY c.id DESC`,
    [userId]
  );

  return result.rows.map((raw) => {
    const row = raw as Record<string, unknown>;
    return {
      id: Number(row.id),
      post_id: Number(row.post_id),
      post_title: String(row.post_title ?? ""),
      parent_id: row.parent_id === null || row.parent_id === undefined ? null : Number(row.parent_id),
      content: String(row.content ?? ""),
      created_at: String(row.created_at ?? ""),
      reply_count: Number(row.reply_count ?? 0),
    };
  });
}

export interface LikedPost {
  id: number;
  title: string;
  created_at: string;
  liked_at: string;
}

/**
 * Posts one account has liked, newest like first. Only publicly visible posts
 * are returned, so a member's own likes list cannot surface a hidden article's
 * title. Counted from the real `post_likes` rows.
 */
export async function getUserLikedPosts(userId: number): Promise<LikedPost[]> {
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute(
    `SELECT p.id, p.title, p.created_at, l.created_at AS liked_at
     FROM post_likes l
     JOIN community_posts p ON p.id = l.post_id
     WHERE l.user_id = ? AND p.status = 'approved' AND p.is_hidden = 0
     ORDER BY l.id DESC`,
    [userId]
  );

  return result.rows.map((raw) => {
    const row = raw as Record<string, unknown>;
    return {
      id: Number(row.id),
      title: String(row.title ?? ""),
      created_at: String(row.created_at ?? ""),
      liked_at: String(row.liked_at ?? ""),
    };
  });
}

export interface EngagementTotals {
  articles: number;
  publishedArticles: number;
  comments: number;
  replies: number;
  views: number;
  likes: number;
  receivedComments: number;
  receivedReplies: number;
}

/**
 * Lifetime totals for one account, all counted from stored rows.
 *
 * `comments`/`replies` are what the account wrote; `receivedComments`/
 * `receivedReplies` are what other members left on its articles, so the
 * dashboard never mixes the two directions into one number.
 */
export async function getEngagementTotals(userId: number): Promise<EngagementTotals> {
  await ensureInitialized();
  const db = getDb();

  const result = await db.execute(
    `SELECT
       (SELECT COUNT(*) FROM community_posts WHERE user_id = ?) AS articles,
       (SELECT COUNT(*) FROM community_posts WHERE user_id = ? AND status = 'approved' AND is_hidden = 0) AS published_articles,
       (SELECT COUNT(*) FROM post_comments WHERE user_id = ? AND parent_id IS NULL) AS comments,
       (SELECT COUNT(*) FROM post_comments WHERE user_id = ? AND parent_id IS NOT NULL) AS replies,
       (SELECT COUNT(*) FROM post_views WHERE post_id IN (SELECT id FROM community_posts WHERE user_id = ?)) AS views,
       (SELECT COUNT(*) FROM post_likes WHERE post_id IN (SELECT id FROM community_posts WHERE user_id = ?)) AS likes,
       (SELECT COUNT(*) FROM post_comments WHERE parent_id IS NULL AND status = 'approved' AND post_id IN (SELECT id FROM community_posts WHERE user_id = ?)) AS received_comments,
       (SELECT COUNT(*) FROM post_comments WHERE parent_id IS NOT NULL AND status = 'approved' AND post_id IN (SELECT id FROM community_posts WHERE user_id = ?)) AS received_replies`,
    [userId, userId, userId, userId, userId, userId, userId, userId]
  );

  const row = (result.rows[0] ?? {}) as Record<string, unknown>;
  return {
    articles: Number(row.articles ?? 0),
    publishedArticles: Number(row.published_articles ?? 0),
    comments: Number(row.comments ?? 0),
    replies: Number(row.replies ?? 0),
    views: Number(row.views ?? 0),
    likes: Number(row.likes ?? 0),
    receivedComments: Number(row.received_comments ?? 0),
    receivedReplies: Number(row.received_replies ?? 0),
  };
}

export interface ReceivedComment {
  id: number;
  post_id: number;
  post_title: string;
  content: string;
  author_name: string;
  is_reply: boolean;
  created_at: string;
}

/**
 * Comments and replies other members left on one account's articles.
 *
 * Hidden comments are excluded so the author only ever sees what the public can
 * see. This is the "my article's comments" view; `getUserComments` covers what
 * the account itself wrote.
 */
export async function getCommentsOnUserArticles(userId: number): Promise<ReceivedComment[]> {
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute(
    `SELECT c.id, c.post_id, c.content, c.created_at, c.parent_id,
            COALESCE(p.title, '') AS post_title,
            COALESCE(u.name, '') AS author_name
     FROM post_comments c
     JOIN community_posts p ON p.id = c.post_id
     LEFT JOIN users u ON u.id = c.user_id
     WHERE p.user_id = ? AND c.status = 'approved'
     ORDER BY c.id DESC`,
    [userId]
  );

  return result.rows.map((raw) => {
    const row = raw as Record<string, unknown>;
    return {
      id: Number(row.id),
      post_id: Number(row.post_id),
      post_title: String(row.post_title ?? ""),
      content: String(row.content ?? ""),
      author_name: String(row.author_name ?? ""),
      is_reply: row.parent_id !== null && row.parent_id !== undefined,
      created_at: String(row.created_at ?? ""),
    };
  });
}
