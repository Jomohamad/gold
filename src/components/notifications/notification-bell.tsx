"use client";

import { useEffect, useMemo, useState } from "react";
import { Bell } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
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

export function NotificationBell() {
  const { lang } = useLanguage();
  const isAr = lang === "ar";
  const [open, setOpen] = useState(false);
  const [anonId, setAnonId] = useState<string | null>(null);

  useEffect(() => {
    setAnonId(getAnonId());
  }, []);

  const queryKey = useMemo(() => ["notifications", lang, anonId], [lang, anonId]);

  const { data, refetch } = useQuery<{ notifications: PublicNotification[]; unreadCount: number }>({
    queryKey,
    queryFn: async () => {
      const res = await api.get("/api/notifications", { params: { lang, anonId } });
      return res.data;
    },
    enabled: true,
    refetchInterval: 60000,
  });

  const unread = data?.unreadCount ?? 0;
  const items = data?.notifications ?? [];

  const markAll = async () => {
    try {
      await api.post("/api/notifications", { lang, anonId, action: "readAll" });
      await refetch();
    } catch {
      // ignore
    }
  };

  const markOne = async (id: number) => {
    try {
      await api.post("/api/notifications", { lang, anonId, action: "read", notificationId: id });
      await refetch();
    } catch {
      // ignore
    }
  };

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            className="relative text-muted-foreground hover:text-gold"
            aria-label={isAr ? "الإشعارات" : "Notifications"}
          />
        }
      >
        <Bell className="size-4" />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-gold px-1 text-[10px] font-bold text-black">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </SheetTrigger>
      <SheetContent side={isAr ? "left" : "right"} className="w-full sm:max-w-md">
        <SheetHeader className="border-b border-border pb-4">
          <SheetTitle className="flex items-center justify-between">
            <span className="flex items-center gap-2">
              <Bell className="size-5 text-gold" />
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
          {items.length === 0 ? (
            <div className="mt-10 text-center text-sm text-muted-foreground">
              {isAr ? "لا توجد إشعارات" : "No notifications"}
            </div>
          ) : (
            <div className="space-y-3">
              {items.map((n) => (
                <button
                  key={n.id}
                  onClick={() => markOne(n.id)}
                  className={cn(
                    "w-full rounded-lg border p-3 text-start transition-colors",
                    n.read
                      ? "border-border bg-background/60"
                      : "border-gold/40 bg-gold/5 hover:bg-gold/10"
                  )}
                >
                  <div className="flex items-start gap-2">
                    <span className={cn("mt-1.5 size-2 rounded-full", TYPE_DOT[n.type])} />
                    <div className="flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className={cn("font-medium", n.read && "text-muted-foreground")}>{n.title}</p>
                        {!n.read && <span className="size-2 rounded-full bg-gold" />}
                      </div>
                      {n.body && <p className="text-sm text-muted-foreground whitespace-pre-wrap">{n.body}</p>}
                    </div>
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
