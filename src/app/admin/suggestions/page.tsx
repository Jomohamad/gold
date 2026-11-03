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

const FILTERS = [
  { value: "", label: "الكل" },
  { value: "new", label: "جديدة" },
  { value: "reviewing", label: "قيد المراجعة" },
  { value: "accepted", label: "مقبولة" },
  { value: "rejected", label: "مرفوضة" },
  { value: "archived", label: "مؤرشفة" },
];

const STATUS_LABELS: Record<string, string> = {
  new: "جديدة",
  reviewing: "قيد المراجعة",
  accepted: "مقبولة",
  rejected: "مرفوضة",
  archived: "مؤرشفة",
};

export default function AdminSuggestionsPage() {
  const { lang, t } = useLanguage();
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
          (lang === "ar" ? "تعذر تحميل الاقتراحات" : "Could not load suggestions")
      );
    }
  }, [isError, error, lang]);

  const refresh = () => queryClient.invalidateQueries({ queryKey });

  const setStatusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: string }) => {
      await api.patch("/admin/suggestions", { id, status });
    },
    onSuccess: async () => {
      toast.success(lang === "ar" ? "تم التحديث" : "Updated");
      await refresh();
    },
    onError: () => toast.error(lang === "ar" ? "تعذر التحديث" : "Update failed"),
  });

  const saveNoteMutation = useMutation({
    mutationFn: async ({ id, adminNote }: { id: number; adminNote: string }) => {
      await api.patch("/admin/suggestions", { id, admin_note: adminNote });
    },
    onSuccess: () =>
      toast.success(lang === "ar" ? "تم حفظ الملاحظة الداخلية" : "Internal note saved"),
    onError: () => toast.error(lang === "ar" ? "تعذر الحفظ" : "Save failed"),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await api.delete(`/admin/suggestions?id=${id}`);
    },
    onSuccess: async () => {
      toast.success(lang === "ar" ? "تم الحذف" : "Deleted");
      await refresh();
    },
    onError: () => toast.error(lang === "ar" ? "تعذر الحذف" : "Delete failed"),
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
            {f.label}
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
              {lang === "ar" ? "لا توجد اقتراحات" : "No suggestions"}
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
                    {STATUS_LABELS[s.status] ?? s.status}
                  </span>
                </div>

                <p className="text-xs text-muted-foreground">
                  {lang === "ar" ? "من" : "By"} {s.author_name} · {new Date(s.created_at).toLocaleDateString("ar-EG")}
                </p>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={s.status}
                    onChange={(e) => setStatusMutation.mutate({ id: s.id, status: e.target.value })}
                    disabled={busy === s.id}
                    className="flex h-8 rounded-lg border border-input bg-transparent px-2 text-xs outline-none dark:bg-input/30"
                  >
                    <option value="new">جديدة</option>
                    <option value="reviewing">قيد المراجعة</option>
                    <option value="accepted">مقبولة</option>
                    <option value="rejected">مرفوضة</option>
                    <option value="archived">مؤرشفة</option>
                  </select>

                  <Button
                    variant="ghost"
                    size="sm"
                    className="gap-1 text-xs text-destructive hover:bg-destructive/10"
                    disabled={busy === s.id}
                    onClick={() => deleteMutation.mutate(s.id)}
                  >
                    <Trash2 className="size-3.5" />
                    {lang === "ar" ? "حذف" : "Delete"}
                  </Button>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] font-medium text-muted-foreground">
                    {lang === "ar" ? "ملاحظة داخلية" : "Internal note"}
                  </label>
                  <div className="flex gap-2">
                    <textarea
                      value={noteValue(s)}
                      onChange={(e) => setNotes((n) => ({ ...n, [s.id]: e.target.value }))}
                      rows={2}
                      className="flex w-full resize-none rounded-lg border border-input bg-transparent px-2.5 py-1.5 text-xs outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                    />
                    <Button variant="outline" size="sm" disabled={busy === s.id} onClick={() => saveNoteMutation.mutate({ id: s.id, adminNote: noteValue(s) })}>
                      {lang === "ar" ? "حفظ" : "Save"}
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