import { getDb, ensureInitialized } from "@/lib/db";

/**
 * Durable work queue for the Automation Center.
 *
 * Design goals:
 *  - Enqueue is one INSERT (O(1)) and idempotent: UNIQUE(subject_type,
 *    subject_id) means a retry/duplicate webhook can never double-queue.
 *  - Claiming is a status flip with a rowsAffected check, so two concurrent
 *    drains (cron + admin button) cannot process the same row.
 *  - Failures park with `attempts` until maxAttempts, then rest in `failed`
 *    with the error message — visible in the Overview instead of vanishing.
 *  - Nothing is held in process memory: every state lives in the table, so a
 *    serverless instance recycle loses nothing.
 */

export type QueueSubjectType = "post" | "comment" | "contact" | "suggestion" | "report";
export type QueueStatus = "pending" | "processing" | "done" | "failed";

export interface QueueRow {
  id: number;
  subject_type: QueueSubjectType;
  subject_id: number;
  status: QueueStatus;
  attempts: number;
  priority: number;
  last_error: string;
  available_at: string;
  created_at: string;
  updated_at: string;
}

/**
 * Adds one subject to the queue. Idempotent — a repeat call for the same
 * subject is a no-op (DO NOTHING), and a failed row is re-opened for retry.
 */
export async function enqueueAutomationJob(
  subjectType: QueueSubjectType,
  subjectId: number,
  priority = 0
): Promise<void> {
  if (!Number.isFinite(subjectId) || subjectId <= 0) return;
  await ensureInitialized();
  const db = getDb();
  await db.execute(
    `INSERT INTO automation_queue (subject_type, subject_id, status, attempts, priority)
     VALUES (?, ?, 'pending', 0, ?)
     ON CONFLICT(subject_type, subject_id) DO UPDATE SET
       status = CASE WHEN automation_queue.status = 'failed' THEN 'pending' ELSE automation_queue.status END,
       priority = MAX(automation_queue.priority, excluded.priority),
       updated_at = datetime('now')`,
    [subjectType, subjectId, priority]
  );
}

/**
 * Fire-and-forget enqueue for public routes: a queue failure must never
 * fail the user's submission, so errors are logged and swallowed.
 */
export async function safeEnqueueAutomationJob(
  subjectType: QueueSubjectType,
  subjectId: number,
  priority = 0
): Promise<void> {
  try {
    await enqueueAutomationJob(subjectType, subjectId, priority);
  } catch (error) {
    console.error("[automation] enqueue failed:", subjectType, subjectId, error);
  }
}

/**
 * Atomically claims up to `limit` pending rows by flipping each to
 * `processing`. A row whose UPDATE affects 0 rows was claimed by someone
 * else and is skipped.
 */
export async function claimAutomationBatch(limit: number): Promise<QueueRow[]> {
  await ensureInitialized();
  const db = getDb();
  const bounded = Math.max(1, Math.min(100, Math.floor(limit)));
  const candidate = await db.execute(
    `SELECT * FROM automation_queue
      WHERE status = 'pending' AND datetime(available_at) <= datetime('now')
      ORDER BY priority DESC, id ASC
      LIMIT ?`,
    [bounded]
  );
  const claimed: QueueRow[] = [];
  for (const raw of candidate.rows) {
    const row = raw as unknown as QueueRow;
    const result = await db.execute(
      `UPDATE automation_queue
          SET status = 'processing', attempts = attempts + 1, updated_at = datetime('now')
        WHERE id = ? AND status = 'pending'`,
      [row.id]
    );
    if (Number(result.rowsAffected) > 0) {
      claimed.push({ ...row, status: "processing", attempts: row.attempts + 1 });
    }
  }
  return claimed;
}

/** Marks a processed row done (terminal success). */
export async function markQueueDone(id: number): Promise<void> {
  await ensureInitialized();
  const db = getDb();
  await db.execute(
    `UPDATE automation_queue SET status = 'done', last_error = '', updated_at = datetime('now') WHERE id = ?`,
    [id]
  );
}

/**
 * Marks a failed row: back to `pending` with a short delay while attempts
 * remain, otherwise terminal `failed` with the error kept for the Overview.
 */
export async function markQueueFailed(
  id: number,
  attempts: number,
  maxAttempts: number,
  error: string
): Promise<void> {
  await ensureInitialized();
  const db = getDb();
  const message = error.slice(0, 500);
  if (attempts >= maxAttempts) {
    await db.execute(
      `UPDATE automation_queue SET status = 'failed', last_error = ?, updated_at = datetime('now') WHERE id = ?`,
      [message, id]
    );
  } else {
    // Exponential-ish backoff: 1 min, 2 min, ... bounded by attempts.
    const delayMinutes = Math.min(attempts * 2, 30);
    await db.execute(
      `UPDATE automation_queue
          SET status = 'pending', last_error = ?,
              available_at = datetime('now', ?), updated_at = datetime('now')
        WHERE id = ?`,
      [message, `+${delayMinutes} minutes`, id]
    );
  }
}

/** Queue depth counters for the Overview (real numbers only). */
export async function getQueueStats(): Promise<{
  pending: number;
  processing: number;
  failed: number;
  done: number;
}> {
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute(
    `SELECT status, COUNT(*) AS count FROM automation_queue GROUP BY status`
  );
  const stats = { pending: 0, processing: 0, failed: 0, done: 0 };
  for (const raw of result.rows) {
    const row = raw as unknown as { status: string; count: number };
    if (row.status in stats) {
      stats[row.status as keyof typeof stats] = Number(row.count);
    }
  }
  return stats;
}
