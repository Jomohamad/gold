"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import {
  Copy,
  KeyRound,
  Link2,
  Loader2,
  LogOut,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  UserCog,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useLanguage } from "@/contexts/language-context";
import api from "@/lib/api";
import {
  ACTION_PERMISSION_LABELS,
  ADMIN_ACTION_KEYS,
  ADMIN_PERMISSION_KEYS,
  ALL_ADMIN_PERMISSIONS,
  PERMISSION_LABELS,
  type AdminAction,
  type AdminPermission,
  type PermissionKey,
} from "@/lib/admin-permissions";

type StaffRole = "admin" | "moderator";

interface Moderator {
  public_id: string;
  role: StaffRole;
  name: string;
  email: string;
  permissions: PermissionKey[];
  is_active: number;
  status: string;
  suspension_reason: string;
  suspension_expires_at: string | null;
  last_login_at: string | null;
  created_at: string;
}

function apiErrorMessage(error: unknown): string {
  const err = error as { response?: { data?: { error?: string } }; message?: string };
  return err.response?.data?.error || err.message || "Request failed";
}

/**
 * Owner-only management of staff accounts. Every account keeps a salted hash, a
 * session nonce and an explicit permission set. The Owner can create admin or
 * moderator accounts, change their role, grant individual resource or
 * fine-grained action permissions, suspend/disable, revoke sessions, issue a
 * one-time reset link and remove staff here.
 *
 * The UI never decides authorization: every mutation is re-checked by the
 * owner-only server route, and the browser only sends `public_id` values.
 */
export default function AdminModeratorsPage() {
  const { t } = useLanguage();

  const [moderators, setModerators] = useState<Moderator[]>([]);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [showCreate, setShowCreate] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api
      .get<{ moderators: Moderator[] }>("/admin/moderators")
      .then(({ data }) => {
        if (!cancelled) setModerators(data.moderators);
      })
      .catch(() => {
        if (!cancelled) toast.error(t("admin.moderators.loadFailed"));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reloadKey]);

  const reload = () => {
    setLoading(true);
    setReloadKey((key) => key + 1);
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-full bg-secondary">
            <UserCog className="size-5 text-[var(--apple-blue)]" />
          </div>
          <div>
            <h1 className="text-[21px] leading-snug font-semibold tracking-[-0.02em] text-foreground">{t("admin.nav.adminAccounts")}</h1>
            <p className="text-sm text-muted-foreground">{t("admin.moderators.subtitle")}</p>
          </div>
        </div>
        <Button onClick={() => setShowCreate((v) => !v)} className="gap-1.5">
          {showCreate ? <X className="size-4" /> : <Plus className="size-4" />}
          {t("admin.moderators.createTitle")}
        </Button>
      </div>

      {showCreate && (
        <CreateModeratorCard
          onCreated={() => {
            setShowCreate(false);
            reload();
          }}
          onCancel={() => setShowCreate(false)}
        />
      )}

      {loading ? (
        <div className="flex h-40 items-center justify-center">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      ) : moderators.length === 0 ? (
        <Card className="border-border">
          <CardContent className="flex flex-col items-center gap-2 p-8 text-center">
            <ShieldCheck className="size-8 text-muted-foreground/50" />
            <p className="text-sm text-muted-foreground">{t("admin.moderators.empty")}</p>
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-3">
          {moderators.map((mod) => (
            <ModeratorCard
              key={mod.public_id}
              moderator={mod}
              editing={editingId === mod.public_id}
              onToggleEdit={() =>
                setEditingId((cur) => (cur === mod.public_id ? null : mod.public_id))
              }
              onChanged={reload}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function CreateModeratorCard({
  onCreated,
  onCancel,
}: {
  onCreated: () => void;
  onCancel: () => void;
}) {
  const { t, lang } = useLanguage();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<StaffRole>("moderator");
  const [permissions, setPermissions] = useState<PermissionKey[]>(["faq"]);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.post("/admin/moderators", { name, email, password, role, permissions });
      toast.success(t("admin.moderators.created"));
      onCreated();
    } catch (error) {
      toast.error(apiErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="border-border">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-semibold">{t("admin.moderators.createTitle")}</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-foreground">{t("admin.moderators.name")}</label>
              <Input value={name} onChange={(e) => setName(e.target.value)} required className="h-10" />
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-foreground">{t("admin.moderators.email")}</label>
              <Input
                type="email"
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="h-10"
              />
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-foreground">{t("admin.moderators.password")}</label>
              <Input
                type="password"
                dir="ltr"
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                placeholder="••••••••"
                className="h-10"
              />
              <p className="text-xs text-muted-foreground">{t("admin.moderators.passwordHint")}</p>
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-foreground">{t("admin.moderators.role")}</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value === "admin" ? "admin" : "moderator")}
                className="h-10 w-full rounded-md border border-input bg-background px-2 text-sm"
              >
                <option value="moderator">{t("admin.moderators.roleModerator")}</option>
                <option value="admin">{t("admin.moderators.roleAdmin")}</option>
              </select>
            </div>
          </div>

          <PermissionEditor
            permissions={permissions}
            lang={lang}
            onChange={setPermissions}
            onAll={() => setPermissions([...ALL_ADMIN_PERMISSIONS])}
            onNone={() => setPermissions([])}
          />

          <div className="flex gap-2">
            <Button type="submit" disabled={saving || permissions.length === 0} className="gap-1.5">
              {saving ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
              {t("admin.moderators.create")}
            </Button>
            <Button type="button" variant="ghost" onClick={onCancel}>
              {t("admin.moderators.cancel")}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

function StatusBadge({ status }: { status: string }) {
  const { t } = useLanguage();
  if (status === "active") {
    return (
      <Badge variant="secondary" className="border-emerald-500/40 bg-emerald-500/10 text-[10px] text-emerald-400">
        {t("admin.moderators.statusActive")}
      </Badge>
    );
  }
  if (status === "suspended") {
    return (
      <Badge variant="secondary" className="border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-400">
        {t("admin.moderators.statusSuspended")}
      </Badge>
    );
  }
  return (
    <Badge variant="secondary" className="border-red-500/40 bg-red-500/10 text-[10px] text-red-400">
      {t("admin.moderators.statusDisabled")}
    </Badge>
  );
}

function RoleBadge({ role }: { role: StaffRole }) {
  const { t } = useLanguage();
  return (
    <Badge
      variant="outline"
      className={
        role === "admin"
          ? "border-sky-500/40 text-[10px] text-sky-400"
          : "border-border text-[10px] text-muted-foreground"
      }
    >
      {role === "admin" ? t("admin.moderators.roleAdmin") : t("admin.moderators.roleModerator")}
    </Badge>
  );
}

function PermissionBadges({ permissions, lang }: { permissions: PermissionKey[]; lang: string }) {
  const { t } = useLanguage();
  if (permissions.length === 0) {
    return <span className="text-xs text-muted-foreground">{t("admin.moderators.noPermissions")}</span>;
  }
  return (
    <div className="flex flex-wrap gap-1">
      {permissions.map((p) => {
        const label =
          (PERMISSION_LABELS as Record<string, { ar: string; en: string }>)[p] ??
          (ACTION_PERMISSION_LABELS as Record<string, { ar: string; en: string }>)[p];
        return (
          <Badge key={p} variant="outline" className="text-[10px] text-muted-foreground">
            {label?.[lang === "ar" ? "ar" : "en"] ?? p}
          </Badge>
        );
      })}
    </div>
  );
}

function PermissionEditor({
  permissions,
  lang,
  onChange,
  onAll,
  onNone,
}: {
  permissions: PermissionKey[];
  lang: string;
  onChange: (permissions: PermissionKey[]) => void;
  onAll: () => void;
  onNone: () => void;
}) {
  const { t } = useLanguage();

  const toggle = (permission: PermissionKey) =>
    onChange(
      permissions.includes(permission)
        ? permissions.filter((p) => p !== permission)
        : [...permissions, permission]
    );

  const renderKey = (
    permission: AdminPermission | AdminAction,
    labels: Record<string, { ar: string; en: string }>
  ) => (
    <label
      key={permission}
      className="flex cursor-pointer items-center gap-2 rounded-lg border border-border px-2 py-1.5 text-xs"
    >
      <input
        type="checkbox"
        checked={permissions.includes(permission)}
        onChange={() => toggle(permission)}
        className="accent-[var(--apple-pricing-blue)]"
      />
      <span className="text-foreground">
        {labels[permission]?.[lang === "ar" ? "ar" : "en"] ?? permission}
      </span>
    </label>
  );

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label className="text-sm font-medium text-foreground">{t("admin.moderators.permissions")}</label>
          <div className="flex gap-2 text-xs">
            <button type="button" onClick={onAll} className="text-[var(--apple-blue)] hover:underline">
              {t("admin.moderators.all")}
            </button>
            <button type="button" onClick={onNone} className="text-muted-foreground hover:underline">
              {t("admin.moderators.none")}
            </button>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">{t("admin.moderators.resourcePermissions")}</p>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
          {ADMIN_PERMISSION_KEYS.map((permission) =>
            renderKey(
              permission,
              PERMISSION_LABELS as unknown as Record<string, { ar: string; en: string }>
            )
          )}
        </div>
      </div>

      <div className="space-y-2">
        <p className="text-xs text-muted-foreground">{t("admin.moderators.actionPermissions")}</p>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
          {ADMIN_ACTION_KEYS.map((permission) =>
            renderKey(
              permission,
              ACTION_PERMISSION_LABELS as unknown as Record<string, { ar: string; en: string }>
            )
          )}
        </div>
      </div>
    </div>
  );
}

function ModeratorCard({
  moderator,
  editing,
  onToggleEdit,
  onChanged,
}: {
  moderator: Moderator;
  editing: boolean;
  onToggleEdit: () => void;
  onChanged: () => void;
}) {
  const { t, lang } = useLanguage();
  const [name, setName] = useState(moderator.name);
  const [email, setEmail] = useState(moderator.email);
  const [role, setRole] = useState<StaffRole>(moderator.role);
  const [permissions, setPermissions] = useState<PermissionKey[]>(moderator.permissions);
  const [status, setStatus] = useState(moderator.status);
  const [reason, setReason] = useState(moderator.suspension_reason);
  const [expiry, setExpiry] = useState(
    moderator.suspension_expires_at ? moderator.suspension_expires_at.slice(0, 16) : ""
  );
  const [newPassword, setNewPassword] = useState("");
  const [resetLink, setResetLink] = useState("");
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (permissions.length === 0) {
      toast.error(t("admin.moderators.needPermission"));
      return;
    }
    setSaving(true);
    try {
      const patch: Record<string, unknown> = {
        public_id: moderator.public_id,
        name,
        email,
        role,
        permissions,
        status,
        suspension_reason: status === "suspended" ? reason : "",
        suspension_expires_at:
          status === "suspended" && expiry ? new Date(expiry).toISOString() : null,
      };
      await api.put("/admin/moderators", patch);
      toast.success(t("admin.moderators.updated"));
      onToggleEdit();
      onChanged();
    } catch (error) {
      toast.error(apiErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const handleResetPassword = async () => {
    if (!newPassword) return;
    setSaving(true);
    try {
      await api.put("/admin/moderators", {
        public_id: moderator.public_id,
        password: newPassword,
      });
      setNewPassword("");
      toast.success(t("admin.moderators.passwordReset"));
      onChanged();
    } catch (error) {
      toast.error(apiErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const handleRevokeSessions = async () => {
    if (!window.confirm(t("admin.moderators.revokeSessionsConfirm"))) return;
    setSaving(true);
    try {
      await api.put("/admin/moderators", {
        public_id: moderator.public_id,
        action: "revoke-sessions",
      });
      toast.success(t("admin.moderators.sessionsRevoked"));
      onChanged();
    } catch (error) {
      toast.error(apiErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const handleCreateResetLink = async () => {
    setSaving(true);
    try {
      const { data } = await api.post<{ link: string }>("/admin/moderators/reset-link", {
        public_id: moderator.public_id,
      });
      setResetLink(data.link);
      toast.success(t("admin.moderators.resetLinkCreated"));
    } catch (error) {
      toast.error(apiErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(resetLink);
      toast.success(t("admin.moderators.linkCopied"));
    } catch {
      toast.error(t("admin.moderators.copyFailed"));
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(t("admin.moderators.deleteConfirm"))) return;
    setSaving(true);
    try {
      await api.delete(`/admin/moderators?public_id=${encodeURIComponent(moderator.public_id)}`);
      toast.success(t("admin.moderators.deleted"));
      onChanged();
    } catch (error) {
      toast.error(apiErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="border-border">
      <CardContent className="p-4">
        {!editing ? (
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-foreground">{moderator.name}</span>
                <StatusBadge status={moderator.status} />
                <RoleBadge role={moderator.role} />
              </div>
              <p className="font-mono text-xs text-muted-foreground" dir="ltr">
                {moderator.email}
              </p>
              <PermissionBadges permissions={moderator.permissions} lang={lang} />
              <p className="text-[11px] text-muted-foreground/70">
                {moderator.last_login_at
                  ? `${t("admin.moderators.lastLogin")} ${new Date(moderator.last_login_at).toLocaleString()}`
                  : t("admin.moderators.neverLoggedIn")}
              </p>
              {moderator.status === "suspended" && moderator.suspension_reason && (
                <p className="text-[11px] text-amber-400">
                  {t("admin.moderators.suspendReason")}: {moderator.suspension_reason}
                </p>
              )}
              {resetLink && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Input readOnly value={resetLink} dir="ltr" className="h-8 max-w-md font-mono text-xs" />
                  <Button type="button" variant="outline" size="sm" onClick={handleCopyLink} className="gap-1.5">
                    <Copy className="size-3.5" />
                    {t("admin.moderators.copyLink")}
                  </Button>
                </div>
              )}
            </div>
            <div className="flex shrink-0 flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={onToggleEdit} className="gap-1.5">
                <Pencil className="size-3.5" />
                {t("admin.moderators.edit")}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleRevokeSessions}
                disabled={saving}
                className="gap-1.5"
              >
                <LogOut className="size-3.5" />
                {t("admin.moderators.revokeSessions")}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleCreateResetLink}
                disabled={saving}
                className="gap-1.5"
              >
                <Link2 className="size-3.5" />
                {t("admin.moderators.createResetLink")}
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={handleDelete}
                disabled={saving}
                className="gap-1.5 border-destructive/50 text-destructive hover:bg-destructive/10 hover:text-destructive"
              >
                <Trash2 className="size-3.5" />
                {t("admin.moderators.delete")}
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSave} className="flex flex-col gap-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">{t("admin.moderators.name")}</label>
                <Input value={name} onChange={(e) => setName(e.target.value)} required className="h-9" />
              </div>
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">{t("admin.moderators.email")}</label>
                <Input value={email} onChange={(e) => setEmail(e.target.value)} required dir="ltr" className="h-9" />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">{t("admin.moderators.role")}</label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value === "admin" ? "admin" : "moderator")}
                  className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                >
                  <option value="moderator">{t("admin.moderators.roleModerator")}</option>
                  <option value="admin">{t("admin.moderators.roleAdmin")}</option>
                </select>
              </div>
            </div>

            <PermissionEditor
              permissions={permissions}
              lang={lang}
              onChange={setPermissions}
              onAll={() => setPermissions([...ALL_ADMIN_PERMISSIONS])}
              onNone={() => setPermissions([])}
            />

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">{t("admin.moderators.status")}</label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm"
                >
                  <option value="active">{t("admin.moderators.statusActive")}</option>
                  <option value="suspended">{t("admin.moderators.statusSuspended")}</option>
                  <option value="disabled">{t("admin.moderators.statusDisabled")}</option>
                </select>
              </div>
              {status === "suspended" && (
                <>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium text-foreground">
                      {t("admin.moderators.suspendReason")}
                    </label>
                    <Input value={reason} onChange={(e) => setReason(e.target.value)} className="h-9" />
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-sm font-medium text-foreground">
                      {t("admin.moderators.expiry")}
                    </label>
                    <Input
                      type="datetime-local"
                      value={expiry}
                      onChange={(e) => setExpiry(e.target.value)}
                      className="h-9"
                    />
                  </div>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2 border-t border-border pt-3">
              <Button type="submit" disabled={saving} className="gap-1.5">
                {saving ? <Loader2 className="size-4 animate-spin" /> : <Pencil className="size-4" />}
                {t("admin.moderators.save")}
              </Button>
              <Button type="button" variant="ghost" onClick={onToggleEdit}>
                {t("admin.moderators.cancel")}
              </Button>
              <div className="ms-auto flex flex-wrap items-center gap-2">
                <Input
                  type="password"
                  dir="ltr"
                  placeholder={t("admin.moderators.newPasswordPlaceholder")}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void handleResetPassword();
                    }
                  }}
                  className="h-9 w-56"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={saving || !newPassword}
                  onClick={handleResetPassword}
                  className="gap-1.5"
                >
                  <KeyRound className="size-3.5" />
                  {t("admin.moderators.resetPassword")}
                </Button>
              </div>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
