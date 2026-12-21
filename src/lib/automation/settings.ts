import { getSettings, setSetting } from "@/lib/db";

/**
 * Automation Center configuration.
 *
 * These keys live in the shared `settings` table but are deliberately NOT
 * part of DEFAULT_SETTINGS: PUBLIC_SETTING_KEYS is derived from that object,
 * so adding them there would expose every switch (and threshold) to
 * anonymous clients. Instead this module owns a private allowlist plus its
 * own validation, and the admin route enforces permissions on top.
 *
 * The AI provider credential is intentionally absent — it only ever comes
 * from the environment (AUTOMATION_AI_API_KEY), never from the database.
 */

export const AUTOMATION_SETTING_KEYS = [
  "automation_mode", // "shadow" | "live" — owner-only to leave shadow
  "automation_moderation_enabled",
  "automation_faq_enabled",
  "automation_contact_enabled",
  "automation_hide_score",
  "automation_review_score",
  "automation_faq_min_score",
  "automation_batch_size",
  "automation_max_attempts",
] as const;

export type AutomationSettingKey = (typeof AUTOMATION_SETTING_KEYS)[number];

const KEY_SET: ReadonlySet<string> = new Set<string>(AUTOMATION_SETTING_KEYS);

/** Settings only the Owner may change (mode + conservative thresholds). */
export const AUTOMATION_OWNER_ONLY_KEYS: readonly AutomationSettingKey[] = [
  "automation_mode",
  "automation_hide_score",
  "automation_review_score",
  "automation_faq_min_score",
];

const OWNER_ONLY_SET: ReadonlySet<string> = new Set<string>(AUTOMATION_OWNER_ONLY_KEYS);

export function isAutomationSettingKey(key: string): boolean {
  return KEY_SET.has(key);
}

export function isAutomationOwnerOnlyKey(key: string): boolean {
  return OWNER_ONLY_SET.has(key);
}

/**
 * Defaults. `automation_mode` starts in shadow so a fresh deployment only
 * records decisions until an owner explicitly activates live behaviour.
 */
export const AUTOMATION_SETTING_DEFAULTS: Record<AutomationSettingKey, string> = {
  automation_mode: "shadow",
  automation_moderation_enabled: "1",
  automation_faq_enabled: "1",
  automation_contact_enabled: "1",
  automation_hide_score: "0.92",
  automation_review_score: "0.70",
  automation_faq_min_score: "0.75",
  automation_batch_size: "25",
  automation_max_attempts: "3",
};

/** Score/threshold bounds — anything outside is rejected, not clamped silently. */
const BOUNDS: Partial<Record<AutomationSettingKey, { min: number; max: number }>> = {
  automation_hide_score: { min: 0.5, max: 1 },
  automation_review_score: { min: 0.3, max: 1 },
  automation_faq_min_score: { min: 0.3, max: 1 },
  automation_batch_size: { min: 1, max: 100 },
  automation_max_attempts: { min: 1, max: 10 },
};

export type AutomationMode = "shadow" | "live";

export type AutomationSettings = {
  mode: AutomationMode;
  moderationEnabled: boolean;
  faqEnabled: boolean;
  contactEnabled: boolean;
  hideScore: number;
  reviewScore: number;
  faqMinScore: number;
  batchSize: number;
  maxAttempts: number;
};

function toBool(raw: string | null, fallback: boolean): boolean {
  if (raw === null) return fallback;
  return raw === "1";
}

function toScore(raw: string | null, fallback: number, key: AutomationSettingKey): number {
  if (raw === null) return fallback;
  const value = Number(raw);
  const bounds = BOUNDS[key];
  if (!Number.isFinite(value)) return fallback;
  if (bounds && (value < bounds.min || value > bounds.max)) return fallback;
  return value;
}

/** Reads every automation switch in a single query, with defaults applied. */
export async function getAutomationSettings(): Promise<AutomationSettings> {
  const d = AUTOMATION_SETTING_DEFAULTS;
  const map = await getSettings(AUTOMATION_SETTING_KEYS);

  const modeRaw = map.automation_mode;
  const mode: AutomationMode = modeRaw === "live" ? "live" : "shadow";

  return {
    mode,
    moderationEnabled: toBool(map.automation_moderation_enabled ?? null, d.automation_moderation_enabled === "1"),
    faqEnabled: toBool(map.automation_faq_enabled ?? null, d.automation_faq_enabled === "1"),
    contactEnabled: toBool(map.automation_contact_enabled ?? null, d.automation_contact_enabled === "1"),
    hideScore: toScore(map.automation_hide_score ?? null, Number(d.automation_hide_score), "automation_hide_score"),
    reviewScore: toScore(map.automation_review_score ?? null, Number(d.automation_review_score), "automation_review_score"),
    faqMinScore: toScore(map.automation_faq_min_score ?? null, Number(d.automation_faq_min_score), "automation_faq_min_score"),
    batchSize: Math.round(toScore(map.automation_batch_size ?? null, Number(d.automation_batch_size), "automation_batch_size")),
    maxAttempts: Math.round(toScore(map.automation_max_attempts ?? null, Number(d.automation_max_attempts), "automation_max_attempts")),
  };
}

/**
 * Validates one raw value against the key's grammar. Returns an error string
 * (for a 400 response) or null when the value may be stored.
 */
export function validateAutomationValue(key: string, raw: unknown): string | null {
  if (!isAutomationSettingKey(key)) return "Unknown automation setting";
  if (typeof raw !== "string") return "Value must be a string";

  if (key === "automation_mode") {
    return raw === "shadow" || raw === "live" ? null : 'Mode must be "shadow" or "live"';
  }

  const bounds = BOUNDS[key as AutomationSettingKey];
  if (bounds) {
    const value = Number(raw);
    if (!Number.isFinite(value)) return "Value must be a number";
    if (value < bounds.min || value > bounds.max) {
      return `Value must be between ${bounds.min} and ${bounds.max}`;
    }
    return null;
  }

  // Boolean switches.
  return raw === "0" || raw === "1" ? null : 'Value must be "0" or "1"';
}

/** Stores one validated value. Callers must have checked permissions first. */
export async function setAutomationSetting(key: string, value: string): Promise<void> {
  const error = validateAutomationValue(key, value);
  if (error) throw new Error(error);
  await setSetting(key, value);
}
