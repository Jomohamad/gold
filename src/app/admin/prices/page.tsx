"use client";

import { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Plus, Trash2, Save, X, Pencil, DollarSign, Loader2, Ban } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { useAdminPrices } from "@/hooks/use-gold";
import { useLanguage } from "@/contexts/language-context";
import { BlockingFields } from "@/components/admin/BlockingFields";
import { cn } from "@/lib/utils";
import type { BlockMode, GoldPrice } from "@/types";

function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export default function PricesPage() {
  const { data: prices, isLoading, createPrice, updatePrice, deletePrice } = useAdminPrices();
  const { t } = useLanguage();
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editValues, setEditValues] = useState<{ buy_price: number; sell_price: number }>({
    buy_price: 0,
    sell_price: 0,
  });
  const [showAdd, setShowAdd] = useState(false);
  const [deleteId, setDeleteId] = useState<number | null>(null);
  const [newPrice, setNewPrice] = useState({
    karat: "",
    name_ar: "",
    name_en: "",
    buy_price: 0,
    sell_price: 0,
    unit: "gram",
    block_mode: "none" as BlockMode,
    block_start: "",
    block_end: "",
  });
  const [blockTarget, setBlockTarget] = useState<GoldPrice | null>(null);
  const [blockForm, setBlockForm] = useState<{ mode: BlockMode; start: string; end: string }>({
    mode: "none",
    start: "",
    end: "",
  });

  const [nowMs, setNowMs] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30000);
    const t = setTimeout(() => setNowMs(Date.now()), 0);
    return () => {
      clearInterval(id);
      clearTimeout(t);
    };
  }, []);

  const isCurrentlyBlocked = (price: GoldPrice): boolean => {
    if (price.block_mode === "permanent") return true;
    if (price.block_mode === "temporary" && price.block_start && price.block_end) {
      return (
        new Date(price.block_start).getTime() <= nowMs && nowMs < new Date(price.block_end).getTime()
      );
    }
    return false;
  };

  const startEdit = (price: GoldPrice) => {
    setEditingId(price.id);
    setEditValues({ buy_price: price.buy_price, sell_price: price.sell_price });
  };

  const saveEdit = (id: number) => {
    const price = prices?.find((p) => p.id === id);
    if (!price) return;
    updatePrice.mutate(
      { id, updates: { ...price, ...editValues } },
      { onSuccess: () => setEditingId(null) }
    );
  };

  const toggleActive = (price: GoldPrice) => {
    updatePrice.mutate({
      id: price.id,
      updates: { ...price, is_active: price.is_active ? 0 : 1 },
    });
  };

  const openBlockDialog = (price: GoldPrice) => {
    setBlockTarget(price);
    setBlockForm({
      mode: price.block_mode ?? "none",
      start: toLocalInput(price.block_start),
      end: toLocalInput(price.block_end),
    });
  };

  const submitBlock = () => {
    if (!blockTarget) return;
    updatePrice.mutate(
      {
        id: blockTarget.id,
        updates: {
          ...blockTarget,
          block_mode: blockForm.mode,
          block_start:
            blockForm.mode === "temporary" && blockForm.start
              ? new Date(blockForm.start).toISOString()
              : null,
          block_end:
            blockForm.mode === "temporary" && blockForm.end
              ? new Date(blockForm.end).toISOString()
              : null,
        },
      },
      { onSuccess: () => setBlockTarget(null) }
    );
  };

  const handleAdd = () => {
    createPrice.mutate(
      {
        ...newPrice,
        block_start:
          newPrice.block_mode === "temporary" && newPrice.block_start
            ? new Date(newPrice.block_start).toISOString()
            : null,
        block_end:
          newPrice.block_mode === "temporary" && newPrice.block_end
            ? new Date(newPrice.block_end).toISOString()
            : null,
      },
      {
        onSuccess: () => {
          setShowAdd(false);
          setNewPrice({
            karat: "",
            name_ar: "",
            name_en: "",
            buy_price: 0,
            sell_price: 0,
            unit: "gram",
            block_mode: "none",
            block_start: "",
            block_end: "",
          });
        },
      }
    );
  };

  const handleDelete = () => {
    if (!deleteId) return;
    deletePrice.mutate(deleteId, {
      onSuccess: () => setDeleteId(null),
    });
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
          <h1 className="text-[21px] leading-snug font-semibold tracking-[-0.02em] text-foreground">{t("admin.prices.title")}</h1>
          <p className="text-sm text-muted-foreground">{t("admin.prices.subtitle")}</p>
        </div>
        <Button
          size="sm"
          onClick={() => setShowAdd(true)}
          className="gap-1.5 bg-[var(--apple-pricing-blue)] text-white hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)] font-medium"
        >
          <Plus className="size-3.5" />
          {t("admin.prices.add")}
        </Button>
      </div>

      <Card className="border-border bg-card backdrop-blur-sm">
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border">
                <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">{t("admin.prices.colKarat")}</th>
                <th className="px-4 py-3 text-start text-xs font-medium text-muted-foreground">{t("admin.prices.colName")}</th>
                <th className="px-4 py-3 text-end text-xs font-medium text-muted-foreground">{t("admin.prices.colBuy")}</th>
                <th className="px-4 py-3 text-end text-xs font-medium text-muted-foreground">{t("admin.prices.colSell")}</th>
                <th className="px-4 py-3 text-center text-xs font-medium text-muted-foreground">{t("admin.common.status")}</th>
                <th className="px-4 py-3 text-end text-xs font-medium text-muted-foreground">{t("admin.common.actions")}</th>
              </tr>
            </thead>
            <tbody>
              <AnimatePresence>
                {prices?.map((price) => (
                  <motion.tr
                    key={price.id}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="border-b border-border transition-colors hover:bg-muted/30"
                  >
                    <td className="px-4 py-3">
                      <Badge variant="secondary" className="bg-secondary text-foreground font-semibold">
                        {price.karat}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-foreground">{price.name_en}</p>
                      <p className="text-xs text-muted-foreground">{price.name_ar}</p>
                    </td>
                    <td className="px-4 py-3 text-end">
                      {editingId === price.id ? (
                        <Input
                          type="number"
                          value={editValues.buy_price}
                          onChange={(e) =>
                            setEditValues((v) => ({ ...v, buy_price: Number(e.target.value) }))
                          }
                          className="h-8 w-28 text-end text-xs"
                        />
                      ) : (
                        <span className="font-medium text-foreground">
                          {price.buy_price.toLocaleString()}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-end">
                      {editingId === price.id ? (
                        <Input
                          type="number"
                          value={editValues.sell_price}
                          onChange={(e) =>
                            setEditValues((v) => ({ ...v, sell_price: Number(e.target.value) }))
                          }
                          className="h-8 w-28 text-end text-xs"
                        />
                      ) : (
                        <span className="font-medium text-foreground">
                          {price.sell_price.toLocaleString()}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <button
                        onClick={() => toggleActive(price)}
                        className={cn(
                          "inline-flex h-5 items-center rounded-full px-2 text-[10px] font-semibold transition-colors",
                          price.is_active
                            ? "bg-emerald-500/15 text-emerald-400"
                            : "bg-muted text-muted-foreground"
                        )}
                      >
                        {price.is_active ? t("admin.common.active") : t("admin.common.inactive")}
                      </button>
                      {isCurrentlyBlocked(price) && (
                        <p className="mt-1 text-[10px] font-medium text-red-400">
                          {price.block_mode === "permanent"
                            ? t("admin.common.blockedPermanent")
                            : `${t("admin.common.blockedUntil")} ${toLocalInput(price.block_end)?.replace("T", " ")}`}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3 text-end">
                      <div className="flex items-center justify-end gap-1">
                        {editingId === price.id ? (
                          <>
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              onClick={() => saveEdit(price.id)}
                              disabled={updatePrice.isPending}
                              className="text-emerald-400 hover:text-emerald-300"
                            >
                              <Save className="size-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              onClick={() => setEditingId(null)}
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
                              onClick={() => startEdit(price)}
                              className="text-muted-foreground hover:text-foreground"
                            >
                              <Pencil className="size-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              onClick={() => openBlockDialog(price)}
                              className={cn(
                                "hover:text-red-400",
                                isCurrentlyBlocked(price) ? "text-red-400" : "text-muted-foreground"
                              )}
                            >
                              <Ban className="size-3.5" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-xs"
                              onClick={() => setDeleteId(price.id)}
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
          {(!prices || prices.length === 0) && (
            <div className="flex flex-col items-center justify-center py-12 text-muted-foreground">
              <DollarSign className="mb-2 size-8 opacity-50" />
              <p className="text-sm">{t("admin.prices.empty")}</p>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={showAdd} onOpenChange={setShowAdd}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("admin.prices.addTitle")}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("admin.prices.karat")}</label>
                <Input
                  placeholder="21K"
                  value={newPrice.karat}
                  onChange={(e) => setNewPrice((p) => ({ ...p, karat: e.target.value }))}
                  className="h-9"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("admin.prices.unit")}</label>
                <Input
                  placeholder="gram"
                  value={newPrice.unit}
                  onChange={(e) => setNewPrice((p) => ({ ...p, unit: e.target.value }))}
                  className="h-9"
                />
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-muted-foreground">{t("admin.prices.nameAr")}</label>
              <Input
                placeholder="عيار 21"
                value={newPrice.name_ar}
                onChange={(e) => setNewPrice((p) => ({ ...p, name_ar: e.target.value }))}
                className="h-9"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-muted-foreground">{t("admin.prices.nameEn")}</label>
              <Input
                placeholder="21K Gold"
                value={newPrice.name_en}
                onChange={(e) => setNewPrice((p) => ({ ...p, name_en: e.target.value }))}
                className="h-9"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("admin.prices.buyPrice")}</label>
                <Input
                  type="number"
                  placeholder="0"
                  value={newPrice.buy_price || ""}
                  onChange={(e) => setNewPrice((p) => ({ ...p, buy_price: Number(e.target.value) }))}
                  className="h-9"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">{t("admin.prices.sellPrice")}</label>
                <Input
                  type="number"
                  placeholder="0"
                  value={newPrice.sell_price || ""}
                  onChange={(e) => setNewPrice((p) => ({ ...p, sell_price: Number(e.target.value) }))}
                  className="h-9"
                />
              </div>
            </div>
            <BlockingFields
              mode={newPrice.block_mode}
              start={newPrice.block_start}
              end={newPrice.block_end}
              onChange={(v) => setNewPrice((p) => ({ ...p, ...v }))}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAdd(false)}>
              {t("admin.common.cancel")}
            </Button>
            <Button
              onClick={handleAdd}
              disabled={createPrice.isPending || !newPrice.karat || !newPrice.name_en}
              className="bg-[var(--apple-pricing-blue)] text-white hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)] font-medium"
            >
              {createPrice.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                t("admin.prices.add")
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!blockTarget} onOpenChange={() => setBlockTarget(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("admin.common.blocking")}</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <BlockingFields
              mode={blockForm.mode}
              start={blockForm.start}
              end={blockForm.end}
              onChange={(v) => setBlockForm((f) => ({ ...f, ...v }))}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setBlockTarget(null)}>
              {t("admin.common.cancel")}
            </Button>
            <Button
              onClick={submitBlock}
              disabled={updatePrice.isPending}
              className="bg-[var(--apple-pricing-blue)] text-white hover:bg-[color-mix(in_srgb,var(--apple-pricing-blue)_88%,black)] font-medium"
            >
              {updatePrice.isPending ? <Loader2 className="size-4 animate-spin" /> : t("admin.common.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteId} onOpenChange={() => setDeleteId(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("admin.prices.deleteTitle")}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">{t("admin.prices.deleteConfirm")}</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteId(null)}>
              {t("admin.common.cancel")}
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={deletePrice.isPending}
            >
              {deletePrice.isPending ? <Loader2 className="size-4 animate-spin" /> : t("admin.common.delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}
