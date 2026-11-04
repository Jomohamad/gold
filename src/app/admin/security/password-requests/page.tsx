"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Inbox, Check, X, Loader2, RefreshCw } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  useAdminPasswordRequests,
  useReviewPasswordRequest,
} from "@/hooks/use-admin-password-requests";
import { useLanguage } from "@/contexts/language-context";
import { cn } from "@/lib/utils";

const STATUS_STYLES: Record<string, string> = {
  PENDING: "bg-amber-500/10 text-amber-600 dark:text-amber-400",
  APPROVED: "bg-emerald-500/10 text-emerald-500",
  REJECTED: "bg-destructive/10 text-destructive",
  EXPIRED: "bg-muted text-muted-foreground",
};

export default function AdminPasswordRequestsPage() {
  const { lang } = useLanguage();
  const [showHistory, setShowHistory] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);

  const { data, isLoading, isError, refetch, isFetching } = useAdminPasswordRequests(showHistory);
  const review = useReviewPasswordRequest();

  const requests = data?.requests ?? [];

  function decide(id: number, action: "APPROVE" | "REJECT") {
    setBusyId(id);
    review.mutate(
      { id, action },
      { onSettled: () => setBusyId(null) }
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-full bg-secondary">
            <Inbox className="size-5 text-[var(--apple-blue)]" />
          </div>
          <div>
            <h1 className="text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground">
              {lang === "ar" ? "طلبات تغيير كلمة المرور" : "Password change requests"}
            </h1>
            <p className="text-sm text-muted-foreground">
              {lang === "ar"
                ? "لا تتغير كلمة مرور أي مسؤول إلا بعد اعتمادك الطلب"
                : "No admin password changes until you approve a request"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant={showHistory ? "default" : "outline"}
            className={cn(
              "h-8 text-xs",
              showHistory && "bg-[var(--apple-pricing-blue)] text-white hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)]"
            )}
            onClick={() => setShowHistory((v) => !v)}
          >
            {lang === "ar" ? "عرض السجل" : "Show history"}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="size-8"
            onClick={() => void refetch()}
            disabled={isFetching}
            aria-label="refresh"
          >
            <RefreshCw className={cn("size-4", isFetching && "animate-spin")} />
          </Button>
        </div>
      </div>

      {isError ? (
        <Card className="bg-card border-destructive/40">
          <CardContent className="py-8 text-center text-sm text-destructive">
            {lang === "ar" ? "تعذر تحميل الطلبات." : "Failed to load requests."}
          </CardContent>
        </Card>
      ) : isLoading ? (
        <div className="flex min-h-[40vh] items-center justify-center">
          <div className="size-8 animate-spin rounded-full border-2 border-border border-t-[var(--apple-pricing-blue)]" />
        </div>
      ) : requests.length === 0 ? (
        <Card className="bg-card border-border">
          <CardContent className="py-12 text-center">
            <Inbox className="mx-auto mb-3 size-8 text-muted-foreground/50" />
            <p className="text-sm text-muted-foreground">
              {lang === "ar"
                ? "لا توجد طلبات معلّقة حاليًا."
                : "There are no pending requests."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {requests.map((request) => (
            <motion.div
              key={request.id}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
            >
              <Card className="bg-card border-border">
                <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
                  <div className="min-w-0 space-y-1">
                    <p className="truncate text-sm font-medium text-foreground">
                      {request.admin_email}
                    </p>
                    <span
                      className={cn(
                        "inline-block rounded-full px-2 py-0.5 text-[11px] font-medium",
                        request.target_type === "moderator"
                          ? "bg-sky-500/10 text-sky-600 dark:text-sky-400"
                          : "bg-secondary text-amber-600 dark:text-amber-400"
                      )}
                    >
                      {request.target_type === "moderator"
                        ? lang === "ar"
                          ? "مسؤول مفوّض"
                          : "Delegated admin"
                        : lang === "ar"
                          ? "مسؤول فرعي"
                          : "Secondary admin"}
                    </span>
                    <p className="text-xs text-muted-foreground">
                      {lang === "ar" ? "تاريخ الطلب" : "Requested"}:{" "}
                      {new Date(request.created_at.replace(" ", "T") + "Z").toLocaleString(
                        lang === "ar" ? "ar-EG" : "en-GB"
                      )}
                    </p>
                    {request.reviewed_at && (
                      <p className="text-xs text-muted-foreground">
                        {lang === "ar" ? "تمت المراجعة" : "Reviewed"}:{" "}
                        {request.reviewed_by ?? "—"}
                      </p>
                    )}
                  </div>

                  <div className="flex items-center gap-3">
                    <span
                      className={cn(
                        "rounded-full px-2.5 py-1 text-xs font-medium",
                        STATUS_STYLES[request.status] ?? "bg-muted text-muted-foreground"
                      )}
                    >
                      {request.status}
                    </span>

                    {request.status === "PENDING" && (
                      <>
                        <Button
                          size="sm"
                          className="h-8 gap-1.5 bg-emerald-600 text-white hover:bg-emerald-700"
                          disabled={busyId === request.id}
                          onClick={() => decide(request.id, "APPROVE")}
                        >
                          {busyId === request.id ? (
                            <Loader2 className="size-3.5 animate-spin" />
                          ) : (
                            <Check className="size-3.5" />
                          )}
                          {lang === "ar" ? "اعتماد" : "Approve"}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 gap-1.5"
                          disabled={busyId === request.id}
                          onClick={() => decide(request.id, "REJECT")}
                        >
                          <X className="size-3.5" />
                          {lang === "ar" ? "رفض" : "Reject"}
                        </Button>
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          ))}
        </div>
      )}

      <p className="text-xs text-muted-foreground">
        {lang === "ar"
          ? "كل قرار يُسجَّل في سجل الوصول."
          : "Every decision is recorded in the access log."}
      </p>
    </div>
  );
}