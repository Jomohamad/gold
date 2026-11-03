"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { motion, AnimatePresence } from "framer-motion";
import {
  Plus,
  Trash2,
  Pencil,
  Store,
  Package,
  Loader2,
  Coins,
  ArrowRight,
  ArrowLeft,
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
import {
  useAdminStoreProducts,
  useAdminStores,
  useAdminPrices,
} from "@/hooks/use-gold";
import { useLanguage } from "@/contexts/language-context";
import type { StoreProduct } from "@/types";

const EMPTY_FORM = {
  name_ar: "",
  name_en: "",
  description_ar: "",
  description_en: "",
  image_url: "",
  category_ar: "",
  category_en: "",
  price_type: "manual" as "manual" | "gold",
  price: 0,
  gold_karat: "21K",
  gold_amount: 0,
  gold_markup_percent: 0,
  is_active: 1,
  sort_order: 0,
};

export default function AdminStoreProductsPage({ params }: { params: Promise<{ id: string }> }) {
  const [id, setId] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    params.then(({ id: raw }) => {
      const n = Number(raw);
      if (active) setId(Number.isInteger(n) && n > 0 ? n : null);
    });
    return () => {
      active = false;
    };
  }, [params]);

  if (id === null) return null;

  return <StoreProducts id={id} />;
}

function StoreProducts({ id }: { id: number }) {
  const { t, lang } = useLanguage();
  const { data: stores } = useAdminStores();
  const store = stores?.find((s) => s.id === id);
  const { data: products, isLoading, createProduct, updateProduct, deleteProduct } =
    useAdminStoreProducts(id || null);

  const { data: goldPrices } = useAdminPrices();
  const goldById = useMemo(() => {
    const map = new Map<string, { label_ar: string; label_en: string; sell: number }>();
    for (const p of goldPrices ?? []) {
      map.set(p.karat, {
        label_ar: p.name_ar,
        label_en: p.name_en,
        sell: p.sell_price,
      });
    }
    return map;
  }, [goldPrices]);

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<StoreProduct | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [deleteId, setDeleteId] = useState<number | null>(null);

  const ArrowIcon = lang === "ar" ? ArrowRight : ArrowLeft;
  const locale = lang === "ar" ? "ar-EG" : "en-US";

  const formatPrice = (value: number) =>
    value.toLocaleString(locale, { maximumFractionDigits: 2 });

  const previewPrice = (f: typeof form) => {
    if (f.price_type === "manual") return f.price;
    const basis = goldById.get(f.gold_karat);
    if (!basis || !f.gold_amount || f.gold_amount <= 0) return null;
    return Math.round(basis.sell * f.gold_amount * (1 + f.gold_markup_percent / 100) * 100) / 100;
  };

  const productPrice = (p: StoreProduct) => {
    if (p.price_type === "manual") return p.price;
    const basis = goldById.get(p.gold_karat);
    if (!basis || !p.gold_amount) return null;
    return Math.round(basis.sell * p.gold_amount * (1 + p.gold_markup_percent / 100) * 100) / 100;
  };

  const openAdd = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setShowForm(true);
  };

  const openEdit = (p: StoreProduct) => {
    setEditing(p);
    setForm({
      name_ar: p.name_ar,
      name_en: p.name_en,
      description_ar: p.description_ar,
      description_en: p.description_en,
      image_url: p.image_url,
      category_ar: p.category_ar,
      category_en: p.category_en,
      price_type: p.price_type,
      price: p.price,
      gold_karat: p.gold_karat || "21K",
      gold_amount: p.gold_amount,
      gold_markup_percent: p.gold_markup_percent,
      is_active: p.is_active,
      sort_order: p.sort_order,
    });
    setShowForm(true);
  };

  const handleSubmit = () => {
    const payload = { ...form, store_id: id };
    if (editing) {
      updateProduct.mutate({ id: editing.id, updates: payload }, { onSuccess: () => setShowForm(false) });
    } else {
      createProduct.mutate(payload, { onSuccess: () => setShowForm(false) });
    }
  };

  const handleDelete = () => {
    if (!deleteId) return;
    deleteProduct.mutate(deleteId, { onSuccess: () => setDeleteId(null) });
  };

  const handleToggle = (p: StoreProduct) => {
    updateProduct.mutate({ id: p.id, updates: { is_active: p.is_active ? 0 : 1 } });
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="size-6 animate-spin text-[var(--apple-blue)]" />
      </div>
    );
  }

  const storeName = store?.name_en || store?.name_ar || t("admin.stores.unknownStore");

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-1">
          <Link
            href="/admin/stores"
            className="flex w-fit items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-[var(--apple-blue)]"
          >
            <ArrowIcon className="size-3.5" />
            {t("admin.stores.backToStores")}
          </Link>
          <div className="flex items-center gap-2">
            <Store className="size-5 text-[var(--apple-blue)]" />
            <h1 className="text-[21px] leading-snug font-semibold tracking-[-0.02em] text-foreground">{storeName}</h1>
            {store && (
              <Badge
                variant={store.is_active ? "default" : "secondary"}
                className={store.is_active ? "bg-emerald-500/15 text-emerald-400" : ""}
              >
                {store.is_active ? t("admin.common.active") : t("admin.common.inactive")}
              </Badge>
            )}
          </div>
          <p className="text-sm text-muted-foreground">{t("admin.stores.productsSubtitle")}</p>
        </div>
        <Button
          size="sm"
          onClick={openAdd}
          className="gap-1.5 bg-[var(--apple-pricing-blue)] text-white hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)] font-medium"
        >
          <Plus className="size-3.5" />
          {t("admin.stores.addProduct")}
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <AnimatePresence>
          {products?.map((p) => {
            const price = productPrice(p);
            const basis = p.price_type === "gold" ? goldById.get(p.gold_karat) : null;
            return (
              <motion.div
                key={p.id}
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                layout
              >
                <Card className="border-border bg-card backdrop-blur-sm transition-colors hover:border-border">
                  <CardHeader>
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-3">
                        <div className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg border border-border bg-muted">
                          {p.image_url ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img src={p.image_url} alt="" className="h-full w-full object-contain" />
                          ) : (
                            <Package className="size-5 text-[var(--apple-blue)]" />
                          )}
                        </div>
                        <CardTitle className="text-sm">{p.name_en || p.name_ar}</CardTitle>
                      </div>
                      <Badge
                        variant={p.is_active ? "default" : "secondary"}
                        className={p.is_active ? "bg-emerald-500/15 text-emerald-400" : ""}
                      >
                        {p.is_active ? t("admin.common.active") : t("admin.common.inactive")}
                      </Badge>
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="secondary" className="text-[10px]">
                        {p.price_type === "gold"
                          ? t("admin.stores.priceTypeGold")
                          : t("admin.stores.priceTypeManual")}
                      </Badge>
                      {p.category_en || p.category_ar ? (
                        <span className="text-[11px] text-muted-foreground">
                          {lang === "ar" ? p.category_ar || p.category_en : p.category_en || p.category_ar}
                        </span>
                      ) : null}
                    </div>
                    {p.price_type === "gold" && basis ? (
                      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <Coins className="size-3.5" />
                        {p.gold_amount} {lang === "ar" ? (basis.label_ar || p.gold_karat) : (basis.label_en || p.gold_karat)}
                        {p.gold_markup_percent > 0
                          ? ` • ${t("admin.stores.markup")} ${p.gold_markup_percent}%`
                          : ""}
                      </p>
                    ) : null}
                    <p className="font-mono text-[17px] leading-snug font-semibold tracking-[-0.02em] text-[var(--apple-blue)]">
                      {price !== null ? (
                        <>
                          {formatPrice(price)}
                          <span className="ms-1 text-xs font-normal text-muted-foreground">EGP</span>
                        </>
                      ) : (
                        t("admin.stores.priceUnavailable")
                      )}
                    </p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button variant="outline" size="sm" onClick={() => openEdit(p)} className="gap-1 text-xs">
                        <Pencil className="size-3" />
                        Edit
                      </Button>
                      <Button variant="outline" size="sm" onClick={() => handleToggle(p)} className="gap-1 text-xs">
                        {p.is_active ? t("admin.stores.disable") : t("admin.stores.enable")}
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setDeleteId(p.id)}
                        className="gap-1 text-xs text-destructive hover:text-destructive"
                      >
                        <Trash2 className="size-3" />
                        Delete
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {(!products || products.length === 0) && (
        <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
          <Package className="mb-2 size-8 opacity-50" />
          <p className="text-sm">{t("admin.stores.noProducts")}</p>
        </div>
      )}

      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editing ? t("admin.stores.editProductTitle") : t("admin.stores.newProductTitle")}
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
                <label className="text-xs font-medium text-muted-foreground">{t("admin.stores.categoryAr")}</label>
                <Input value={form.category_ar} onChange={(e) => setForm((f) => ({ ...f, category_ar: e.target.value }))} className="h-9" />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("admin.stores.categoryEn")}</label>
                <Input value={form.category_en} onChange={(e) => setForm((f) => ({ ...f, category_en: e.target.value }))} className="h-9" />
              </div>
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

            <div className="rounded-lg border border-border bg-muted/20 p-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-medium text-muted-foreground">{t("admin.stores.priceType")}</label>
                  <select
                    value={form.price_type}
                    onChange={(e) => setForm((f) => ({ ...f, price_type: e.target.value as "manual" | "gold" }))}
                    className="flex h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                  >
                    <option value="manual">{t("admin.stores.priceTypeManual")}</option>
                    <option value="gold">{t("admin.stores.priceTypeGold")}</option>
                  </select>
                </div>
                {form.price_type === "manual" ? (
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-muted-foreground">{t("admin.stores.price")}</label>
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      value={form.price}
                      onChange={(e) => setForm((f) => ({ ...f, price: Number(e.target.value) }))}
                      className="h-9"
                    />
                  </div>
                ) : (
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-muted-foreground">{t("admin.stores.goldKarat")}</label>
                    <select
                      value={form.gold_karat}
                      onChange={(e) => setForm((f) => ({ ...f, gold_karat: e.target.value }))}
                      className="flex h-9 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                    >
                      {(goldPrices ?? []).map((gp) => (
                        <option key={gp.karat} value={gp.karat}>
                          {lang === "ar" ? gp.name_ar : gp.name_en} ({gp.karat})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              {form.price_type === "gold" && (
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-muted-foreground">{t("admin.stores.goldAmount")}</label>
                    <Input
                      type="number"
                      min={0}
                      step="0.01"
                      value={form.gold_amount}
                      onChange={(e) => setForm((f) => ({ ...f, gold_amount: Number(e.target.value) }))}
                      className="h-9"
                    />
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="text-xs font-medium text-muted-foreground">{t("admin.stores.goldMarkup")}</label>
                    <Input
                      type="number"
                      min={0}
                      step="0.1"
                      value={form.gold_markup_percent}
                      onChange={(e) => setForm((f) => ({ ...f, gold_markup_percent: Number(e.target.value) }))}
                      className="h-9"
                    />
                  </div>
                  <p className="col-span-2 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    <Coins className="size-3 shrink-0" />
                    {t("admin.stores.goldPriceHint")}
                    {previewPrice(form) !== null && (
                      <span className="font-semibold text-[var(--apple-blue)]">
                        {formatPrice(previewPrice(form) as number)} EGP
                      </span>
                    )}
                  </p>
                </div>
              )}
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
              disabled={
                createProduct.isPending ||
                updateProduct.isPending ||
                (!form.name_ar.trim() && !form.name_en.trim()) ||
                (form.price_type === "gold" && !form.gold_amount)
              }
              className="bg-[var(--apple-pricing-blue)] text-white hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)] font-medium"
            >
              {createProduct.isPending || updateProduct.isPending ? (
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
            <DialogTitle>{t("admin.stores.deleteProductTitle")}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">{t("admin.stores.deleteProductConfirm")}</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteId(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={deleteProduct.isPending}>
              {deleteProduct.isPending ? <Loader2 className="size-4 animate-spin" /> : t("admin.common.delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}