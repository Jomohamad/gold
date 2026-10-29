import { getDb, ensureInitialized } from "./db";

/**
 * Per-member personalization.
 *
 * These are preferences, never permissions: the server keeps the source of
 * truth for what a member may see, while this table only remembers how the
 * member likes the public site to look (language, theme, notification and
 * privacy choices).
 */
export interface UserPreferences {
  language: "" | "ar" | "en";
  theme: "" | "light" | "dark";
  notification_push: boolean;
  notification_in_app: boolean;
  notification_price_alerts: boolean;
  privacy_show_activity: boolean;
  privacy_show_profile: boolean;
  updated_at: string | null;
}

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  language: "",
  theme: "",
  notification_push: true,
  notification_in_app: true,
  notification_price_alerts: true,
  privacy_show_activity: true,
  privacy_show_profile: true,
  updated_at: null,
};

function bool(value: unknown, fallback: boolean): boolean {
  if (value === null || value === undefined) return fallback;
  return Number(value) === 1;
}

function language(value: unknown): UserPreferences["language"] {
  return value === "ar" || value === "en" ? value : "";
}

function theme(value: unknown): UserPreferences["theme"] {
  return value === "light" || value === "dark" ? value : "";
}

export async function getUserPreferences(userId: number): Promise<UserPreferences> {
  await ensureInitialized();
  const db = getDb();
  const res = await db.execute("SELECT * FROM user_preferences WHERE user_id = ?", [userId]);
  const row = res.rows[0] as Record<string, unknown> | undefined;
  if (!row) return { ...DEFAULT_USER_PREFERENCES };
  return {
    language: language(row.language),
    theme: theme(row.theme),
    notification_push: bool(row.notification_push, true),
    notification_in_app: bool(row.notification_in_app, true),
    notification_price_alerts: bool(row.notification_price_alerts, true),
    privacy_show_activity: bool(row.privacy_show_activity, true),
    privacy_show_profile: bool(row.privacy_show_profile, true),
    updated_at: row.updated_at ? String(row.updated_at) : null,
  };
}

export type UserPreferencesPatch = Partial<
  Pick<
    UserPreferences,
    | "language"
    | "theme"
    | "notification_push"
    | "notification_in_app"
    | "notification_price_alerts"
    | "privacy_show_activity"
    | "privacy_show_profile"
  >
>;

/** Upserts only the supplied fields, leaving every other choice untouched. */
export async function updateUserPreferences(
  userId: number,
  patch: UserPreferencesPatch
): Promise<UserPreferences> {
  await ensureInitialized();
  const db = getDb();
  const current = await getUserPreferences(userId);

  const next: UserPreferences = {
    ...current,
    ...patch,
    updated_at: new Date().toISOString(),
  };

  await db.execute(
    `INSERT INTO user_preferences
       (user_id, language, theme, notification_push, notification_in_app,
        notification_price_alerts, privacy_show_activity, privacy_show_profile,
        created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))
     ON CONFLICT(user_id) DO UPDATE SET
       language = excluded.language,
       theme = excluded.theme,
       notification_push = excluded.notification_push,
       notification_in_app = excluded.notification_in_app,
       notification_price_alerts = excluded.notification_price_alerts,
       privacy_show_activity = excluded.privacy_show_activity,
       privacy_show_profile = excluded.privacy_show_profile,
       updated_at = excluded.updated_at`,
    [
      userId,
      next.language,
      next.theme,
      next.notification_push ? 1 : 0,
      next.notification_in_app ? 1 : 0,
      next.notification_price_alerts ? 1 : 0,
      next.privacy_show_activity ? 1 : 0,
      next.privacy_show_profile ? 1 : 0,
    ]
  );

  return getUserPreferences(userId);
}
