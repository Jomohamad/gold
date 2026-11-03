"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Plus, Trash2, Pencil, Languages, Loader2, Save, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { useAdminTranslations } from "@/hooks/use-gold";
import { useLanguage } from "@/contexts/language-context";

interface TranslationRow {
  key: string;
  value_ar: string;
  value_en: string;
}

export default function TranslationsPage() {
  const { data: rawTranslations, isLoading, upsertTranslation, deleteTranslation } =
    useAdminTranslations();
  const [showAdd, setShowAdd] = useState(false);
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [editValues, setEditValues] = useState<{ value_ar: string; value_en: string }>({
    value_ar: "",
    value_en: "",
  });
  const [deleteKey, setDeleteKey] = useState<string | null>(null);
  const [newTranslation, setNewTranslation] = useState({ key: "", value_ar: "", value_en: "" });
  const { t } = useLanguage();

  const translations: TranslationRow[] = Array.isArray(rawTranslations)
    ? (rawTranslations as unknown as TranslationRow[])
    : [];

  const startEdit = (row: TranslationRow) => {
    setEditingKey(row.key);
    setEditValues({ value_ar: row.value_ar, value_en: row.value_en });
  };

  const saveEdit = (key: string) => {
    upsertTranslation.mutate(
      { key, ...editValues },
      { onSuccess: () => setEditingKey(null) }
    );
  };

  const handleAdd = () => {
    upsertTranslation.mutate(newTranslation, {
      onSuccess: () => {
        setShowAdd(false);
        setNewTranslation({ key: "", value_ar: "", value_en: "" });
      },
    });
  };

  const handleDelete = () => {
    if (!deleteKey) return;
    deleteTranslation.mutate(deleteKey, { onSuccess: () => setDeleteKey(null) });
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
          <h1 className="text-[21px] leading-snug font-semibold tracking-[-0.02em] text-foreground">{t("admin.translations.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("admin.translations.subtitle")}</p>
        </div>
        <Button
          size="sm"
          onClick={() => setShowAdd(true)}
          className="gap-1.5 bg-[var(--apple-pricing-blue)] text-white hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)] font-medium"
        >
          <Plus className="size-3.5" />
          {t("admin.translations.add")}
        </Button>
      </div>

      <Card className="border-border bg-card backdrop-blur-sm">
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border">
                <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">{t("admin.translations.colKey")}</th>
                <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">{t("admin.translations.colArabic")}</th>
                <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">{t("admin.translations.colEnglish")}</th>
                <th className="px-4 py-3 text-end text-xs font-medium text-muted-foreground">{t("admin.common.actions")}</th>
              </tr>
            </thead>
            <tbody>
              <AnimatePresence>
                {translations.map((row) => (
                  <motion.tr
                    key={row.key}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="border-b border-border transition-colors hover:bg-muted/30"
                  >
                    <td className="px-4 py-3">
                      <code className="rounded bg-muted px-1.5 py-0.5 text-xs font-mono text-[var(--apple-blue)]">
                        {row.key}
                      </code>
                    </td>
                    <td className="px-4 py-3">
                      {editingKey === row.key ? (
                        <Input
                          value={editValues.value_ar}
                          onChange={(e) =>
                            setEditValues((v) => ({ ...v, value_ar: e.target.value }))
                          }
                          className="h-8 w-full text-xs"
                          dir="rtl"
                        />
                      ) : (
                        <span className="text-xs text-foreground">{row.value_ar}</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {editingKey === row.key ? (
                        <Input
                          value={editValues.value_en}
                          onChange={(e) =>
                            setEditValues((v) => ({ ...v, value_en: e.target.value }))
                          }
                          className="h-8 w-full text-xs"
                        />
                      ) : (
                        <span className="text-xs text-foreground">{row.value_en}</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-end">
                      <div className="flex items-center justify-end gap-1">
                        {editingKey === row.key ? (
                          <>
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              onClick={() => saveEdit(row.key)}
                              disabled={upsertTranslation.isPending}
                              className="text-emerald-400 hover:text-emerald-300"
                            >
                              <Save className="size-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              onClick={() => setEditingKey(null)}
                              className="text-muted-foreground"
                            >
                              <X className="size-3.5" />
                            </Button>
                          </>
                        ) : (
                          <>
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              onClick={() => startEdit(row)}
                              className="text-muted-foreground hover:text-foreground"
                            >
                              <Pencil className="size-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              onClick={() => setDeleteKey(row.key)}
                              className="text-muted-foreground hover:text-destructive"
                            >
                              <Trash2 className="size-3.5" />
                            </Button>
                          </>
                        )}
                      </div>
                    </td>
                  </motion.tr>
                ))}
              </AnimatePresence>
            </tbody>
          </table>
          {translations.length === 0 && (
            <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
              <Languages className="mb-2 size-8 opacity-50" />
              <p className="text-sm">{t("admin.translations.empty")}</p>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={showAdd} onOpenChange={setShowAdd}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("admin.translations.add")}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-muted-foreground">{t("admin.sections.key")}</label>
              <Input
                placeholder={t("admin.translations.keyPlaceholder")}
                value={newTranslation.key}
                onChange={(e) => setNewTranslation((t) => ({ ...t, key: e.target.value }))}
                className="h-9 font-mono"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-muted-foreground">{t("admin.translations.arabicValue")}</label>
              <Input
                value={newTranslation.value_ar}
                onChange={(e) => setNewTranslation((t) => ({ ...t, value_ar: e.target.value }))}
                className="h-9"
                dir="rtl"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-muted-foreground">{t("admin.translations.englishValue")}</label>
              <Input
                value={newTranslation.value_en}
                onChange={(e) => setNewTranslation((t) => ({ ...t, value_en: e.target.value }))}
                className="h-9"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAdd(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleAdd}
              disabled={
                upsertTranslation.isPending || !newTranslation.key || !newTranslation.value_en
              }
              className="bg-[var(--apple-pricing-blue)] text-white hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)] font-medium"
            >
              {upsertTranslation.isPending ? <Loader2 className="size-4 animate-spin" /> : t("admin.common.add")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteKey} onOpenChange={() => setDeleteKey(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("admin.translations.deleteTitle")}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Are you sure you want to delete translation key{" "}
            <code className="rounded bg-muted px-1 text-xs">{deleteKey}</code>?
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteKey(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={deleteTranslation.isPending}>
              {deleteTranslation.isPending ? <Loader2 className="size-4 animate-spin" /> : t("admin.common.delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}
