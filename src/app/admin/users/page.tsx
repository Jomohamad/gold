"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Ban, Loader2, RefreshCcw, Search, Trash2, UserX, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useLanguage } from "@/contexts/language-context";
import api from "@/lib/api";

interface AdminUser {
  id: number;
  name: string;
  email: string;
  is_active: number;
  status: string;
  suspension_reason: string;
  suspension_expires_at: string | null;
  last_login_at: string | null;
  created_at: string;
  posts: number;
  comments: number;
  likes: number;
}

function apiErrorMessage(error: unknown): string {
  const err = error as { response?: { data?: { error?: string } }; message?: string };
  return err.response?.data?.error || err.message || "Request failed";
}

export default function AdminUsersPage() {
  const { t } = useLanguage();
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api
      .get<{ users: AdminUser[] }>(
        `/admin/users?q=${encodeURIComponent(query)}&status=${encodeURIComponent(statusFilter)}`
      )
      .then(({ data }) => {
        if (!cancelled) setUsers(data.users);
      })
      .catch(() => {
        if (!cancelled) toast.error(t("admin.users.loadFailed"));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, statusFilter, reloadKey]);

  const reload = () => {
    setLoading(true);
    setReloadKey((key) => key + 1);
  };

  const apply = async (
    id: number,
    action: "activate" | "suspend" | "disable" | "delete",
    reason = "",
    expiresAt = ""
  ) => {
    try {
      await api.patch("/admin/users", { id, action, reason, expiresAt });
      toast.success(t(`admin.users.${action}Success`));
      reload();
    } catch (error) {
      toast.error(apiErrorMessage(error));
    }
  };

  const suspend = async (user: AdminUser) => {
    if (!window.confirm(t("admin.users.suspendConfirm"))) return;
    await apply(user.id, "suspend");
  };

  const enable = async (user: AdminUser) => {
    await apply(user.id, "activate");
  };

  const disable = async (user: AdminUser) => {
    if (!window.confirm(t("admin.users.disableConfirm"))) return;
    await apply(user.id, "disable");
  };

  const remove = async (user: AdminUser) => {
    if (!window.confirm(t("admin.users.deleteConfirm"))) return;
    await apply(user.id, "delete");
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-full bg-secondary">
            <Users className="size-5 text-[var(--apple-blue)]" />
          </div>
          <div>
            <h1 className="text-[21px] leading-snug font-semibold tracking-[-0.02em] text-foreground">{t("admin.nav.usersTitle")}</h1>
            <p className="text-sm text-muted-foreground">{t("admin.users.subtitle")}</p>
          </div>
        </div>
        <Button variant="outline" size="sm" onClick={reload} className="gap-1.5">
          <RefreshCcw className="size-3.5" />
          {t("admin.users.refresh")}
        </Button>
      </div>

      <Card className="border-border">
        <CardContent className="flex flex-wrap items-center gap-2 p-3">
          <div className="relative min-w-48 flex-1">
            <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              dir="ltr"
              placeholder={t("admin.users.searchPlaceholder")}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-9 ps-9"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 rounded-md border border-input bg-background px-2 text-sm"
          >
            <option value="all">{t("admin.users.filterAll")}</option>
            <option value="active">{t("admin.users.statusActive")}</option>
            <option value="suspended">{t("admin.users.statusSuspended")}</option>
            <option value="disabled">{t("admin.users.statusDisabled")}</option>
            <option value="deleted">{t("admin.users.statusDeleted")}</option>
          </select>
        </CardContent>
      </Card>

      {loading ? (
        <div className="flex h-40 items-center justify-center">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      ) : users.length === 0 ? (
        <Card className="border-border">
          <CardContent className="flex flex-col items-center gap-2 p-10 text-center">
            <Users className="size-8 text-muted-foreground/50" />
            <p className="text-sm text-muted-foreground">{t("admin.users.empty")}</p>
          </CardContent>
        </Card>
      ) : (
        <Card className="border-border overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-start text-xs uppercase tracking-wider text-muted-foreground">
                  <th className="p-3 text-start font-semibold">{t("admin.users.thUser")}</th>
                  <th className="p-3 text-start font-semibold">{t("admin.users.thStatus")}</th>
                  <th className="p-3 text-start font-semibold">{t("admin.users.thActivity")}</th>
                  <th className="p-3 text-start font-semibold">{t("admin.users.thLastLogin")}</th>
                  <th className="p-3 text-end font-semibold">{t("admin.users.thActions")}</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => (
                  <UserRow
                    key={user.id}
                    user={user}
                    onEnable={() => void enable(user)}
                    onSuspend={() => void suspend(user)}
                    onDisable={() => void disable(user)}
                    onDelete={() => void remove(user)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </div>
  );
}

function UserStatusBadge({ status }: { status: string }) {
  const { t } = useLanguage();
  const map: Record<string, string> = {
    active: "border-emerald-500/40 bg-emerald-500/10 text-emerald-400",
    suspended: "border-amber-500/40 bg-amber-500/10 text-amber-400",
    disabled: "border-red-500/40 bg-red-500/10 text-red-400",
    deleted: "border-muted bg-muted/40 text-muted-foreground",
  };
  const labels: Record<string, string> = {
    active: t("admin.users.statusActive"),
    suspended: t("admin.users.statusSuspended"),
    disabled: t("admin.users.statusDisabled"),
    deleted: t("admin.users.statusDeleted"),
  };
  return (
    <Badge variant="secondary" className={`text-[10px] ${map[status] ?? map.deleted}`}>
      {labels[status] ?? status}
    </Badge>
  );
}

function UserRow({
  user,
  onEnable,
  onSuspend,
  onDisable,
  onDelete,
}: {
  user: AdminUser;
  onEnable: () => void;
  onSuspend: () => void;
  onDisable: () => void;
  onDelete: () => void;
}) {
  const { t } = useLanguage();
  const canActivate = user.status !== "active";

  return (
    <tr className="border-b border-border last:border-0">
      <td className="p-3">
        <div className="flex flex-col">
          <span className="font-medium text-foreground">{user.name}</span>
          <span className="font-mono text-[11px] text-muted-foreground" dir="ltr">
            {user.email}
          </span>
          <span className="text-[11px] text-muted-foreground/70">
            {t("admin.users.joined")} {new Date(user.created_at).toLocaleDateString()}
          </span>
          {user.status === "suspended" && user.suspension_reason && (
            <span className="text-[11px] text-amber-400">
              {t("admin.users.reason")}: {user.suspension_reason}
            </span>
          )}
        </div>
      </td>
      <td className="p-3">
        <UserStatusBadge status={user.status} />
      </td>
      <td className="p-3">
        <div className="flex gap-2 text-[11px] text-muted-foreground">
          <span>🧾 {user.posts}</span>
          <span>💬 {user.comments}</span>
          <span>❤️ {user.likes}</span>
        </div>
      </td>
      <td className="p-3">
        <span className="text-[11px] text-muted-foreground" dir="ltr">
          {user.last_login_at ? new Date(user.last_login_at).toLocaleString() : "—"}
        </span>
      </td>
      <td className="p-3">
        <div className="flex justify-end gap-1">
          {canActivate && (
            <Button variant="ghost" size="sm" onClick={onEnable} className="gap-1 text-emerald-400">
              <RefreshCcw className="size-3.5" />
              {t("admin.users.activate")}
            </Button>
          )}
          {user.status !== "suspended" && user.status !== "deleted" && (
            <Button variant="ghost" size="sm" onClick={onSuspend} className="gap-1 text-amber-400">
              <Ban className="size-3.5" />
              {t("admin.users.suspend")}
            </Button>
          )}
          {user.status !== "disabled" && user.status !== "deleted" && (
            <Button variant="ghost" size="sm" onClick={onDisable} className="gap-1">
              <UserX className="size-3.5" />
              {t("admin.users.disable")}
            </Button>
          )}
          {user.status !== "deleted" && (
            <Button
              variant="ghost"
              size="sm"
              onClick={onDelete}
              className="gap-1 text-destructive hover:text-destructive"
            >
              <Trash2 className="size-3.5" />
              {t("admin.users.delete")}
            </Button>
          )}
        </div>
      </td>
    </tr>
  );
}