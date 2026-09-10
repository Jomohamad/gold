"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Plus,
  Trash2,
  Pencil,
  Store,
  Loader2,
  Package,
} from "lucide-react";
import { useRouter } from "next/navigation";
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
import { useAdminStores } from "@/hooks/use-gold";
import { useLanguage } from "@/contexts/language-context";

const EMPTY_FORM = {
  name_ar: "",
  name_en: "",
  image_url: "",
  description_ar: "",
  description_en: "",
  is_active: 1,
  sort_order: 0,
};

interface StoreRow {
  id: number;
  name_ar: string;
  name_en: string;
  image_url: string;
  description_ar: string;
  description_en: string;
  is_active: number;
  sort_order: number;
  product_count: number;
}

export default function AdminStoresPage() {
  const { data: stores, isLoading, createStore, updateStore, deleteStore } = useAdminStores();
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<StoreRow | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const router = useRouter();
  const { t } = useLanguage();

  const openAdd = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
  };

  const openEdit = (s: StoreRow) => {
    setEditing(s);
    setForm({
      name_ar: s.name_ar,
      name_en: s.name_en,
      image_url: s.image_url,
      description_ar: s.description_ar,
      description_en: s.description_en,
      is_active: s.is_active,
      sort_order: s.sort_order,
    });
    setShowForm(true);
  };

  const handleSubmit = () => {
    if (editing) {
      updateStore.mutate({ id: editing.id, updates: form }, { onSuccess: () => setShowForm(false) });
    } else {
      createStore.mutate(form, { onSuccess: () => setShowForm(false) });
    }
  };

  const handleDelete = () => {
    if (!deleteId) return;
    deleteStore.mutate(deleteId, { onSuccess: () => setDeleteId(null) });
  };

  const handleToggle = (s: StoreRow) => {
    updateStore.mutate({ id: s.id, updates: { is_active: s.is_active ? 0 : 1 } });
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="size-6 animate-spin text-[#FBBF24]" />
      </div>
    );
  }

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-foreground">{t("admin.stores.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("admin.stores.subtitle")}</p>
        </div>
        <Button
          size="sm"
          onClick={openAdd}
          className="gap-1.5 bg-[#FBBF24] text-black hover:bg-[#F59E0B] font-semibold"
        >
          <Plus className="size-3.5" />
          {t("admin.stores.add")}
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <AnimatePresence>
          {stores?.map((s) => (
            <motion.div
              key={s.id}
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              layout
            >
              <Card className="border-border/50 bg-card/50 backdrop-blur-sm transition-colors hover:border-border">
                <CardHeader>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border/40 bg-muted">
                        {s.image_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={s.image_url} alt="" className="h-full w-full object-contain" />
                        ) : (
                          <Store className="size-5 text-gold" />
                        )}
                      </div>
                      <CardTitle className="text-sm">{s.name_en || s.name_ar}</CardTitle>
                    </div>
                    <Badge
                      variant={s.is_active ? "default" : "secondary"}
                      className={s.is_active ? "bg-emerald-500/15 text-emerald-400" : ""}
                    >
                      {s.is_active ? t("admin.common.active") : t("admin.common.inactive")}
                    </Badge>
                  </div>
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <Package className="size-3.5" />
                    {t("admin.stores.productCount").replace("{count}", String(s.product_count))}
                  </div>
                  <p className="line-clamp-2 text-xs text-muted-foreground">
                    {s.description_en || s.description_ar || t("admin.stores.noDescription")}
                  </p>
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => router.push(`/admin/stores/${s.id}`)}
                      className="gap-1 text-xs"
                    >
                      <Package className="size-3" />
                      {t("admin.stores.manageProducts")}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleToggle(s)}
                      className="gap-1 text-xs"
                    >
                      {s.is_active ? t("admin.stores.disable") : t("admin.stores.enable")}
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => openEdit(s)} className="gap-1 text-xs">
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

      {(!stores || stores.length === 0) && (
        <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
          <Store className="mb-2 size-8 opacity-50" />
          <p className="text-sm">{t("admin.stores.empty")}</p>
        </div>
      )}

      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editing ? t("admin.stores.editTitle") : t("admin.stores.newTitle")}
            </DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("admin.stores.nameAr")}</label>
                <Input value={form.name_ar} onChange={(e) => setForm((f) => ({ ...f, name_ar: e.target.value }))} className="h-9" />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("admin.stores.nameEn")}</label>
                <Input value={form.name_en} onChange={(e) => setForm((f) => ({ ...f, name_en: e.target.value }))} className="h-9" />
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-muted-foreground">{t("admin.stores.imageUrl")}</label>
              <Input
                value={form.image_url}
                onChange={(e) => setForm((f) => ({ ...f, image_url: e.target.value }))}
                placeholder="https://..."
                className="h-9"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("admin.stores.descAr")}</label>
                <textarea
                  value={form.description_ar}
                  onChange={(e) => setForm((f) => ({ ...f, description_ar: e.target.value }))}
                  rows={3}
                  className="flex w-full rounded-lg border border-input bg-transparent px-2.5 py-2 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("admin.stores.descEn")}</label>
                <textarea
                  value={form.description_en}
                  onChange={(e) => setForm((f) => ({ ...f, description_en: e.target.value }))}
                  rows={3}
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
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowForm(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleSubmit}
              disabled={createStore.isPending || updateStore.isPending || (!form.name_ar.trim() && !form.name_en.trim())}
              className="bg-[#FBBF24] text-black hover:bg-[#F59E0B] font-semibold"
            >
              {createStore.isPending || updateStore.isPending ? (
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
            <DialogTitle>{t("admin.stores.deleteTitle")}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">{t("admin.stores.deleteConfirm")}</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteId(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={deleteStore.isPending}>
              {deleteStore.isPending ? <Loader2 className="size-4 animate-spin" /> : t("admin.common.delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}