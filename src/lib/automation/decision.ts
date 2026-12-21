import type { AutomationCategory, ClassificationResult, ProposedAction } from "./classifier";
import { isProtectedCategory } from "./classifier";
import type { AutomationSettings } from "./settings";

/**
 * Decision engine: turns a classification into one of the three levels.
 *
 *  A (allow)   — safe content, nothing happens.
 *  B (hide)    — temporary hide only: `is_hidden=1` / `status='hidden'`.
 *                NEVER a delete, NEVER an account ban. Fully reversible.
 *  C (review)  — conservative default: park in the human review queue.
 *
 * Thresholds come from automation settings and are deliberately high for
 * hides; protected categories (criticism, prices, advice, support,
 * suggestions, analysis) are structurally unable to reach level B here —
 * `isProtectedCategory` is checked before any score comparison.
 *
 * In shadow mode the engine still computes the action (so the queue and
 * audit log show what WOULD happen) — the executor simply never applies it.
 */

export type DecisionLevel = "A" | "B" | "C";

export interface Decision {
  level: DecisionLevel;
  action: ProposedAction;
  /** Why this level, in one sentence, stored with the classification. */
  rationale: string;
  /** True when live mode would apply this to real content right now. */
  executable: boolean;
}

/**
 * Computes the final decision for a classification.
 *
 * @param result rule (and optionally AI) classification
 * @param settings current thresholds + mode + module switches
 * @param moduleEnabled whether the relevant automation module is switched on
 */
export function decideAction(
  result: ClassificationResult,
  settings: AutomationSettings,
  moduleEnabled: boolean
): Decision {
  const shadow = settings.mode === "shadow";

  // Emergency/module-off: record but never act.
  if (!moduleEnabled) {
    return {
      level: "A",
      action: "allow",
      rationale: "Module switch is off; classification recorded without action.",
      executable: false,
    };
  }

  // Rule-based proposals carry no confidence, so they are graded against the
  // structural policy in the classifier: only spam/harassment/scam with real
  // multi-signal evidence ever propose `hide`.
  if (result.confidence === null) {
    if (result.proposedAction === "hide") {
      // Extra guard: even a rule-proposed hide for a protected category is
      // downgraded to review (defence in depth — classifier already blocks it).
      if (isProtectedCategory(result.category)) {
        return {
          level: "C",
          action: "review",
          rationale: "Protected category can never be hidden; queued for review instead.",
          executable: !shadow,
        };
      }
      return {
        level: "B",
        action: "hide",
        rationale: `Strong multi-signal rule evidence for "${result.category}"; temporary hide proposed.`,
        executable: !shadow,
      };
    }
    if (result.proposedAction === "review") {
      return {
        level: "C",
        action: "review",
        rationale: "Signals present but below the hide evidence bar; human review required.",
        executable: !shadow,
      };
    }
    return {
      level: "A",
      action: "allow",
      rationale: "No actionable signals.",
      executable: false,
    };
  }

  // AI-scored path: confidence thresholds decide, protected speech caps at C.
  const confidence = result.confidence;
  const protectedCategory = isProtectedCategory(result.category);

  if (!protectedCategory && confidence >= settings.hideScore && HIDEABLE.has(result.category)) {
    return {
      level: "B",
      action: "hide",
      rationale: `AI confidence ${confidence.toFixed(2)} >= hide threshold ${settings.hideScore}.`,
      executable: !shadow,
    };
  }
  if (confidence >= settings.reviewScore) {
    return {
      level: "C",
      action: "review",
      rationale: protectedCategory
        ? `Confidence ${confidence.toFixed(2)} >= review threshold; protected category capped at review (never hide).`
        : `Confidence ${confidence.toFixed(2)} >= review threshold ${settings.reviewScore}.`,
      executable: !shadow,
    };
  }
  return {
    level: "A",
    action: "allow",
    rationale: `Confidence ${confidence.toFixed(2)} below review threshold ${settings.reviewScore}.`,
    executable: false,
  };
}

/** The only categories an AI score may push to a temporary hide. */
const HIDEABLE: ReadonlySet<AutomationCategory> = new Set<AutomationCategory>([
  "spam",
  "harassment",
  "scam",
]);
