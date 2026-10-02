"use client";

import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Loader2, Save, ShieldCheck, Trash2, UserCog } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { useLanguage } from "@/contexts/language-context";

interface AccountState {
  ownerEmail: string;
  secondAdmin: { email: string; configured: boolean; disabled?: boolean };
  source: "database" | "environment" | "none";
}

/**
 * Owner-only screen for the second admin account.
 *
 * Previously there was no way to create this account from the panel: it only
 * existed as `ADMIN_SECOND_EMAIL` / `ADMIN_SECOND_PASSWORD` environment values,
 * and role resolution ignored anything saved in the database, so an account
 * saved through the old approval flow could not actually sign in.
 */
export default function AdminAccountsPage() {
  const { t } = useLanguage();

  const [state, setState] = useState<AccountState | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/admin/accounts", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: AccountState | null) => {
        if (cancelled || !data) return;
        setState(data);
        setEmail(data.secondAdmin.email || "");
      })
      .catch(() => toast.error(t("admin.accounts.loadFailed")))
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [t]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/admin/accounts", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        secondAdmin?: { email: string; configured: boolean };
        source?: AccountState["source"];
      };

      if (!res.ok) throw new Error(data?.error || res.statusText);

      setState((prev) =>
        prev
          ? {
              ...prev,
              secondAdmin: data.secondAdmin ?? { email: email.trim().toLowerCase(), configured: true },
              source: data.source ?? "database",
            }
          : prev
      );
      setPassword("");
      toast.success(t("admin.accounts.saved"));
    } catch (error) {
      toast.error(`${t("admin.accounts.saveFailed")} ${(error as Error).message}`.trim());
    } finally {
      setSaving(false);
    }
  }

  /**
   * Revokes the manager account for real. The screen only updates once the
   * server confirms the deletion, so a failed removal is never shown as done.
   */
  async function handleRemove() {
    if (!window.confirm(t("admin.accounts.removeConfirm"))) return;
    setRemoving(true);
    try {
      const res = await fetch("/api/admin/accounts", { method: "DELETE" });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        secondAdmin?: { email: string; configured: boolean };
        source?: AccountState["source"];
      };
      if (!res.ok) throw new Error(data?.error || res.statusText);

      setState((prev) =>
        prev
          ? {
              ...prev,
              secondAdmin: data.secondAdmin ?? { email: "", configured: false },
              source: data.source ?? "none",
            }
          : prev
      );
      setEmail("");
      setPassword("");
      toast.success(t("admin.accounts.removed"));
    } catch (error) {
      toast.error(`${t("admin.accounts.removeFailed")} ${(error as Error).message}`.trim());
    } finally {
      setRemoving(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-center gap-3">
        <div className="flex size-10 items-center justify-center rounded-xl bg-[#FBBF24]/10">
          <UserCog className="size-5 text-[#FBBF24]" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-foreground">{t("admin.nav.adminAccounts")}</h1>
          <p className="text-sm text-muted-foreground">{t("admin.accounts.subtitle")}</p>
        </div>
      </div>

      <Card className="border-border/50 bg-card/50">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold">{t("admin.accounts.owner")}</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="font-mono text-sm text-foreground" dir="ltr">
            {loading ? "…" : state?.ownerEmail || "—"}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{t("admin.accounts.ownerHint")}</p>
        </CardContent>
      </Card>

      <Card className="border-border/50">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-sm font-semibold">{t("admin.accounts.second")}</CardTitle>
            {state?.secondAdmin.configured ? (
              <Badge
                variant="secondary"
                className="border-emerald-500/40 bg-emerald-500/10 text-[10px] text-emerald-400"
              >
                {t("admin.accounts.configured")}
              </Badge>
            ) : (
              <Badge variant="secondary" className="text-[10px]">
                {t("admin.accounts.notConfigured")}
              </Badge>
            )}
          </div>
        </CardHeader>
        <CardContent>
          <p className="mb-4 text-xs text-muted-foreground">
            {t("admin.accounts.secondHint")}
          </p>

          <form onSubmit={handleSave} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-foreground" htmlFor="second-email">
                {t("admin.accounts.email")}
              </label>
              <Input
                id="second-email"
                type="email"
                required
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@example.com"
                className="h-10"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-sm font-medium text-foreground" htmlFor="second-password">
                {t("admin.accounts.password")}
              </label>
              <Input
                id="second-password"
                type="password"
                required
                dir="ltr"
                minLength={8}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="h-10"
              />
              <p className="text-xs text-muted-foreground">{t("admin.accounts.passwordHint")}</p>
            </div>

            <Button type="submit" disabled={saving || loading} className="gap-1.5">
              {saving ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                <Save className="size-4" />
              )}
              {t("admin.accounts.save")}
            </Button>

            {state?.secondAdmin.email && !state.secondAdmin.disabled && (
              <Button
                type="button"
                variant="outline"
                disabled={removing || loading}
                onClick={handleRemove}
                className="gap-1.5 border-destructive/50 text-destructive hover:bg-destructive/10 hover:text-destructive"
              >
                {removing ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Trash2 className="size-4" />
                )}
                {t("admin.accounts.remove")}
              </Button>
            )}
          </form>
        </CardContent>
      </Card>

      <Card className="border-border/50 bg-card/50">
        <CardContent className="flex items-start gap-3 p-4">
          <ShieldCheck className="mt-0.5 size-4 shrink-0 text-[#FBBF24]" />
          <div className="space-y-1">
            <p className="text-sm font-medium text-foreground">{t("admin.accounts.securityTitle")}</p>
            <ul className="list-inside list-disc space-y-1 text-xs text-muted-foreground">
              <li>{t("admin.accounts.security1")}</li>
              <li>{t("admin.accounts.security2")}</li>
              <li>{t("admin.accounts.security3")}</li>
            </ul>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}