"use client";

import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import Link from "next/link";
import { FileText, Eye, EyeOff, ExternalLink, Loader2, PencilLine, ShieldCheck } from "lucide-react";
import toast from "react-hot-toast";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { PUBLIC_PAGES, ADMIN_SECTIONS, type PageDef } from "@/lib/pages";
import { permissionForAdminPath, permissionForSettingKey } from "@/lib/admin-permissions";
import { getContentPage } from "@/lib/page-content";
import { useAdminSettings } from "@/hooks/use-gold";
import { useLanguage } from "@/contexts/language-context";
import { PageVisibilityToggle } from "@/components/admin/PageVisibilityToggle";
import { useAdminAccess } from "../access-context";
import api from "@/lib/api";

interface PageContentSummary {
  slug: string;
  editedCount: number;
  fieldCount: number;
  status: "default" | "customized";
}

export default function AdminPagesPage() {
  const { t, lang } = useLanguage();
  const { hasPermission } = useAdminAccess();
  const { data: settings, isLoading, updateSettings } = useAdminSettings();
  const [contentStatus, setContentStatus] = useState<PageContentSummary[]>([]);

  // Content status for the pages whose text is managed here, so the list shows
  // whether a page still uses its shipped text or has saved changes.
  useEffect(() => {
    let cancelled = false;
    api
      .get<{ pages?: PageContentSummary[] }>("/admin/page-content")
      .then((r) => r.data)
      .then((data) => {
        if (!cancelled && data?.pages) setContentStatus(data.pages);
      })
      .catch(() => {
        /* status is informational only */
      });
    return () => {
      cancelled = true;
    };
  }, [updateSettings.isSuccess]);

  const groups = useMemo(() => {
    const order = ["tools", "info", "main"] as const;
    const groupTitles: Record<string, string> = {
      tools: t("admin.pages.groupTools"),
      info: t("admin.pages.groupInfo"),
      main: t("admin.pages.groupMain"),
    };
    return order.map((g) => ({
      title: groupTitles[g],
      pages: PUBLIC_PAGES.filter((p) => p.group === g),
    }));
  }, [t]);

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="size-6 animate-spin text-[var(--apple-blue)]" />
      </div>
    );
  }

  const handleToggleSetting = (setting: string, next: string) => {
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
    const enabled = (settings?.[def.setting ?? ""] ?? "1") !== "0";
    handleToggleSetting(def.setting as string, enabled ? "0" : "1");
  };

  const isPending = settings === undefined || updateSettings.isPending;

  const canOpen = (href: string) => {
    const permission = permissionForAdminPath(href);
    return permission === null || hasPermission(permission);
  };
  const canToggle = (def: PageDef) =>
    !def.setting || hasPermission(permissionForSettingKey(def.setting));

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col gap-6">
      <div>
        <h1 className="text-[21px] leading-snug font-semibold tracking-[-0.02em] text-foreground">{t("admin.pages.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("admin.pages.subtitle")}</p>
      </div>

      {groups.map((group) => (
        <section key={group.title} className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-muted-foreground">{group.title}</h2>
          <div className="grid gap-3">
            {group.pages.map((def) => {
              const enabled = (settings?.[def.setting ?? ""] ?? "1") !== "0";
              const editable = Boolean(getContentPage(def.slug));
              const status = contentStatus.find((s) => s.slug === def.slug);
              return (
                <motion.div
                  key={def.slug}
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                >
                  <Card className="border-border bg-card backdrop-blur-sm">
                    <CardContent className="flex items-center justify-between gap-4 p-4">
                      <div className="flex items-center gap-3">
                        <div className="flex size-9 items-center justify-center rounded-full bg-secondary">
                          <FileText className="size-4 text-[var(--apple-blue)]" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-semibold text-foreground">{t(def.labelKey)}</p>
                            <span className="text-[11px] text-muted-foreground" dir="ltr">
                              {def.href}
                            </span>
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-2">
                            {!def.togglable && (
                              <Badge variant="secondary" className="text-[10px]">
                                {t("admin.pages.alwaysVisible")}
                              </Badge>
                            )}
                            {editable && (
                              <Badge
                                variant="secondary"
                                className={
                                  "text-[10px] " +
                                  (status?.status === "customized"
                                    ? "border-border bg-secondary text-foreground"
                                    : "")
                                }
                              >
                                {status?.status === "customized"
                                  ? lang === "ar"
                                    ? "مُعدَّل"
                                    : "Customized"
                                  : lang === "ar"
                                    ? "النص الافتراضي"
                                    : "Default text"}
                              </Badge>
                            )}
                            {editable && (
                              <Link
                                href={`/admin/pages/${def.slug}`}
                                className="flex items-center gap-0.5 text-[11px] font-medium text-[var(--apple-blue)] hover:underline"
                              >
                                <PencilLine className="size-3" />
                                {lang === "ar" ? "تعديل المحتوى" : "Edit content"}
                              </Link>
                            )}
                            {def.manageHref && !editable && canOpen(def.manageHref) && (
                              <Link
                                href={def.manageHref}
                                className="flex items-center gap-0.5 text-[11px] font-medium text-[var(--apple-blue)] hover:underline"
                              >
                                <ExternalLink className="size-3" />
                                {t("admin.pages.manage")}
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
                        {def.togglable && (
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
                        )}
                        <PageVisibilityToggle
                          enabled={enabled}
                          togglable={def.togglable && canToggle(def)}
                          onToggle={() => handleToggle(def)}
                          disabledTitle={
                            def.togglable
                              ? lang === "ar"
                                ? "لا تملك صلاحية تغيير ظهور هذه الصفحة"
                                : "You do not have permission to change this page's visibility"
                              : undefined
                          }
                        />
                        {isPending && <Loader2 className="size-3.5 animate-spin text-muted-foreground" />}
                      </div>
                    </CardContent>
                  </Card>
                </motion.div>
              );
            })}
          </div>
        </section>
      ))}

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold text-muted-foreground">
          {lang === "ar" ? "أقسام الإدارة" : "Admin sections"}
        </h2>
        <div className="grid gap-3">
          {ADMIN_SECTIONS.map((section) => {
            const enabled = (settings?.[section.setting] ?? "1") !== "0";
            return (
              <Card key={section.slug} className="border-border bg-card backdrop-blur-sm">
                <CardContent className="flex items-center justify-between gap-4 p-4">
                  <div className="flex items-center gap-3">
                    <div className="flex size-9 items-center justify-center rounded-full bg-secondary">
                      <ShieldCheck className="size-4 text-[var(--apple-blue)]" />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-semibold text-foreground">
                          {t(section.labelKey)}
                        </p>
                        <span className="text-[11px] text-muted-foreground" dir="ltr">
                          {section.href}
                        </span>
                        <Badge variant="secondary" className="text-[10px]">
                          {lang === "ar" ? "للإدارة فقط" : "Admin only"}
                        </Badge>
                      </div>
                      <p className="mt-0.5 text-[11px] text-muted-foreground">{section.note}</p>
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
                          ? "متاح"
                          : "Available"
                        : lang === "ar"
                          ? "معطّل"
                          : "Disabled"}
                    </span>
                    <PageVisibilityToggle
                      enabled={enabled}
                      togglable={true}
                      onToggle={() => handleToggleSetting(section.setting, enabled ? "0" : "1")}
                    />
                    {isPending && <Loader2 className="size-3.5 animate-spin text-muted-foreground" />}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </section>
    </motion.div>
  );
}