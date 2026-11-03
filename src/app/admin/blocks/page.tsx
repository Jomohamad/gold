"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Plus,
  Trash2,
  Pencil,
  Puzzle,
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
import { useAdminBlocks } from "@/hooks/use-gold";
import { useLanguage } from "@/contexts/language-context";
import { BlockingFields, toLocalInput } from "@/components/admin/BlockingFields";
import type { BlockMode, HomepageBlock } from "@/types";

const EMPTY_FORM = {
  key: "",
  type: "text",
  title_ar: "",
  title_en: "",
  content_ar: "",
  content_en: "",
  sort_order: 0,
  is_active: 1,
  config_json: null as string | null,
  block_mode: "none" as BlockMode,
  block_start: null as string | null,
  block_end: null as string | null,
};

export default function BlocksPage() {
  const { data: blocks, isLoading, createBlock, updateBlock, deleteBlock } = useAdminBlocks();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<HomepageBlock | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const { t } = useLanguage();

  const openAdd = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
  };

  const openEdit = (b: HomepageBlock) => {
    setEditing(b);
    setForm({
      key: b.key,
      type: b.type,
      title_ar: b.title_ar,
      title_en: b.title_en,
      content_ar: b.content_ar,
      content_en: b.content_en,
      sort_order: b.sort_order,
      is_active: b.is_active,
      config_json: b.config_json,
      block_mode: b.block_mode ?? ("none" as BlockMode),
      block_start: b.block_start ?? null,
      block_end: b.block_end ?? null,
    });
    setShowForm(true);
  };

  const handleSubmit = () => {
    if (editing) {
      updateBlock.mutate(
        { id: editing.id, updates: form },
        { onSuccess: () => setShowForm(false) }
      );
    } else {
      createBlock.mutate(form as Omit<HomepageBlock, "id" | "created_at" | "updated_at">, {
        onSuccess: () => setShowForm(false),
      });
    }
  };

  const handleDelete = () => {
    if (!deleteId) return;
    deleteBlock.mutate(deleteId, { onSuccess: () => setDeleteId(null) });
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
          <h1 className="text-[21px] leading-snug font-semibold tracking-[-0.02em] text-foreground">{t("admin.blocks.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("admin.blocks.subtitle")}</p>
        </div>
        <Button
          size="sm"
          onClick={openAdd}
          className="gap-1.5 bg-[var(--apple-pricing-blue)] text-white hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)] font-medium"
        >
          <Plus className="size-3.5" />
          {t("admin.blocks.add")}
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <AnimatePresence>
          {blocks?.map((b) => (
            <motion.div
              key={b.id}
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
                      <CardTitle className="text-sm">{b.title_en}</CardTitle>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant="secondary" className="text-[10px]">
                        {b.type}
                      </Badge>
                      <Badge variant="secondary" className="text-[10px]">
                        #{b.sort_order}
                      </Badge>
                      <Badge
                        variant={b.is_active ? "default" : "secondary"}
                        className={b.is_active ? "bg-emerald-500/15 text-emerald-400" : ""}
                      >
                        {b.is_active ? t("admin.common.active") : t("admin.common.inactive")}
                      </Badge>
                    </div>
                  </div>
                  {(b.block_mode === "permanent" || (b.block_mode === "temporary" && b.block_end)) && (
                    <p className="text-[10px] font-medium text-red-400">
                      {b.block_mode === "permanent"
                        ? t("admin.common.blockedPermanent")
                        : `${t("admin.common.blockedUntil")} ${toLocalInput(b.block_end).replace("T", " ")}`}
                    </p>
                  )}
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <code className="rounded bg-muted px-1.5 py-0.5 font-mono">{b.key}</code>
                  </div>
                  <p className="text-xs text-muted-foreground line-clamp-2">
                    {b.content_en || t("admin.sections.noContent")}
                  </p>
                  <div className="flex gap-2 pt-1">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => openEdit(b)}
                      className="gap-1 text-xs"
                    >
                      <Pencil className="size-3" />
                      Edit
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setDeleteId(b.id)}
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

      {(!blocks || blocks.length === 0) && (
        <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
          <Puzzle className="mb-2 size-8 opacity-50" />
          <p className="text-sm">{t("admin.blocks.empty")}</p>
        </div>
      )}

      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="sm:max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editing ? t("admin.blocks.editTitle") : t("admin.blocks.newTitle")}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("admin.sections.key")}</label>
                <Input
                  placeholder={t("admin.blocks.keyPlaceholder")}
                  value={form.key}
                  onChange={(e) => setForm((f) => ({ ...f, key: e.target.value }))}
                  className="h-9 font-mono"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("admin.blocks.type")}</label>
                <Input
                  placeholder={t("admin.blocks.typePlaceholder")}
                  value={form.type}
                  onChange={(e) => setForm((f) => ({ ...f, type: e.target.value }))}
                  className="h-9"
                />
              </div>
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
            <div className="grid grid-cols-2 gap-3">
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
              {t("admin.common.cancel")}
            </Button>
            <Button
              onClick={handleSubmit}
              disabled={createBlock.isPending || updateBlock.isPending || !form.key || !form.title_en}
              className="bg-[var(--apple-pricing-blue)] text-white hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)] font-medium"
            >
              {createBlock.isPending || updateBlock.isPending ? (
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
            <DialogTitle>{t("admin.blocks.deleteTitle")}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {t("admin.blocks.deleteConfirm")}
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteId(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={deleteBlock.isPending}>
              {deleteBlock.isPending ? <Loader2 className="size-4 animate-spin" /> : t("admin.common.delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}
