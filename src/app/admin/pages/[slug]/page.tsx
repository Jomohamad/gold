"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import toast from "react-hot-toast";
import { ArrowRight, ExternalLink, Loader2, Save, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { getContentPage } from "@/lib/page-content";
import { pageEnabled } from "@/lib/pages";
import { useAdminSettings } from "@/hooks/use-gold";
import { useLanguage } from "@/contexts/language-context";
import api from "@/lib/api";
import type { Language } from "@/types";

interface Field {
  id: string;
  group: string;
  label: { ar: string; en: string };
  ar: string;
  en: string;
  edited: boolean;
  multiline?: boolean;
}

const TEXTAREA_CLASS =
  "w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none dark:bg-input/30";

/** Pulls the safe error message the API sent, falling back to the HTTP status. */
function apiErrorMessage(error: unknown): string {
  const err = error as { response?: { data?: { error?: string } }; message?: string };
  return err.response?.data?.error || err.message || "Request failed";
}

export default function AdminPageContentEditor() {
  const params = useParams<{ slug: string }>();
  const slug = params?.slug;
  const { lang, t } = useLanguage();
  const { data: settings, updateSettings } = useAdminSettings();

  const page = useMemo(() => (slug ? getContentPage(slug) : undefined), [slug]);

  const [fields, setFields] = useState<Field[]>([]);
  const [loadedFor, setLoadedFor] = useState<string | null>(null);
  const [draft, setDraft] = useState<Record<string, { ar: string; en: string }>>({});
  const [saving, setSaving] = useState(false);
  // Derived rather than assigned inside the effect, so navigating between two
  // page slugs does not call setState synchronously during render.
  const loading = loadedFor !== slug || fields.length === 0;

  useEffect(() => {
    if (!slug) return;
    let cancelled = false;

    fetch(`/api/page-content/${slug}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { fields?: Field[] } | null) => {
        if (cancelled || !data?.fields) return;
        setFields(data.fields);
        setLoadedFor(slug);
        setDraft(Object.fromEntries(data.fields.map((f) => [f.id, { ar: f.ar, en: f.en }])));
      })
      .catch(() => toast.error(t("admin.pages.content.loadFailed")));

    return () => {
      cancelled = true;
    };
  }, [slug, t]);

  if (!page) {
    return (
      <Card className="border-border">
        <CardContent className="space-y-3 py-10 text-center">
          <p className="text-sm font-medium text-foreground">
            {lang === "ar"
              ? "هذه الصفحة غير قابلة للتحرير من هنا."
              : "This page cannot be edited here."}
          </p>
          <Button variant="outline" size="sm">
            <Link href="/admin/pages" className="flex items-center gap-1.5">
              <ArrowRight className="size-3.5 rtl:rotate-180" />
              {t("admin.nav.pages")}
            </Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const enabled = pageEnabled(settings, page.slug);
  const dirty = fields.some((f) => draft[f.id]?.ar !== f.ar || draft[f.id]?.en !== f.en);
  const editedCount = fields.filter((f) => f.edited).length;

  const groups = fields.reduce<{ id: string; items: Field[] }[]>((acc, f) => {
    const found = acc.find((g) => g.id === f.group);
    if (found) found.items.push(f);
    else acc.push({ id: f.group, items: [f] });
    return acc;
  }, []);

  function setValue(id: string, target: Language, value: string) {
    setDraft((prev) => ({ ...prev, [id]: { ...prev[id], [target]: value } }));
  }

  async function handleSave() {
    if (!slug) return;
    setSaving(true);
    try {
      // Only the fields this page actually renders are sent, so a stale draft
      // key (from a previous slug) cannot overwrite stored content.
      const values = Object.fromEntries(
        fields.map((f) => [f.id, { ar: draft[f.id]?.ar ?? f.ar, en: draft[f.id]?.en ?? f.en }])
      );

      const data = (await api.put(`/admin/page-content/${slug}`, { values })).data as {
        error?: string;
        fields?: Field[];
      };

      // Re-read from the server response when present so the screen shows what
      // was actually persisted, including any normalisation the API applied.
      const saved = data.fields?.length ? data.fields : fields.map((f) => ({ ...f, edited: true }));
      setFields(saved);
      setDraft(Object.fromEntries(saved.map((f) => [f.id, { ar: f.ar, en: f.en }])));
      setLoadedFor(slug);
      toast.success(t("admin.pages.content.saved"));
    } catch (error) {
      toast.error(`${t("admin.pages.content.saveFailed")} ${apiErrorMessage(error)}`.trim());
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" className="-ms-2 h-8 px-2">
              <Link href="/admin/pages" aria-label={t("admin.nav.pages")}>
                <ArrowRight className="size-4 rtl:rotate-180" />
              </Link>
            </Button>
            <h1 className="text-[21px] leading-snug font-semibold tracking-[-0.02em] text-foreground">{t(page.labelKey)}</h1>
            <Badge variant="secondary" className="text-[10px]">
              {lang === "ar" ? "محتوى الصفحة" : "Page content"}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            {t("admin.pages.content.subtitle")}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm">
            <Link href={page.href} target="_blank" className="flex items-center gap-1.5">
              <ExternalLink className="size-3.5" />
              {t("admin.pages.preview")}
            </Link>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            onClick={() =>
              setDraft(Object.fromEntries(fields.map((f) => [f.id, { ar: f.ar, en: f.en }])))
            }
            disabled={!dirty}
          >
            <Undo2 className="size-3.5" />
            {t("common.reset")}
          </Button>
          <Button size="sm" onClick={handleSave} disabled={saving || loading || !dirty}>
            {saving ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
            {t("admin.pages.content.save")}
          </Button>
        </div>
      </div>

      <Card className="border-border bg-card">
        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-4">
          <div>
            <p className="text-sm font-medium text-foreground">
              {lang === "ar" ? "إتاحة إدارة محتوى هذه الصفحة" : "Allow managing this page's content"}
            </p>
            <p className="text-xs text-muted-foreground">
              {lang === "ar"
                ? "عند التعطيل تبقى الصفحة متاحة للزوار كما هي، دون تعديل محتواها من هنا."
                : "When off the page stays public exactly as it is, and its text cannot be changed here."}
            </p>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            aria-label={lang === "ar" ? "إتاحة إدارة المحتوى" : "Allow content management"}
            onClick={() =>
              updateSettings.mutate({ [`page_${page.slug}_enabled`]: enabled ? "0" : "1" })
            }
            className={
              "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 " +
              (enabled ? "bg-emerald-500" : "border border-border bg-muted")
            }
          >
            <span
              className={
                "absolute start-1 top-0.5 size-4 rounded-full bg-white shadow-sm transition-transform duration-200 " +
                (enabled ? "ltr:translate-x-5 rtl:-translate-x-5" : "translate-x-0")
              }
            />
          </button>
        </CardContent>
      </Card>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">
          {lang === "ar"
            ? `${fields.length} حقل قابل للتحرير · ${editedCount} مُعدَّل`
            : `${fields.length} editable fields · ${editedCount} edited`}
        </p>
        <p className="text-xs text-muted-foreground">
          {lang === "ar" ? "التغييرات تظهر على الموقع بعد الحفظ مباشرة." : "Changes appear on the site as soon as you save."}
        </p>
      </div>

      {loading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="size-6 animate-spin text-[var(--apple-blue)]" />
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {groups.map((group, index) => (
            <Card key={group.id} className="border-border">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold text-muted-foreground">
                  {lang === "ar" ? `قسم ${index + 1}` : `Section ${index + 1}`}
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {group.items.map((field) => (
                  <div key={field.id} className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-medium text-foreground">
                        {lang === "ar" ? field.label.ar : field.label.en}
                      </label>
                      {field.edited && (
                        <Badge
                          variant="secondary"
                          className="border-border bg-secondary text-[10px] text-[var(--apple-blue)]"
                        >
                          {lang === "ar" ? "مُعدَّل" : "Edited"}
                        </Badge>
                      )}
                    </div>

                    <div className="grid gap-2 md:grid-cols-2">
                      <div className="space-y-1">
                        <span className="text-[11px] text-muted-foreground" dir="rtl">
                          العربية
                        </span>
                        {field.multiline ? (
                          <textarea
                            dir="rtl"
                            rows={4}
                            value={draft[field.id]?.ar ?? ""}
                            onChange={(e) => setValue(field.id, "ar", e.target.value)}
                            className={TEXTAREA_CLASS}
                          />
                        ) : (
                          <Input
                            dir="rtl"
                            value={draft[field.id]?.ar ?? ""}
                            onChange={(e) => setValue(field.id, "ar", e.target.value)}
                            className="h-10"
                          />
                        )}
                      </div>

                      <div className="space-y-1">
                        <span className="text-[11px] text-muted-foreground" dir="ltr">
                          English
                        </span>
                        {field.multiline ? (
                          <textarea
                            dir="ltr"
                            rows={4}
                            value={draft[field.id]?.en ?? ""}
                            onChange={(e) => setValue(field.id, "en", e.target.value)}
                            className={TEXTAREA_CLASS}
                          />
                        ) : (
                          <Input
                            dir="ltr"
                            value={draft[field.id]?.en ?? ""}
                            onChange={(e) => setValue(field.id, "en", e.target.value)}
                            className="h-10"
                          />
                        )}
                      </div>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}