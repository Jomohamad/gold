"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Plus,
  Trash2,
  Pencil,
  LayoutGrid,
  Loader2,
  GripVertical,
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
import { useAdminSections } from "@/hooks/use-gold";
import { isPageContentKey } from "@/lib/page-content";
import { useLanguage } from "@/contexts/language-context";
import { BlockingFields, toLocalInput } from "@/components/admin/BlockingFields";
import type { BlockMode, Section } from "@/types";

const EMPTY_FORM = {
  key: "",
  title_ar: "",
  title_en: "",
  content_ar: "",
  content_en: "",
  sort_order: 0,
  is_active: 1,
  block_mode: "none" as BlockMode,
  block_start: null as string | null,
  block_end: null as string | null,
};

export default function SectionsPage() {
  const { data: sections, isLoading, createSection, updateSection, deleteSection } =
    useAdminSections();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Section | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const { t } = useLanguage();

  const openAdd = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
  };

  const openEdit = (s: Section) => {
    setEditing(s);
    setForm({
      key: s.key,
      title_ar: s.title_ar,
      title_en: s.title_en,
      content_ar: s.content_ar,
      content_en: s.content_en,
      sort_order: s.sort_order,
      is_active: s.is_active,
      block_mode: s.block_mode ?? ("none" as BlockMode),
      block_start: s.block_start ?? null,
      block_end: s.block_end ?? null,
    });
    setShowForm(true);
  };

  const handleSubmit = () => {
    if (editing) {
      updateSection.mutate(
        { id: editing.id, updates: form },
        { onSuccess: () => setShowForm(false) }
      );
    } else {
      createSection.mutate(form, { onSuccess: () => setShowForm(false) });
    }
  };

  const handleDelete = () => {
    if (!deleteId) return;
    deleteSection.mutate(deleteId, { onSuccess: () => setDeleteId(null) });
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
          <h1 className="text-[21px] leading-snug font-semibold tracking-[-0.02em] text-foreground">{t("admin.sections.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("admin.sections.subtitle")}</p>
        </div>
        <Button
          size="sm"
          onClick={openAdd}
          className="gap-1.5 bg-[var(--apple-pricing-blue)] text-white hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)] font-medium"
        >
          <Plus className="size-3.5" />
          {t("admin.sections.add")}
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <AnimatePresence>
          {/* `page-*` rows belong to the website page editor, so they are not
              listed here to keep a single place to edit each thing. */}
          {sections?.filter((s) => !isPageContentKey(s.key)).map((s) => (
            <motion.div
              key={s.id}
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              layout
            >
              <Card className="border-border bg-card backdrop-blur-sm transition-colors hover:border-border">
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <GripVertical className="size-4 text-muted-foreground" />
                      <CardTitle className="text-sm">{s.title_en}</CardTitle>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="secondary" className="text-[10px]">
                        #{s.sort_order}
                      </Badge>
                      <Badge
                        variant={s.is_active ? "default" : "secondary"}
                        className={s.is_active ? "bg-emerald-500/15 text-emerald-400" : ""}
                      >
                        {s.is_active ? t("admin.common.active") : t("admin.common.inactive")}
                      </Badge>
                    </div>
                  </div>
                  {(s.block_mode === "permanent" || (s.block_mode === "temporary" && s.block_end)) && (
                    <p className="text-[10px] font-medium text-red-400">
                      {s.block_mode === "permanent"
                        ? t("admin.common.blockedPermanent")
                        : `${t("admin.common.blockedUntil")} ${toLocalInput(s.block_end).replace("T", " ")}`}
                    </p>
                  )}
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span className="rounded bg-muted px-1.5 py-0.5 font-mono">{s.key}</span>
                  </div>
                  <p className="text-xs text-muted-foreground line-clamp-2">
                    {s.content_en || t("admin.sections.noContent")}
                  </p>
                  <div className="flex gap-2 pt-1">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => openEdit(s)}
                      className="gap-1 text-xs"
                    >
                      <Pencil className="size-3" />
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setDeleteId(s.id)}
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

      {(!sections || sections.length === 0) && (
        <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
          <LayoutGrid className="mb-2 size-8 opacity-50" />
          <p className="text-sm">{t("admin.sections.empty")}</p>
        </div>
      )}

      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? t("admin.sections.editTitle") : t("admin.sections.newTitle")}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-muted-foreground">{t("admin.sections.key")}</label>
              <Input
                placeholder={t("admin.sections.keyPlaceholder")}
                value={form.key}
                onChange={(e) => setForm((f) => ({ ...f, key: e.target.value }))}
                className="h-9"
              />
            </div>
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
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("admin.announcements.contentAr")}</label>
                <textarea
                  value={form.content_ar}
                  onChange={(e) => setForm((f) => ({ ...f, content_ar: e.target.value }))}
                  rows={5}
                  className="flex w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("admin.announcements.contentEn")}</label>
                <textarea
                  value={form.content_en}
                  onChange={(e) => setForm((f) => ({ ...f, content_en: e.target.value }))}
                  rows={5}
                  className="flex w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("admin.sections.sortOrder")}</label>
                <Input
                  type="number"
                  value={form.sort_order}
                  onChange={(e) => setForm((f) => ({ ...f, sort_order: Number(e.target.value) }))}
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
              Cancel
            </Button>
            <Button
              onClick={handleSubmit}
              disabled={createSection.isPending || updateSection.isPending || !form.key || !form.title_en}
              className="bg-[var(--apple-pricing-blue)] text-white hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)] font-medium"
            >
              {createSection.isPending || updateSection.isPending ? (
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
            <DialogTitle>{t("admin.sections.deleteTitle")}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {t("admin.sections.deleteConfirm")}
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteId(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={deleteSection.isPending}>
              {deleteSection.isPending ? <Loader2 className="size-4 animate-spin" /> : t("admin.common.delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}
