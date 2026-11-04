import { DEFAULT_SETTINGS } from "./db";

/**
 * Settings are a flat key/value table that also stores authentication
 * material (password hashes, session nonces) and internal cache state. Treating
 * that table as "public config" is how credentials end up in anonymous API
 * responses, so access is split into two explicit lists derived from
 * DEFAULT_SETTINGS plus a hard denylist for auth material.
 */

/** Keys that must never leave the server, whatever else happens. */
const SENSITIVE_KEY_PATTERNS: readonly RegExp[] = [
  /password/i,
  /passwd/i,
  /nonce/i,
  /secret/i,
  /token/i,
  /_hash$/i,
  /credential/i,
  /api[_-]?key/i,
  /^auth/i,
];

/** Internal cache state written by the price fetcher; never public or editable. */
const INTERNAL_KEYS: readonly string[] = [
  "daleelak_feed_cached_json",
  "daleelak_feed_etag",
  "daleelak_feed_last_modified",
];

/** True when a key holds authentication or secret material. */
export function isSensitiveSettingKey(key: string): boolean {
  return SENSITIVE_KEY_PATTERNS.some((re) => re.test(key));
}

/** True when a key is server-owned internal state. */
export function isInternalSettingKey(key: string): boolean {
  return INTERNAL_KEYS.includes(key);
}

/**
 * Settings that may be sent to anonymous clients. Every key in DEFAULT_SETTINGS
 * qualifies EXCEPT anything sensitive. Any auth key added to the table later is
 * excluded automatically by the pattern check.
 */
export const PUBLIC_SETTING_KEYS: readonly string[] = Object.freeze(
  Object.keys(DEFAULT_SETTINGS).filter(
    (key) => !isSensitiveSettingKey(key) && !isInternalSettingKey(key)
  )
);

const PUBLIC_SETTING_KEY_SET = new Set(PUBLIC_SETTING_KEYS);

/** True when a key is safe to include in a public API response. */
export function isPublicSettingKey(key: string): boolean {
  return PUBLIC_SETTING_KEY_SET.has(key);
}

/**
 * Keys the admin settings API may write. Same set as the public keys: the
 * settings form only ever edits site configuration. Auth keys, internal cache
 * keys and unknown keys are rejected, which is what prevents an admin from
 * setting `admin_password_hash` or `security_token_nonce` through this endpoint.
 */
export const WRITABLE_SETTING_KEYS: readonly string[] = PUBLIC_SETTING_KEYS;

const WRITABLE_SETTING_KEY_SET = new Set(WRITABLE_SETTING_KEYS);

/** True when a key may be written through the admin settings endpoint. */
export function isWritableSettingKey(key: string): boolean {
  return WRITABLE_SETTING_KEY_SET.has(key);
}

/**
 * Controls that only the OWNER may change, even when a moderator holds the
 * general `settings` permission.
 *
 *  - `mfa_required_*` decide who must pass two-factor authentication, so a
 *    moderator must never be able to weaken them.
 *  - `maintenance_*` take the public site offline (or bring it back). The proxy
 *    grants the maintenance bypass to the OWNER only, so nobody else may turn
 *    maintenance on, change its wording, or end it.
 */
export const OWNER_ONLY_SETTING_KEYS: readonly string[] = [
  "mfa_required_for_owner",
  "mfa_required_for_moderators",
  "maintenance_mode",
  "maintenance_message",
  "maintenance_message_en",
  "maintenance_duration_value",
  "maintenance_duration_unit",
  "maintenance_started_at",
  "maintenance_countdown_direction",
];

const OWNER_ONLY_SETTING_KEY_SET = new Set(OWNER_ONLY_SETTING_KEYS);

/** True when only the owner may write this setting. */
export function isOwnerOnlySettingKey(key: string): boolean {
  return OWNER_ONLY_SETTING_KEY_SET.has(key);
}

/** Maximum stored length for a single settings value. */
export const MAX_SETTING_VALUE_LENGTH = 20_000;
