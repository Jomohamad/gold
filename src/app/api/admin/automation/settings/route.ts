import { NextRequest, NextResponse } from "next/server";
import { requirePermission, ensureDbInit, authenticate } from "@/lib/admin-auth";
import { recordSecurityEvent } from "@/lib/audit";
import {
  AUTOMATION_SETTING_KEYS,
  getAutomationSettings,
  isAutomationOwnerOnlyKey,
  validateAutomationValue,
  setAutomationSetting,
} from "@/lib/automation/settings";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, max-age=0, s-maxage=0, must-revalidate" };

/**
 * Automation Center settings.
 *
 * GET  — every switch/threshold plus its owner-only flag (UI renders the
 *        lock accordingly). Requires `automation` (read).
 * POST — { key, value } one pair per call, validated server-side.
 *        Requires `automation:write`; `automation_mode` additionally
 *        requires the Owner role (the switch that leaves shadow mode).
 *        The previous value is recorded for reversibility.
 *
 * These keys are intentionally NOT in DEFAULT_SETTINGS, so they never appear
 * in the public settings payload — this route is the only reader/writer.
 */
export async function GET(request: NextRequest) {
  const authError = await requirePermission(request, "automation");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const settings = await getAutomationSettings();
    return NextResponse.json(
      {
        values: {
          automation_mode: settings.mode,
          automation_moderation_enabled: settings.moderationEnabled ? "1" : "0",
          automation_faq_enabled: settings.faqEnabled ? "1" : "0",
          automation_contact_enabled: settings.contactEnabled ? "1" : "0",
          automation_hide_score: String(settings.hideScore),
          automation_review_score: String(settings.reviewScore),
          automation_faq_min_score: String(settings.faqMinScore),
          automation_batch_size: String(settings.batchSize),
          automation_max_attempts: String(settings.maxAttempts),
        },
        keys: AUTOMATION_SETTING_KEYS.map((key) => ({
          key,
          ownerOnly: isAutomationOwnerOnlyKey(key),
        })),
      },
      { headers: NO_STORE }
    );
  } catch (error) {
    console.error("[automation settings] GET failed:", error);
    return NextResponse.json({ error: "Failed to load settings" }, { status: 500, headers: NO_STORE });
  }
}

export async function POST(request: NextRequest) {
  const authError = await requirePermission(request, "automation:write");
  if (authError) return authError;

  try {
    await ensureDbInit();
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });

    const key = String(body.key ?? "");
    const value = String(body.value ?? "");

    const validation = validateAutomationValue(key, value);
    if (validation) return NextResponse.json({ error: validation }, { status: 400 });

    // Owner-only gate (mode + thresholds) — checked against the verified
    // session role, never against anything the client sent.
    if (isAutomationOwnerOnlyKey(key)) {
      const session = await authenticate(request);
      if (session instanceof Response) {
        return NextResponse.json({ error: "Authentication required" }, { status: 401, headers: NO_STORE });
      }
      if (session.role !== "owner") {
        await recordSecurityEvent({
          eventType: "automation_settings_denied",
          actor: session.email,
          role: session.role,
          success: false,
          reason: "owner_only_key",
          target: key,
        });
        return NextResponse.json(
          { error: "Only the owner may change this setting" },
          { status: 403, headers: NO_STORE }
        );
      }
    }

    const before = await getAutomationSettings();
    const previousValue =
      key === "automation_mode"
        ? before.mode
        : key === "automation_moderation_enabled"
          ? before.moderationEnabled ? "1" : "0"
          : key === "automation_faq_enabled"
            ? before.faqEnabled ? "1" : "0"
            : key === "automation_contact_enabled"
              ? before.contactEnabled ? "1" : "0"
              : key === "automation_hide_score"
                ? String(before.hideScore)
                : key === "automation_review_score"
                  ? String(before.reviewScore)
                  : key === "automation_faq_min_score"
                    ? String(before.faqMinScore)
                    : key === "automation_batch_size"
                      ? String(before.batchSize)
                      : String(before.maxAttempts);

    await setAutomationSetting(key, value);

    await recordSecurityEvent({
      eventType: key === "automation_mode" ? "automation_mode_changed" : "automation_setting_changed",
      actor: "admin",
      success: true,
      target: key,
      metadata: { previous: previousValue, next: value },
    });

    return NextResponse.json({ ok: true, key, value, previous: previousValue }, { headers: NO_STORE });
  } catch (error) {
    console.error("[automation settings] POST failed:", error);
    const message = error instanceof Error ? error.message : "Failed to save";
    const status = message.includes("Unknown") || message.includes("must be") ? 400 : 500;
    return NextResponse.json({ error: message }, { status, headers: NO_STORE });
  }
}
