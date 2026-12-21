import { getDb, ensureInitialized } from "@/lib/db";

/**
 * Append-only audit log for the Automation Center.
 *
 * Every consequential action stores the previous and resulting state as
 * JSON so an operator can see exactly what changed and reverse it. Rows are
 * never deleted or updated — this table is the source of truth for "who did
 * what, and what was it before".
 */

export interface AutomationAuditInput {
  actor: string;
  action: string;
  subjectType?: string;
  subjectId?: number;
  previousState?: Record<string, unknown>;
  resultingState?: Record<string, unknown>;
  /** Default true; set false for informational events that cannot be undone. */
  reversible?: boolean;
}

export async function recordAutomationAudit(input: AutomationAuditInput): Promise<void> {
  await ensureInitialized();
  const db = getDb();
  await db.execute(
    `INSERT INTO automation_audit_log
       (actor, action, subject_type, subject_id, previous_state, resulting_state, reversible)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [
      input.actor.slice(0, 200),
      input.action.slice(0, 100),
      input.subjectType ?? "",
      input.subjectId ?? 0,
      JSON.stringify(input.previousState ?? {}),
      JSON.stringify(input.resultingState ?? {}),
      input.reversible === false ? 0 : 1,
    ]
  );
}

export interface AutomationAuditRow {
  id: number;
  actor: string;
  action: string;
  subject_type: string;
  subject_id: number;
  previous_state: string;
  resulting_state: string;
  reversible: number;
  created_at: string;
}

/** Paginated read for the Audit Log screen (newest first). */
export async function listAutomationAudit(params: {
  limit: number;
  offset: number;
  action?: string;
}): Promise<{ rows: AutomationAuditRow[]; total: number }> {
  await ensureInitialized();
  const db = getDb();
  const limit = Math.max(1, Math.min(200, Math.floor(params.limit)));
  const offset = Math.max(0, Math.floor(params.offset));
  const actionFilter = params.action?.trim();

  const where = actionFilter ? "WHERE action = ?" : "";
  const args = actionFilter ? [actionFilter] : [];

  const [countResult, pageResult] = await Promise.all([
    db.execute(`SELECT COUNT(*) AS count FROM automation_audit_log ${where}`, args),
    db.execute(
      `SELECT * FROM automation_audit_log ${where}
        ORDER BY id DESC LIMIT ? OFFSET ?`,
      [...args, limit, offset]
    ),
  ]);

  const total = Number((countResult.rows[0] as unknown as { count: number } | undefined)?.count ?? 0);
  return {
    rows: pageResult.rows as unknown as AutomationAuditRow[],
    total,
  };
}
