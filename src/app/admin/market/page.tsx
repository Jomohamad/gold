"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import { LineChart, Eye, EyeOff, ExternalLink, Loader2, Database } from "lucide-react";
import toast from "react-hot-toast";
import { Card, CardContent } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { MARKET_PAGES, type PageDef } from "@/lib/pages";
import { permissionForAdminPath } from "@/lib/admin-permissions";
import { useAdminSettings } from "@/hooks/use-gold";
import { useLanguage } from "@/contexts/language-context";
import { PageVisibilityToggle } from "@/components/admin/PageVisibilityToggle";
import { useAdminAccess } from "../access-context";
import { cn } from "@/lib/utils";

export default function AdminMarketPage() {
  const { t, lang } = useLanguage();
  const { hasPermission } = useAdminAccess();
  const { data: settings, isLoading, updateSettings } = useAdminSettings();

  const isPending = settings === undefined || updateSettings.isPending;

  const canOpen = (href: string) => {
    const permission = permissionForAdminPath(href);
    return permission === null || hasPermission(permission);
  };

  const toggleSetting = (setting: string, next: string) => {
    updateSettings.mutate(
      { [setting]: next },
      {
        onSuccess: () => {
          toast.success(
            lang === "ar"
              ? next === "1"
                ? "تم تفعيل القسم"
                : "تم تعطيل القسم"
              : next === "1"
                ? "Section enabled"
                : "Section disabled"
          );
        },
        onError: () => {
          toast.error(
            lang === "ar"
              ? "تعذر حفظ التغيير. تأكد من صلاحياتك ثم أعد المحاولة."
              : "Could not save the change. Check your permissions and try again."
          );
        },
      }
    );
  };

  const handleToggle = (def: PageDef) => {
    if (!def.setting) return;
    const enabled = (settings?.[def.setting] ?? "1") !== "0";
    toggleSetting(def.setting, enabled ? "0" : "1");
  };

  const configured = MARKET_PAGES.filter((p) => (settings?.[p.setting ?? ""] ?? "1") !== "0").length;

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="size-6 animate-spin text-[var(--apple-blue)]" />
      </div>
    );
  }

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-[21px] leading-snug font-semibold tracking-[-0.02em] text-foreground">
            <LineChart className="size-5 text-[var(--apple-blue)]" />
            {t("admin.market.title")}
          </h1>
          <p className="text-sm text-muted-foreground">{t("admin.market.subtitle")}</p>
        </div>
        {canOpen("/admin/prices") && (
          <Link
            href="/admin/prices"
            className={cn(
              buttonVariants({ size: "sm" }),
              "gap-1.5 bg-[var(--apple-pricing-blue)] font-semibold text-white hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)]"
            )}
          >
            <Database className="size-4" />
            {t("admin.market.managePrices")}
          </Link>
        )}
      </div>

      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Badge variant="secondary" className="text-[10px]">
          {lang === "ar"
            ? `${configured} من ${MARKET_PAGES.length} ظاهرة`
            : `${configured} of ${MARKET_PAGES.length} visible`}
        </Badge>
      </div>

      <div className="grid gap-3">
        {MARKET_PAGES.map((def) => {
          const enabled = (settings?.[def.setting ?? ""] ?? "1") !== "0";
          return (
            <motion.div
              key={def.slug}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
            >
              <Card className="border-border bg-card backdrop-blur-sm">
                <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex size-9 items-center justify-center rounded-full bg-secondary">
                      <LineChart className="size-4 text-[var(--apple-blue)]" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-foreground">{t(def.labelKey)}</p>
                        <span className="text-[11px] text-muted-foreground" dir="ltr">
                          {def.href}
                        </span>
                      </div>
                      {def.noteKey && (
                        <p className="mt-0.5 max-w-md text-[11px] leading-relaxed text-muted-foreground">
                          {t(def.noteKey)}
                        </p>
                      )}
                      <div className="mt-1 flex flex-wrap items-center gap-3">
                        {def.dataHref && canOpen(def.dataHref) && (
                          <Link
                            href={def.dataHref}
                            className="flex items-center gap-0.5 text-[11px] font-medium text-[var(--apple-blue)] hover:underline"
                          >
                            <ExternalLink className="size-3" />
                            {def.dataHref === "/admin/prices"
                              ? t("admin.market.managePrices")
                              : t("admin.market.manageData")}
                          </Link>
                        )}
                        <Link
                          href={def.href}
                          className="flex items-center gap-0.5 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                        >
                          <Eye className="size-3" />
                          {t("admin.pages.view")}
                        </Link>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span
                      className={
                        "flex items-center gap-1 text-xs " +
                        (enabled ? "text-emerald-400" : "text-muted-foreground")
                      }
                    >
                      {enabled ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
                      {enabled
                        ? lang === "ar"
                          ? "ظاهر"
                          : "Visible"
                        : lang === "ar"
                          ? "مخفي"
                          : "Hidden"}
                    </span>
                    <PageVisibilityToggle
                      enabled={enabled}
                      togglable={def.togglable}
                      onToggle={() => handleToggle(def)}
                    />
                    {isPending && <Loader2 className="size-3.5 animate-spin text-muted-foreground" />}
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          );
        })}
      </div>

      <p className="text-xs text-muted-foreground">{t("admin.market.footer")}</p>
    </motion.div>
  );
}
