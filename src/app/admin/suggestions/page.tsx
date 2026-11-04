"use client";

import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Lightbulb, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useLanguage } from "@/contexts/language-context";
import api from "@/lib/api";
import toast from "react-hot-toast";

interface AdminSuggestion {
  id: number;
  author_name: string;
  content: string;
  status: string;
  admin_note: string;
  created_at: string;
}

const STATUS_LABEL_KEYS: Record<string, string> = {
  new: "admin.suggestions.statusNew",
  reviewing: "admin.suggestions.statusReviewing",
  accepted: "admin.suggestions.statusAccepted",
  rejected: "admin.suggestions.statusRejected",
  archived: "admin.suggestions.statusArchived",
};

const STATUS_VALUES = ["new", "reviewing", "accepted", "rejected", "archived"] as const;

const FILTERS = [
  { value: "", labelKey: "admin.suggestions.filterAll" },
  { value: "new", labelKey: "admin.suggestions.statusNew" },
  { value: "reviewing", labelKey: "admin.suggestions.statusReviewing" },
  { value: "accepted", labelKey: "admin.suggestions.statusAccepted" },
  { value: "rejected", labelKey: "admin.suggestions.statusRejected" },
  { value: "archived", labelKey: "admin.suggestions.statusArchived" },
];

export default function AdminSuggestionsPage() {
  const { lang, t } = useLanguage();
  const statusLabel = (status: string) =>
    STATUS_LABEL_KEYS[status] ? t(STATUS_LABEL_KEYS[status]) : status;
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState("");
  const [notes, setNotes] = useState<Record<number, string>>({});

  const queryKey = ["admin", "suggestions", filter];
  const { data, isLoading, isError, error } = useQuery({
    queryKey,
    queryFn: async () => {
      const { data: res } = await api.get("/admin/suggestions", {
        params: filter ? { status: filter } : {},
      });
      return res.suggestions as AdminSuggestion[];
    },
  });

  const items = data ?? [];

  // Surface fetch failures once per failed query rather than inside the
  // fetch itself, so retries do not spam the user with toasts.
  useEffect(() => {
    if (isError) {
      toast.error(
        (error as { message?: string } | undefined)?.message ??
          t("admin.suggestions.loadFailed")
      );
    }
  }, [isError, error, t]);

  const refresh = () => queryClient.invalidateQueries({ queryKey });

  const setStatusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: string }) => {
      await api.patch("/admin/suggestions", { id, status });
    },
    onSuccess: async () => {
      toast.success(t("admin.suggestions.updated"));
      await refresh();
    },
    onError: () => toast.error(t("admin.suggestions.updateFailed")),
  });

  const saveNoteMutation = useMutation({
    mutationFn: async ({ id, adminNote }: { id: number; adminNote: string }) => {
      await api.patch("/admin/suggestions", { id, admin_note: adminNote });
    },
    onSuccess: () => toast.success(t("admin.suggestions.noteSaved")),
    onError: () => toast.error(t("admin.suggestions.saveFailed")),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await api.delete(`/admin/suggestions?id=${id}`);
    },
    onSuccess: async () => {
      toast.success(t("admin.suggestions.deleted"));
      await refresh();
    },
    onError: () => toast.error(t("admin.suggestions.deleteFailed")),
  });

  // A single busy id keeps the per-row disabled state while any of the three
  // mutations is in flight.
  const busyMutation =
    setStatusMutation.isPending ? setStatusMutation : saveNoteMutation.isPending ? saveNoteMutation : deleteMutation.isPending ? deleteMutation : null;
  const busyVars = busyMutation?.variables as number | { id: number } | undefined;
  const busy =
    busyMutation && busyVars !== undefined
      ? typeof busyVars === "number"
        ? busyVars
        : busyVars.id
      : null;

  const noteValue = (s: AdminSuggestion) => notes[s.id] ?? s.admin_note;

  const statusColor = (status: string) => {
    if (status === "accepted") return "bg-green-500/15 text-green-600 dark:text-green-400";
    if (status === "new") return "bg-amber-500/15 text-amber-600 dark:text-amber-400";
    if (status === "rejected") return "bg-red-500/15 text-red-600 dark:text-red-400";
    return "bg-muted text-muted-foreground";
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[21px] leading-snug font-semibold tracking-[-0.02em] text-foreground">{t("admin.suggestions.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("admin.suggestions.subtitle")}</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {FILTERS.map((f) => (
          <button
            key={f.value}
            onClick={() => setFilter(f.value)}
            className={
              "rounded-lg px-3 py-1.5 text-sm font-medium transition-colors " +
              (filter === f.value
                ? "bg-[var(--apple-pricing-blue)] text-white"
                : "bg-muted text-muted-foreground hover:text-foreground")
            }
          >
            {t(f.labelKey)}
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
            <Lightbulb className="mb-3 size-8 text-muted-foreground/40" />
            <p className="text-sm text-muted-foreground">
              {t("admin.suggestions.empty")}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {items.map((s) => (
            <Card key={s.id} className="bg-card border-border bg-card">
              <CardContent className="flex flex-col gap-3 p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <p className="min-w-0 flex-1 whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                    {s.content}
                  </p>
                  <span className={"shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium " + statusColor(s.status)}>
                    {statusLabel(s.status)}
                  </span>
                </div>

                <p className="text-xs text-muted-foreground">
                  {t("admin.suggestions.by")} {s.author_name} · {new Date(s.created_at).toLocaleDateString(lang === "ar" ? "ar-EG" : "en-US")}
                </p>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={s.status}
                    onChange={(e) => setStatusMutation.mutate({ id: s.id, status: e.target.value })}
                    disabled={busy === s.id}
                    className="flex h-8 rounded-lg border border-input bg-transparent px-2 text-xs outline-none dark:bg-input/30"
                  >
                    {STATUS_VALUES.map((status) => (
                      <option key={status} value={status}>
                        {statusLabel(status)}
                      </option>
                    ))}
                  </select>

                  <Button
                    variant="ghost"
                    size="sm"
                    className="gap-1 text-xs text-destructive hover:bg-destructive/10"
                    disabled={busy === s.id}
                    onClick={() => deleteMutation.mutate(s.id)}
                  >
                    <Trash2 className="size-3.5" />
                    {t("admin.community.delete")}
                  </Button>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] font-medium text-muted-foreground">
                    {t("admin.suggestions.internalNote")}
                  </label>
                  <div className="flex gap-2">
                    <textarea
                      value={noteValue(s)}
                      onChange={(e) => setNotes((n) => ({ ...n, [s.id]: e.target.value }))}
                      rows={2}
                      className="flex w-full resize-none rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                    />
                    <Button variant="outline" size="sm" disabled={busy === s.id} onClick={() => saveNoteMutation.mutate({ id: s.id, adminNote: noteValue(s) })}>
                      {t("admin.suggestions.save")}
                    </Button>
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}