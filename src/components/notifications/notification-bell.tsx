"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, ChevronRight } from "lucide-react";
import { Popover } from "@base-ui/react/popover";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/contexts/language-context";
import { useCurrentUser } from "@/hooks/use-user";
import { parseTimestamp } from "@/lib/daily-report-core";
import { navigateToPublicHref } from "@/lib/url-obfuscation-client";
import { cn } from "@/lib/utils";
import api from "@/lib/api";

type NotificationType = "new" | "update" | "warning" | "general";

interface PublicNotification {
  id: number;
  title: string;
  body: string;
  type: NotificationType;
  created_at: string;
  published_at: string | null;
  read: boolean;
}

interface UserNotification {
  id: number;
  type: string;
  title: string;
  body: string;
  url: string;
  read_at: string | null;
  created_at: string;
}

interface MergedNotification {
  key: string;
  source: "broadcast" | "user";
  id: number;
  title: string;
  body: string;
  type: NotificationType;
  created_at: string;
  read: boolean;
  url?: string;
}

const TYPE_DOT: Record<NotificationType, string> = {
  new: "bg-emerald-500",
  update: "bg-sky-500",
  warning: "bg-amber-500",
  general: "bg-muted-foreground",
};

function getAnonId() {
  if (typeof window === "undefined") return null;
  try {
    let id = localStorage.getItem("notif_anon_id");
    if (!id) {
      id = `anon_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      localStorage.setItem("notif_anon_id", id);
    }
    return id;
  } catch {
    return null;
  }
}

function asType(value: string): NotificationType {
  return value === "new" || value === "update" || value === "warning" ? value : "general";
}

function formatTimestamp(value: string, locale: string): string {
  const time = parseTimestamp(value);
  if (time === null) return "";
  try {
    return new Intl.DateTimeFormat(locale, {
      timeZone: "Africa/Cairo",
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(time));
  } catch {
    return "";
  }
}

/**
 * Notification bell with a compact anchored dropdown.
 *
 * The panel is portaled and anchored below the bell rather than opening a
 * full-height side drawer, so it never gets clipped by a parent and stays
 * usable on mobile. It opens only on an explicit bell click: newly polled
 * notifications update the unread badge but never force the panel open.
 */
export function NotificationBell() {
  const { lang } = useLanguage();
  const router = useRouter();
  const queryClient = useQueryClient();
  const isAr = lang === "ar";
  const [open, setOpen] = useState(false);
  const [anonId, setAnonId] = useState<string | null>(null);

  useEffect(() => {
    const id = getAnonId();
    if (id) {
      const timer = setTimeout(() => setAnonId(id), 0);
      return () => clearTimeout(timer);
    }
  }, []);

  const publicKey = useMemo(() => ["notifications", "public", lang, anonId], [lang, anonId]);

  const publicQuery = useQuery<{ notifications: PublicNotification[]; unreadCount: number }>({
    queryKey: publicKey,
    queryFn: async () => {
      const res = await api.get("/notifications", { params: { lang, anonId } });
      return res.data;
    },
    enabled: true,
    refetchInterval: 60000,
    // A hidden tab has no bell to update; returning to it refetches at once.
    refetchIntervalInBackground: false,
  });

  const { data: currentUser } = useCurrentUser();

  const userQuery = useQuery<{ items: UserNotification[]; unread: number }>({
    queryKey: ["notifications", "user", lang],
    queryFn: async () => {
      const res = await api.get("/user/notifications", { params: { lang } });
      return res.data;
    },
    // Guests receive an empty list from this endpoint, so polling it every
    // minute on every public page was pure waste. The Navbar already resolves
    // the member session (60s stale), so this adds no extra request for the
    // signed-in case either.
    enabled: Boolean(currentUser),
    refetchInterval: 60000,
    retry: false,
  });

  const items = useMemo<MergedNotification[]>(() => {
    const broadcasts: MergedNotification[] = (publicQuery.data?.notifications ?? []).map((n) => ({
      key: `b:${n.id}`,
      source: "broadcast",
      id: n.id,
      title: n.title,
      body: n.body,
      type: n.type,
      created_at: n.published_at ?? n.created_at,
      read: n.read,
    }));
    const personal: MergedNotification[] = (userQuery.data?.items ?? []).map((n) => ({
      key: `u:${n.id}`,
      source: "user",
      id: n.id,
      title: n.title,
      body: n.body,
      type: asType(n.type),
      created_at: n.created_at,
      read: Boolean(n.read_at),
      url: n.url,
    }));
    return [...broadcasts, ...personal].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  }, [publicQuery.data, userQuery.data]);

  const unread = items.filter((item) => !item.read).length;

  const refresh = async () => {
    await Promise.allSettled([publicQuery.refetch(), userQuery.refetch()]);
    await queryClient.invalidateQueries({ queryKey: ["notifications"] });
  };

  const markAll = async () => {
    try {
      await Promise.allSettled([
        api.post("/notifications", { lang, anonId, action: "readAll" }),
        api.patch("/user/notifications", { all: true }),
      ]);
      await refresh();
    } catch {
      // The next poll retries; the UI does not pretend the call succeeded.
    }
  };

  const openOne = async (item: MergedNotification) => {
    try {
      if (item.source === "broadcast") {
        await api.post("/notifications", { lang, anonId, action: "read", notificationId: item.id });
      } else {
        await api.patch("/user/notifications", { id: item.id });
      }
      await refresh();
    } catch {
      // Ignore read-state errors; navigation below still works.
    }
    if (item.url && item.url !== "/") {
      setOpen(false);
      void navigateToPublicHref(router, item.url);
    }
  };

  const empty = items.length === 0;
  const loading = publicQuery.isLoading && userQuery.isLoading;
  const locale = isAr ? "ar-EG" : "en-GB";

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            className="relative text-muted-foreground hover:text-[var(--apple-blue)]"
            aria-label={isAr ? "الإشعارات" : "Notifications"}
          />
        }
      >
        <Bell className="size-4" />
        {unread > 0 && (
          <span className="absolute -end-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--apple-pricing-blue)] px-1 text-[10px] font-semibold text-white">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          side="bottom"
          align={isAr ? "start" : "end"}
          sideOffset={10}
          collisionPadding={8}
          className="z-50"
        >
          <Popover.Popup
            aria-label={isAr ? "الإشعارات" : "Notifications"}
            dir={isAr ? "rtl" : "ltr"}
            className={cn(
              "flex w-[min(24rem,calc(100vw-1.5rem))] max-w-[calc(100vw-1rem)] origin-[var(--transform-origin)] flex-col overflow-hidden rounded-xl border border-border bg-card text-foreground shadow-xl outline-none",
              "transition-[scale,opacity] duration-100 ease-out data-ending-style:scale-[0.98] data-ending-style:opacity-0 data-starting-style:scale-[0.98] data-starting-style:opacity-0"
            )}
          >
            <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
              <Popover.Title className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <Bell className="size-4 text-[var(--apple-blue)]" />
                {isAr ? "الإشعارات" : "Notifications"}
              </Popover.Title>
              {unread > 0 && (
                <Button variant="ghost" size="sm" className="h-7 px-2 text-xs" onClick={markAll}>
                  {isAr ? "تعليم الكل كمقروء" : "Mark all as read"}
                </Button>
              )}
            </div>

            <div className="max-h-[min(70vh,26rem)] overflow-y-auto overscroll-contain p-2">
              {loading ? (
                <div className="flex justify-center py-10">
                  <div className="size-6 animate-spin rounded-full border-2 border-border border-t-[var(--apple-blue)]" />
                </div>
              ) : empty ? (
                <div className="py-10 text-center text-sm text-muted-foreground">
                  {isAr ? "لا توجد إشعارات" : "No notifications"}
                </div>
              ) : (
                <div className="space-y-2">
                  {items.map((n) => (
                    <button
                      key={n.key}
                      type="button"
                      onClick={() => void openOne(n)}
                      className={cn(
                        "flex w-full items-start gap-2 rounded-lg border p-3 text-start transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
                        n.read
                          ? "border-border bg-background hover:bg-secondary/60"
                          : "border-[var(--apple-blue)]/40 bg-[var(--apple-paper-frost)] hover:bg-secondary"
                      )}
                    >
                      <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", TYPE_DOT[n.type])} />
                      <span className="min-w-0 flex-1 space-y-1">
                        <span className="flex items-start justify-between gap-2">
                          <span
                            className={cn(
                              "text-sm leading-snug font-medium",
                              n.read && "text-muted-foreground"
                            )}
                          >
                            {n.title}
                          </span>
                          {!n.read && (
                            <span className="mt-1 size-2 shrink-0 rounded-full bg-[var(--apple-blue)]" />
                          )}
                        </span>
                        {n.body && (
                          <span className="block text-sm leading-relaxed whitespace-pre-wrap text-muted-foreground">
                            {n.body}
                          </span>
                        )}
                        <time
                          dateTime={n.created_at}
                          className="block text-[11px] text-muted-foreground"
                        >
                          {formatTimestamp(n.created_at, locale)}
                        </time>
                      </span>
                      {n.url && n.url !== "/" && (
                        <ChevronRight className="mt-1 size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
