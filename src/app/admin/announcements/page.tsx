"use client";

import { useState, useEffect, useRef } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Plus,
  Trash2,
  Pencil,
  Megaphone,
  Loader2,
  Calendar,
  AlertCircle,
  Settings2,
  ImageUp,
  Check,
} from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { useAdminAnnouncements, useAdminSettings } from "@/hooks/use-gold";
import { useLanguage } from "@/contexts/language-context";
import { BlockingFields, toLocalInput } from "@/components/admin/BlockingFields";
import type { Announcement, BlockMode } from "@/types";

const EMPTY_FORM = {
  title_ar: "",
  title_en: "",
  content_ar: "",
  content_en: "",
  image_url: "",
  is_active: 1,
  priority: 0,
  start_date: null as string | null,
  end_date: null as string | null,
  block_mode: "none" as BlockMode,
  block_start: null as string | null,
  block_end: null as string | null,
};

function fileToDataUrl(file: File, maxWidth = 800): Promise<string> {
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

function ScrollSettings() {
  const { data: settings, updateSettings } = useAdminSettings();
  const { t } = useLanguage();
  const [enabled, setEnabled] = useState(true);
  const [value, setValue] = useState("5");
  const [unit, setUnit] = useState("seconds");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!settings) return;
    const id = setTimeout(() => {
      setEnabled(settings.announcements_scroll_enabled !== "0");
      setValue(settings.announcements_scroll_interval_value || "5");
      setUnit(settings.announcements_scroll_interval_unit || "seconds");
    }, 0);
    return () => clearTimeout(id);
  }, [settings]);

  const save = () => {
    updateSettings.mutate(
      {
        announcements_scroll_enabled: enabled ? "1" : "0",
        announcements_scroll_interval_value: value || "5",
        announcements_scroll_interval_unit: unit,
      },
      {
        onSuccess: () => {
          setSaved(true);
          setTimeout(() => setSaved(false), 2000);
        },
      }
    );
  };

  return (
    <Card className="border-border bg-card backdrop-blur-sm">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-sm">
          <Settings2 className="size-4 text-[var(--apple-blue)]" />
          {t("admin.announcements.scrollSettings")}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-xs text-muted-foreground">{t("admin.announcements.scrollSubtitle")}</p>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-muted-foreground">{t("admin.announcements.scrollEnabled")}</label>
            <div className="flex gap-2">
              {(
                [
                  ["1", t("admin.common.enabled")],
                  ["0", t("admin.common.disabled")],
                ] as [string, string][]
              ).map(([val, label]) => (
                <Button
                  key={val}
                  variant={enabled === (val === "1") ? "default" : "outline"}
                  size="sm"
                  onClick={() => setEnabled(val === "1")}
                  className={enabled === (val === "1") ? "bg-[var(--apple-pricing-blue)] text-white hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)] font-medium" : ""}
                >
                  {label}
                </Button>
              ))}
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-muted-foreground">{t("admin.announcements.scrollInterval")}</label>
            <Input
              type="number"
              min={1}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className="h-9"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-muted-foreground">{t("admin.announcements.scrollUnit")}</label>
            <select
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              className="flex h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
            >
              <option value="seconds">{t("admin.announcements.scrollUnitSeconds")}</option>
              <option value="minutes">{t("admin.announcements.scrollUnitMinutes")}</option>
            </select>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Button
            size="sm"
            onClick={save}
            disabled={updateSettings.isPending}
            className="bg-[var(--apple-pricing-blue)] text-white hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)] font-medium"
          >
            {updateSettings.isPending ? <Loader2 className="size-4 animate-spin" /> : t("admin.common.save")}
          </Button>
          {saved && (
            <span className="flex items-center gap-1 text-xs text-emerald-400">
              <Check className="size-3" />
              {t("admin.settings.saved")}
            </span>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export default function AnnouncementsPage() {
  const { data: announcements, isLoading, createAnnouncement, updateAnnouncement, deleteAnnouncement } =
    useAdminAnnouncements();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Announcement | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [imageBusy, setImageBusy] = useState(false);
  const [imageError, setImageError] = useState("");
  const [validationError, setValidationError] = useState("");
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { t } = useLanguage();

  const handleImageFile = async (file: File | undefined) => {
    if (!file) return;
    setImageError("");
    if (file.size > 5 * 1024 * 1024) {
      setImageError(t("admin.announcements.imageTooLarge"));
      return;
    }
    setImageBusy(true);
    try {
      const url = await fileToDataUrl(file);
      setForm((f) => ({ ...f, image_url: url }));
    } catch {
      setImageError("invalid image");
    } finally {
      setImageBusy(false);
    }
  };

  const openAdd = () => {
    setEditing(null);
    setValidationError("");
    setImageBusy(false);
    setImageError("");
    const nextPriority =
      (announcements?.reduce((max, a) => Math.max(max, Number(a.priority) || 0), 0) ?? 0) + 1;
    setForm({ ...EMPTY_FORM, priority: nextPriority });
    setShowForm(true);
  };

  const openEdit = (a: Announcement) => {
    setEditing(a);
    setValidationError("");
    setImageBusy(false);
    setImageError("");
    setForm({
      title_ar: a.title_ar,
      title_en: a.title_en,
      content_ar: a.content_ar,
      content_en: a.content_en,
      image_url: a.image_url ?? "",
      is_active: a.is_active,
      priority: a.priority,
      start_date: a.start_date,
      end_date: a.end_date,
      block_mode: a.block_mode ?? ("none" as BlockMode),
      block_start: a.block_start ?? null,
      block_end: a.block_end ?? null,
    });
    setShowForm(true);
  };

  const handleSubmit = () => {
    const hasAny = Boolean(
      (form.title_ar && form.title_ar.trim()) ||
        (form.title_en && form.title_en.trim()) ||
        (form.image_url && form.image_url.trim())
    );
    if (!hasAny) {
      setValidationError(t("admin.announcements.validation.empty"));
      return;
    }
    if (form.title_ar.trim() && !form.content_ar.trim()) {
      setValidationError(t("admin.announcements.validation.arContent"));
      return;
    }
    if (form.title_en.trim() && !form.content_en.trim()) {
      setValidationError(t("admin.announcements.validation.enContent"));
      return;
    }
    setValidationError("");
    if (editing) {
      updateAnnouncement.mutate(
        { id: editing.id, updates: form },
        { onSuccess: () => setShowForm(false) }
      );
    } else {
      createAnnouncement.mutate(form as Omit<Announcement, "id" | "created_at" | "updated_at">, {
        onSuccess: () => setShowForm(false),
      });
    }
  };

  const handleDelete = () => {
    if (!deleteId) return;
    deleteAnnouncement.mutate(deleteId, { onSuccess: () => setDeleteId(null) });
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="size-6 animate-spin text-[var(--apple-blue)]" />
      </div>
    );
  }

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-[21px] leading-snug font-semibold tracking-[-0.02em] text-foreground">{t("admin.announcements.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("admin.announcements.subtitle")}</p>
        </div>
        <Button
          size="sm"
          onClick={openAdd}
          className="gap-1.5 bg-[var(--apple-pricing-blue)] text-white hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)] font-medium"
        >
          <Plus className="size-3.5" />
          {t("admin.announcements.add")}
        </Button>
      </div>

      <ScrollSettings />

      <div className="grid gap-4 sm:grid-cols-2">
        <AnimatePresence>
          {announcements?.map((a) => (
            <motion.div
              key={a.id}
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              layout
            >
              <Card className="border-border bg-card backdrop-blur-sm transition-colors hover:border-border">
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle className="text-sm">{a.title_en}</CardTitle>
                    <Badge
                      variant={a.is_active ? "default" : "secondary"}
                      className={a.is_active ? "bg-emerald-500/15 text-emerald-400" : ""}
                    >
                      {a.is_active ? t("admin.common.active") : t("admin.common.inactive")}
                    </Badge>
                  </div>
                  {a.block_mode === "permanent" && (
                    <p className="text-[10px] font-medium text-red-400">{t("admin.common.blockedPermanent")}</p>
                  )}
                  {a.block_mode === "temporary" && a.block_end && (
                    <p className="text-[10px] font-medium text-red-400">
                      {t("admin.common.blockedUntil")} {toLocalInput(a.block_end).replace("T", " ")}
                    </p>
                  )}
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                  {a.image_url && (
                    <div className="relative overflow-hidden rounded-lg border border-border">
                      {/* Announcement images come from an admin-supplied URL, so
                          the host is not known ahead of time and cannot be
                          listed in `images.remotePatterns`. */}
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={a.image_url} alt={a.title_en} className="h-20 w-full object-cover" />
                    </div>
                  )}
                  <p className="text-xs text-muted-foreground line-clamp-2">{a.content_en}</p>
                  <div className="flex items-center gap-3 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <AlertCircle className="size-3" />
                      {t("admin.announcements.priority")}: {a.priority}
                    </span>
                    {a.start_date && (
                      <span className="flex items-center gap-1">
                        <Calendar className="size-3" />
                        {new Date(a.start_date).toLocaleDateString()}
                      </span>
                    )}
                  </div>
                  <div className="flex gap-2 pt-1">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => openEdit(a)}
                      className="gap-1 text-xs"
                    >
                      <Pencil className="size-3" />
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setDeleteId(a.id)}
                      className="gap-1 text-xs text-destructive hover:text-destructive"
                    >
                      <Trash2 className="size-3" />
                      Delete
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>

      {(!announcements || announcements.length === 0) && (
        <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
          <Megaphone className="mb-2 size-8 opacity-50" />
          <p className="text-sm">{t("admin.announcements.empty")}</p>
        </div>
      )}

      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? t("admin.announcements.editTitle") : t("admin.announcements.newTitle")}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("admin.announcements.titleAr")}</label>
                <Input
                  value={form.title_ar}
                  onChange={(e) => setForm((f) => ({ ...f, title_ar: e.target.value }))}
                  className="h-9"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("admin.announcements.titleEn")}</label>
                <Input
                  value={form.title_en}
                  onChange={(e) => setForm((f) => ({ ...f, title_en: e.target.value }))}
                  className="h-9"
                />
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-muted-foreground">{t("admin.announcements.image")}</label>
              <p className="text-[11px] text-muted-foreground">{t("admin.announcements.imageRecommended")}</p>
              <div className="flex gap-2">
                <Input
                  value={form.image_url}
                  onChange={(e) => setForm((f) => ({ ...f, image_url: e.target.value }))}
                  placeholder={t("admin.announcements.imagePlaceholder")}
                  className="h-9 flex-1"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={imageBusy}
                  onClick={() => fileInputRef.current?.click()}
                  className="gap-1 text-xs"
                >
                  {imageBusy ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <ImageUp className="size-3.5" />
                  )}
                  {imageBusy ? t("admin.announcements.uploading") : t("admin.announcements.upload")}
                </Button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleImageFile(e.target.files?.[0])}
                />
              </div>
              {form.image_url && (
                <div className="relative mt-1 inline-flex w-fit overflow-hidden rounded-lg border border-border">
                  {/* Admin preview of an arbitrary uploaded URL: see above. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={form.image_url}
                    alt={t("admin.announcements.image")}
                    className="h-16 w-24 object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, image_url: "" }))}
                    aria-label={t("admin.announcements.removeImage")}
                    className="absolute end-1 top-1 rounded bg-black/60 px-1.5 py-0.5 text-[10px] text-white hover:bg-black/80"
                  >
                    ✕
                  </button>
                </div>
              )}
              {imageError && <p className="text-xs text-destructive">{imageError}</p>}
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("admin.announcements.contentAr")}</label>
                <textarea
                  value={form.content_ar}
                  onChange={(e) => setForm((f) => ({ ...f, content_ar: e.target.value }))}
                  rows={4}
                  className="flex w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("admin.announcements.contentEn")}</label>
                <textarea
                  value={form.content_en}
                  onChange={(e) => setForm((f) => ({ ...f, content_en: e.target.value }))}
                  rows={4}
                  className="flex w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("admin.announcements.priority")}</label>
                <Input
                  type="number"
                  value={form.priority}
                  onChange={(e) => setForm((f) => ({ ...f, priority: Number(e.target.value) }))}
                  className="h-9"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("admin.announcements.startDate")}</label>
                <Input
                  type="date"
                  value={form.start_date ?? ""}
                  onChange={(e) => setForm((f) => ({ ...f, start_date: e.target.value || null }))}
                  className="h-9"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("admin.announcements.endDate")}</label>
                <Input
                  type="date"
                  value={form.end_date ?? ""}
                  onChange={(e) => setForm((f) => ({ ...f, end_date: e.target.value || null }))}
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
            <BlockingFields
              mode={form.block_mode}
              start={toLocalInput(form.block_start)}
              end={toLocalInput(form.block_end)}
              onChange={(v) =>
                setForm((f) => ({
                  ...f,
                  block_mode: (v.mode ?? f.block_mode) as BlockMode,
                  block_start:
                    v.start !== undefined
                      ? v.start
                        ? new Date(v.start).toISOString()
                        : null
                      : f.block_start,
                  block_end:
                    v.end !== undefined
                      ? v.end
                        ? new Date(v.end).toISOString()
                        : null
                      : f.block_end,
                }))
              }
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowForm(false)}>
              {t("admin.common.cancel")}
            </Button>
            <Button
              onClick={handleSubmit}
              disabled={createAnnouncement.isPending || updateAnnouncement.isPending}
              className="bg-[var(--apple-pricing-blue)] text-white hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)] font-medium"
            >
              {createAnnouncement.isPending || updateAnnouncement.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : editing ? (
                t("admin.common.save")
              ) : (
                t("admin.common.create")
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteId} onOpenChange={() => setDeleteId(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("admin.announcements.deleteTitle")}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {t("admin.announcements.deleteConfirm")}
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteId(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={deleteAnnouncement.isPending}>
              {deleteAnnouncement.isPending ? <Loader2 className="size-4 animate-spin" /> : t("admin.common.delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}
