"use client";

import { useEffect, useState } from "react";
import { useQuery, useQueryClient, useMutation } from "@tanstack/react-query";
import {
  Bot,
  Inbox,
  Loader2,
  MessageSquareWarning,
  PlayCircle,
  ShieldAlert,
  Sparkles,
  TriangleAlert,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/language-context";
import api from "@/lib/api";
import toast from "react-hot-toast";

interface OverviewResponse {
  mode: "shadow" | "live";
  switches: { moderation: boolean; faq: boolean; contact: boolean };
  thresholds: { hideScore: number; reviewScore: number; faqMinScore: number };
  queue: { pending: number; processing: number; failed: number; done: number };
  totalClassified: number;
  openReviews: number;
  failedRows: number;
  categories: Record<string, number>;
  actions: Record<string, number>;
  faqUsed: number;
  unanswered: number;
  contactSummaries: number;
  lastRun: {
    id: number;
    status: string;
    processed: number;
    succeeded: number;
    failed: number;
    mode: string;
    triggeredBy: string;
    startedAt: string;
    finishedAt: string | null;
    durationMs: number | null;
    error: string;
  } | null;
}

function StatCard({
  icon,
  label,
  value,
  tone = "normal",
}: {
  icon: React.ReactNode;
  label: string;
  value: number | string;
  tone?: "normal" | "warn" | "bad";
}) {
  const valueTone =
    tone === "bad" ? "text-red-600 dark:text-red-400" : tone === "warn" ? "text-amber-600 dark:text-amber-400" : "text-foreground";
  return (
    <Card className="bg-card">
      <CardContent className="flex items-center gap-3 py-4">
        <span className="text-muted-foreground">{icon}</span>
        <div className="min-w-0">
          <p className={`text-xl font-semibold leading-tight ${valueTone}`}>{value}</p>
          <p className="truncate text-xs text-muted-foreground">{label}</p>
        </div>
      </CardContent>
    </Card>
  );
}

export default function AutomationOverviewPage() {
  const { t } = useLanguage();
  const queryClient = useQueryClient();
  const [now, setNow] = useState(() => Date.now());

  const queryKey = ["admin", "automation", "overview", now];
  const { data, isLoading, isError } = useQuery({
    queryKey,
    queryFn: async () => {
      const { data: res } = await api.get("/admin/automation/overview");
      return res as OverviewResponse;
    },
    refetchInterval: 30_000,
  });

  useEffect(() => {
    if (isError) toast.error(t("admin.automation.errorLoad"));
  }, [isError, t]);

  const refresh = () => {
    setNow(Date.now());
    queryClient.invalidateQueries({ queryKey: ["admin", "automation"] });
  };

  const processMutation = useMutation({
    mutationFn: async () => {
      const { data: res } = await api.post("/admin/automation/queue", {});
      return res as { processed: number; succeeded: number; failed: number };
    },
    onSuccess: (res) => {
      toast.success(
        `${t("admin.automation.processResult")}: ${res.processed} / ✓${res.succeeded} / ✗${res.failed}`
      );
      refresh();
    },
    onError: () => toast.error(t("admin.automation.errorLoad")),
  });

  if (isLoading && !data) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="size-6 animate-spin text-[var(--apple-blue)]" />
      </div>
    );
  }

  const mode = data?.mode ?? "shadow";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[21px] leading-snug font-semibold tracking-[-0.02em] text-foreground">
            {t("admin.automation.title")}
          </h1>
          <p className="text-sm text-muted-foreground">{t("admin.automation.subtitle")}</p>
        </div>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm" onClick={refresh}>
            {t("admin.automation.refresh")}
          </Button>
          <Button
            size="sm"
            onClick={() => processMutation.mutate()}
            disabled={processMutation.isPending}
          >
            {processMutation.isPending ? (
              <Loader2 className="me-1.5 size-4 animate-spin" />
            ) : (
              <PlayCircle className="me-1.5 size-4" />
            )}
            {processMutation.isPending ? t("admin.automation.processing") : t("admin.automation.processNow")}
          </Button>
        </div>
      </div>

      {/* Clear, permanent mode indicator */}
      <div
        className={
          "flex items-center gap-2 rounded-lg border px-4 py-3 text-sm font-medium " +
          (mode === "live"
            ? "border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300"
            : "border-[var(--apple-pricing-blue)]/40 bg-[var(--apple-pricing-blue)]/10 text-[var(--apple-pricing-blue)]")
        }
      >
        <Bot className="size-4 shrink-0" />
        <span>{mode === "live" ? t("admin.automation.modeLive") : t("admin.automation.modeShadow")}</span>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <StatCard icon={<Inbox className="size-5" />} label={t("admin.automation.queueDepth")} value={data?.queue.pending ?? 0} />
        <StatCard icon={<Sparkles className="size-5" />} label={t("admin.automation.totalClassified")} value={data?.totalClassified ?? 0} />
        <StatCard
          icon={<MessageSquareWarning className="size-5" />}
          label={t("admin.automation.openReviews")}
          value={data?.openReviews ?? 0}
          tone={(data?.openReviews ?? 0) > 0 ? "warn" : "normal"}
        />
        <StatCard icon={<ShieldAlert className="size-5" />} label={t("admin.automation.faqUsed")} value={data?.faqUsed ?? 0} />
        <StatCard icon={<TriangleAlert className="size-5" />} label={t("admin.automation.unanswered")} value={data?.unanswered ?? 0} />
        <StatCard
          icon={<TriangleAlert className="size-5" />}
          label={t("admin.automation.queueFailed")}
          value={data?.queue.failed ?? 0}
          tone={(data?.queue.failed ?? 0) > 0 ? "bad" : "normal"}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="bg-card lg:col-span-1">
          <CardContent className="flex flex-col gap-4 py-5">
            <div>
              <h2 className="text-sm font-semibold text-foreground">{t("admin.automation.thresholds")}</h2>
              <div className="mt-2 flex flex-col gap-1.5 text-sm text-muted-foreground">
                <div className="flex justify-between">
                  <span>{t("admin.automation.hideThreshold")}</span>
                  <span className="font-medium text-foreground">{data?.thresholds.hideScore ?? "—"}</span>
                </div>
                <div className="flex justify-between">
                  <span>{t("admin.automation.reviewThreshold")}</span>
                  <span className="font-medium text-foreground">{data?.thresholds.reviewScore ?? "—"}</span>
                </div>
                <div className="flex justify-between">
                  <span>{t("admin.automation.faqThreshold")}</span>
                  <span className="font-medium text-foreground">{data?.thresholds.faqMinScore ?? "—"}</span>
                </div>
              </div>
            </div>

            <div>
              <h2 className="text-sm font-semibold text-foreground">{t("admin.automation.switches")}</h2>
              <div className="mt-2 flex flex-col gap-1.5 text-sm text-muted-foreground">
                {(
                  [
                    ["switchModeration", data?.switches.moderation],
                    ["switchFaq", data?.switches.faq],
                    ["switchContact", data?.switches.contact],
                  ] as const
                ).map(([key, on]) => (
                  <div key={key} className="flex justify-between">
                    <span>{t(`admin.automation.${key}`)}</span>
                    <span className={on ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400"}>
                      {on ? t("admin.automation.on") : t("admin.automation.off")}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div>
              <h2 className="text-sm font-semibold text-foreground">{t("admin.automation.lastRun")}</h2>
              {data?.lastRun ? (
                <div className="mt-2 flex flex-col gap-1 text-sm text-muted-foreground">
                  <div className="flex justify-between">
                    <span>{data.lastRun.status}</span>
                    <span>
                      {data.lastRun.processed} / ✓{data.lastRun.succeeded} / ✗{data.lastRun.failed}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>{data.lastRun.triggeredBy}</span>
                    <span>{data.lastRun.durationMs !== null ? `${data.lastRun.durationMs}ms` : ""}</span>
                  </div>
                  {data.lastRun.error ? (
                    <p className="break-words text-xs text-red-600 dark:text-red-400">{data.lastRun.error}</p>
                  ) : null}
                </div>
              ) : (
                <p className="mt-2 text-sm text-muted-foreground">{t("admin.automation.noRuns")}</p>
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card">
          <CardContent className="py-5">
            <h2 className="text-sm font-semibold text-foreground">{t("admin.automation.byCategory")}</h2>
            <div className="mt-3 flex flex-col gap-2">
              {Object.keys(data?.categories ?? {}).length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("admin.automation.noItems")}</p>
              ) : (
                Object.entries(data?.categories ?? {}).map(([category, count]) => (
                  <div key={category} className="flex items-center gap-2 text-sm">
                    <span className="w-40 shrink-0 truncate text-muted-foreground" title={category}>
                      {category}
                    </span>
                    <span className="h-2 rounded-full bg-[var(--apple-pricing-blue)]" style={{ width: `${Math.min(100, count * 8)}%` }} />
                    <span className="font-medium text-foreground">{count}</span>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="bg-card">
          <CardContent className="py-5">
            <h2 className="text-sm font-semibold text-foreground">{t("admin.automation.byAction")}</h2>
            <div className="mt-3 flex flex-col gap-2">
              {Object.keys(data?.actions ?? {}).length === 0 ? (
                <p className="text-sm text-muted-foreground">{t("admin.automation.noItems")}</p>
              ) : (
                Object.entries(data?.actions ?? {}).map(([action, count]) => (
                  <div key={action} className="flex items-center justify-between text-sm">
                    <span className="text-muted-foreground">{action}</span>
                    <span className="font-medium text-foreground">{count}</span>
                  </div>
                ))
              )}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
