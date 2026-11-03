"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageSquare, Loader2, Eye, EyeOff, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useLanguage } from "@/contexts/language-context";
import api from "@/lib/api";
import toast from "react-hot-toast";

interface AdminComment {
  id: number;
  post_id: number;
  post_title: string;
  parent_id: number | null;
  content: string;
  status: string;
  author_name: string;
  author_email: string;
  created_at: string;
}

/**
 * Comment moderation for owners and managers.
 *
 * Every action here goes through `/api/admin/comments`, which re-checks the
 * session and role on the server, so hiding these buttons is never the only
 * protection.
 */
export function CommentsModeration() {
  const { lang } = useLanguage();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<"" | "hidden">("");

  const queryKey = ["admin", "comments", filter];
  const { data, isLoading } = useQuery({
    queryKey,
    queryFn: async () => {
      const { data: res } = await api.get("/admin/comments", {
        params: filter ? { filter } : {},
      });
      return res.comments as AdminComment[];
    },
  });

  const statusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: string }) => {
      await api.patch("/admin/comments", { id, status });
    },
    onSuccess: async () => {
      toast.success(lang === "ar" ? "تم تحديث التعليق" : "Comment updated");
      await queryClient.invalidateQueries({ queryKey: ["admin", "comments"] });
    },
    onError: () =>
      toast.error(lang === "ar" ? "تعذر تحديث التعليق" : "Could not update the comment"),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await api.delete(`/admin/comments?id=${id}`);
    },
    onSuccess: async () => {
      toast.success(lang === "ar" ? "تم الحذف" : "Deleted");
      await queryClient.invalidateQueries({ queryKey: ["admin", "comments"] });
    },
    onError: () => toast.error(lang === "ar" ? "تعذر الحذف" : "Delete failed"),
  });

  const comments = data ?? [];

  return (
    <section className="mt-10 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
            <MessageSquare className="size-4 text-[var(--apple-blue)]" />
            {lang === "ar" ? "تعليقات المنتدى" : "Forum comments"}
          </h2>
          <p className="text-xs text-muted-foreground">
            {lang === "ar"
              ? "إخفاء أو حذف أي تعليق. التعليقات المخفية لا تظهر للزوار."
              : "Hide or delete any comment. Hidden comments are not shown to visitors."}
          </p>
        </div>
        <div className="flex gap-2">
          {[
            { value: "" as const, label: lang === "ar" ? "الكل" : "All" },
            { value: "hidden" as const, label: lang === "ar" ? "المخفية" : "Hidden" },
          ].map((f) => (
            <button
              key={f.value || "all"}
              onClick={() => setFilter(f.value)}
              className={
                "rounded-lg px-3 py-1.5 text-xs font-medium transition-colors " +
                (filter === f.value
                  ? "bg-[var(--apple-pricing-blue)] text-white"
                  : "bg-muted text-muted-foreground hover:text-foreground")
              }
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-10">
          <Loader2 className="size-5 animate-spin text-[var(--apple-blue)]" />
        </div>
      ) : comments.length === 0 ? (
        <Card className="bg-card">
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            {lang === "ar" ? "لا توجد تعليقات" : "No comments"}
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {comments.map((comment) => (
            <Card key={comment.id} className="bg-card border-border bg-card">
              <CardContent className="flex flex-col gap-3 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="break-words text-sm text-foreground">{comment.content}</p>
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      {comment.author_name || (lang === "ar" ? "عضو" : "Member")}
                      {comment.author_email ? ` · ${comment.author_email}` : ""} ·{" "}
                      {new Date(comment.created_at).toLocaleDateString("ar-EG")}
                    </p>
                    <p className="mt-0.5 text-[11px] text-muted-foreground">
                      {lang === "ar" ? "على مشاركة" : "On post"}:{" "}
                      {comment.post_title || `#${comment.post_id}`}
                      {comment.parent_id !== null
                        ? ` · ${lang === "ar" ? "رد" : "reply"}`
                        : ""}
                    </p>
                  </div>
                  <span
                    className={
                      "rounded-full px-2.5 py-0.5 text-xs font-medium " +
                      (comment.status === "approved"
                        ? "bg-green-500/15 text-green-600 dark:text-green-400"
                        : "bg-muted text-muted-foreground")
                    }
                  >
                    {comment.status === "approved"
                      ? lang === "ar"
                        ? "ظاهر"
                        : "Visible"
                      : lang === "ar"
                        ? "مخفي"
                        : "Hidden"}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {comment.status === "approved" ? (
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1 text-xs"
                      disabled={statusMutation.isPending || deleteMutation.isPending}
                      onClick={() => statusMutation.mutate({ id: comment.id, status: "hidden" })}
                    >
                      <EyeOff className="size-3.5" />
                      {lang === "ar" ? "إخفاء" : "Hide"}
                    </Button>
                  ) : (
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1 text-xs"
                      disabled={statusMutation.isPending || deleteMutation.isPending}
                      onClick={() => statusMutation.mutate({ id: comment.id, status: "approved" })}
                    >
                      <Eye className="size-3.5" />
                      {lang === "ar" ? "إظهار" : "Show"}
                    </Button>
                  )}

                  <Button
                    variant="ghost"
                    size="sm"
                    className="gap-1 text-xs text-destructive hover:bg-destructive/10"
                    disabled={statusMutation.isPending || deleteMutation.isPending}
                    onClick={() => {
                      if (
                        !window.confirm(
                          lang === "ar"
                            ? "حذف التعليق نهائياً؟"
                            : "Delete this comment permanently?"
                        )
                      ) {
                        return;
                      }
                      deleteMutation.mutate(comment.id);
                    }}
                  >
                    <Trash2 className="size-3.5" />
                    {lang === "ar" ? "حذف" : "Delete"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </section>
  );
}