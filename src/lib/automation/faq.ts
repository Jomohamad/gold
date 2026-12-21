import { createHash } from "node:crypto";
import { getDb, listPublicFaqItems, ensureInitialized } from "@/lib/db";
import { tokenizeAutomationText } from "./classifier";
import type { FaqRow } from "@/lib/db";

/**
 * FAQ auto-response engine.
 *
 * Hard rules (from the spec):
 *  - Only approved, active, PUBLIC faq_items rows may ever be answered.
 *    Nothing is invented: the approved answer text is returned verbatim.
 *  - Complaints, account issues and appeals are never auto-replied — the
 *    category gate in `canAutoReply()` refuses them before matching starts.
 *  - Duplicate replies are prevented by a thread-hash unique key.
 *  - Every send is recorded (usage row + per-item counters).
 *  - Live price answers come from the internal gold_prices table with a real
 *    timestamp and staleness detection — never from a per-question provider
 *    fetch, never with investment advice.
 *
 * The matcher is deterministic (token overlap on normalized text) so the
 * free-tier system works with zero AI providers configured.
 */

/** Categories that must never receive an automatic reply. */
const NEVER_AUTO_REPLY: ReadonlySet<string> = new Set([
  "criticism_complaint",
  "account_support",
  "investment_advice",
  "spam",
  "harassment",
  "scam",
]);

export function canAutoReply(category: string): boolean {
  return !NEVER_AUTO_REPLY.has(category);
}

export interface FaqMatch {
  faq: FaqRow;
  score: number;
  matchedQuestion: string;
}

// ---------------------------------------------------------------------------
// In-memory TTL cache (rebuilds from DB; never treated as source of truth)
// ---------------------------------------------------------------------------

interface CacheEntry {
  items: FaqRow[];
  loadedAt: number;
}

const FAQ_CACHE_TTL_MS = 60_000;
let faqCache: CacheEntry | null = null;

/** Test hook: drops the cached FAQ snapshot. */
export function clearFaqMatchCache(): void {
  faqCache = null;
}

async function loadActivePublicFaq(force = false): Promise<FaqRow[]> {
  if (!force && faqCache && Date.now() - faqCache.loadedAt < FAQ_CACHE_TTL_MS) {
    return faqCache.items;
  }
  const items = await listPublicFaqItems();
  faqCache = { items, loadedAt: Date.now() };
  return items;
}

// ---------------------------------------------------------------------------
// Matching
// ---------------------------------------------------------------------------

function questionVariants(row: FaqRow): { text: string; lang: "ar" | "en" }[] {
  const variants: { text: string; lang: "ar" | "en" }[] = [];
  if (row.question_ar.trim()) variants.push({ text: row.question_ar, lang: "ar" });
  if (row.question_en.trim()) variants.push({ text: row.question_en, lang: "en" });

  // Alternates are stored as a JSON string array; a malformed value must not
  // break matching, so parsing failures are ignored.
  const raw = (row as unknown as { alternates_json?: string }).alternates_json;
  if (raw) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (typeof item === "string" && item.trim()) {
            variants.push({ text: item, lang: "ar" });
          }
        }
      }
    } catch {
      // Ignore malformed alternates; primary questions still match.
    }
  }
  return variants;
}

/**
 * Token-overlap score in [0, 1]: |intersection| / |question tokens|.
 * The question side is the denominator so a long user message that merely
 * contains a short approved question still scores high, while a stray word
 * overlap on a long question scores low.
 */
function overlapScore(questionTokens: string[], userTokens: string[]): number {
  if (questionTokens.length === 0 || userTokens.length === 0) return 0;
  const userSet = new Set(userTokens);
  let hits = 0;
  for (const token of questionTokens) {
    if (userSet.has(token)) hits++;
  }
  return hits / questionTokens.length;
}

/**
 * Finds the best approved-FAQ match for a question, or null.
 * `minScore` comes from the automation settings (default 0.75).
 */
export async function matchApprovedFaq(
  question: string,
  minScore: number
): Promise<FaqMatch | null> {
  const items = await loadActivePublicFaq();
  if (items.length === 0) return null;

  const userTokens = tokenizeAutomationText(question);
  if (userTokens.length === 0) return null;

  let best: FaqMatch | null = null;
  for (const row of items) {
    for (const variant of questionVariants(row)) {
      const questionTokens = tokenizeAutomationText(variant.text);
      const score = overlapScore(questionTokens, userTokens);
      if (score >= minScore && (!best || score > best.score)) {
        best = { faq: row, score, matchedQuestion: variant.text };
      }
    }
  }
  return best;
}

// ---------------------------------------------------------------------------
// Live price answers (internal data only)
// ---------------------------------------------------------------------------

export interface PriceAnswer {
  text: string;
  stale: boolean;
  updatedAt: string | null;
}

interface PriceRow {
  name_ar: string;
  name_en: string;
  buy_price: number;
  sell_price: number;
  unit: string;
  updated_at: string;
}

/** Prices older than this are flagged as stale in the answer text. */
export const PRICE_STALE_AFTER_MS = 6 * 60 * 60 * 1000; // 6 hours

/**
 * Builds a live price answer straight from the gold_prices table.
 * Returns null when there is no price data at all (the caller then falls
 * back to the normal FAQ path or records the question as unanswered).
 *
 * The answer always carries its real update time and explicitly says the
 * data may be delayed when stale. It never recommends buying or selling.
 */
export async function buildLivePriceAnswer(lang: "ar" | "en"): Promise<PriceAnswer | null> {
  await ensureInitialized();
  const db = getDb();
  const result = await db.execute(
    `SELECT name_ar, name_en, buy_price, sell_price, unit, updated_at
       FROM gold_prices WHERE is_active = 1 ORDER BY sort_order ASC`
  );
  const rows = result.rows as unknown as PriceRow[];
  if (rows.length === 0) return null;

  let newestMs = 0;
  let newestAt: string | null = null;
  for (const row of rows) {
    const ms = Date.parse(row.updated_at);
    if (Number.isFinite(ms) && ms > newestMs) {
      newestMs = ms;
      newestAt = row.updated_at;
    }
  }
  const stale = newestMs > 0 && Date.now() - newestMs > PRICE_STALE_AFTER_MS;

  const lines = rows.slice(0, 8).map((row) => {
    const name = lang === "ar" ? row.name_ar : row.name_en;
    const buy = Number(row.buy_price).toFixed(2);
    const sell = Number(row.sell_price).toFixed(2);
    return lang === "ar"
      ? `- ${name}: شراء ${buy} / بيع ${sell} (${row.unit})`
      : `- ${name}: buy ${buy} / sell ${sell} (${row.unit})`;
  });

  const header = lang === "ar"
    ? "أسعار الذهب الحالية من البيانات الداخلية للموقع:"
    : "Current gold prices from this site's internal data:";
  const stamp = lang === "ar"
    ? `آخر تحديث: ${newestAt ?? "غير معروف"}${stale ? " — البيانات قد تكون متأخرة، تحقّق من وقت العرض." : ""}`
    : `Last updated: ${newestAt ?? "unknown"}${stale ? " — data may be delayed; check the displayed time." : ""}`;
  const disclaimer = lang === "ar"
    ? "هذه معلومات فقط وليست نصيحة استثمارية."
    : "This is information only, not investment advice.";

  return {
    text: [header, ...lines, stamp, disclaimer].join("\n"),
    stale,
    updatedAt: newestAt,
  };
}

/** True when the question is asking about current/live gold prices. */
export function isPriceQuestion(question: string): boolean {
  const tokens = tokenizeAutomationText(question);
  // Prefixes like "ال" attach directly ("الذهب", "الاسعار"), so a token
  // counts when it equals the word or ends with it.
  const matches = (words: string[]) =>
    tokens.some((t) => words.some((w) => t === w || (w.length >= 3 && t.endsWith(w))));
  const priceWords = ["سعر", "اسعار", "كام", "بكم", "price", "prices", "cost", "buy", "sell"];
  const goldWords = ["ذهب", "gold", "21", "عيار", "karat", "جرام", "gram", "اونصة", "ounce"];
  return matches(priceWords) && matches(goldWords);
}

// ---------------------------------------------------------------------------
// Recording (usage / duplicate prevention / unanswered)
// ---------------------------------------------------------------------------

/** Stable hash of a conversation thread — the duplicate-reply key. */
export function threadHash(subjectType: string, subjectId: number): string {
  return createHash("sha256").update(`${subjectType}:${subjectId}`).digest("hex").slice(0, 32);
}

/**
 * True when this conversation already received any auto-reply (duplicate
 * guard): one auto-reply per thread, whatever the FAQ item.
 */
export async function alreadyRepliedInThread(
  subjectType: string,
  subjectId: number
): Promise<boolean> {
  await ensureInitialized();
  const db = getDb();
  const hash = threadHash(subjectType, subjectId);
  const result = await db.execute(
    "SELECT 1 FROM automation_faq_usage WHERE thread_hash = ? LIMIT 1",
    [hash]
  );
  return result.rows.length > 0;
}

/**
 * Records a successful auto-reply: usage row (thread-unique), per-item
 * counters, and bumps last_used_at. The UNIQUE(thread_hash) constraint makes
 * this idempotent — a replay inserts nothing new.
 */
export async function recordFaqUsage(params: {
  faqId: number;
  subjectType: string;
  subjectId: number;
  matchedQuestion: string;
  matchScore: number;
  source: "auto" | "test";
}): Promise<void> {
  await ensureInitialized();
  const db = getDb();
  const hash = threadHash(params.subjectType, params.subjectId);
  await db.execute(
    `INSERT INTO automation_faq_usage
       (faq_id, subject_type, subject_id, thread_hash, matched_question, match_score, source)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(faq_id, thread_hash) DO NOTHING`,
    [params.faqId, params.subjectType, params.subjectId, hash, params.matchedQuestion, params.matchScore, params.source]
  );
  if (params.source === "auto") {
    await db.execute(
      `UPDATE faq_items
          SET used_count = used_count + 1, last_used_at = datetime('now')
        WHERE id = ?`,
      [params.faqId]
    );
  }
}

/** Stores an unanswered question (subject-unique; occurrences accumulate). */
export async function recordUnanswered(params: {
  subjectType: string;
  subjectId: number;
  question: string;
  lang: "ar" | "en";
}): Promise<void> {
  await ensureInitialized();
  const db = getDb();
  await db.execute(
    `INSERT INTO automation_unanswered (subject_type, subject_id, question, lang)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(subject_type, subject_id) DO UPDATE SET
       question = excluded.question,
       occurrences = occurrences + 1,
       updated_at = datetime('now')`,
    [params.subjectType, params.subjectId, params.question.slice(0, 1000), params.lang]
  );
}

// ---------------------------------------------------------------------------
// The full reply pipeline for one message
// ---------------------------------------------------------------------------

export interface AutoReplyResult {
  replied: boolean;
  reason: string;
  answer?: string;
  faqId?: number;
  matchScore?: number;
  priceStale?: boolean;
}

/**
 * Decides and (in live mode) sends an automatic reply for one message.
 * The caller (queue processor) owns persistence of the draft/response —
 * this function only matches, records and reports.
 *
 * @param category classification category of the subject (gate input)
 * @param question raw user text to match
 * @param subjectType/id thread identity for duplicate prevention
 * @param settings automation settings (thresholds; caller checks mode)
 */
export async function attemptAutoReply(params: {
  category: string;
  question: string;
  subjectType: string;
  subjectId: number;
  faqMinScore: number;
  live: boolean;
}): Promise<AutoReplyResult> {
  if (!canAutoReply(params.category)) {
    return { replied: false, reason: `Category "${params.category}" is excluded from auto-replies.` };
  }

  // One reply per conversation, ever.
  const hash = threadHash(params.subjectType, params.subjectId);
  await ensureInitialized();
  const db = getDb();
  const prior = await db.execute(
    "SELECT 1 FROM automation_faq_usage WHERE thread_hash = ? LIMIT 1",
    [hash]
  );
  if (prior.rows.length > 0) {
    return { replied: false, reason: "Thread already received an auto-reply (duplicate prevention)." };
  }

  // Live-price questions are answered from internal data, not the KB.
  if (isPriceQuestion(params.question)) {
    const lang: "ar" | "en" = /[\u0600-\u06FF]/.test(params.question) ? "ar" : "en";
    const price = await buildLivePriceAnswer(lang);
    if (price) {
      if (params.live) {
        await recordFaqUsage({
          faqId: 0,
          subjectType: params.subjectType,
          subjectId: params.subjectId,
          matchedQuestion: "internal:live_price",
          matchScore: 1,
          source: "auto",
        });
      }
      return {
        replied: params.live,
        reason: params.live
          ? "Live price answer built from internal gold_prices data."
          : "Shadow mode: price answer computed but not sent.",
        answer: price.text,
        priceStale: price.stale,
      };
    }
    // No price rows: fall through to KB matching.
  }

  const match = await matchApprovedFaq(params.question, params.faqMinScore);
  if (!match) {
    if (params.live) {
      await recordUnanswered({
        subjectType: params.subjectType,
        subjectId: params.subjectId,
        question: params.question,
        lang: /[\u0600-\u06FF]/.test(params.question) ? "ar" : "en",
      });
    }
    return { replied: false, reason: "No approved FAQ matched above the threshold." };
  }

  const lang: "ar" | "en" = /[\u0600-\u06FF]/.test(params.question) ? "ar" : "en";
  const answer = (lang === "ar" ? match.faq.answer_ar : match.faq.answer_en).trim();
  if (!answer) {
    return { replied: false, reason: "Matched FAQ has no approved answer in that language." };
  }

  if (params.live) {
    await recordFaqUsage({
      faqId: match.faq.id,
      subjectType: params.subjectType,
      subjectId: params.subjectId,
      matchedQuestion: match.matchedQuestion,
      matchScore: match.score,
      source: "auto",
    });
  }

  return {
    replied: params.live,
    reason: params.live
      ? `Approved FAQ #${match.faq.id} matched at ${match.score.toFixed(2)}.`
      : `Shadow mode: FAQ #${match.faq.id} matched at ${match.score.toFixed(2)} but not sent.`,
    answer,
    faqId: match.faq.id,
    matchScore: match.score,
  };
}
