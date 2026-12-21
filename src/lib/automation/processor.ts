import { getDb, ensureInitialized } from "@/lib/db";
import { classifySubject, type ClassificationResult, type AutomationCategory } from "./classifier";
import { decideAction, type Decision } from "./decision";
import { getAutomationSettings, type AutomationSettings } from "./settings";
import { getAutomationProvider } from "./provider";
import { mergeAiResult } from "./classifier";
import { attemptAutoReply } from "./faq";
import { recordAutomationAudit } from "./audit";
import {
  claimAutomationBatch,
  markQueueDone,
  markQueueFailed,
  type QueueRow,
  type QueueSubjectType,
} from "./queue";

/**
 * Queue processor: the single place where classification, decisions, FAQ
 * replies and (in live mode) reversible moderation actions happen.
 *
 * Guarantees:
 *  - Idempotent: a classification row is written with INSERT OR IGNORE on
 *    the UNIQUE(subject_type, subject_id, classifier_version) key; re-running
 *    never duplicates a decision.
 *  - Bounded: one run processes at most `batchSize` items and stops on a
 *    wall-clock budget, so cron or a button click can never pin a function.
 *  - Shadow by default: in shadow mode nothing touches live content — the
 *    classification and proposed action are recorded for review only.
 *  - Never deletes, never bans: the only live moderation action is a
 *    temporary hide (`is_hidden=1` / `status='hidden'`), fully reversible.
 *  - Failures are per-item: one bad row marks that row failed and the run
 *    continues.
 */

export interface DrainOptions {
  triggeredBy: string;
  /** Overrides the configured batch size (button sends a smaller batch). */
  batchSize?: number;
  /** Wall-clock budget in ms; the run stops cleanly when exceeded. */
  budgetMs?: number;
}

export interface DrainResult {
  runId: number | null;
  processed: number;
  succeeded: number;
  failed: number;
  stoppedEarly: boolean;
}

const DEFAULT_BUDGET_MS = 8_000;

interface SubjectText {
  text: string;
  context?: string;
}

/** Loads the text to classify for one queue row. Null when the subject vanished. */
async function loadSubjectText(
  db: ReturnType<typeof getDb>,
  type: QueueSubjectType,
  id: number
): Promise<SubjectText | null> {
  switch (type) {
    case "post": {
      const r = await db.execute(
        "SELECT title, content FROM community_posts WHERE id = ?",
        [id]
      );
      const row = r.rows[0] as unknown as { title?: string; content?: string } | undefined;
      if (!row) return null;
      return { context: String(row.title ?? ""), text: String(row.content ?? "") };
    }
    case "comment": {
      const r = await db.execute(
        `SELECT c.content, p.title AS post_title
           FROM post_comments c LEFT JOIN community_posts p ON p.id = c.post_id
          WHERE c.id = ?`,
        [id]
      );
      const row = r.rows[0] as unknown as { content?: string; post_title?: string | null } | undefined;
      if (!row) return null;
      return { context: String(row.post_title ?? ""), text: String(row.content ?? "") };
    }
    case "contact": {
      const r = await db.execute(
        "SELECT subject, message FROM contact_messages WHERE id = ?",
        [id]
      );
      const row = r.rows[0] as unknown as { subject?: string; message?: string } | undefined;
      if (!row) return null;
      return { context: String(row.subject ?? ""), text: String(row.message ?? "") };
    }
    case "suggestion": {
      const r = await db.execute("SELECT content FROM suggestions WHERE id = ?", [id]);
      const row = r.rows[0] as unknown as { content?: string } | undefined;
      if (!row) return null;
      return { text: String(row.content ?? "") };
    }
    case "report": {
      const r = await db.execute(
        `SELECT r.reason, p.title AS post_title
           FROM community_reports r LEFT JOIN community_posts p ON p.id = r.post_id
          WHERE r.id = ?`,
        [id]
      );
      const row = r.rows[0] as unknown as { reason?: string; post_title?: string | null } | undefined;
      if (!row) return null;
      return { context: String(row.post_title ?? ""), text: String(row.reason ?? "") };
    }
    default:
      return null;
  }
}

/** Extractive short summary: first sentence-ish slice, never generated. */
function extractSummary(text: string): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= 140) return clean;
  const cut = clean.slice(0, 140);
  const boundary = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("؟ "), cut.lastIndexOf("! "));
  return (boundary > 60 ? cut.slice(0, boundary) : cut).trim();
}

/** Contact urgency: explicit crisis/scam/urgent wording raises it. */
function detectUrgency(text: string): "low" | "normal" | "high" {
  const lower = text.toLowerCase();
  const high = [
    "عاجل", "فوري", "سرقة", "اختراق", "احتيال", "نصب", "استرداد",
    "urgent", "immediately", "hacked", "stolen", "scammed", "fraud", "asap",
  ];
  const low = ["شكرا", "شكرًا", "thanks", "thank you", "مجرد استفسار", "just asking"];
  if (high.some((w) => lower.includes(w))) return "high";
  if (low.some((w) => lower.includes(w))) return "low";
  return "normal";
}

/** Applies a level-B hide to real content. Never deletes, never bans. */
async function applyHide(
  db: ReturnType<typeof getDb>,
  type: QueueSubjectType,
  id: number
): Promise<{ applied: boolean; previous: Record<string, unknown>; resulting: Record<string, unknown> }> {
  if (type === "post") {
    const before = await db.execute("SELECT is_hidden FROM community_posts WHERE id = ?", [id]);
    const row = before.rows[0] as unknown as { is_hidden?: number } | undefined;
    if (!row) return { applied: false, previous: {}, resulting: {} };
    const previous = { is_hidden: Number(row.is_hidden ?? 0) };
    if (previous.is_hidden === 1) {
      return { applied: false, previous, resulting: previous };
    }
    await db.execute(
      "UPDATE community_posts SET is_hidden = 1, updated_at = datetime('now') WHERE id = ?",
      [id]
    );
    return { applied: true, previous, resulting: { is_hidden: 1 } };
  }
  if (type === "comment") {
    const before = await db.execute("SELECT status FROM post_comments WHERE id = ?", [id]);
    const row = before.rows[0] as unknown as { status?: string } | undefined;
    if (!row) return { applied: false, previous: {}, resulting: {} };
    const previous = { status: String(row.status ?? "approved") };
    if (previous.status === "hidden") {
      return { applied: false, previous, resulting: previous };
    }
    await db.execute(
      "UPDATE post_comments SET status = 'hidden', updated_at = datetime('now') WHERE id = ?",
      [id]
    );
    return { applied: true, previous, resulting: { status: "hidden" } };
  }
  // Contact/suggestion/report subjects are never "hidden" — they land in the
  // review queue instead, so there is nothing to apply here.
  return { applied: false, previous: {}, resulting: {} };
}

/** Opens (or reuses) a review-queue row for a classification. */
async function ensureReviewItem(
  db: ReturnType<typeof getDb>,
  classificationId: number,
  type: QueueSubjectType,
  subjectId: number
): Promise<void> {
  await db.execute(
    `INSERT INTO automation_review_queue (classification_id, subject_type, subject_id)
     VALUES (?, ?, ?)
     ON CONFLICT(classification_id) DO NOTHING`,
    [classificationId, type, subjectId]
  );
}

/** Writes the classification row idempotently and returns its id. */
async function saveClassification(
  db: ReturnType<typeof getDb>,
  params: {
    type: QueueSubjectType;
    subjectId: number;
    result: ClassificationResult;
    decision: Decision;
    mode: string;
    summary: string;
    urgency: string;
    draft: string;
  }
): Promise<{ id: number; existed: boolean }> {
  const insert = await db.execute(
    `INSERT INTO automation_classifications
       (subject_type, subject_id, category, confidence, reason, signals_json,
        classifier_type, classifier_version, proposed_action, final_action,
        status, mode, summary, urgency, draft_response, processed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(subject_type, subject_id, classifier_version) DO NOTHING`,
    [
      params.type,
      params.subjectId,
      params.result.category,
      params.result.confidence,
      params.result.reason,
      JSON.stringify(params.result.signals),
      params.result.classifierType,
      params.result.classifierVersion,
      params.result.proposedAction,
      params.decision.action,
      "recorded",
      params.mode,
      params.summary,
      params.urgency,
      params.draft,
    ]
  );
  if (Number(insert.rowsAffected) > 0) {
    const row = await db.execute(
      `SELECT id FROM automation_classifications
        WHERE subject_type = ? AND subject_id = ? AND classifier_version = ?`,
      [params.type, params.subjectId, params.result.classifierVersion]
    );
    return { id: Number((row.rows[0] as unknown as { id: number }).id), existed: false };
  }
  const existing = await db.execute(
    `SELECT id FROM automation_classifications
      WHERE subject_type = ? AND subject_id = ? AND classifier_version = ?`,
    [params.type, params.subjectId, params.result.classifierVersion]
  );
  const id = existing.rows[0] ? Number((existing.rows[0] as unknown as { id: number }).id) : 0;
  return { id, existed: true };
}

/** Processes one claimed queue row. Throws only for caller-level handling. */
async function processRow(
  db: ReturnType<typeof getDb>,
  row: QueueRow,
  settings: AutomationSettings
): Promise<void> {
  const subject = await loadSubjectText(db, row.subject_type, row.subject_id);
  if (!subject) {
    // Subject deleted upstream — record nothing, close the row.
    await markQueueDone(row.id);
    return;
  }

  // 1) Deterministic rules first.
  let result = classifySubject({
    subjectType: row.subject_type,
    text: subject.text,
    context: subject.context,
  });

  // 2) Optional AI refinement (fails soft to rules; never blocks the run).
  const provider = getAutomationProvider();
  if (provider.name !== "noop") {
    const ai = await provider.classify({
      text: `${subject.context ?? ""}\n${subject.text}`.slice(0, 4000),
      subjectType: row.subject_type,
    });
    if (ai) {
      result = mergeAiResult(result, {
        category: ai.category as AutomationCategory,
        confidence: ai.confidence,
        reason: ai.reason,
      });
    }
  }

  // 3) Module switch decides whether the category is acted on at all.
  const moduleEnabled =
    row.subject_type === "contact"
      ? settings.contactEnabled
      : row.subject_type === "post" || row.subject_type === "comment" || row.subject_type === "report"
        ? settings.moderationEnabled
        : settings.moderationEnabled; // suggestions ride the moderation switch

  const decision = decideAction(result, settings, moduleEnabled);

  // 4) Contact enrichment: extractive summary + urgency + editable draft.
  let summary = "";
  let urgency = "normal";
  const draft = "";
  if (row.subject_type === "contact") {
    summary = extractSummary(subject.text);
    urgency = detectUrgency(`${subject.context ?? ""} ${subject.text}`);
  }

  const saved = await saveClassification(db, {
    type: row.subject_type,
    subjectId: row.subject_id,
    result,
    decision,
    mode: settings.mode,
    summary,
    urgency,
    draft,
  });
  if (saved.existed) {
    // Already classified (replay) — close without re-applying anything.
    await markQueueDone(row.id);
    return;
  }

  // 5) Execute the decision.
  if (decision.level === "B" && decision.executable) {
    const change = await applyHide(db, row.subject_type, row.subject_id);
    if (change.applied) {
      await recordAutomationAudit({
        actor: "automation",
        action: "auto_hide",
        subjectType: row.subject_type,
        subjectId: row.subject_id,
        previousState: change.previous,
        resultingState: { ...change.resulting, classificationId: saved.id, rationale: decision.rationale },
        reversible: true,
      });
    }
    await db.execute(
      `UPDATE automation_classifications SET status = 'applied' WHERE id = ?`,
      [saved.id]
    );
  } else if (decision.level === "C") {
    await ensureReviewItem(db, saved.id, row.subject_type, row.subject_id);
    await recordAutomationAudit({
      actor: "automation",
      action: "queued_for_review",
      subjectType: row.subject_type,
      subjectId: row.subject_id,
      previousState: { status: "unclassified" },
      resultingState: { classificationId: saved.id, level: "C", rationale: decision.rationale },
      reversible: true,
    });
  } else {
    await recordAutomationAudit({
      actor: "automation",
      action: "classified",
      subjectType: row.subject_type,
      subjectId: row.subject_id,
      previousState: {},
      resultingState: { classificationId: saved.id, level: decision.level, category: result.category },
      reversible: false,
    });
  }

  // 6) FAQ auto-reply (gated by category + duplicate prevention + mode).
  if (settings.faqEnabled && (row.subject_type === "contact" || row.subject_type === "suggestion")) {
    const reply = await attemptAutoReply({
      category: result.category,
      question: `${subject.context ?? ""} ${subject.text}`.trim(),
      subjectType: row.subject_type,
      subjectId: row.subject_id,
      faqMinScore: settings.faqMinScore,
      live: settings.mode === "live",
    });
    if (reply.answer) {
      // The draft is stored on the classification row for the admin to
      // review/edit — contact content is never published automatically.
      await db.execute(
        `UPDATE automation_classifications SET draft_response = ? WHERE id = ?`,
        [reply.answer, saved.id]
      );
    }
  }

  await markQueueDone(row.id);
}

/**
 * Drains one bounded batch. Safe to call from cron, the admin button, or
 * opportunistic page loads — the claim step prevents double-processing.
 */
export async function drainAutomationQueue(options: DrainOptions): Promise<DrainResult> {
  await ensureInitialized();
  const db = getDb();
  const settings = await getAutomationSettings();
  const batchSize = Math.max(
    1,
    Math.min(100, Math.floor(options.batchSize ?? settings.batchSize))
  );
  const budgetMs = options.budgetMs ?? DEFAULT_BUDGET_MS;
  const startedAt = Date.now();

  const runInsert = await db.execute(
    `INSERT INTO automation_runs (status, mode, triggered_by) VALUES ('running', ?, ?)`,
    [settings.mode, options.triggeredBy.slice(0, 100)]
  );
  const runId = Number(runInsert.lastInsertRowid);

  const batch = await claimAutomationBatch(batchSize);
  let succeeded = 0;
  let failed = 0;
  let stoppedEarly = false;

  for (const row of batch) {
    if (Date.now() - startedAt > budgetMs) {
      // Return the unprocessed claim to pending without counting an attempt.
      await db.execute(
        `UPDATE automation_queue
            SET status = 'pending', attempts = MAX(attempts - 1, 0), updated_at = datetime('now')
          WHERE id = ? AND status = 'processing'`,
        [row.id]
      );
      stoppedEarly = true;
      break;
    }
    try {
      await processRow(db, row, settings);
      succeeded++;
    } catch (error) {
      failed++;
      const message = error instanceof Error ? error.message : String(error);
      try {
        await markQueueFailed(row.id, row.attempts, settings.maxAttempts, message);
      } catch {
        // If even the failure marker fails, leave the row in `processing`:
        // a later run's claim will not pick it up, but the error is visible
        // in automation_runs below — better than losing the message.
      }
      console.error("[automation] row failed:", row.subject_type, row.subject_id, message);
    }
  }

  const durationMs = Date.now() - startedAt;
  const status = failed > 0 && succeeded === 0 && batch.length > 0 ? "failed" : "complete";
  await db.execute(
    `UPDATE automation_runs
        SET status = ?, processed = ?, succeeded = ?, failed = ?, finished_at = datetime('now'), duration_ms = ?
      WHERE id = ?`,
    [status, batch.length, succeeded, failed, durationMs, runId]
  );

  return {
    runId,
    processed: batch.length,
    succeeded,
    failed,
    stoppedEarly,
  };
}
