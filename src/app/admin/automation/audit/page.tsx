"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { History, Loader2, Lock, RefreshCw, Undo2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/language-context";
import api from "@/lib/api";
import toast from "react-hot-toast";

interface AuditItem {
  id: number;
  actor: string;
  action: string;
  subjectType: string;
  subjectId: number;
  previousState: Record<string, unknown>;
  resultingState: Record<string, unknown>;
  reversible: boolean;
  createdAt: string;
}

const PAGE_SIZE = 50;

export default function AutomationAuditPage() {
  const { t } = useLanguage();
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState<number | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["admin", "automation", "audit", page],
    queryFn: async () => {
      const { data: res } = await api.get("/admin/automation/audit", {
        params: { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE },
      });
      return res as { total: number; items: AuditItem[] };
    },
  });

  useEffect(() => {
    if (isError) toast.error(t("admin.automation.errorLoad"));
  }, [isError, t]);

  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const items = data?.items ?? [];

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

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-[21px] leading-snug font-semibold tracking-[-0.02em] text-foreground">
            {t("admin.automation.auditTitle")}
          </h1>
          <p className="text-sm text-muted-foreground">{t("admin.automation.auditSubtitle")}</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => setPage(1)}>
          <RefreshCw className="me-1.5 size-4" />
          {t("admin.automation.refresh")}
        </Button>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="size-6 animate-spin text-[var(--apple-blue)]" />
        </div>
      ) : items.length === 0 ? (
        <Card className="bg-card">
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <History className="mb-3 size-8 text-muted-foreground/40" />
            <p className="text-sm text-muted-foreground">{t("admin.automation.auditEmpty")}</p>
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-2">
          {items.map((item) => (
            <Card key={item.id} className="bg-card">
              <CardContent className="py-3">
                <button
                  className="flex w-full flex-wrap items-center gap-3 text-start text-sm"
                  onClick={() => setExpanded(expanded === item.id ? null : item.id)}
                >
                  <span className="rounded-md bg-muted px-2 py-0.5 font-mono text-xs text-foreground">
                    {item.action}
                  </span>
                  {item.subjectType ? (
                    <span className="text-xs text-muted-foreground">
                      {item.subjectType} #{item.subjectId}
                    </span>
                  ) : null}
                  <span className="text-xs text-muted-foreground">{item.actor}</span>
                  <span className="ms-auto flex items-center gap-2 text-xs text-muted-foreground">
                    {item.reversible ? (
                      <span className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                        <Undo2 className="size-3.5" />
                        {t("admin.automation.auditReversible")}
                      </span>
                    ) : (
                      <span className="flex items-center gap-1">
                        <Lock className="size-3.5" />
                        {t("admin.automation.auditIrreversible")}
                      </span>
                    )}
                    {formatDate(item.createdAt)}
                  </span>
                </button>

                {expanded === item.id ? (
                  <div className="mt-3 grid gap-3 rounded-lg bg-muted/50 p-3 text-xs md:grid-cols-2">
                    <div>
                      <p className="mb-1 font-medium text-foreground">{t("admin.automation.auditPrevious")}</p>
                      <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all text-muted-foreground">
                        {JSON.stringify(item.previousState, null, 2)}
                      </pre>
                    </div>
                    <div>
                      <p className="mb-1 font-medium text-foreground">{t("admin.automation.auditResulting")}</p>
                      <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-all text-muted-foreground">
                        {JSON.stringify(item.resultingState, null, 2)}
                      </pre>
                    </div>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {totalPages > 1 ? (
        <div className="flex items-center justify-center gap-3">
          <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
            {t("admin.contact.prev")}
          </Button>
          <span className="text-sm text-muted-foreground">
            {page} / {totalPages}
          </span>
          <Button variant="outline" size="sm" disabled={page >= totalPages} onClick={() => setPage((p) => p + 1)}>
            {t("admin.contact.next")}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
