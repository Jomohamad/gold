"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, ChevronRight } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { useLanguage } from "@/contexts/language-context";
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
  });

  const userQuery = useQuery<{ items: UserNotification[]; unread: number }>({
    queryKey: ["notifications", "user", lang],
    queryFn: async () => {
      const res = await api.get("/user/notifications", { params: { lang } });
      return res.data;
    },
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
      router.push(item.url);
    }
  };

  const empty = items.length === 0;

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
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
      </SheetTrigger>
      <SheetContent side={isAr ? "left" : "right"} className="w-full sm:max-w-md">
        <SheetHeader className="border-b border-border pb-4">
          <SheetTitle className="flex items-center justify-between">
            <span className="flex items-center gap-2">
              <Bell className="size-5 text-[var(--apple-blue)]" />
              {isAr ? "الإشعارات" : "Notifications"}
            </span>
            {unread > 0 && (
              <Button variant="ghost" size="sm" onClick={markAll}>
                {isAr ? "تعليم الكل كمقروء" : "Mark all as read"}
              </Button>
            )}
          </SheetTitle>
        </SheetHeader>
        <div className="flex-1 overflow-y-auto p-4">
          {publicQuery.isLoading && userQuery.isLoading ? (
            <div className="mt-10 flex justify-center">
              <div className="size-6 animate-spin rounded-full border-2 border-border border-t-[var(--apple-blue)]" />
            </div>
          ) : empty ? (
            <div className="mt-10 text-center text-sm text-muted-foreground">
              {isAr ? "لا توجد إشعارات" : "No notifications"}
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((n) => (
                <button
                  key={n.key}
                  onClick={() => openOne(n)}
                  className={cn(
                    "w-full rounded-lg border p-3 text-start transition-colors",
                    n.read
                      ? "border-border bg-background"
                      : "border-[var(--apple-blue)]/40 bg-[var(--apple-paper-frost)] hover:bg-secondary"
                  )}
                >
                  <div className="flex items-start gap-2">
                    <span className={cn("mt-1.5 size-2 rounded-full", TYPE_DOT[n.type])} />
                    <div className="flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className={cn("font-medium", n.read && "text-muted-foreground")}>{n.title}</p>
                        {!n.read && <span className="size-2 shrink-0 rounded-full bg-[var(--apple-blue)]" />}
                      </div>
                      {n.body && <p className="text-sm text-muted-foreground whitespace-pre-wrap">{n.body}</p>}
                    </div>
                    {n.url && n.url !== "/" && <ChevronRight className="mt-1 size-4 shrink-0 text-muted-foreground" />}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
