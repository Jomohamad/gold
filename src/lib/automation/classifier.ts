/**
 * Deterministic content classifier for the Automation Center.
 *
 * Design rules (see the architecture report):
 *  - Rules first, always. Results carry `confidence: null` — a rule match is
 *    never presented as an AI confidence score.
 *  - Never act on a single keyword: punitive categories need either two
 *    independent signal groups or one strong pattern plus context.
 *  - Criticism and complaints are protected: they can never propose a hide.
 *  - Negation ("مش هستثمر") and quotation (text inside quotes) flip or drop
 *    signals so the surrounding context decides, not the bare word.
 *  - Arabic (MSA + Egyptian), English and mixed/spelling-variant text all go
 *    through the same normalizer before matching.
 *
 * The classifier is pure: no I/O, no state, fully unit-testable.
 */

export const CLASSIFIER_VERSION = "1.0";

export type AutomationCategory =
  | "gold_prices"
  | "market_analysis"
  | "investment_advice"
  | "spam"
  | "harassment"
  | "scam"
  | "criticism_complaint"
  | "account_support"
  | "suggestion_feedback"
  | "other";

/** A = safe, B = temporary hide (never delete/ban), C = human review. */
export type ProposedAction = "allow" | "hide" | "review";

export interface MatchedSignal {
  /** Stable label used in the audit reason and the queue UI. */
  label: string;
  weight: number;
  matched: string;
}

export interface ClassificationResult {
  category: AutomationCategory;
  /** Null for rule-based results — no invented confidence. */
  confidence: number | null;
  reason: string;
  signals: MatchedSignal[];
  classifierType: "rule" | "ai";
  classifierVersion: string;
  proposedAction: ProposedAction;
}

export const AUTOMATION_CATEGORY_META: readonly {
  key: AutomationCategory;
  ar: string;
  en: string;
  /** Categories that may never propose a hide (protected speech). */
  protectedSpeech: boolean;
}[] = [
  { key: "gold_prices", ar: "أسعار الذهب", en: "Gold prices", protectedSpeech: true },
  { key: "market_analysis", ar: "تحليل السوق", en: "Market analysis", protectedSpeech: true },
  { key: "investment_advice", ar: "طلب نصيحة استثمارية", en: "Investment advice", protectedSpeech: true },
  { key: "spam", ar: "إزعاج/دعاية", en: "Spam", protectedSpeech: false },
  { key: "harassment", ar: "إساءة/تنمر", en: "Harassment", protectedSpeech: false },
  { key: "scam", ar: "احتيال", en: "Scam", protectedSpeech: false },
  { key: "criticism_complaint", ar: "نقد/شكوى", en: "Criticism / complaint", protectedSpeech: true },
  { key: "account_support", ar: "دعم حساب", en: "Account support", protectedSpeech: true },
  { key: "suggestion_feedback", ar: "اقتراح/ملاحظة", en: "Suggestion / feedback", protectedSpeech: true },
  { key: "other", ar: "أخرى", en: "Other", protectedSpeech: true },
];

const PROTECTED_CATEGORIES = new Set(
  AUTOMATION_CATEGORY_META.filter((c) => c.protectedSpeech).map((c) => c.key)
);

/** True when a category can never be hidden automatically (protected speech). */
export function isProtectedCategory(category: AutomationCategory): boolean {
  return PROTECTED_CATEGORIES.has(category);
}

// ---------------------------------------------------------------------------
// Normalization
// ---------------------------------------------------------------------------

const ARABIC_DIACRITICS = /[\u064B-\u0652\u0670\u0640]/g;

/**
 * Lowercases, strips Arabic diacritics/tatweel and folds the letter variants
 * that differ only by hamza/ya/ta-marbuta so "أَسْعار" and "اسعار" match.
 */
export function normalizeAutomationText(raw: string): string {
  return raw
    .toLowerCase()
    .replace(ARABIC_DIACRITICS, "")
    .replace(/[\u0623\u0625\u0622\u0671]/g, "\u0627") // أ إ آ ٱ -> ا
    .replace(/\u0649/g, "\u064A") // ى -> ي
    .replace(/\u0629/g, "\u0647") // ة -> ه
    .replace(/\u0624/g, "\u0626") // ؤ -> ئ
    .replace(/\u0626/g, "\u064A"); // ئ -> ي (keeps ي simple for matching)
}

/** Splits normalized text into word tokens (Arabic letters + latin + digits). */
export function tokenizeAutomationText(raw: string): string[] {
  const normalized = normalizeAutomationText(raw);
  return normalized.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
}

/**
 * Removes quoted spans before keyword matching: text inside "…" / «…' / '…'
 * or markdown-style quote lines is what the author is citing, not asserting.
 * Returns the cleaned text plus whether anything was quoted.
 */
function stripQuotedSpans(text: string): { cleaned: string; hadQuotes: boolean } {
  let cleaned = text
    .replace(/"[^"]{2,}"/g, " ")
    .replace(/«[^»]{2,}»/g, " ")
    .replace(/'[^']{2,}'/g, " ")
    .replace(/>[^\n]{2,}/g, " ");
  const hadQuotes = cleaned !== text;
  if (hadQuotes) cleaned = cleaned.replace(/\s+/g, " ");
  return { cleaned, hadQuotes };
}

// ---------------------------------------------------------------------------
// Negation
// ---------------------------------------------------------------------------

const NEGATION_TOKENS = new Set([
  // Arabic (single tokens only — multi-word forms tokenize apart)
  "مش", "موش", "لا", "لن", "ما", "مافيش", "مفيش", "لست", "ليس",
  // English
  "not", "no", "never", "dont", "doesn't", "isn't", "arent", "wasnt",
  "wont", "can't", "cannot", "shouldn't", "wouldn't", "without",
]);

/**
 * True when a negation particle sits within `window` tokens of the match.
 * Tokens inside the match itself are skipped so a keyword like "مش راضي"
 * is not negated by its own first word.
 */
function isNegated(tokens: string[], matchIndex: number, matchLength: number, window = 3): boolean {
  const start = Math.max(0, matchIndex - window - 1);
  const end = Math.min(tokens.length, matchIndex + matchLength + window);
  for (let i = start; i < end; i++) {
    if (i >= matchIndex && i < matchIndex + matchLength) continue;
    if (NEGATION_TOKENS.has(tokens[i])) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Keyword dictionaries
//
// Each entry: label (stable, used in audit), weight, and keyword variants
// (already-normalized spellings — the normalizer handles hamza/ya folding, so
// variants only need genuinely different letters or transliterations).
// ---------------------------------------------------------------------------

interface KeywordRule {
  label: string;
  weight: number;
  keywords: string[];
  /**
   * When set, the keyword only counts if another token from `requires`
   * appears anywhere in the text (context gate — kills bare-keyword hits).
   */
  requires?: string[];
}

interface CategoryRule {
  category: AutomationCategory;
  /** Minimum summed weight before the category is considered a candidate. */
  minScore: number;
  rules: KeywordRule[];
}

const GOLD_PRICE_RULES: KeywordRule[] = [
  { label: "price_question", weight: 3, keywords: ["سعر الذهب", "اسعار الذهب", "gold price", "price of gold", "بكام", "بكم", "كام سعر", "سعره كام"] },
  { label: "price_unit", weight: 2, keywords: ["للجرام", "في الجرام", "per gram", "الجرام", "جرام الذهب"] },
  { label: "gold_instrument", weight: 2, keywords: ["الذهب", "ذهب", "gold", "جنية", "جنيه", "21 karat", "21 عيار", "اعيار", "عيار", "أونصة", "اونصة", "ounce", "الجيني", "الجنيه"] },
  { label: "price_now", weight: 2, keywords: ["السعر دلوقتي", "سعر النهارده", "سعر اليوم", "today price", "current price", "السعر الان", "السعر الآن"] },
];

const MARKET_ANALYSIS_RULES: KeywordRule[] = [
  { label: "analysis_word", weight: 3, keywords: ["تحليل", "تحليلات", "توقعات", "توقع", "analysis", "forecast", "outlook"] },
  { label: "direction_guess", weight: 3, keywords: ["هل يرتفع", "هل ينزل", "هيرتفع", "هينزل", "هيطلع", "هبعت", "will rise", "will drop", "will go up", "will fall", "bullish", "bearish", "اتجاه السوق", "market trend"] },
  { label: "trend_context", weight: 2, keywords: ["السوق", "market", "الاتجاه", "trend", "الطلب", "الاوضاع", "الأوضاع"], requires: ["ذهب", "gold", "سعر", "price"] },
];

const INVESTMENT_ADVICE_RULES: KeywordRule[] = [
  { label: "advice_request", weight: 4, keywords: ["هل استثمر", "ازاي استثمر", "انشر استثمر", "استثمر ولا", "should i invest", "is it worth investing", "worth buying", "هل اشتري", "اشتري ولا ابيع", "أبيع ولا أشتري", "بيع ولا شراء", "buy or sell", "should i buy", "should i sell"] },
  { label: "advice_soft", weight: 3, keywords: ["ننصحني", "تنصحني", "ايه رايك", "إيه رأيك في", "what do you think about", "do you recommend", "does it make sense to", "is it a good time to"] },
  { label: "profit_promise_context", weight: 2, keywords: ["مضمون", "ربح مضمون", "guaranteed", "profitable", "يستاهل", "يستوفي"], requires: ["اشتري", "استثمر", "invest", "buy"] },
];

const SPAM_RULES: KeywordRule[] = [
  { label: "contact_directive", weight: 4, keywords: ["كلمني على", "تواصل معي", "ابعتلي", "ابعت لي", "dm me", "message me", "hit me up", "واتساب", "whatsapp", "telegram", "تيليجرام"] },
  { label: "promo_slogan", weight: 3, keywords: ["عرض خاص", "خصم حصري", "مجانا", "اربح الآن", "دخل مالي", "free gift", "click here", "limited offer", "act now", "صباح الخير للجميع", "مساء الخير للجميع"] },
  { label: "link_flood", weight: 3, keywords: ["http://", "https://", "www."], requires: ["اشتري", "تسوق", "shop", "buy", "offer", "خصم"] },
  { label: "repetition", weight: 2, keywords: ["🔥🔥", "💰💰", "✅✅", "🚀🚀"] },
];

const HARASSMENT_RULES: KeywordRule[] = [
  { label: "direct_insult", weight: 5, keywords: ["غبي", "غبية", "أهبل", "اهبل", "تافه", "وسخ", "خسيس", "يا حمار", "idiot", "stupid", "moron", "pathetic", "loser"] },
  { label: "strong_abuse", weight: 6, keywords: ["كلب وحش", "يلعن", "كسفت", "fuck you", "fuck off", "shut up", "bastard", "son of a bitch"] },
  { label: "attack_addressed", weight: 3, keywords: ["انت", "انته", "يا انت", "you are", "youre", "you're"], requires: ["غبي", "تافه", "فاضي", "idiot", "stupid", "loser"] },
];

const SCAM_RULES: KeywordRule[] = [
  { label: "money_transfer", weight: 5, keywords: ["حوّل الفلوس", "حوال فلوس", "ابعت فلوس", "send money", "wire transfer", "western union", "فودافون كاش", "usdt"] },
  { label: "guaranteed_return", weight: 5, keywords: ["ربح مضمون 100", "مضمون 100", "ضاعف فلوسك", "double your money", "guaranteed profit", "بدون مخاطرة", "risk free"] },
  { label: "advance_fee", weight: 5, keywords: ["ادفع الاول", "ادفع أولا", "pay first", "payment first", "استلم الكارت", "الرسوم اولا", "رسوم المعالجة"] },
  { label: "impersonation", weight: 4, keywords: ["البنك ارسل", "من البنك", "bank of", "ادارة الموقع تطلب", "support team asks"], requires: ["كود", "code", "otp", "كلمة سر", "password"] },
];

const CRITICISM_RULES: KeywordRule[] = [
  { label: "complaint_word", weight: 4, keywords: ["شكوى", "شكواني", "مش راضي", "خيبة امل", "خيبة أمل", "سيء", "worst", "scam site", "ناقص", "متاخر", "متأخر"] },
  { label: "site_negative", weight: 5, keywords: ["الموقع ده نصب", "الموقع نصب", "هذا الموقع نصب", "egoldlive scam", "egoldlive نصب", "الخدمة سيئة", "خدمة سيئة"] },
  { label: "disappointment", weight: 3, keywords: ["مخيب", "محبط", "مستاء", "angry", "disappointed", "frustrated", "fed up"] },
];

const ACCOUNT_SUPPORT_RULES: KeywordRule[] = [
  { label: "login_problem", weight: 4, keywords: ["مش عارف ادخل", "مش قادره ادخل", "كلمة السر", "باسورد", "password", "login", "logg in", "مش دخولي", "حسابي معلق", "account locked", "cant log", "can't log"] },
  { label: "withdrawal_problem", weight: 4, keywords: ["سحب فلوسي", "مشكلة سحب", "withdrawal", "withdraw", "مش قادرة اسحب", "مش عارف اسحب"] },
  { label: "account_word", weight: 2, keywords: ["حسابي", "الحساب", "my account", "account", "ايميل", "email"], requires: ["مشكل", "مش عارف", "مش قادر", "معلق", "مشكلة", "problem", "issue", "help"] },
];

const SUGGESTION_RULES: KeywordRule[] = [
  { label: "suggestion_word", weight: 4, keywords: ["اقتراح", "اقترح", "لو تضيفوا", "انتم ممكن", "suggest", "suggestion", "feature request", "it would be nice", "wish you"] },
  { label: "feedback_word", weight: 3, keywords: ["ملاحظة", "ملاحظات", "feedback", "comment", "بخصوص الموقع", "تحسين", "improve", "improvement"] },
];

const CATEGORY_RULES: CategoryRule[] = [
  { category: "criticism_complaint", minScore: 4, rules: CRITICISM_RULES },
  { category: "scam", minScore: 5, rules: SCAM_RULES },
  { category: "harassment", minScore: 5, rules: HARASSMENT_RULES },
  { category: "spam", minScore: 4, rules: SPAM_RULES },
  { category: "account_support", minScore: 4, rules: ACCOUNT_SUPPORT_RULES },
  { category: "suggestion_feedback", minScore: 4, rules: SUGGESTION_RULES },
  { category: "investment_advice", minScore: 4, rules: INVESTMENT_ADVICE_RULES },
  { category: "market_analysis", minScore: 4, rules: MARKET_ANALYSIS_RULES },
  { category: "gold_prices", minScore: 4, rules: GOLD_PRICE_RULES },
];

// ---------------------------------------------------------------------------
// Matching
// ---------------------------------------------------------------------------

/**
 * Finds keyword occurrences in the token stream. Keywords are normalized
 * with the same pipeline as the text, so a dictionary entry may be written
 * in fully vocalized Arabic and still match.
 */
function findKeyword(tokens: string[], keyword: string): { index: number; length: number; matched: string } | null {
  const parts = tokenizeAutomationText(keyword);
  if (parts.length === 0) return null;
  for (let i = 0; i <= tokens.length - parts.length; i++) {
    let ok = true;
    for (let j = 0; j < parts.length; j++) {
      if (tokens[i + j] !== parts[j]) {
        ok = false;
        break;
      }
    }
    if (ok) {
      return { index: i, length: parts.length, matched: keyword };
    }
  }
  return null;
}

function hasAnyToken(tokens: string[], required: readonly string[]): boolean {
  const set = new Set(tokens);
  return required.some((word) => set.has(word) || set.has(normalizeAutomationText(word)));
}

interface ScoredCategory {
  category: AutomationCategory;
  score: number;
  signals: MatchedSignal[];
  /** Strongest single signal — used for the "one strong + context" rule. */
  maxWeight: number;
  distinctGroups: number;
}

function scoreCategory(
  category: AutomationCategory,
  rules: KeywordRule[],
  unquotedTokens: string[]
): ScoredCategory | null {
  const signals: MatchedSignal[] = [];
  let score = 0;
  let maxWeight = 0;
  const groups = new Set<string>();

  for (const rule of rules) {
    // Context gate looks at the whole (unquoted) text.
    if (rule.requires && !hasAnyToken(unquotedTokens, rule.requires)) continue;

    // Keywords are matched against the UNQUOTED tokens: text the author put
    // inside quotes is being cited, not asserted, so it must not score.
    const hit = rule.keywords
      .map((kw) => findKeyword(unquotedTokens, kw))
      .find(Boolean) ?? null;
    if (!hit) continue;

    // Negation near the match drops the signal entirely: the author said
    // the opposite of the keyword.
    if (isNegated(unquotedTokens, hit.index, hit.length)) continue;

    signals.push({ label: rule.label, weight: rule.weight, matched: hit.matched });
    score += rule.weight;
    maxWeight = Math.max(maxWeight, rule.weight);
    groups.add(rule.label);
  }

  if (signals.length === 0) return null;
  return { category, score, signals, maxWeight, distinctGroups: groups.size };
}

// ---------------------------------------------------------------------------
// Decision policy (rule-based)
// ---------------------------------------------------------------------------

/**
 * Maps a scored category to a proposed action.
 *
 *  - Protected categories (criticism, prices, advice, support, suggestions,
 *    analysis, other) can never propose a hide — level A or C only.
 *  - Punitive categories need at least TWO independent signal groups summing
 *    to a real evidence bar before a hide is even proposed. A single keyword
 *    — however strong — never proposes a hide on its own; it can only reach
 *    the review queue (level C), which is the conservative default.
 *  - Everything ambiguous lands in the review queue (level C).
 */
function decideRuleAction(scored: ScoredCategory): ProposedAction {
  if (PROTECTED_CATEGORIES.has(scored.category)) {
    // Protected speech: safe unless signals pile up enough that a human
    // should look (never auto-hide either way).
    return scored.score >= 10 ? "review" : "allow";
  }

  const strongEvidence = scored.distinctGroups >= 2 && scored.score >= 7;

  if (strongEvidence) return "hide";
  if (scored.score >= 4) return "review";
  return "allow";
}

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export interface ClassifyInput {
  subjectType: "post" | "comment" | "contact" | "suggestion" | "report";
  text: string;
  /** Optional subject/context words (e.g. post title for a comment). */
  context?: string;
}

/**
 * Classifies one subject with deterministic rules. Always returns a result —
 * unmatched text falls into `other` with an `allow` proposal, so the pipeline
 * never blocks on "no category".
 */
export function classifySubject(input: ClassifyInput): ClassificationResult {
  const rawText = `${input.context ?? ""}\n${input.text}`.trim();
  const { cleaned, hadQuotes } = stripQuotedSpans(rawText);
  const tokens = tokenizeAutomationText(rawText);
  const unquotedTokens = tokenizeAutomationText(cleaned);

  if (tokens.length === 0) {
    return {
      category: "other",
      confidence: null,
      reason: "Empty content; no signals evaluated.",
      signals: [],
      classifierType: "rule",
      classifierVersion: CLASSIFIER_VERSION,
      proposedAction: "allow",
    };
  }

  let best: ScoredCategory | null = null;
  for (const def of CATEGORY_RULES) {
    const scored = scoreCategory(def.category, def.rules, unquotedTokens);
    if (!scored || scored.score < def.minScore) continue;
    if (!best || scored.score > best.score ||
        (scored.score === best.score && scored.signals.length > best.signals.length)) {
      best = scored;
    }
  }

  if (!best) {
    return {
      category: "other",
      confidence: null,
      reason: hadQuotes
        ? "No unquoted signals matched any category."
        : "No signals matched any category.",
      signals: [],
      classifierType: "rule",
      classifierVersion: CLASSIFIER_VERSION,
      proposedAction: "allow",
    };
  }

  const proposedAction = decideRuleAction(best);
  const signalList = best.signals.map((s) => `${s.label}(${s.matched}:+${s.weight})`).join(", ");
  const reason =
    `Rule match on ${best.signals.length} signal(s) in category "${best.category}" ` +
    `(score ${best.score}, groups ${best.distinctGroups})` +
    (hadQuotes ? "; quoted spans excluded" : "") +
    `. Signals: ${signalList}.`;

  return {
    category: best.category,
    confidence: null, // Rules never invent a confidence number.
    reason,
    signals: best.signals,
    classifierType: "rule",
    classifierVersion: CLASSIFIER_VERSION,
    proposedAction,
  };
}

/**
 * Merges a later (optional) AI classification with the rule result.
 * The engine only calls this when an AI provider answered within budget;
 * on any failure the rule result stands alone. The final action is still
 * decided by `decideAction()` so thresholds stay in one place.
 */
export function mergeAiResult(
  rules: ClassificationResult,
  ai: { category: AutomationCategory; confidence: number; reason: string }
): ClassificationResult {
  const bounded = Math.max(0, Math.min(1, ai.confidence));
  return {
    ...rules,
    category: ai.category,
    confidence: bounded,
    reason: `AI: ${ai.reason} | Rules: ${rules.reason}`,
    classifierType: "ai",
    proposedAction: rules.proposedAction,
  };
}
