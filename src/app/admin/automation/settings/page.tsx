"use client";

import { useEffect, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { Loader2, Lock, PowerOff, Save, ShieldAlert } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/language-context";
import api from "@/lib/api";
import toast from "react-hot-toast";

interface SettingsResponse {
  values: Record<string, string>;
  keys: { key: string; ownerOnly: boolean }[];
}

const SWITCH_KEYS = [
  { key: "automation_moderation_enabled", labelKey: "admin.automation.switchModeration" },
  { key: "automation_faq_enabled", labelKey: "admin.automation.switchFaq" },
  { key: "automation_contact_enabled", labelKey: "admin.automation.switchContact" },
] as const;

const THRESHOLD_KEYS = [
  { key: "automation_hide_score", labelKey: "admin.automation.hideThreshold", min: 0.5, max: 1, step: 0.01 },
  { key: "automation_review_score", labelKey: "admin.automation.reviewThreshold", min: 0.3, max: 1, step: 0.01 },
  { key: "automation_faq_min_score", labelKey: "admin.automation.faqThreshold", min: 0.3, max: 1, step: 0.01 },
] as const;

const NUMBER_KEYS = [
  { key: "automation_batch_size", labelKey: "admin.automation.batchSize", min: 1, max: 100, step: 1 },
  { key: "automation_max_attempts", labelKey: "admin.automation.maxAttempts", min: 1, max: 10, step: 1 },
] as const;

export default function AutomationSettingsPage() {
  const { t } = useLanguage();
  // null = show the server's values untouched; once the operator edits a
  // field the draft takes over, so no effect has to copy data into state.
  const [draft, setDraft] = useState<Record<string, string> | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["admin", "automation", "settings"],
    queryFn: async () => {
      const { data: res } = await api.get("/admin/automation/settings");
      return res as SettingsResponse;
    },
  });

  useEffect(() => {
    if (isError) toast.error(t("admin.automation.errorLoad"));
  }, [isError, t]);

  const saveMutation = useMutation({
    mutationFn: async (vars: { key: string; value: string }) => {
      const { data: res } = await api.post("/admin/automation/settings", vars);
      return res as { ok: boolean; key: string; previous: string };
    },
    onSuccess: () => {
      toast.success(t("admin.automation.settingsSaved"));
      // Drop the local draft so the freshly saved server values render.
      setDraft(null);
    },
    onError: (error) => {
      const message = (error as { response?: { data?: { error?: string } } })?.response?.data?.error;
      toast.error(message ?? t("admin.automation.errorLoad"));
      // The optimistic value was wrong — fall back to the server's copy.
      setDraft(null);
    },
  });

  const isOwnerOnly = (key: string) => data?.keys.find((k) => k.key === key)?.ownerOnly ?? false;

  /** Server values, overridden by any field the operator has edited. */
  const values: Record<string, string> = draft ?? data?.values ?? {};

  const save = (key: string, value: string) => {
    setDraft({ ...values, [key]: value });
    saveMutation.mutate({ key, value });
  };

  if (isLoading && !data) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="size-6 animate-spin text-[var(--apple-blue)]" />
      </div>
    );
  }

  const mode = values.automation_mode ?? "shadow";

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[21px] leading-snug font-semibold tracking-[-0.02em] text-foreground">
          {t("admin.automation.automationSettingsTitle")}
        </h1>
        <p className="text-sm text-muted-foreground">{t("admin.automation.modeSwitchHint")}</p>
      </div>

      {/* Mode switch — the only way out of shadow mode */}
      <Card className="bg-card">
        <CardContent className="flex flex-wrap items-center justify-between gap-4 py-5">
          <div className="flex items-start gap-3">
            <ShieldAlert className="mt-0.5 size-5 text-amber-500" />
            <div>
              <p className="text-sm font-semibold text-foreground">{t("admin.automation.mode")}</p>
              <p className="text-xs text-muted-foreground">
                {mode === "live" ? t("admin.automation.modeLive") : t("admin.automation.modeShadow")}
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            {(["shadow", "live"] as const).map((value) => (
              <button
                key={value}
                onClick={() => {
                  if (value === mode) return;
                  if (value === "live" && !window.confirm(t("admin.automation.modeSwitchConfirm"))) return;
                  save("automation_mode", value);
                }}
                disabled={saveMutation.isPending}
                className={
                  "rounded-lg px-4 py-2 text-sm font-medium transition-colors disabled:opacity-60 " +
                  (mode === value
                    ? value === "live"
                      ? "bg-amber-500 text-white"
                      : "bg-[var(--apple-pricing-blue)] text-white"
                    : "bg-muted text-muted-foreground hover:text-foreground")
                }
              >
                {value === "shadow" ? t("admin.automation.modeShadowShort") : t("admin.automation.modeLiveShort")}
                {isOwnerOnly("automation_mode") && value !== mode ? (
                  <Lock className="ms-1.5 inline size-3.5 align-middle" />
                ) : null}
              </button>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* Global emergency switch */}
      <Card className="bg-card">
        <CardContent className="flex flex-wrap items-center justify-between gap-4 py-5">
          <div className="flex items-start gap-3">
            <PowerOff className="mt-0.5 size-5 text-red-500" />
            <div>
              <p className="text-sm font-semibold text-foreground">{t("admin.automation.emergencyTitle")}</p>
              <p className="text-xs text-muted-foreground">{t("admin.automation.emergencyHint")}</p>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="text-red-600 dark:text-red-400"
            disabled={saveMutation.isPending}
            onClick={() => {
              const allOff =
                values.automation_moderation_enabled === "0" &&
                values.automation_faq_enabled === "0" &&
                values.automation_contact_enabled === "0";
              // Toggle: everything off, or restore everything on.
              const target = allOff ? "1" : "0";
              for (const { key } of SWITCH_KEYS) {
                if ((values[key] ?? "1") !== target) {
                  save(key, target);
                }
              }
            }}
          >
            {saveMutation.isPending ? <Loader2 className="me-1.5 size-4 animate-spin" /> : <PowerOff className="me-1.5 size-4" />}
            {t("admin.automation.emergencyToggle")}
          </Button>
        </CardContent>
      </Card>

      {/* Module switches */}
      <Card className="bg-card">
        <CardContent className="flex flex-col gap-4 py-5">
          <h2 className="text-sm font-semibold text-foreground">{t("admin.automation.switches")}</h2>
          {SWITCH_KEYS.map(({ key, labelKey }) => (
            <div key={key} className="flex items-center justify-between gap-4">
              <span className="text-sm text-muted-foreground">{t(labelKey)}</span>
              <button
                onClick={() => save(key, values[key] === "1" ? "0" : "1")}
                disabled={saveMutation.isPending}
                className={
                  "relative h-6 w-11 rounded-full transition-colors disabled:opacity-60 " +
                  (values[key] === "1" ? "bg-emerald-500" : "bg-muted")
                }
                aria-label={t(labelKey)}
              >
                <span
                  className={
                    "absolute top-0.5 size-5 rounded-full bg-white shadow transition-all " +
                    (values[key] === "1" ? "start-[22px]" : "start-0.5")
                  }
                />
              </button>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Thresholds + numeric settings */}
      <Card className="bg-card">
        <CardContent className="flex flex-col gap-4 py-5">
          <h2 className="text-sm font-semibold text-foreground">{t("admin.automation.thresholds")}</h2>
          {[...THRESHOLD_KEYS, ...NUMBER_KEYS].map(({ key, labelKey, min, max, step }) => (
            <div key={key} className="flex items-center justify-between gap-4">
              <span className="flex items-center gap-1.5 text-sm text-muted-foreground">
                {t(labelKey)}
                {isOwnerOnly(key) ? (
                  <Lock className="size-3.5" aria-label={t("admin.automation.ownerOnly")} />
                ) : null}
              </span>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={min}
                  max={max}
                  step={step}
                  value={values[key] ?? ""}
                  onChange={(e) => setDraft({ ...values, [key]: e.target.value })}
                  onBlur={() => {
                    const current = data?.values[key] ?? "";
                    if (values[key] !== undefined && values[key] !== current) {
                      save(key, values[key]);
                    }
                  }}
                  className="h-9 w-24 rounded-lg border border-input bg-transparent px-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                />
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const current = data?.values[key] ?? "";
                    if (values[key] !== undefined && values[key] !== current) save(key, values[key]);
                  }}
                  disabled={saveMutation.isPending}
                >
                  <Save className="size-4" />
                </Button>
              </div>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">{t("admin.automation.ownerOnlyHint")}</p>
        </CardContent>
      </Card>
    </div>
  );
}
