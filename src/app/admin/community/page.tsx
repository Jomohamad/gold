"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MessagesSquare, Flag, Loader2, Eye, EyeOff, Trash2, CheckCircle2, MessageSquare, Reply, Heart, BarChart3 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useLanguage } from "@/contexts/language-context";
import api from "@/lib/api";
import toast from "react-hot-toast";
import { CommentsModeration } from "./comments-moderation";

interface AdminPost {
  id: number;
  title: string;
  author_name: string;
  status: string;
  is_hidden: number;
  report_count: number;
  created_at: string;
  views: number;
  likes: number;
  comments: number;
  replies: number;
}

interface Report {
  id: number;
  post_id: number;
  reason: string;
  author_name: string;
  created_at: string;
}

const STATUS_LABEL_KEYS: Record<string, string> = {
  pending: "admin.community.statusPending",
  approved: "admin.community.statusApproved",
  hidden: "admin.community.statusHidden",
  deleted: "admin.community.statusDeleted",
};

const STATUS_VALUES = ["pending", "approved", "hidden", "deleted"] as const;

const FILTERS = [
  { value: "", labelKey: "admin.community.filterAll" },
  { value: "pending", labelKey: "admin.community.statusPending" },
  { value: "approved", labelKey: "admin.community.statusApproved" },
  { value: "hidden", labelKey: "admin.community.statusHidden" },
  { value: "deleted", labelKey: "admin.community.statusDeleted" },
];

export default function AdminCommunityPage() {
  const { lang, t } = useLanguage();
  const statusLabel = (status: string) =>
    STATUS_LABEL_KEYS[status] ? t(STATUS_LABEL_KEYS[status]) : status;
  const [filter, setFilter] = useState("");
  const [reports, setReports] = useState<Record<number, Report[]>>({});
  const [expandedReports, setExpandedReports] = useState<Record<number, boolean>>({});

  const queryClient = useQueryClient();
  const queryKey = ["admin", "community", filter];
  const { data, isLoading } = useQuery({
    queryKey,
    queryFn: async () => {
      const { data: res } = await api.get("/admin/community", {
        params: filter ? { status: filter } : {},
      });
      return res.posts as AdminPost[];
    },
  });

  const posts = data ?? [];
  const refresh = () => queryClient.invalidateQueries({ queryKey });

  const loadReports = async (postId: number) => {
    const open = !expandedReports[postId];
    setExpandedReports((r) => ({ ...r, [postId]: open }));
    if (open) {
      try {
        const { data: res } = await api.get("/admin/community/reports", { params: { post_id: postId } });
        setReports((r) => ({ ...r, [postId]: res.reports as Report[] }));
      } catch {
        toast.error(t("admin.community.reportsLoadFailed"));
      }
    }
  };

  const statusMutation = useMutation({
    mutationFn: async ({ id, status }: { id: number; status: string }) => {
      await api.patch("/admin/community", { id, status });
    },
    onSuccess: async () => {
      toast.success(t("admin.community.postUpdated"));
      await refresh();
    },
    onError: () => toast.error(t("admin.community.updateFailed")),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => {
      await api.delete(`/admin/community?id=${id}`);
    },
    onSuccess: async () => {
      toast.success(t("admin.community.deleted"));
      await refresh();
    },
    onError: () => toast.error(t("admin.community.deleteFailed")),
  });

  const busyMutation = statusMutation.isPending ? statusMutation : deleteMutation.isPending ? deleteMutation : null;
  const busyVars = busyMutation?.variables as number | { id: number } | undefined;
  const busy =
    busyMutation && busyVars !== undefined
      ? typeof busyVars === "number"
        ? busyVars
        : busyVars.id
      : null;

  const statusColor = (status: string) => {
    if (status === "approved") return "bg-green-500/15 text-green-600 dark:text-green-400";
    if (status === "pending") return "bg-amber-500/15 text-amber-600 dark:text-amber-400";
    if (status === "deleted") return "bg-red-500/15 text-red-600 dark:text-red-400";
    return "bg-muted text-muted-foreground";
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[21px] leading-snug font-semibold tracking-[-0.02em] text-foreground">{t("admin.community.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("admin.community.subtitle")}</p>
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
      ) : posts.length === 0 ? (
        <Card className="bg-card">
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <MessagesSquare className="mb-3 size-8 text-muted-foreground/40" />
            <p className="text-sm text-muted-foreground">
              {t("admin.community.noPosts")}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {posts.map((post) => (
            <Card key={post.id} className="bg-card border-border bg-card">
              <CardContent className="flex flex-col gap-3 p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="break-words font-semibold text-foreground">{post.title}</h2>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {post.author_name} · {new Date(post.created_at).toLocaleDateString(lang === "ar" ? "ar-EG" : "en-US")}
                    </p>
                  </div>
                  <span className={"rounded-full px-2.5 py-0.5 text-xs font-medium " + statusColor(post.status)}>
                    {statusLabel(post.status)}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1" title={t("admin.community.views")}>
                    <BarChart3 className="size-3.5" />
                    {post.views ?? 0}
                  </span>
                  <span className="inline-flex items-center gap-1" title={t("admin.community.likes")}>
                    <Heart className="size-3.5" />
                    {post.likes ?? 0}
                  </span>
                  <span
                    className="inline-flex items-center gap-1"
                    title={t("admin.community.comments")}
                  >
                    <MessageSquare className="size-3.5" />
                    {post.comments ?? 0}
                  </span>
                  <span
                    className="inline-flex items-center gap-1"
                    title={t("admin.community.replies")}
                  >
                    <Reply className="size-3.5" />
                    {post.replies ?? 0}
                  </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={post.status}
                    onChange={(e) => statusMutation.mutate({ id: post.id, status: e.target.value })}
                    disabled={busy === post.id}
                    className="flex h-8 rounded-lg border border-input bg-transparent px-2 text-xs outline-none dark:bg-input/30"
                  >
                    {STATUS_VALUES.map((status) => (
                      <option key={status} value={status}>
                        {statusLabel(status)}
                      </option>
                    ))}
                  </select>

                  {post.status !== "approved" && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1 text-xs"
                      disabled={busy === post.id}
                      onClick={() => statusMutation.mutate({ id: post.id, status: "approved" })}
                    >
                      <CheckCircle2 className="size-3.5 text-green-500" />
                      {t("admin.community.approve")}
                    </Button>
                  )}

                  {post.status === "approved" && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1 text-xs"
                      disabled={busy === post.id}
                      onClick={() => statusMutation.mutate({ id: post.id, status: "hidden" })}
                    >
                      <EyeOff className="size-3.5" />
                      {t("admin.community.hide")}
                    </Button>
                  )}

                  {post.status === "hidden" && (
                    <Button
                      variant="outline"
                      size="sm"
                      className="gap-1 text-xs"
                      disabled={busy === post.id}
                      onClick={() => statusMutation.mutate({ id: post.id, status: "approved" })}
                    >
                      <Eye className="size-3.5" />
                      {t("admin.community.show")}
                    </Button>
                  )}

                  <Button
                    variant="ghost"
                    size="sm"
                    className="gap-1 text-xs"
                    onClick={() => loadReports(post.id)}
                  >
                    <Flag className="size-3.5 text-red-400" />
                    {t("admin.community.reports")} ({post.report_count})
                  </Button>

                  <Button
                    variant="ghost"
                    size="sm"
                    className="gap-1 text-xs text-destructive hover:bg-destructive/10"
                    disabled={busy === post.id}
                    onClick={() => {
                  if (
                    !window.confirm(
                      t("admin.community.deleteConfirm")
                    )
                  ) {
                    return;
                  }
                  deleteMutation.mutate(post.id);
                }}
                  >
                    <Trash2 className="size-3.5" />
                    {t("admin.community.delete")}
                  </Button>
                </div>

                {expandedReports[post.id] && (
                  <div className="rounded-lg border border-border bg-muted/30 p-3">
                    {reports[post.id]?.length ? (
                      <ul className="flex flex-col gap-2 text-xs">
                        {reports[post.id].map((r) => (
                          <li key={r.id} className="flex items-center justify-between gap-2">
                            <span className="text-foreground/90">
                              {r.reason}
                              {r.author_name
                                ? ` (${t("admin.community.reportedBy").replace("{name}", r.author_name)})`
                                : ""}
                            </span>
                            <button
                              onClick={async () => {
                                await api.delete(`/admin/community/reports?id=${r.id}`);
                                await loadReports(post.id);
                              }}
                              className="text-muted-foreground transition-colors hover:text-destructive"
                            >
                              {t("admin.community.removeReport")}
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        {t("admin.community.noReports")}
                      </p>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <CommentsModeration />
    </div>
  );
}