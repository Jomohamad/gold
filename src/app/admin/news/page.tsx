"use client";

import { useState, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Plus,
  Trash2,
  Pencil,
  Newspaper,
  Loader2,
  Calendar,
  AlertCircle,
  ExternalLink,
  ImageUp,
  Bold,
  Italic,
  Link2,
  Image as ImageIcon,
  Music,
  Video,
} from "lucide-react";
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { useAdminNews } from "@/hooks/use-gold";
import { useLanguage } from "@/contexts/language-context";
import { cn } from "@/lib/utils";
import type { GoldNews } from "@/types";

const EMPTY_FORM = {
  title_ar: "",
  title_en: "",
  summary_ar: "",
  summary_en: "",
  content_ar: "",
  content_en: "",
  image_url: null as string | null,
  source_url: null as string | null,
  is_active: 1,
  published_at: "",
};

function fileToDataUrl(file: File, maxWidth = 1200): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("canvas unsupported"));
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.85));
      };
      img.onerror = () => reject(new Error("invalid image"));
      img.src = reader.result as string;
    };
    reader.onerror = () => reject(new Error("read failed"));
    reader.readAsDataURL(file);
  });
}

function ToolButton({
  onClick,
  title,
  children,
}: {
  onClick: () => void;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={title}
      className="flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      {children}
    </button>
  );
}

function RichTextArea({
  value,
  onChange,
  label,
  t,
}: {
  value: string;
  onChange: (v: string) => void;
  label: string;
  t: (key: string) => string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  const insert = (text: string) => {
    const el = ref.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const next = value.slice(0, start) + text + value.slice(end);
    onChange(next);
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + text.length, start + text.length);
    });
  };

  const wrap = (token: string, placeholder: string) => {
    const el = ref.current;
    if (!el) return;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    const sel = value.slice(start, end);
    const text = sel || placeholder;
    const out = `${token}${text}${token}`;
    const next = value.slice(0, start) + out + value.slice(end);
    onChange(next);
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length + text.length);
    });
  };

  const insertLink = () => {
    const el = ref.current;
    if (!el) return;
    const selected = value.slice(el.selectionStart, el.selectionEnd);
    const url = window.prompt(t("admin.news.linkUrl"));
    if (!url) return;
    const text = selected || window.prompt(t("admin.news.linkText"), t("admin.news.linkTextDefault")) || t("admin.news.linkTextDefault");
    insert(`[${text}](${url})`);
  };

  const insertImage = () => {
    const url = window.prompt(t("admin.news.mediaUrl"));
    if (!url) return;
    const alt = window.prompt(t("admin.news.altText")) || "";
    insert(`![${alt}](${url})`);
  };

  const insertAudio = () => {
    const url = window.prompt(t("admin.news.mediaUrl"));
    if (url) insert(`{audio:${url}}`);
  };

  const insertVideo = () => {
    const url = window.prompt(t("admin.news.mediaUrl"));
    if (url) insert(`{video:${url}}`);
  };

  const handleImageUpload = async (file: File | undefined) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      window.alert(t("admin.news.imageTooLarge"));
      return;
    }
    try {
      const url = await fileToDataUrl(file);
      insert(`![image](${url})`);
    } catch {
      window.alert(t("admin.news.imageTooLarge"));
    }
  };

  return (
    <div className="flex flex-col gap-1.5">
      <label className="text-xs font-medium text-muted-foreground">{label}</label>
      <div className="flex flex-wrap items-center gap-0.5 rounded-lg border border-input bg-transparent px-1 py-1 dark:bg-input/30">
        <ToolButton onClick={() => wrap("**", t("admin.news.bold"))} title={t("admin.news.bold")}>
          <Bold className="size-3.5" />
        </ToolButton>
        <ToolButton onClick={() => wrap("*", t("admin.news.italic"))} title={t("admin.news.italic")}>
          <Italic className="size-3.5" />
        </ToolButton>
        <ToolButton onClick={insertLink} title={t("admin.news.link")}>
          <Link2 className="size-3.5" />
        </ToolButton>
        <ToolButton onClick={insertImage} title={t("admin.news.addImage")}>
          <ImageIcon className="size-3.5" />
        </ToolButton>
        <ToolButton
          onClick={() => imageInputRef.current?.click()}
          title={t("admin.news.upload")}
        >
          <ImageUp className="size-3.5" />
        </ToolButton>
        <ToolButton onClick={insertAudio} title={t("admin.news.addAudio")}>
          <Music className="size-3.5" />
        </ToolButton>
        <ToolButton onClick={insertVideo} title={t("admin.news.addVideo")}>
          <Video className="size-3.5" />
        </ToolButton>
        <input
          ref={imageInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => handleImageUpload(e.target.files?.[0])}
        />
      </div>
      <textarea
        ref={ref}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={7}
        className="flex w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
      />
    </div>
  );
}

export default function NewsAdminPage() {
  const { data: news, isLoading, createNews, updateNews, deleteNews } = useAdminNews();
  const { lang, t } = useLanguage();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<GoldNews | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState("");
  const [validationError, setValidationError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleImageFile = async (file: File | undefined) => {
    if (!file) return;
    setImageError("");
    if (file.size > 5 * 1024 * 1024) {
      setImageError(t("admin.news.imageTooLarge"));
      return;
    }
    setImageBusy(true);
    try {
      const url = await fileToDataUrl(file);
      setForm((f) => ({ ...f, image_url: url }));
    } catch {
      setImageError(t("admin.news.imageTooLarge"));
    } finally {
      setImageBusy(false);
    }
  };

  const openAdd = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setImageBusy(false);
    setImageError("");
    setValidationError("");
    setShowForm(true);
  };

  const openEdit = (a: GoldNews) => {
    setEditing(a);
    setForm({
      title_ar: a.title_ar,
      title_en: a.title_en,
      summary_ar: a.summary_ar,
      summary_en: a.summary_en,
      content_ar: a.content_ar,
      content_en: a.content_en,
      image_url: a.image_url ?? null,
      source_url: a.source_url ?? null,
      is_active: a.is_active,
      published_at: a.published_at ? String(a.published_at).slice(0, 10) : "",
    });
    setImageBusy(false);
    setImageError("");
    setValidationError("");
    setShowForm(true);
  };

  const handleSubmit = () => {
    const hasTitle = Boolean(form.title_ar.trim() || form.title_en.trim());
    if (!hasTitle) {
      setValidationError(t("admin.news.validation.titleRequired"));
      return;
    }
    if (form.title_ar.trim() && (!form.summary_ar.trim() || !form.content_ar.trim())) {
      setValidationError(t("admin.news.validation.arContent"));
      return;
    }
    if (form.title_en.trim() && (!form.summary_en.trim() || !form.content_en.trim())) {
      setValidationError(t("admin.news.validation.enContent"));
      return;
    }
    setValidationError("");
    if (editing) {
      updateNews.mutate({ id: editing.id, updates: form }, { onSuccess: () => setShowForm(false) });
    } else {
      createNews.mutate(form as Omit<GoldNews, "id" | "created_at" | "updated_at">, {
        onSuccess: () => setShowForm(false),
      });
    }
  };

  const handleDelete = () => {
    if (!deleteId) return;
    deleteNews.mutate(deleteId, { onSuccess: () => setDeleteId(null) });
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="size-6 animate-spin text-[var(--apple-blue)]" />
      </div>
    );
  }

  const titleOf = (a: GoldNews) => (lang === "ar" ? a.title_ar || a.title_en : a.title_en || a.title_ar);

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-[21px] leading-snug font-semibold tracking-[-0.02em] text-foreground">{t("admin.news.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("admin.news.subtitle")}</p>
        </div>
        <Button
          size="sm"
          onClick={openAdd}
          className="gap-1.5 bg-[var(--apple-pricing-blue)] text-white hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)] font-medium"
        >
          <Plus className="size-3.5" />
          {t("admin.news.add")}
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <AnimatePresence>
          {news?.map((a) => (
            <motion.div key={a.id} initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} layout>
              <Card className="border-border bg-card backdrop-blur-sm transition-colors hover:border-border">
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle className="text-sm line-clamp-2">{titleOf(a)}</CardTitle>
                    <Badge
                      variant={a.is_active ? "default" : "secondary"}
                      className={a.is_active ? "bg-emerald-500/15 text-emerald-400" : ""}
                    >
                      {a.is_active ? t("admin.common.active") : t("admin.common.inactive")}
                    </Badge>
                  </div>
                  <p className="flex items-center gap-1 text-[10px] text-muted-foreground">
                    <Calendar className="size-3" />
                    {a.published_at
                      ? new Date(a.published_at).toLocaleDateString(lang === "ar" ? "ar-EG" : "en-US")
                      : "—"}
                  </p>
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                  {a.image_url && (
                    <div className="relative overflow-hidden rounded-lg border border-border">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={a.image_url} alt={titleOf(a)} className="h-24 w-full object-cover" />
                    </div>
                  )}
                  <p className="text-xs text-muted-foreground line-clamp-2">
                    {lang === "ar" ? a.summary_ar || a.summary_en : a.summary_en || a.summary_ar}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => openEdit(a)}
                      className="gap-1 text-xs"
                    >
                      <Pencil className="size-3" />
                      {t("admin.news.manage")}
                    </Button>
                    <Link
                      href={`/news/${a.id}`}
                      target="_blank"
                      className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "gap-1 text-xs text-[var(--apple-blue)] hover:text-[var(--apple-blue)]")}
                    >
                      <ExternalLink className="size-3" />
                      {t("admin.news.viewOnSite")}
                    </Link>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setDeleteId(a.id)}
                      className="gap-1 text-xs text-destructive hover:text-destructive"
                    >
                      <Trash2 className="size-3" />
                      {t("admin.common.delete")}
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {(!news || news.length === 0) && (
        <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
          <Newspaper className="mb-2 size-8 opacity-50" />
          <p className="text-sm">{t("admin.news.empty")}</p>
        </div>
      )}

      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? t("admin.news.editTitle") : t("admin.news.newTitle")}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("admin.news.titleAr")}</label>
                <Input value={form.title_ar} onChange={(e) => setForm((f) => ({ ...f, title_ar: e.target.value }))} className="h-9" />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("admin.news.titleEn")}</label>
                <Input value={form.title_en} onChange={(e) => setForm((f) => ({ ...f, title_en: e.target.value }))} className="h-9" />
              </div>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("admin.news.summaryAr")}</label>
                <textarea
                  value={form.summary_ar}
                  onChange={(e) => setForm((f) => ({ ...f, summary_ar: e.target.value }))}
                  rows={2}
                  className="flex w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("admin.news.summaryEn")}</label>
                <textarea
                  value={form.summary_en}
                  onChange={(e) => setForm((f) => ({ ...f, summary_en: e.target.value }))}
                  rows={2}
                  className="flex w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                />
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground">{t("admin.news.editorHint")}</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <RichTextArea
                value={form.content_ar}
                onChange={(v) => setForm((f) => ({ ...f, content_ar: v }))}
                label={t("admin.news.contentAr")}
                t={t}
              />
              <RichTextArea
                value={form.content_en}
                onChange={(v) => setForm((f) => ({ ...f, content_en: v }))}
                label={t("admin.news.contentEn")}
                t={t}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-muted-foreground">{t("admin.news.image")}</label>
              <div className="flex gap-2">
                <Input
                  value={form.image_url ?? ""}
                  onChange={(e) => setForm((f) => ({ ...f, image_url: e.target.value || null }))}
                  placeholder={t("admin.news.imagePlaceholder")}
                  className="h-9 flex-1"
                />
                <Button type="button" variant="outline" size="sm" disabled={imageBusy} onClick={() => fileInputRef.current?.click()} className="gap-1 text-xs">
                  {imageBusy ? <Loader2 className="size-3.5 animate-spin" /> : <ImageUp className="size-3.5" />}
                  {imageBusy ? t("admin.news.uploading") : t("admin.news.upload")}
                </Button>
                <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={(e) => handleImageFile(e.target.files?.[0])} />
              </div>
              {form.image_url && (
                <div className="relative mt-1 inline-flex w-fit overflow-hidden rounded-lg border border-border">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={form.image_url} alt={t("admin.news.image")} className="h-20 w-32 object-cover" />
                  <button
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, image_url: null }))}
                    aria-label={t("admin.news.removeImage")}
                    className="absolute end-1 top-1 rounded bg-black/60 px-1.5 py-0.5 text-[10px] text-white hover:bg-black/80"
                  >
                    ✕
                  </button>
                </div>
              )}
              {imageError && <p className="text-xs text-destructive">{imageError}</p>}
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-muted-foreground">{t("admin.news.sourceUrl")}</label>
              <Input
                type="url"
                value={form.source_url ?? ""}
                onChange={(e) => setForm((f) => ({ ...f, source_url: e.target.value || null }))}
                placeholder="https://example.com/article"
                className="h-9"
              />
              <p className="text-[11px] text-muted-foreground">{t("admin.news.sourceHint")}</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("admin.news.publishedAt")}</label>
                <Input
                  type="date"
                  value={form.published_at}
                  onChange={(e) => setForm((f) => ({ ...f, published_at: e.target.value }))}
                  className="h-9"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("admin.common.status")}</label>
                <select
                  value={form.is_active}
                  onChange={(e) => setForm((f) => ({ ...f, is_active: Number(e.target.value) }))}
                  className="flex h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                >
                  <option value={1}>{t("admin.common.active")}</option>
                  <option value={0}>{t("admin.common.inactive")}</option>
                </select>
              </div>
            </div>
            {validationError && (
              <p className="flex items-center gap-1.5 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                <AlertCircle className="size-3.5 shrink-0" />
                {validationError}
              </p>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowForm(false)}>
              {t("admin.common.cancel")}
            </Button>
            <Button
              onClick={handleSubmit}
              disabled={createNews.isPending || updateNews.isPending}
              className="bg-[var(--apple-pricing-blue)] text-white hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)] font-medium"
            >
              {createNews.isPending || updateNews.isPending ? <Loader2 className="size-4 animate-spin" /> : editing ? t("admin.common.save") : t("admin.common.create")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteId} onOpenChange={() => setDeleteId(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("admin.news.deleteTitle")}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">{t("admin.news.deleteConfirm")}</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteId(null)}>
              {t("admin.common.cancel")}
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={deleteNews.isPending}>
              {deleteNews.isPending ? <Loader2 className="size-4 animate-spin" /> : t("admin.common.delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}