"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { Plus, Trash2, Save, X, Pencil, DollarSign, Loader2 } from "lucide-react";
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
import { useAdminPrices } from "@/hooks/use-gold";
import { cn } from "@/lib/utils";
import type { GoldPrice } from "@/types";

export default function PricesPage() {
  const { data: prices, isLoading, createPrice, updatePrice, deletePrice } = useAdminPrices();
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
  });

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

  const handleAdd = () => {
    createPrice.mutate(newPrice, {
      onSuccess: () => {
        setShowAdd(false);
        setNewPrice({ karat: "", name_ar: "", name_en: "", buy_price: 0, sell_price: 0, unit: "gram" });
      },
    });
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
        <Loader2 className="size-6 animate-spin text-[#FBBF24]" />
      </div>
    );
  }

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-foreground">Gold Prices</h1>
          <p className="text-sm text-muted-foreground">Manage gold prices and rates</p>
        </div>
        <Button
          size="sm"
          onClick={() => setShowAdd(true)}
          className="gap-1.5 bg-[#FBBF24] text-black hover:bg-[#F59E0B] font-semibold"
        >
          <Plus className="size-3.5" />
          Add Price
        </Button>
      </div>

      <Card className="border-border/50 bg-card/50 backdrop-blur-sm">
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border">
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Karat</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-muted-foreground">Name</th>
                <th className="px-4 py-3 text-right text-xs font-medium text-muted-foreground">Buy Price</th>
                <th className="px-4 py-3 text-right text-xs font-medium text-muted-foreground">Sell Price</th>
                <th className="px-4 py-3 text-center text-xs font-medium text-muted-foreground">Status</th>
                <th className="px-4 py-3 text-right text-xs font-medium text-muted-foreground">Actions</th>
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
                    className="border-b border-border/50 transition-colors hover:bg-muted/30"
                  >
                    <td className="px-4 py-3">
                      <Badge variant="secondary" className="bg-[#FBBF24]/10 text-[#FBBF24] font-semibold">
                        {price.karat}
                      </Badge>
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium text-foreground">{price.name_en}</p>
                      <p className="text-xs text-muted-foreground">{price.name_ar}</p>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {editingId === price.id ? (
                        <Input
                          type="number"
                          value={editValues.buy_price}
                          onChange={(e) =>
                            setEditValues((v) => ({ ...v, buy_price: Number(e.target.value) }))
                          }
                          className="h-8 w-28 text-right text-xs"
                        />
                      ) : (
                        <span className="font-medium text-foreground">
                          {price.buy_price.toLocaleString()}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {editingId === price.id ? (
                        <Input
                          type="number"
                          value={editValues.sell_price}
                          onChange={(e) =>
                            setEditValues((v) => ({ ...v, sell_price: Number(e.target.value) }))
                          }
                          className="h-8 w-28 text-right text-xs"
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
                        {price.is_active ? "Active" : "Inactive"}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-right">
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
              <p className="text-sm">No prices found</p>
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog open={showAdd} onOpenChange={setShowAdd}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add Gold Price</DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Karat</label>
                <Input
                  placeholder="21K"
                  value={newPrice.karat}
                  onChange={(e) => setNewPrice((p) => ({ ...p, karat: e.target.value }))}
                  className="h-9"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Unit</label>
                <Input
                  placeholder="gram"
                  value={newPrice.unit}
                  onChange={(e) => setNewPrice((p) => ({ ...p, unit: e.target.value }))}
                  className="h-9"
                />
              </div>
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-muted-foreground">Name (AR)</label>
              <Input
                placeholder="عيار 21"
                value={newPrice.name_ar}
                onChange={(e) => setNewPrice((p) => ({ ...p, name_ar: e.target.value }))}
                className="h-9"
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-muted-foreground">Name (EN)</label>
              <Input
                placeholder="21K Gold"
                value={newPrice.name_en}
                onChange={(e) => setNewPrice((p) => ({ ...p, name_en: e.target.value }))}
                className="h-9"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Buy Price</label>
                <Input
                  type="number"
                  placeholder="0"
                  value={newPrice.buy_price || ""}
                  onChange={(e) => setNewPrice((p) => ({ ...p, buy_price: Number(e.target.value) }))}
                  className="h-9"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">Sell Price</label>
                <Input
                  type="number"
                  placeholder="0"
                  value={newPrice.sell_price || ""}
                  onChange={(e) => setNewPrice((p) => ({ ...p, sell_price: Number(e.target.value) }))}
                  className="h-9"
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAdd(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleAdd}
              disabled={createPrice.isPending || !newPrice.karat || !newPrice.name_en}
              className="bg-[#FBBF24] text-black hover:bg-[#F59E0B] font-semibold"
            >
              {createPrice.isPending ? (
                <Loader2 className="size-4 animate-spin" />
              ) : (
                "Add Price"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteId} onOpenChange={() => setDeleteId(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete Price</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Are you sure you want to delete this price? This action cannot be undone.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteId(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={handleDelete}
              disabled={deletePrice.isPending}
            >
              {deletePrice.isPending ? <Loader2 className="size-4 animate-spin" /> : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}
