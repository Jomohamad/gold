"use client";

import { useEffect, useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { HelpCircle, Loader2, Search, Sparkles, TrendingUp } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/language-context";
import api from "@/lib/api";
import toast from "react-hot-toast";

interface TestResult {
  kind: "faq" | "price";
  matched: boolean;
  answer?: string;
  stale?: boolean;
  updatedAt?: string | null;
  faqId?: number;
  score?: number;
  matchedQuestion?: string;
  minScore?: number;
  reason?: string;
}

interface UnansweredItem {
  id: number;
  subject_type: string;
  subject_id: number;
  question: string;
  lang: string;
  occurrences: number;
  updated_at: string;
}

interface UsageItem {
  id: number;
  faq_id: number;
  subject_type: string;
  subject_id: number;
  matched_question: string;
  match_score: number;
  source: string;
  created_at: string;
  question_ar: string;
  question_en: string;
}

type View = "test" | "unanswered" | "history";

export default function AutomationFaqPage() {
  const { t } = useLanguage();
  const [view, setView] = useState<View>("test");
  const [question, setQuestion] = useState("");
  const [result, setResult] = useState<TestResult | null>(null);

  const unansweredQuery = useQuery({
    queryKey: ["admin", "automation", "faq", "unanswered"],
    queryFn: async () => {
      const { data } = await api.get("/admin/automation/faq", { params: { view: "unanswered" } });
      return data as { items: UnansweredItem[] };
    },
    enabled: view === "unanswered",
  });

  const historyQuery = useQuery({
    queryKey: ["admin", "automation", "faq", "history"],
    queryFn: async () => {
      const { data } = await api.get("/admin/automation/faq", { params: { view: "history" } });
      return data as { items: UsageItem[] };
    },
    enabled: view === "history",
  });

  useEffect(() => {
    if (unansweredQuery.isError || historyQuery.isError) toast.error(t("admin.automation.errorLoad"));
  }, [unansweredQuery.isError, historyQuery.isError, t]);

  const testMutation = useMutation({
    mutationFn: async (q: string) => {
      const { data } = await api.post("/admin/automation/faq", { action: "test", question: q });
      return data as TestResult;
    },
    onSuccess: (data) => setResult(data),
    onError: () => toast.error(t("admin.automation.errorLoad")),
  });

  const formatDate = (value: string) => {
    const d = new Date(value.replace(" ", "T") + "Z");
    return d.toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  };

  const views: View[] = ["test", "unanswered", "history"];

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[21px] leading-snug font-semibold tracking-[-0.02em] text-foreground">
          {t("admin.automation.automationFaqTitle")}
        </h1>
        <p className="text-sm text-muted-foreground">{t("admin.automation.faqGateHint")}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {views.map((value) => (
          <button
            key={value}
            onClick={() => setView(value)}
            className={
              "rounded-lg px-3 py-1.5 text-sm font-medium transition-colors " +
              (view === value
                ? "bg-[var(--apple-pricing-blue)] text-white"
                : "bg-muted text-muted-foreground hover:text-foreground")
            }
          >
            {t(
              value === "test"
                ? "admin.automation.faqTestTitle"
                : value === "unanswered"
                  ? "admin.automation.faqUnansweredTitle"
                  : "admin.automation.faqHistoryTitle"
            )}
          </button>
        ))}
      </div>

      {view === "test" ? (
        <Card className="bg-card">
          <CardContent className="flex flex-col gap-4 py-5">
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && question.trim() && !testMutation.isPending) {
                    testMutation.mutate(question.trim());
                  }
                }}
                placeholder={t("admin.automation.faqTestPlaceholder")}
                className="h-9 flex-1 rounded-lg border border-input bg-transparent px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
              />
              <Button
                size="sm"
                onClick={() => testMutation.mutate(question.trim())}
                disabled={!question.trim() || testMutation.isPending}
              >
                {testMutation.isPending ? (
                  <Loader2 className="me-1.5 size-4 animate-spin" />
                ) : (
                  <Search className="me-1.5 size-4" />
                )}
                {t("admin.automation.faqTestRun")}
              </Button>
            </div>

            {result ? (
              <div className="flex flex-col gap-3 rounded-lg border border-input p-4">
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  {result.matched ? (
                    <span className="flex items-center gap-1 rounded-md bg-emerald-500/10 px-2 py-0.5 font-medium text-emerald-600 dark:text-emerald-400">
                      <Sparkles className="size-3.5" />
                      {result.kind === "price" ? t("admin.automation.faqPrice") : t("admin.automation.faqMatched")}
                    </span>
                  ) : (
                    <span className="rounded-md bg-amber-500/10 px-2 py-0.5 font-medium text-amber-600 dark:text-amber-400">
                      {t("admin.automation.faqNoMatch")}
                    </span>
                  )}
                  {result.score != null ? (
                    <span className="text-muted-foreground">
                      {t("admin.automation.faqScore")}: {result.score.toFixed(2)}
                    </span>
                  ) : null}
                  {result.stale ? (
                    <span className="rounded-md bg-red-500/10 px-2 py-0.5 font-medium text-red-600 dark:text-red-400">
                      {t("admin.automation.faqPriceStale")}
                    </span>
                  ) : null}
                </div>

                {result.matchedQuestion ? (
                  <p className="text-sm text-muted-foreground">
                    <span className="font-medium text-foreground">{t("admin.automation.faqMatchedItem")}: </span>
                    {result.matchedQuestion}
                  </p>
                ) : null}

                {result.answer ? (
                  <div>
                    <p className="mb-1 text-xs font-medium text-muted-foreground">{t("admin.automation.faqAnswer")}</p>
                    <p className="whitespace-pre-wrap rounded-lg bg-muted/50 p-3 text-sm text-foreground">
                      {result.answer}
                    </p>
                  </div>
                ) : null}

                {!result.matched && result.reason ? (
                  <p className="text-sm text-muted-foreground">{result.reason}</p>
                ) : null}
              </div>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {view === "unanswered" ? (
        unansweredQuery.isLoading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="size-6 animate-spin text-[var(--apple-blue)]" />
          </div>
        ) : (unansweredQuery.data?.items ?? []).length === 0 ? (
          <Card className="bg-card">
            <CardContent className="flex flex-col items-center justify-center py-16 text-center">
              <HelpCircle className="mb-3 size-8 text-muted-foreground/40" />
              <p className="text-sm text-muted-foreground">{t("admin.automation.noItems")}</p>
            </CardContent>
          </Card>
        ) : (
          <div className="flex flex-col gap-3">
            {(unansweredQuery.data?.items ?? []).map((item) => (
              <Card key={item.id} className="bg-card">
                <CardContent className="flex flex-wrap items-center gap-3 py-3 text-sm">
                  <span className="rounded-md bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                    {item.subject_type} #{item.subject_id}
                  </span>
                  <span className="flex-1 text-foreground">{item.question}</span>
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    <TrendingUp className="size-3.5" />
                    {item.occurrences}
                  </span>
                  <span className="text-xs text-muted-foreground">{formatDate(item.updated_at)}</span>
                </CardContent>
              </Card>
            ))}
          </div>
        )
      ) : null}

      {view === "history" ? (
        historyQuery.isLoading ? (
          <div className="flex items-center justify-center py-20">
            <Loader2 className="size-6 animate-spin text-[var(--apple-blue)]" />
          </div>
        ) : (historyQuery.data?.items ?? []).length === 0 ? (
          <Card className="bg-card">
            <CardContent className="flex flex-col items-center justify-center py-16 text-center">
              <TrendingUp className="mb-3 size-8 text-muted-foreground/40" />
              <p className="text-sm text-muted-foreground">{t("admin.automation.noItems")}</p>
            </CardContent>
          </Card>
        ) : (
          <div className="flex flex-col gap-3">
            {(historyQuery.data?.items ?? []).map((item) => (
              <Card key={item.id} className="bg-card">
                <CardContent className="flex flex-wrap items-center gap-3 py-3 text-sm">
                  <span className="rounded-md bg-[var(--apple-pricing-blue)]/10 px-2 py-0.5 text-xs font-medium text-[var(--apple-pricing-blue)]">
                    #{item.faq_id}
                  </span>
                  <span className="flex-1 text-foreground" dir="auto">
                    {item.question_ar || item.question_en || item.matched_question}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {t("admin.automation.faqScore")}: {Number(item.match_score).toFixed(2)}
                  </span>
                  <span className="text-xs text-muted-foreground">{formatDate(item.created_at)}</span>
                </CardContent>
              </Card>
            ))}
          </div>
        )
      ) : null}
    </div>
  );
}
