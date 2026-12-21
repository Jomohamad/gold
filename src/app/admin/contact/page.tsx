"use client";

import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Loader2, Mail, MailOpen, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useLanguage } from "@/contexts/language-context";
import api from "@/lib/api";
import toast from "react-hot-toast";

interface AdminContactMessage {
  id: number;
  user_id: number | null;
  name: string;
  email: string;
  subject: string;
  message: string;
  is_read: number;
  created_at: string;
}

interface ContactListResponse {
  messages: AdminContactMessage[];
  total: number;
  unread: number;
  page: number;
  limit: number;
}

const PAGE_SIZE = 50;

type ReadFilter = "" | "unread" | "read";

const FILTERS: Array<{ value: ReadFilter; labelKey: string }> = [
  { value: "", labelKey: "admin.contact.filterAll" },
  { value: "unread", labelKey: "admin.contact.filterUnread" },
  { value: "read", labelKey: "admin.contact.filterRead" },
];

export default function AdminContactPage() {
  const { lang, t } = useLanguage();
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<ReadFilter>("");
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);

  // Debounce the search box so typing does not fire a query per keystroke.
  useEffect(() => {
    const handle = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(handle);
  }, [search]);

  const params = useMemo(() => {
    const p: Record<string, string | number> = { page, limit: PAGE_SIZE };
    if (filter) p.read = filter;
    if (debouncedSearch) p.q = debouncedSearch;
    return p;
  }, [filter, debouncedSearch, page]);

  const queryKey = ["admin", "contact", params];
  const { data, isLoading, isError, error } = useQuery({
    queryKey,
    queryFn: async () => {
      const { data: res } = await api.get("/admin/contact", { params });
      return res as ContactListResponse;
    },
  });

  // Surface fetch failures once per failed query rather than inside the
  // fetch itself, so retries do not spam the user with toasts.
  useEffect(() => {
    if (isError) {
      toast.error(
        (error as { message?: string } | undefined)?.message ??
          t("admin.contact.loadFailed")
      );
    }
  }, [isError, error, t]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ["admin", "contact"] });

  const setReadMutation = useMutation({
    mutationFn: async ({ id, is_read }: { id: number; is_read: 0 | 1 }) => {
      await api.patch("/admin/contact", { id, is_read });
    },
    onSuccess: async () => {
      await refresh();
    },
    onError: () => toast.error(t("admin.contact.updateFailed")),
  });

  const busyId = setReadMutation.isPending
    ? (setReadMutation.variables as { id: number }).id
    : null;

  const items = data?.messages ?? [];
  const total = data?.total ?? 0;
  const unread = data?.unread ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  const formatDate = (value: string) => {
    // SQLite stores UTC "YYYY-MM-DD HH:MM:SS"; parse it as UTC explicitly.
    const d = new Date(value.replace(" ", "T") + "Z");
    return d.toLocaleString(lang === "ar" ? "ar-EG" : "en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[21px] leading-snug font-semibold tracking-[-0.02em] text-foreground">
          {t("admin.contact.title")}
        </h1>
        <p className="text-sm text-muted-foreground">{t("admin.contact.subtitle")}</p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.value}
              onClick={() => {
                setFilter(f.value);
                setPage(1);
              }}
              className={
                "rounded-lg px-3 py-1.5 text-sm font-medium transition-colors " +
                (filter === f.value
                  ? "bg-[var(--apple-pricing-blue)] text-white"
                  : "bg-muted text-muted-foreground hover:text-foreground")
              }
            >
              {t(f.labelKey)}
              {f.value === "unread" && unread > 0 ? ` (${unread})` : ""}
            </button>
          ))}
        </div>

        <div className="relative ms-auto w-full sm:w-64">
          <Search className="pointer-events-none absolute start-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t("admin.contact.searchPlaceholder")}
            className="h-9 w-full rounded-lg border border-input bg-transparent ps-8 pe-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
          />
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="size-6 animate-spin text-[var(--apple-blue)]" />
        </div>
      ) : items.length === 0 ? (
        <Card className="bg-card">
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <Mail className="mb-3 size-8 text-muted-foreground/40" />
            <p className="text-sm text-muted-foreground">{t("admin.contact.empty")}</p>
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {items.map((m) => (
            <Card
              key={m.id}
              className={
                "bg-card border-border " +
                (m.is_read === 0 ? "border-s-2 border-s-[var(--apple-pricing-blue)]" : "")
              }
            >
              <CardContent className="flex flex-col gap-3 p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">
                      {m.subject || t("admin.contact.noSubject")}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {m.name} · {m.email}
                      {m.user_id !== null ? ` · ${t("admin.contact.member")}` : ""}
                    </p>
                  </div>
                  <span
                    className={
                      "shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium " +
                      (m.is_read === 0
                        ? "bg-red-500/15 text-red-600 dark:text-red-400"
                        : "bg-muted text-muted-foreground")
                    }
                  >
                    {m.is_read === 0 ? t("admin.contact.unread") : t("admin.contact.read")}
                  </span>
                </div>

                <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">
                  {m.message}
                </p>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-muted-foreground">{formatDate(m.created_at)}</p>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="gap-1 text-xs"
                    disabled={busyId === m.id}
                    onClick={() =>
                      setReadMutation.mutate({ id: m.id, is_read: m.is_read === 1 ? 0 : 1 })
                    }
                  >
                    {m.is_read === 1 ? (
                      <>
                        <Mail className="size-3.5" />
                        {t("admin.contact.markUnread")}
                      </>
                    ) : (
                      <>
                        <MailOpen className="size-3.5" />
                        {t("admin.contact.markRead")}
                      </>
                    )}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-muted-foreground">
            {t("admin.contact.pageOf")} {page} / {totalPages} · {total}
          </p>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
            >
              {t("admin.contact.prev")}
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page >= totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              {t("admin.contact.next")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
