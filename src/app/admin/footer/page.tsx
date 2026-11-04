"use client";

import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import toast from "react-hot-toast";
import {
  ArrowDown,
  ArrowUp,
  Eye,
  EyeOff,
  Loader2,
  Pencil,
  Plus,
  Save,
  Settings2,
  Trash2,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FooterIcon } from "@/components/layout/footer-icons";
import { useAdminFooter, type FooterLinkDraft } from "@/hooks/use-gold";
import { useLanguage } from "@/contexts/language-context";
import {
  FOOTER_ICON_OPTIONS,
  FOOTER_PLATFORM_PRESETS,
  FOOTER_SECTION_META,
  isExternalFooterUrl,
  normalizeFooterIcon,
  normalizeFooterUrl,
  type FooterLink,
  type FooterSection,
  type FooterSectionKey,
} from "@/lib/footer";

const INPUT =
  "flex h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none dark:bg-input/30";

const EMPTY_LINK: FooterLinkDraft = {
  section_key: "quick_links",
  label_ar: "",
  label_en: "",
  url: "",
  icon: "link",
  is_active: 1,
};

function apiMessage(error: unknown, fallback: string): string {
  return (
    (error as { response?: { data?: { error?: string } } } | null)?.response?.data?.error || fallback
  );
}

function metaFor(key: FooterSectionKey) {
  return FOOTER_SECTION_META.find((meta) => meta.key === key) ?? FOOTER_SECTION_META[0];
}

function linkLabel(link: FooterLink, isAr: boolean) {
  return isAr ? link.label_ar || link.label_en : link.label_en || link.label_ar;
}

function sectionLabel(section: FooterSection | undefined, key: FooterSectionKey, isAr: boolean) {
  const meta = metaFor(key);
  if (!section) return isAr ? meta.defaultTitleAr : meta.defaultTitleEn;
  return isAr
    ? section.title_ar || section.title_en || meta.defaultTitleAr
    : section.title_en || section.title_ar || meta.defaultTitleEn;
}

/**
 * Admin -> Footer.
 *
 * The three sections are fixed, but their titles, visibility, links, labels,
 * icons and ordering are all stored in the database and written through
 * /api/admin/footer. Only the Owner can open this screen or call the API.
 */
export default function AdminFooterPage() {
  const { lang } = useLanguage();
  const isAr = lang === "ar";
  const { data, isLoading, isError, saveLink, deleteLink, saveSection, reorderLinks } =
    useAdminFooter();

  const sections = useMemo(() => data?.sections ?? [], [data?.sections]);
  const links = useMemo(() => data?.links ?? [], [data?.links]);

  const [showLinkForm, setShowLinkForm] = useState(false);
  const [editingLink, setEditingLink] = useState<FooterLink | null>(null);
  const [linkForm, setLinkForm] = useState<FooterLinkDraft>(EMPTY_LINK);
  const [formError, setFormError] = useState<string | null>(null);

  const [editingSection, setEditingSection] = useState<FooterSection | null>(null);
  const [sectionForm, setSectionForm] = useState({ title_ar: "", title_en: "", is_active: 1 });
  const [sectionError, setSectionError] = useState<string | null>(null);

  const [confirmDelete, setConfirmDelete] = useState<FooterLink | null>(null);

  const saving = saveLink.isPending || deleteLink.isPending || saveSection.isPending || reorderLinks.isPending;

  const linksBySection = useMemo(() => {
    const map = new Map<FooterSectionKey, FooterLink[]>();
    for (const key of FOOTER_SECTION_META.map((meta) => meta.key)) {
      map.set(
        key,
        links
          .filter((link) => link.section_key === key)
          .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
      );
    }
    return map;
  }, [links]);

  const sectionByKey = useMemo(() => {
    const map = new Map<FooterSectionKey, FooterSection>();
    for (const section of sections) map.set(section.key, section);
    return map;
  }, [sections]);

  function openAdd(sectionKey: FooterSectionKey) {
    setEditingLink(null);
    setLinkForm({ ...EMPTY_LINK, section_key: sectionKey });
    setFormError(null);
    setShowLinkForm(true);
  }

  function openEdit(link: FooterLink) {
    setEditingLink(link);
    setLinkForm({
      section_key: link.section_key,
      label_ar: link.label_ar,
      label_en: link.label_en,
      url: link.url,
      icon: normalizeFooterIcon(link.icon),
      is_active: link.is_active,
    });
    setFormError(null);
    setShowLinkForm(true);
  }

  async function handleSaveLink() {
    if (!linkForm.label_ar.trim() && !linkForm.label_en.trim()) {
      setFormError(isAr ? "اسم الرابط مطلوب." : "A link name is required.");
      return;
    }
    if (!normalizeFooterUrl(linkForm.url)) {
      setFormError(
        isAr
          ? "رابط غير صالح. استخدم https:// أو mailto: أو tel: أو مساراً يبدأ بـ /."
          : "Invalid URL. Use https://, mailto:, tel: or a path starting with /."
      );
      return;
    }

    try {
      await saveLink.mutateAsync({ id: editingLink?.id, values: linkForm });
      setShowLinkForm(false);
      setEditingLink(null);
      toast.success(isAr ? "تم حفظ الرابط" : "Link saved");
    } catch (error) {
      const message = apiMessage(error, isAr ? "تعذر حفظ الرابط" : "Could not save the link");
      setFormError(message);
      toast.error(message);
    }
  }

  async function toggleLink(link: FooterLink) {
    try {
      await saveLink.mutateAsync({
        id: link.id,
        values: {
          section_key: link.section_key,
          label_ar: link.label_ar,
          label_en: link.label_en,
          url: link.url,
          icon: normalizeFooterIcon(link.icon),
          is_active: link.is_active === 1 ? 0 : 1,
        },
      });
      toast.success(
        link.is_active === 1
          ? isAr
            ? "تم إخفاء الرابط"
            : "Link hidden"
          : isAr
            ? "تم إظهار الرابط"
            : "Link shown"
      );
    } catch (error) {
      toast.error(apiMessage(error, isAr ? "تعذر تغيير الظهور" : "Could not change visibility"));
    }
  }

  async function removeLink(link: FooterLink) {
    try {
      await deleteLink.mutateAsync(link.id);
      setConfirmDelete(null);
      toast.success(isAr ? "تم حذف الرابط" : "Link deleted");
    } catch (error) {
      toast.error(apiMessage(error, isAr ? "تعذر حذف الرابط" : "Could not delete the link"));
    }
  }

  async function moveLink(link: FooterLink, direction: -1 | 1) {
    const siblings = linksBySection.get(link.section_key) ?? [];
    const index = siblings.findIndex((item) => item.id === link.id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= siblings.length) return;

    const reordered = [...siblings];
    [reordered[index], reordered[target]] = [reordered[target], reordered[index]];

    try {
      await reorderLinks.mutateAsync({
        section_key: link.section_key,
        ids: reordered.map((item) => item.id),
      });
      toast.success(isAr ? "تم تحديث الترتيب" : "Order updated");
    } catch (error) {
      toast.error(apiMessage(error, isAr ? "تعذر تغيير الترتيب" : "Could not change the order"));
    }
  }

  function openSectionEdit(key: FooterSectionKey) {
    const section = sectionByKey.get(key);
    if (!section) return;
    setEditingSection(section);
    setSectionForm({
      title_ar: section.title_ar,
      title_en: section.title_en,
      is_active: section.is_active,
    });
    setSectionError(null);
  }

  async function handleSaveSection() {
    if (!editingSection) return;
    if (!sectionForm.title_ar.trim() && !sectionForm.title_en.trim()) {
      setSectionError(isAr ? "عنوان القسم مطلوب." : "A section title is required.");
      return;
    }
    try {
      await saveSection.mutateAsync({ id: editingSection.id, ...sectionForm });
      setEditingSection(null);
      toast.success(isAr ? "تم حفظ القسم" : "Section saved");
    } catch (error) {
      const message = apiMessage(error, isAr ? "تعذر حفظ القسم" : "Could not save the section");
      setSectionError(message);
      toast.error(message);
    }
  }

  async function toggleSection(key: FooterSectionKey) {
    const section = sectionByKey.get(key);
    if (!section) return;
    const meta = metaFor(key);
    try {
      await saveSection.mutateAsync({
        id: section.id,
        title_ar: section.title_ar || meta.defaultTitleAr,
        title_en: section.title_en || meta.defaultTitleEn,
        is_active: section.is_active === 1 ? 0 : 1,
      });
      toast.success(
        section.is_active === 1
          ? isAr
            ? "تم إخفاء القسم"
            : "Section hidden"
          : isAr
            ? "تم إظهار القسم"
            : "Section shown"
      );
    } catch (error) {
      toast.error(apiMessage(error, isAr ? "تعذر تغيير حالة القسم" : "Could not change the section"));
    }
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="size-6 animate-spin text-[var(--apple-blue)]" />
      </div>
    );
  }

  if (isError) {
    return (
      <Card className="border-destructive/40">
        <CardContent className="py-10 text-center">
          <p className="text-sm font-medium text-destructive">
            {isAr ? "تعذر تحميل إعدادات الفوتر" : "Could not load the footer settings"}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {isAr ? "هذه الصفحة متاحة للمالك فقط." : "This page is available to the Owner only."}
          </p>
        </CardContent>
      </Card>
    );
  }

  const draftPreviewUrl = normalizeFooterUrl(linkForm.url);
  const draftPreviewLabel = isAr
    ? linkForm.label_ar || linkForm.label_en
    : linkForm.label_en || linkForm.label_ar;

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-full bg-secondary">
            <Settings2 className="size-5 text-[var(--apple-blue)]" />
          </div>
          <div>
            <h1 className="text-[21px] leading-snug font-semibold tracking-[-0.02em] text-foreground">
              {isAr ? "إدارة الفوتر" : "Footer management"}
            </h1>
            <p className="text-sm text-muted-foreground">
              {isAr
                ? "تحكم كامل في أقسام الفوتر وروابطه دون تعديل الكود."
                : "Full control over the footer sections and links without touching the code."}
            </p>
          </div>
        </div>
        <Badge variant="secondary" className="text-[10px]">
          {isAr ? `${links.length} رابط` : `${links.length} links`}
        </Badge>
      </div>

      <div className="flex flex-wrap gap-2 text-xs text-muted-foreground">
        <span>
          {isAr
            ? "القسم أو الرابط المعطّل يبقى محفوظاً ولا يظهر للزوار. الترتيب والظهور يُحفظان فوراً."
            : "A disabled section or link stays saved but is hidden from visitors. Order and visibility are saved immediately."}
        </span>
      </div>

      <div className="flex flex-col gap-5">
        {FOOTER_SECTION_META.map((meta) => {
          const section = sectionByKey.get(meta.key);
          const sectionLinks = linksBySection.get(meta.key) ?? [];
          const enabled = section ? section.is_active === 1 : false;
          const title = sectionLabel(section, meta.key, isAr);

          return (
            <Card key={meta.key} className={enabled ? "border-border" : "border-border opacity-80"}>
              <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 pb-3">
                <div className="min-w-0">
                  <CardTitle className="flex flex-wrap items-center gap-2 text-sm font-semibold text-foreground">
                    {title}
                    <Badge
                      variant="secondary"
                      className={
                        "text-[10px] " +
                        (enabled
                          ? "border-emerald-500/40 bg-emerald-500/10 text-emerald-400"
                          : "border-border text-muted-foreground")
                      }
                    >
                      {enabled ? (isAr ? "ظاهر" : "Visible") : isAr ? "مخفي" : "Hidden"}
                    </Badge>
                    <Badge variant="secondary" className="text-[10px]">
                      {isAr ? `${sectionLinks.length} رابط` : `${sectionLinks.length} links`}
                    </Badge>
                  </CardTitle>
                  <p className="mt-1 text-[11px] text-muted-foreground">
                    {isAr ? meta.descriptionAr : meta.descriptionEn}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="gap-1.5"
                    disabled={saving || !section}
                    onClick={() => void toggleSection(meta.key)}
                  >
                    {enabled ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
                    {enabled ? (isAr ? "إخفاء القسم" : "Hide section") : isAr ? "إظهار القسم" : "Show section"}
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    className="gap-1.5"
                    disabled={saving || !section}
                    onClick={() => openSectionEdit(meta.key)}
                  >
                    <Pencil className="size-3.5" />
                    {isAr ? "تعديل العنوان" : "Edit title"}
                  </Button>
                  <Button size="sm" className="gap-1.5" onClick={() => openAdd(meta.key)}>
                    <Plus className="size-3.5" />
                    {isAr ? "إضافة رابط" : "Add link"}
                  </Button>
                </div>
              </CardHeader>

              <CardContent className="flex flex-col gap-2">
                {sectionLinks.length === 0 ? (
                  <p className="rounded-lg border border-dashed border-border px-3 py-4 text-center text-xs text-muted-foreground">
                    {isAr ? "لا توجد روابط في هذا القسم بعد." : "No links in this section yet."}
                  </p>
                ) : (
                  sectionLinks.map((link, index) => (
                    <div
                      key={link.id}
                      className={
                        "flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5 " +
                        (link.is_active === 1 ? "bg-card" : "bg-muted/20 opacity-70")
                      }
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-2.5">
                        {meta.key === "connect" ? (
                          <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full bg-secondary text-muted-foreground">
                            <FooterIcon name={link.icon} className="size-3.5" />
                          </span>
                        ) : null}
                        <div className="min-w-0">
                          <p className="truncate text-sm font-medium text-foreground">
                            {linkLabel(link, isAr)}
                          </p>
                          <p className="mt-0.5 truncate text-[11px] text-muted-foreground" dir="ltr">
                            {link.url}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={isAr ? "تحريك للأعلى" : "Move up"}
                          disabled={saving || index === 0}
                          onClick={() => void moveLink(link, -1)}
                        >
                          <ArrowUp className="size-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={isAr ? "تحريك للأسفل" : "Move down"}
                          disabled={saving || index === sectionLinks.length - 1}
                          onClick={() => void moveLink(link, 1)}
                        >
                          <ArrowDown className="size-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={saving}
                          onClick={() => void toggleLink(link)}
                        >
                          {link.is_active === 1 ? (
                            <span className="text-[11px] text-emerald-400">
                              {isAr ? "ظاهر" : "Visible"}
                            </span>
                          ) : (
                            <span className="text-[11px] text-muted-foreground">
                              {isAr ? "مخفي" : "Hidden"}
                            </span>
                          )}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={isAr ? "تعديل" : "Edit"}
                          onClick={() => openEdit(link)}
                        >
                          <Pencil className="size-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={isAr ? "حذف" : "Delete"}
                          className="text-destructive hover:text-destructive"
                          disabled={saving}
                          onClick={() => setConfirmDelete(link)}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      <Card className="border-border">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold text-[var(--apple-blue)]">
            {isAr ? "معاينة مباشرة" : "Live preview"}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="rounded-xl border border-border bg-muted/20 p-5">
            <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
              {FOOTER_SECTION_META.map((meta) => {
                const section = sectionByKey.get(meta.key);
                if (!section || section.is_active !== 1) return null;
                const visibleLinks = (linksBySection.get(meta.key) ?? []).filter(
                  (link) => link.is_active === 1
                );
                if (meta.key !== "legal" && visibleLinks.length === 0) return null;

                return (
                  <div key={meta.key}>
                    <p className="mb-3 text-[11px] font-semibold tracking-[0.04em] text-muted-foreground uppercase">
                      {sectionLabel(section, meta.key, isAr)}
                    </p>
                    <ul className="space-y-2">
                      {visibleLinks.map((link) => (
                        <li
                          key={link.id}
                          className="flex items-center gap-2 text-[13px] text-muted-foreground"
                        >
                          {meta.key === "connect" ? (
                            <FooterIcon name={link.icon} className="size-3.5 shrink-0" />
                          ) : null}
                          <span className="truncate">{linkLabel(link, isAr)}</span>
                          {isExternalFooterUrl(link.url) ? (
                            <span className="text-[10px] text-muted-foreground/60">↗</span>
                          ) : null}
                        </li>
                      ))}
                      {meta.key === "legal" ? (
                        <li className="text-[13px] text-muted-foreground">
                          {isAr ? "إعدادات الكوكيز" : "Cookie settings"}
                        </li>
                      ) : null}
                    </ul>
                  </div>
                );
              })}
            </div>
            {sections.every((section) => section.is_active !== 1) ? (
              <p className="text-center text-xs text-muted-foreground">
                {isAr ? "كل الأقسام مخفية حالياً." : "All sections are currently hidden."}
              </p>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <Dialog
        open={showLinkForm}
        onOpenChange={(open) => {
          setShowLinkForm(open);
          if (!open) setEditingLink(null);
        }}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {editingLink
                ? isAr
                  ? "تعديل الرابط"
                  : "Edit link"
                : isAr
                  ? `إضافة رابط إلى ${metaFor(linkForm.section_key).defaultTitleAr}`
                  : `Add a link to ${metaFor(linkForm.section_key).defaultTitleEn}`}
            </DialogTitle>
          </DialogHeader>

          <div className="flex flex-col gap-4">
            {linkForm.section_key === "connect" ? (
              <div className="flex flex-col gap-2">
                <label className="text-xs font-medium text-muted-foreground">
                  {isAr ? "منصات سريعة" : "Quick platforms"}
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {FOOTER_PLATFORM_PRESETS.map((preset) => (
                    <Button
                      key={preset.key}
                      type="button"
                      variant="outline"
                      size="sm"
                      className="gap-1.5"
                      onClick={() =>
                        setLinkForm((form) => ({
                          ...form,
                          label_ar: form.label_ar || preset.labelAr,
                          label_en: form.label_en || preset.labelEn,
                          icon: preset.icon,
                        }))
                      }
                    >
                      <FooterIcon name={preset.icon} className="size-3.5" />
                      {isAr ? preset.labelAr : preset.labelEn}
                    </Button>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="grid gap-3 md:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground" dir="rtl">
                  الاسم بالعربية
                </label>
                <input
                  dir="rtl"
                  value={linkForm.label_ar}
                  onChange={(e) => setLinkForm((form) => ({ ...form, label_ar: e.target.value }))}
                  className={INPUT}
                  placeholder="مثال: سياسة الخصوصية"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground" dir="ltr">
                  Name (English)
                </label>
                <input
                  dir="ltr"
                  value={linkForm.label_en}
                  onChange={(e) => setLinkForm((form) => ({ ...form, label_en: e.target.value }))}
                  className={INPUT}
                  placeholder="e.g. Privacy Policy"
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                {isAr ? "الرابط" : "URL"}
              </label>
              <input
                dir="ltr"
                value={linkForm.url}
                onChange={(e) => setLinkForm((form) => ({ ...form, url: e.target.value }))}
                className={INPUT}
                placeholder={
                  linkForm.section_key === "connect"
                    ? "https://example.com/your-page"
                    : "/privacy"
                }
              />
              <p className="text-[11px] text-muted-foreground">
                {isAr
                  ? "المسارات الداخلية تبدأ بـ / والروابط الخارجية بـ https://. البريد mailto: والهاتف tel:."
                  : "Internal paths start with /, external links with https://. Use mailto: or tel: for email and phone."}
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <label className="text-xs font-medium text-muted-foreground">
                {isAr ? "الأيقونة" : "Icon"}
              </label>
              <div className="grid grid-cols-5 gap-1.5 sm:grid-cols-10">
                {FOOTER_ICON_OPTIONS.map((option) => {
                  const selected = linkForm.icon === option.key;
                  return (
                    <button
                      key={option.key}
                      type="button"
                      title={isAr ? option.labelAr : option.labelEn}
                      aria-label={isAr ? option.labelAr : option.labelEn}
                      aria-pressed={selected}
                      onClick={() => setLinkForm((form) => ({ ...form, icon: option.key }))}
                      className={
                        "flex h-9 items-center justify-center rounded-lg border transition-colors " +
                        (selected
                          ? "border-[var(--apple-blue)] bg-[var(--apple-blue)]/10 text-[var(--apple-blue)]"
                          : "border-border text-muted-foreground hover:text-foreground")
                      }
                    >
                      <FooterIcon name={option.key} className="size-4" />
                    </button>
                  );
                })}
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                checked={linkForm.is_active === 1}
                onChange={(e) =>
                  setLinkForm((form) => ({ ...form, is_active: e.target.checked ? 1 : 0 }))
                }
                className="size-4 accent-[var(--apple-pricing-blue)]"
              />
              {isAr ? "ظاهر في الفوتر العام" : "Visible in the public footer"}
            </label>

            <div className="rounded-lg border border-border bg-muted/20 px-3 py-2.5">
              <p className="mb-1.5 text-[11px] font-medium text-muted-foreground">
                {isAr ? "معاينة" : "Preview"}
              </p>
              <div className="flex items-center gap-2 text-sm text-foreground">
                {linkForm.section_key === "connect" ? (
                  <FooterIcon name={linkForm.icon} className="size-4 text-muted-foreground" />
                ) : null}
                <span>{draftPreviewLabel || (isAr ? "اسم الرابط" : "Link name")}</span>
                {draftPreviewUrl && isExternalFooterUrl(draftPreviewUrl) ? (
                  <span className="text-[10px] text-muted-foreground/60">↗</span>
                ) : null}
              </div>
              <p className="mt-1 truncate text-[11px] text-muted-foreground" dir="ltr">
                {draftPreviewUrl || (isAr ? "سيظهر الرابط هنا" : "The URL appears here")}
              </p>
            </div>

            {formError ? (
              <p className="text-xs font-medium text-destructive" role="alert">
                {formError}
              </p>
            ) : null}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowLinkForm(false)}>
              <X className="size-3.5" />
              {isAr ? "إلغاء" : "Cancel"}
            </Button>
            <Button onClick={() => void handleSaveLink()} disabled={saveLink.isPending}>
              {saveLink.isPending ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Save className="size-3.5" />
              )}
              {isAr ? "حفظ" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={editingSection !== null}
        onOpenChange={(open) => !open && setEditingSection(null)}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{isAr ? "تعديل القسم" : "Edit section"}</DialogTitle>
          </DialogHeader>

          <div className="flex flex-col gap-4">
            <div className="grid gap-3 md:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground" dir="rtl">
                  العنوان بالعربية
                </label>
                <input
                  dir="rtl"
                  value={sectionForm.title_ar}
                  onChange={(e) => setSectionForm((form) => ({ ...form, title_ar: e.target.value }))}
                  className={INPUT}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground" dir="ltr">
                  Title (English)
                </label>
                <input
                  dir="ltr"
                  value={sectionForm.title_en}
                  onChange={(e) => setSectionForm((form) => ({ ...form, title_en: e.target.value }))}
                  className={INPUT}
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                checked={sectionForm.is_active === 1}
                onChange={(e) =>
                  setSectionForm((form) => ({ ...form, is_active: e.target.checked ? 1 : 0 }))
                }
                className="size-4 accent-[var(--apple-pricing-blue)]"
              />
              {isAr ? "ظاهر في الفوتر العام" : "Visible in the public footer"}
            </label>

            {sectionError ? (
              <p className="text-xs font-medium text-destructive" role="alert">
                {sectionError}
              </p>
            ) : null}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setEditingSection(null)}>
              <X className="size-3.5" />
              {isAr ? "إلغاء" : "Cancel"}
            </Button>
            <Button onClick={() => void handleSaveSection()} disabled={saveSection.isPending}>
              {saveSection.isPending ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Save className="size-3.5" />
              )}
              {isAr ? "حفظ" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmDelete !== null} onOpenChange={(open) => !open && setConfirmDelete(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{isAr ? "تأكيد حذف الرابط" : "Confirm deleting the link"}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {isAr
              ? "سيتم حذف الرابط نهائياً ولا يمكن التراجع. "
              : "This permanently removes the link. "}
            <span className="font-medium text-foreground">
              {confirmDelete ? linkLabel(confirmDelete, isAr) : ""}
            </span>
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDelete(null)}>
              {isAr ? "إلغاء" : "Cancel"}
            </Button>
            <Button
              variant="destructive"
              disabled={deleteLink.isPending}
              onClick={() => confirmDelete && void removeLink(confirmDelete)}
            >
              {deleteLink.isPending ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Trash2 className="size-3.5" />
              )}
              {isAr ? "حذف" : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}
