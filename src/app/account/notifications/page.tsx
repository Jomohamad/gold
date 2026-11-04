"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck, Loader2, LogIn } from "lucide-react";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { useLanguage } from "@/contexts/language-context";
import { useCurrentUser } from "@/hooks/use-user";
import { navigateToPublicHref } from "@/lib/url-obfuscation-client";
import { cn } from "@/lib/utils";

interface NotificationItem {
  id: number;
  type: string;
  title: string;
  body: string;
  url: string;
  read_at: string | null;
  created_at: string;
}

interface NotificationPayload {
  items: NotificationItem[];
  unread: number;
}

async function loadNotifications(lang: "ar" | "en"): Promise<NotificationPayload> {
  const response = await fetch(`/api/user/notifications?lang=${lang}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const data = (await response.json()) as { items?: NotificationItem[]; unread?: number };
  return {
    items: Array.isArray(data.items) ? data.items : [],
    unread: Number(data.unread ?? 0),
  };
}

/**
 * The signed-in member's notification centre.
 *
 * The list and the unread count come from the same endpoint that powers the
 * header bell, so opening this page and marking an item read updates the badge
 * through the shared React Query cache invalidation below.
 */
export default function AccountNotificationsPage() {
  const { lang } = useLanguage();
  const isAr = lang === "ar";
  const router = useRouter();
  const queryClient = useQueryClient();
  const { data: user, isLoading: userLoading } = useCurrentUser();
  const [marking, setMarking] = useState(false);

  const queryKey = ["user", "notifications", isAr ? "ar" : "en"] as const;
  const notifications = useQuery({
    queryKey,
    queryFn: () => loadNotifications(isAr ? "ar" : "en"),
    enabled: Boolean(user),
    staleTime: 30_000,
  });

  const items = notifications.data?.items ?? [];
  const unread = notifications.data?.unread ?? 0;
  const loading = notifications.isLoading;
  const error = notifications.isError
    ? isAr
      ? "تعذّر تحميل الإشعارات."
      : "Could not load your notifications."
    : "";

  const updateCache = (updater: (payload: NotificationPayload) => NotificationPayload) => {
    queryClient.setQueryData<NotificationPayload>(queryKey, (current) =>
      current ? updater(current) : current
    );
  };

  const openNotification = async (item: NotificationItem) => {
    if (!item.read_at) {
      try {
        const response = await fetch("/api/user/notifications", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: item.id }),
        });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const readAt = new Date().toISOString();
        updateCache((payload) => ({
          items: payload.items.map((entry) =>
            entry.id === item.id ? { ...entry, read_at: readAt } : entry
          ),
          unread: Math.max(0, payload.unread - 1),
        }));
      } catch {
        // Navigation still works; the next visit can retry the read marker.
      }
    }
    if (item.url) void navigateToPublicHref(router, item.url);
  };

  const markAll = async () => {
    if (marking) return;
    setMarking(true);
    try {
      const response = await fetch("/api/user/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ all: true }),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const readAt = new Date().toISOString();
      updateCache((payload) => ({
        items: payload.items.map((entry) => ({ ...entry, read_at: entry.read_at ?? readAt })),
        unread: 0,
      }));
      toast.success(isAr ? "تم تعليم كل الإشعارات كمقروءة" : "All notifications marked as read");
    } catch {
      toast.error(isAr ? "تعذّر تحديث الإشعارات" : "Could not update notifications");
    } finally {
      setMarking(false);
    }
  };

  if (userLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="size-6 animate-spin text-[var(--apple-blue)]" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
        <Bell className="size-10 text-muted-foreground/40" />
        <h1 className="text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground">
          {isAr ? "سجّل الدخول لعرض إشعاراتك" : "Sign in to see your notifications"}
        </h1>
        <Button render={<Link href="/login?next=/account/notifications" />}>
          <LogIn className="size-4" />
          {isAr ? "تسجيل الدخول" : "Sign in"}
        </Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground">
            <Bell className="size-5 text-[var(--apple-blue)]" />
            {isAr ? "الإشعارات" : "Notifications"}
            {unread > 0 && (
              <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-semibold text-[var(--apple-blue)]">
                {unread}
              </span>
            )}
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {isAr
              ? "تنبيهات حسابك وتحديثات الأسعار التي اشتركت بها."
              : "Account alerts and the price updates you subscribed to."}
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void markAll()}
          disabled={marking || unread === 0}
          className="gap-1.5"
        >
          {marking ? <Loader2 className="size-4 animate-spin" /> : <CheckCheck className="size-4" />}
          {isAr ? "تعليم الكل كمقروء" : "Mark all read"}
        </Button>
      </div>

      <div className="mt-6">
        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="size-6 animate-spin text-[var(--apple-blue)]" />
          </div>
        ) : error ? (
          <Card className="border-red-500/30 bg-red-500/5">
            <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
              <p className="text-sm text-red-400">{error}</p>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void notifications.refetch()}
                disabled={notifications.isFetching}
              >
                {isAr ? "إعادة المحاولة" : "Try again"}
              </Button>
            </CardContent>
          </Card>
        ) : items.length === 0 ? (
          <Card className="border-border bg-card">
            <CardContent className="flex flex-col items-center gap-2 py-16 text-center text-sm text-muted-foreground">
              <Bell className="size-8 text-muted-foreground/40" />
              <p>{isAr ? "لا توجد إشعارات بعد." : "No notifications yet."}</p>
            </CardContent>
          </Card>
        ) : (
          <ul className="space-y-2">
            {items.map((item) => (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => void openNotification(item)}
                  className={cn(
                    "w-full rounded-xl border p-4 text-start transition-colors",
                    item.read_at
                      ? "border-border bg-card hover:bg-card"
                      : "border-[var(--apple-blue)]/30 bg-[var(--apple-paper-frost)] hover:bg-secondary"
                  )}
                >
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-sm font-semibold text-foreground">{item.title}</p>
                    {!item.read_at && (
                      <span
                        aria-label={isAr ? "غير مقروء" : "Unread"}
                        className="mt-1 size-2 shrink-0 rounded-full bg-[var(--apple-blue)]"
                      />
                    )}
                  </div>
                  {item.body && (
                    <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{item.body}</p>
                  )}
                  <time
                    dateTime={item.created_at}
                    className="mt-2 block text-[11px] text-muted-foreground/70"
                  >
                    {item.created_at
                      ? new Date(item.created_at).toLocaleString(isAr ? "ar-EG" : "en-US")
                      : ""}
                  </time>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
