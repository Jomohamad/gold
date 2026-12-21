"use client";

import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  CheckCircle2,
  EyeOff,
  Loader2,
  ShieldCheck,
  Undo2,
  XCircle,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/language-context";
import api from "@/lib/api";
import toast from "react-hot-toast";

interface QueueItem {
  id: number;
  classification_id?: number;
  subject_type: string;
  subject_id: number;
  status: string;
  category?: string;
  confidence?: number | null;
  reason?: string;
  signals?: unknown[];
  classifier_type?: string;
  proposed_action?: string;
  final_action?: string;
  summary?: string;
  urgency?: string;
  draft_response?: string;
  created_at: string;
  subjectPreview?: string;
  resolved_action?: string;
}

type Tab = "review" | "recent" | "resolved";

export default function AutomationQueuePage() {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("review");
  const [confirmTarget, setConfirmTarget] = useState<{ id: number; action: "hide" | "restore" } | null>(null);

  const queryKey = ["admin", "automation", "queue", tab];
  const { data, isLoading, isError } = useQuery({
    queryKey,
    queryFn: async () => {
      const { data: res } = await api.get("/admin/automation/queue", { params: { tab, limit: 50 } });
      return res as { tab: string; items: QueueItem[] };
    },
  });

  useEffect(() => {
    if (isError) toast.error(t("admin.automation.errorLoad"));
  }, [isError, t]);

  const resolveMutation = useMutation({
    mutationFn: async (vars: { reviewId: number; action: string; confirm?: boolean; note?: string }) => {
      const { data: res } = await api.patch("/admin/automation/queue", vars);
      return res as { ok: boolean };
    },
    onSuccess: async () => {
      setConfirmTarget(null);
      await queryClient.invalidateQueries({ queryKey: ["admin", "automation"] });
    },
    onError: (error) => {
      setConfirmTarget(null);
      const message = (error as { response?: { data?: { error?: string } } })?.response?.data?.error;
      toast.error(message ?? t("admin.automation.errorLoad"));
    },
  });

  const items = data?.items ?? [];

  const actionLabel = (action?: string) => {
    if (action === "hide") return t("admin.automation.actionHide");
    if (action === "review") return t("admin.automation.actionReview");
    return t("admin.automation.actionAllow");
  };

  const formatDate = (value: string) => {
    const d = new Date(value.replace(" ", "T") + "Z");
    return d.toLocaleString(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  const tabs: Tab[] = ["review", "recent", "resolved"];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[21px] leading-snug font-semibold tracking-[-0.02em] text-foreground">
          {t("admin.automation.queueTitle")}
        </h1>
        <p className="text-sm text-muted-foreground">{t("admin.automation.queueSubtitle")}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {tabs.map((value) => (
          <button
            key={value}
            onClick={() => setTab(value)}
            className={
              "rounded-lg px-3 py-1.5 text-sm font-medium transition-colors " +
              (tab === value
                ? "bg-[var(--apple-pricing-blue)] text-white"
                : "bg-muted text-muted-foreground hover:text-foreground")
            }
          >
            {t(
              value === "review"
                ? "admin.automation.tabReview"
                : value === "recent"
                  ? "admin.automation.tabRecent"
                  : "admin.automation.tabResolved"
            )}
          </button>
        ))}
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="size-6 animate-spin text-[var(--apple-blue)]" />
        </div>
      ) : items.length === 0 ? (
        <Card className="bg-card">
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <ShieldCheck className="mb-3 size-8 text-muted-foreground/40" />
            <p className="text-sm text-muted-foreground">{t("admin.automation.noItems")}</p>
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {items.map((item) => (
            <Card key={item.id} className="bg-card">
              <CardContent className="flex flex-col gap-3 py-4">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="rounded-md bg-muted px-2 py-0.5 font-medium text-foreground">
                    {item.subject_type} #{item.subject_id}
                  </span>
                  <span className="rounded-md bg-[var(--apple-pricing-blue)]/10 px-2 py-0.5 font-medium text-[var(--apple-pricing-blue)]">
                    {item.category ?? "—"}
                  </span>
                  <span className="rounded-md bg-muted px-2 py-0.5 text-muted-foreground">
                    {item.classifier_type === "ai"
                      ? `${t("admin.automation.classifierAi")} ${item.confidence != null ? (item.confidence * 100).toFixed(0) + "%" : ""}`
                      : `${t("admin.automation.classifierRule")} · ${actionLabel(item.proposed_action)}`}
                  </span>
                  {item.urgency && item.urgency !== "normal" ? (
                    <span className="rounded-md bg-amber-500/10 px-2 py-0.5 font-medium text-amber-600 dark:text-amber-400">
                      {t(`admin.automation.urgency${item.urgency === "high" ? "High" : "Low"}`)}
                    </span>
                  ) : null}
                  <span className="ms-auto text-muted-foreground">{formatDate(item.created_at)}</span>
                </div>

                {item.subjectPreview ? (
                  <p className="whitespace-pre-wrap rounded-lg bg-muted/50 p-3 text-sm text-foreground">
                    {item.subjectPreview}
                  </p>
                ) : null}

                {item.summary ? (
                  <div className="text-sm">
                    <span className="font-medium text-foreground">{t("admin.automation.summary")}: </span>
                    <span className="text-muted-foreground">{item.summary}</span>
                  </div>
                ) : null}

                {item.reason ? (
                  <p className="text-xs text-muted-foreground">{item.reason}</p>
                ) : null}

                {Array.isArray(item.signals) && item.signals.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {(item.signals as { label?: string; weight?: number }[]).map((signal, index) => (
                      <span
                        key={`${signal.label}-${index}`}
                        className="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground"
                      >
                        {signal.label ?? "?"}
                        {signal.weight ? ` +${signal.weight}` : ""}
                      </span>
                    ))}
                  </div>
                ) : null}

                {item.draft_response ? (
                  <div className="rounded-lg border border-dashed border-input p-3 text-sm">
                    <p className="mb-1 text-xs font-medium text-muted-foreground">{t("admin.automation.draft")}</p>
                    <p className="whitespace-pre-wrap text-foreground">{item.draft_response}</p>
                  </div>
                ) : null}

                {tab === "review" && item.status === "open" ? (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-red-600 dark:text-red-400"
                      onClick={() => setConfirmTarget({ id: item.id, action: "hide" })}
                      disabled={resolveMutation.isPending}
                    >
                      <EyeOff className="me-1.5 size-4" />
                      {t("admin.automation.hide")}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        resolveMutation.mutate({ reviewId: item.id, action: "approve", confirm: true })
                      }
                      disabled={resolveMutation.isPending}
                    >
                      <CheckCircle2 className="me-1.5 size-4" />
                      {t("admin.automation.approve")}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        resolveMutation.mutate({ reviewId: item.id, action: "dismiss", confirm: true })
                      }
                      disabled={resolveMutation.isPending}
                    >
                      <XCircle className="me-1.5 size-4" />
                      {t("admin.automation.dismiss")}
                    </Button>
                  </div>
                ) : null}

                {tab === "resolved" && item.resolved_action ? (
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <ShieldCheck className="size-4" />
                    <span>{t("admin.automation.resolved")}: {item.resolved_action}</span>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Explicit confirmation for consequential actions */}
      {confirmTarget ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-md bg-card">
            <CardContent className="flex flex-col gap-4 py-5">
              <p className="text-sm text-foreground">
                {confirmTarget.action === "hide"
                  ? t("admin.automation.confirmHide")
                  : t("admin.automation.confirmRestore")}
              </p>
              <div className="flex justify-end gap-2">
                <Button variant="ghost" size="sm" onClick={() => setConfirmTarget(null)}>
                  {t("common.cancel")}
                </Button>
                <Button
                  size="sm"
                  variant={confirmTarget.action === "hide" ? "destructive" : "default"}
                  onClick={() =>
                    resolveMutation.mutate({
                      reviewId: confirmTarget.id,
                      action: confirmTarget.action,
                      confirm: true,
                    })
                  }
                  disabled={resolveMutation.isPending}
                >
                  {resolveMutation.isPending ? (
                    <Loader2 className="me-1.5 size-4 animate-spin" />
                  ) : confirmTarget.action === "hide" ? (
                    <EyeOff className="me-1.5 size-4" />
                  ) : (
                    <Undo2 className="me-1.5 size-4" />
                  )}
                  {t("common.confirm")}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  );
}
