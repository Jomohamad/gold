import { NextRequest, NextResponse } from "next/server";
import { authCheck, ensureDbInit, authenticate } from "@/lib/admin-auth";
import { getDb, expireTransientSettings } from "@/lib/db";
import {
  isWritableSettingKey,
  isSensitiveSettingKey,
  isOwnerOnlySettingKey,
  MAX_SETTING_VALUE_LENGTH,
} from "@/lib/settings-keys";
import type { AdminPermission } from "@/lib/admin-permissions";

async function readSettings(db: ReturnType<typeof getDb>): Promise<Record<string, string>> {
  const result = await db.execute("SELECT * FROM settings");
  const settings: Record<string, string> = {};
  result.rows.forEach((row: Record<string, unknown>) => {
    settings[row.key as string] = row.value as string;
  });
  return settings;
}

/**
 * The single permission a moderator must hold to write each setting key.
 *
 * - `admin_analytics_enabled` and the page toggles are treated as their owning
 *   sections, matching how the sidebar and dashboard are gated. Everything else
 *   is a general "settings" concern.
 * - Sensitive keys (auth material, internal cache state) are rejected for every
 *   account, owner included; `isSensitiveSettingKey` handles that before this
 *   mapping is consulted.
 */
function permissionForSettingKey(key: string): AdminPermission {
  if (key === "admin_analytics_enabled") return "analytics";
  if (key === "page_calculators_enabled" || (key.startsWith("calculator_") && key.endsWith("_enabled"))) {
    return "calculators";
  }
  if (/^page_[a-z0-9_]+_enabled$/.test(key)) return "pages";
  return "settings";
}

export async function GET(request: NextRequest) {
  const authError = await authCheck(request, ["owner", "moderator"]);
  if (authError) return authError;

  try {
    await ensureDbInit();
    const db = getDb();

    await expireTransientSettings(db);

    const settings = await readSettings(db);

    // Never return authentication material (password hashes, session nonces) or
    // internal cache state to the settings UI. It is not configuration and must
    // not be exposed to a lower-privileged admin account.
    const visible: Record<string, string> = {};
    for (const [key, value] of Object.entries(settings)) {
      if (isWritableSettingKey(key)) visible[key] = value;
    }

    return NextResponse.json(visible);
  } catch (error) {
    console.error("admin settings GET error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const session = await authenticate(request);
  if (session instanceof NextResponse) return session;
  const { role, permissions } = session;
  const isOwner = role === "owner";

  try {
    await ensureDbInit();
    const db = getDb();

    const { settings } = await request.json();

    if (!settings || typeof settings !== "object" || Array.isArray(settings)) {
      return NextResponse.json({ error: "Settings object required" }, { status: 400 });
    }

    // Reject auth material and unknown keys outright instead of silently
    // ignoring them, so a crafted request can never write `admin_password_hash`
    // or `security_token_nonce` through the settings form.
    const rejected: string[] = [];
    const forbidden: string[] = [];
    const accepted: Record<string, string> = {};

    for (const [key, value] of Object.entries(settings as Record<string, unknown>)) {
      if (isSensitiveSettingKey(key) || !isWritableSettingKey(key)) {
        rejected.push(key);
        continue;
      }
      // Security policy keys (who must pass 2FA) are owner-only: a moderator
      // must never be able to weaken them, whatever permissions they hold.
      if (!isOwner && isOwnerOnlySettingKey(key)) {
        forbidden.push(key);
        continue;
      }
      if (!isOwner && !permissions.has(permissionForSettingKey(key))) {
        forbidden.push(key);
        continue;
      }
      if (typeof value !== "string" && typeof value !== "number" && typeof value !== "boolean") {
        rejected.push(key);
        continue;
      }
      const asString = String(value);
      if (asString.length > MAX_SETTING_VALUE_LENGTH) {
        rejected.push(key);
        continue;
      }
      accepted[key] = asString;
    }

    if (Object.keys(accepted).length === 0) {
      if (forbidden.length > 0) {
        // The account lacks the permission for the changed keys: say so
        // explicitly instead of returning a generic "nothing supplied" error.
        return NextResponse.json(
          {
            error: "You do not have permission to change these settings",
            rejected,
            forbidden,
          },
          { status: 403 }
        );
      }
      return NextResponse.json(
        { error: "No writable settings supplied", rejected },
        { status: 400 }
      );
    }

    if (forbidden.length > 0) {
      console.warn(`[admin settings] role=${role} attempted unauthorized keys:`, forbidden);
    }
    if (rejected.length > 0) {
      console.warn("[admin settings] rejected non-writable keys:", rejected);
    }

    const current = await readSettings(db);

    // `maintenance_*` and `ticker_temporarily_hidden*` are owner-only concerns,
    // so a moderator writing a page toggle never disturbs them.
    if (isOwner) {
      const maintenanceOn = String(accepted.maintenance_mode ?? "") === "1";
      accepted.maintenance_started_at = maintenanceOn
        ? (accepted.maintenance_started_at || current.maintenance_started_at || new Date().toISOString())
        : "";

      const tickerHidden = String(accepted.ticker_temporarily_hidden ?? "") === "1";
      accepted.ticker_temporarily_hidden_started_at = tickerHidden
        ? (accepted.ticker_temporarily_hidden_started_at || current.ticker_temporarily_hidden_started_at || new Date().toISOString())
        : "";
    }

    for (const [key, value] of Object.entries(accepted)) {
      await db.execute(
        "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        [key, value] as never[]
      );
    }

    return NextResponse.json({ message: "Settings updated", rejected, forbidden });
  } catch (error) {
    console.error("admin settings POST error:", error);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}