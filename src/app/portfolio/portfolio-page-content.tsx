"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useLanguage } from "@/contexts/language-context";
import { useCurrentUser } from "@/hooks/use-user";
import {
  useCreateHolding,
  useDeleteHolding,
  usePortfolio,
  useUpdateHolding,
} from "@/hooks/use-portfolio";
import type { HoldingInput, PortfolioHolding } from "@/lib/portfolio";
import { cn } from "@/lib/utils";

const KARATS = [24, 22, 21, 18, 14, 12, 10, 9, 8];
const ASSET_TYPES: Array<{ value: HoldingInput["asset_type"]; ar: string; en: string }> = [
  { value: "bar", ar: "سبيكة", en: "Bar" },
  { value: "coin", ar: "جنيه/عملة ذهبية", en: "Coin" },
  { value: "jewelry", ar: "مشغولات", en: "Jewelry" },
  { value: "other", ar: "أخرى", en: "Other" },
];

interface FormState {
  name: string;
  asset_type: HoldingInput["asset_type"];
  brand: string;
  karat: number;
  weight_grams: string;
  quantity: string;
  purchase_basis: HoldingInput["purchase_basis"];
  purchase_price: string;
  making_charges: string;
  purchase_date: string;
  notes: string;
  receipt_ref: string;
}

const EMPTY_FORM: FormState = {
  name: "",
  asset_type: "bar",
  brand: "",
  karat: 21,
  weight_grams: "",
  quantity: "1",
  purchase_basis: "total",
  purchase_price: "",
  making_charges: "",
  purchase_date: "",
  notes: "",
  receipt_ref: "",
};

function toForm(holding: PortfolioHolding): FormState {
  return {
    name: holding.name,
    asset_type: holding.asset_type,
    brand: holding.brand,
    karat: holding.karat,
    weight_grams: String(holding.weight_grams),
    quantity: String(holding.quantity),
    purchase_basis: holding.purchase_basis,
    purchase_price: String(holding.purchase_price),
    making_charges: String(holding.making_charges),
    purchase_date: holding.purchase_date ?? "",
    notes: holding.notes,
    receipt_ref: holding.receipt_ref,
  };
}

export default function PortfolioPageContent() {
  const { lang } = useLanguage();
  const isAr = lang === "ar";
  const { data: user, isLoading: userLoading } = useCurrentUser();
  const portfolio = usePortfolio(Boolean(user));

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<PortfolioHolding | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<PortfolioHolding | null>(null);

  const createHolding = useCreateHolding();
  const updateHolding = useUpdateHolding();
  const deleteHolding = useDeleteHolding();

  const holdings = portfolio.data?.holdings ?? [];
  const summary = portfolio.data?.summary;
  const price = portfolio.data?.price;

  const valuationById = useMemo(
    () => new Map((portfolio.data?.valuations ?? []).map((valuation) => [valuation.holdingId, valuation])),
    [portfolio.data?.valuations]
  );

  if (userLoading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <Loader2 className="size-6 animate-spin text-[var(--apple-blue)]" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto flex min-h-[70vh] max-w-md flex-col items-center justify-center gap-4 px-4 text-center">
        <Wallet className="size-10 text-muted-foreground/40" />
        <h1 className="text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground">
          {isAr ? "سجّل الدخول لعرض محفظتك" : "Sign in to see your portfolio"}
        </h1>
        <p className="text-sm text-muted-foreground">
          {isAr
            ? "محفظتك خاصة بحسابك: يمكنك تسجيل مشترياتك من الذهب ومعرفة قيمتها الحية وتكلفتك والربح أو الخسارة التقديرية."
            : "Your portfolio belongs to your account: record what you bought and see its live value, cost and estimated profit or loss."}
        </p>
        <Button render={<Link href="/login?next=/portfolio" />}>
          {isAr ? "تسجيل الدخول" : "Sign in"}
        </Button>
      </div>
    );
  }

  const openCreate = () => {
    setEditing(null);
    setDialogOpen(true);
  };

  const openEdit = (holding: PortfolioHolding) => {
    setEditing(holding);
    setDialogOpen(true);
  };

  const submit = async (input: HoldingInput) => {
    if (editing) {
      await updateHolding.mutateAsync({ id: editing.id, input });
    } else {
      await createHolding.mutateAsync(input);
    }
    setDialogOpen(false);
    setEditing(null);
  };

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-full bg-secondary">
            <Wallet className="size-5 text-[var(--apple-blue)]" />
          </div>
          <div>
            <h1 className="text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground">
              {isAr ? "محفظتي" : "My portfolio"}
            </h1>
            <p className="text-sm text-muted-foreground">
              {isAr
                ? "قيمة تقديرية بأسعار السوق الحية، وليست عرض شراء."
                : "Estimated at live market prices, not a purchase offer."}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => portfolio.refetch()}
            disabled={portfolio.isFetching}
          >
            <RefreshCw className={cn("size-4", portfolio.isFetching && "animate-spin")} />
            {isAr ? "تحديث" : "Refresh"}
          </Button>
          <Button size="sm" onClick={openCreate}>
            <Plus className="size-4" />
            {isAr ? "إضافة مقتنى" : "Add holding"}
          </Button>
        </div>
      </div>

      {price?.stale && (
        <div className="mt-4 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-600 dark:text-amber-400">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>
            {isAr
              ? "آخر تحديث للأسعار مرّ عليه وقت طويل؛ القيم المعروضة قد تكون قديمة."
              : "Prices have not been refreshed recently; the values below may be outdated."}
          </span>
        </div>
      )}

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <SummaryCard
          label={isAr ? "القيمة السوقية التقديرية" : "Estimated market value"}
          value={formatMoney(summary?.totalResaleValue, lang)}
          hint={isAr ? "وزن المقتنيات × سعر الشراء السوقي" : "Weight × market buy price"}
          tone="gold"
        />
        <SummaryCard
          label={isAr ? "تكلفة الشراء المسجلة" : "Recorded purchase cost"}
          value={formatMoney(summary?.totalPurchaseCost, lang)}
          hint={isAr ? "المبلغ الذي أدخلته، شاملًا ما ذكرته من مصنعية" : "The amount you entered, including any making charges"}
        />
        <SummaryCard
          label={isAr ? "الربح/الخسارة التقديرية" : "Estimated profit / loss"}
          value={formatMoney(summary?.totalProfit, lang)}
          hint={
            summary?.totalProfitPercent !== null && summary?.totalProfitPercent !== undefined
              ? `${summary.totalProfitPercent > 0 ? "+" : ""}${summary.totalProfitPercent}%`
              : isAr
                ? "غير متاح"
                : "Not available"
          }
          tone={
            summary?.totalProfit == null ? "default" : summary.totalProfit >= 0 ? "up" : "down"
          }
        />
        <SummaryCard
          label={isAr ? "إجمالي الذهب الخالص" : "Total pure gold"}
          value={`${formatNumber(summary?.totalPureGrams, lang)} ${isAr ? "جم" : "g"}`}
          hint={isAr ? "الوزن × العيار ÷ 24" : "Weight × karat ÷ 24"}
        />
      </div>

      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
        {isAr
          ? "القيمة السوقية التقديرية محسوبة بسعر «الشراء» السوقي (السعر الذي يدفعه التجار عند شراء الذهب منك)، ولا تشمل مصنعية أو ضريبة عند إعادة البيع. سعر «البيع» السوقي يُعرض أيضًا كمرجع للاستبدال. القيم تقديرية وقد تختلف عن أي عرض فعلي."
          : "The estimated market value uses the market buy price (what dealers pay when buying gold from you) and does not include making charges or tax on resale. The market sell price is also shown as a replacement reference. Values are estimates and may differ from any actual offer."}
      </p>
      {price?.lastUpdate && (
        <p className="mt-1 text-xs text-muted-foreground" dir="ltr">
          {isAr ? "آخر تحديث للأسعار: " : "Prices last updated: "}
          {new Date(price.lastUpdate).toLocaleString(isAr ? "ar-EG" : "en-US")}
        </p>
      )}

      <Card className="mt-8">
        <CardHeader className="flex flex-row items-center justify-between gap-3">
          <CardTitle className="text-base">
            {isAr ? "المقتنيات" : "Holdings"}{" "}
            <span className="text-xs font-normal text-muted-foreground">({holdings.length})</span>
          </CardTitle>
          {summary && summary.unpricedHoldings > 0 && (
            <span className="text-xs text-amber-500">
              {isAr
                ? `${summary.unpricedHoldings} مقتنى بلا سعر متاح`
                : `${summary.unpricedHoldings} holding(s) without a price`}
            </span>
          )}
        </CardHeader>
        <CardContent>
          {portfolio.isLoading ? (
            <div className="flex justify-center py-10">
              <Loader2 className="size-5 animate-spin text-[var(--apple-blue)]" />
            </div>
          ) : portfolio.isError ? (
            <div className="py-10 text-center text-sm text-destructive">
              {isAr ? "تعذّر تحميل المحفظة." : "Could not load the portfolio."}
            </div>
          ) : holdings.length === 0 ? (
            <div className="flex flex-col items-center gap-3 py-12 text-center">
              <Wallet className="size-8 text-muted-foreground/40" />
              <p className="text-sm text-muted-foreground">
                {isAr
                  ? "لم تضف أي مقتنيات بعد. سجّل أول سبيكة أو عملة أو مشغولات لتبدأ التتبع."
                  : "No holdings yet. Add your first bar, coin or piece of jewelry to start tracking."}
              </p>
              <Button size="sm" onClick={openCreate}>
                <Plus className="size-4" />
                {isAr ? "إضافة مقتنى" : "Add holding"}
              </Button>
            </div>
          ) : (
            <div className="flex flex-col divide-y divide-border/60">
              {holdings.map((holding) => {
                const valuation = valuationById.get(holding.id);
                const profit = valuation?.profit ?? null;
                return (
                  <div key={holding.id} className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="truncate font-semibold text-foreground">
                            {holding.name ||
                              (isAr ? "مقتنى بدون اسم" : "Unnamed holding")}
                          </p>
                          <span className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground">
                            {holding.karat}K
                          </span>
                          <span className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground">
                            {ASSET_TYPES.find((type) => type.value === holding.asset_type)?.[
                              isAr ? "ar" : "en"
                            ] ?? holding.asset_type}
                          </span>
                          {valuation?.priceSource === "derived" && (
                            <span className="rounded-full border border-amber-500/30 px-2 py-0.5 text-[11px] text-amber-500">
                              {isAr ? "سعر مشتق" : "Derived price"}
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {formatNumber(holding.weight_grams, lang)} {isAr ? "جم" : "g"}
                          {holding.quantity > 1
                            ? ` · ${holding.quantity} ${isAr ? "قطعة" : "pcs"}`
                            : ""}
                          {holding.brand ? ` · ${holding.brand}` : ""}
                          {holding.purchase_date
                            ? ` · ${new Date(holding.purchase_date).toLocaleDateString(
                                isAr ? "ar-EG" : "en-US"
                              )}`
                            : ""}
                        </p>
                        {holding.notes && (
                          <p className="mt-1 text-xs text-muted-foreground">{holding.notes}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          onClick={() => openEdit(holding)}
                          aria-label={isAr ? "تعديل" : "Edit"}
                          title={isAr ? "تعديل" : "Edit"}
                        >
                          <Pencil className="size-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          className="text-destructive hover:text-destructive"
                          onClick={() => setDeleteTarget(holding)}
                          aria-label={isAr ? "حذف" : "Delete"}
                          title={isAr ? "حذف" : "Delete"}
                        >
                          <Trash2 className="size-4" />
                        </Button>
                      </div>
                    </div>

                    <div className="grid gap-2 rounded-lg border border-border bg-muted/20 p-3 text-sm sm:grid-cols-4">
                      <Cell
                        label={isAr ? "القيمة التقديرية" : "Estimated value"}
                        value={formatMoney(valuation?.resaleValue, lang)}
                        strong
                      />
                      <Cell
                        label={isAr ? "تكلفة الشراء" : "Purchase cost"}
                        value={formatMoney(valuation?.purchaseCost, lang)}
                      />
                      <Cell
                        label={isAr ? "ذهب خالص" : "Pure gold"}
                        value={`${formatNumber(valuation?.pureGrams, lang)} ${isAr ? "جم" : "g"}`}
                      />
                      <Cell
                        label={isAr ? "الربح/الخسارة" : "Profit / loss"}
                        value={
                          profit === null
                            ? isAr
                              ? "غير متاح"
                              : "N/A"
                            : `${profit > 0 ? "+" : ""}${formatMoney(profit, lang)}`
                        }
                        extra={
                          valuation?.profitPercent !== null &&
                          valuation?.profitPercent !== undefined
                            ? `${valuation.profitPercent > 0 ? "+" : ""}${valuation.profitPercent}%`
                            : undefined
                        }
                        tone={profit === null ? "default" : profit >= 0 ? "up" : "down"}
                      />
                    </div>

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
                      <span>
                        {isAr ? "سعر الشراء السوقي: " : "Market buy: "}
                        {formatMoney(valuation?.buyPerGram, lang)}
                        {valuation?.buyPerGram !== null ? ` / ${isAr ? "جم" : "g"}` : ""}
                      </span>
                      <span>
                        {isAr ? "سعر البيع السوقي: " : "Market sell: "}
                        {formatMoney(valuation?.sellPerGram, lang)}
                        {valuation?.sellPerGram !== null ? ` / ${isAr ? "جم" : "g"}` : ""}
                      </span>
                      {valuation?.makingCharges ? (
                        <span>
                          {isAr ? "منها مصنعية مسجلة: " : "Recorded making charges: "}
                          {formatMoney(valuation.makingCharges, lang)}
                        </span>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {dialogOpen && (
        <HoldingDialog
          key={editing ? `edit-${editing.id}` : "new"}
          open={dialogOpen}
          onOpenChange={(open) => {
            setDialogOpen(open);
            if (!open) setEditing(null);
          }}
          editing={editing}
          onCancel={() => {
            setDialogOpen(false);
            setEditing(null);
          }}
          onSubmit={submit}
          saving={createHolding.isPending || updateHolding.isPending}
        />
      )}

      <Dialog open={Boolean(deleteTarget)} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{isAr ? "حذف المقتنى؟" : "Delete holding?"}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {isAr
              ? "سيُحذف هذا المقتنى من محفظتك نهائيًا. لا يمكن التراجع."
              : "This holding will be permanently removed from your portfolio. This cannot be undone."}
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setDeleteTarget(null)}>
              {isAr ? "إلغاء" : "Cancel"}
            </Button>
            <Button
              variant="destructive"
              size="sm"
              disabled={deleteHolding.isPending}
              onClick={async () => {
                if (!deleteTarget) return;
                await deleteHolding.mutateAsync(deleteTarget.id);
                setDeleteTarget(null);
              }}
            >
              {deleteHolding.isPending && <Loader2 className="size-4 animate-spin" />}
              {isAr ? "حذف" : "Delete"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function HoldingDialog({
  open,
  onOpenChange,
  editing,
  onCancel,
  onSubmit,
  saving,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: PortfolioHolding | null;
  onCancel: () => void;
  onSubmit: (input: HoldingInput) => Promise<void>;
  saving: boolean;
}) {
  const { lang } = useLanguage();
  const isAr = lang === "ar";
  const [form, setForm] = useState<FormState>(() => (editing ? toForm(editing) : EMPTY_FORM));
  const [error, setError] = useState("");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {editing ? (isAr ? "تعديل المقتنى" : "Edit holding") : isAr ? "إضافة مقتنى" : "Add holding"}
          </DialogTitle>
        </DialogHeader>

        <form
          className="flex flex-col gap-4"
          onSubmit={async (event) => {
            event.preventDefault();
            setError("");
            const weight = Number(form.weight_grams);
            const price = Number(form.purchase_price || 0);
            const making = Number(form.making_charges || 0);

            if (!Number.isFinite(weight) || weight <= 0) {
              setError(isAr ? "أدخل وزنًا صحيحًا أكبر من صفر." : "Enter a weight greater than zero.");
              return;
            }
            if (!Number.isFinite(price) || price < 0) {
              setError(isAr ? "أدخل سعر شراء صحيحًا." : "Enter a valid purchase price.");
              return;
            }
            if (form.purchase_basis === "total" && making > price + 0.01) {
              setError(
                isAr
                  ? "المصنعية جزء من إجمالي المبلغ المدفوع، فلا يمكن أن تتجاوزه."
                  : "Making charges are part of the total paid, so they cannot exceed it."
              );
              return;
            }

            await onSubmit({
              name: form.name.trim(),
              asset_type: form.asset_type,
              brand: form.brand.trim(),
              karat: form.karat,
              weight_grams: weight,
              quantity: Math.max(1, Math.round(Number(form.quantity) || 1)),
              purchase_basis: form.purchase_basis,
              purchase_price: price,
              making_charges: making,
              purchase_date: form.purchase_date || null,
              notes: form.notes.trim(),
              receipt_ref: form.receipt_ref.trim(),
            });
          }}
        >
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label={isAr ? "الاسم" : "Name"}>
              <Input
                value={form.name}
                onChange={(event) => setForm((state) => ({ ...state, name: event.target.value }))}
                placeholder={isAr ? "مثال: سبيكة 10 جم" : "e.g. 10g bar"}
                maxLength={120}
              />
            </Field>
            <Field label={isAr ? "النوع" : "Type"}>
              <select
                className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                value={form.asset_type}
                onChange={(event) =>
                  setForm((state) => ({
                    ...state,
                    asset_type: event.target.value as HoldingInput["asset_type"],
                  }))
                }
              >
                {ASSET_TYPES.map((type) => (
                  <option key={type.value} value={type.value}>
                    {isAr ? type.ar : type.en}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={isAr ? "العلامة/المصنّع" : "Brand / manufacturer"}>
              <Input
                value={form.brand}
                onChange={(event) => setForm((state) => ({ ...state, brand: event.target.value }))}
                maxLength={120}
              />
            </Field>
            <Field label={isAr ? "العيار" : "Karat"}>
              <select
                className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                value={form.karat}
                onChange={(event) =>
                  setForm((state) => ({ ...state, karat: Number(event.target.value) }))
                }
              >
                {KARATS.map((karat) => (
                  <option key={karat} value={karat}>
                    {karat}K
                  </option>
                ))}
              </select>
            </Field>
            <Field label={isAr ? "الوزن الإجمالي (جرام)" : "Total weight (g)"}>
              <Input
                type="number"
                min="0"
                step="0.001"
                inputMode="decimal"
                value={form.weight_grams}
                onChange={(event) =>
                  setForm((state) => ({ ...state, weight_grams: event.target.value }))
                }
                placeholder="0.000"
              />
            </Field>
            <Field label={isAr ? "العدد" : "Quantity"}>
              <Input
                type="number"
                min="1"
                step="1"
                value={form.quantity}
                onChange={(event) =>
                  setForm((state) => ({ ...state, quantity: event.target.value }))
                }
              />
            </Field>
            <Field label={isAr ? "أساس سعر الشراء" : "Purchase price basis"}>
              <select
                className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                value={form.purchase_basis}
                onChange={(event) =>
                  setForm((state) => ({
                    ...state,
                    purchase_basis: event.target.value as HoldingInput["purchase_basis"],
                  }))
                }
              >
                <option value="total">{isAr ? "إجمالي المبلغ المدفوع" : "Total amount paid"}</option>
                <option value="per_gram">{isAr ? "سعر الجرام" : "Price per gram"}</option>
              </select>
            </Field>
            <Field
              label={
                form.purchase_basis === "total"
                  ? isAr
                    ? "إجمالي المبلغ المدفوع (جنيه)"
                    : "Total paid (EGP)"
                  : isAr
                    ? "سعر الجرام (جنيه)"
                    : "Price per gram (EGP)"
              }
            >
              <Input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={form.purchase_price}
                onChange={(event) =>
                  setForm((state) => ({ ...state, purchase_price: event.target.value }))
                }
              />
            </Field>
            <Field label={isAr ? "منها مصنعية (جنيه)" : "Of which making charges (EGP)"}>
              <Input
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={form.making_charges}
                onChange={(event) =>
                  setForm((state) => ({ ...state, making_charges: event.target.value }))
                }
              />
              <p className="text-[11px] text-muted-foreground">
                {isAr
                  ? "تُسجَّل للتوضيح فقط ولا تُضاف مرة أخرى للتكلفة."
                  : "Recorded for clarity only; never added to the cost again."}
              </p>
            </Field>
            <Field label={isAr ? "تاريخ الشراء" : "Purchase date"}>
              <Input
                type="date"
                value={form.purchase_date}
                onChange={(event) =>
                  setForm((state) => ({ ...state, purchase_date: event.target.value }))
                }
              />
            </Field>
            <Field label={isAr ? "مرجع الإيصال (اختياري)" : "Receipt reference (optional)"}>
              <Input
                value={form.receipt_ref}
                onChange={(event) =>
                  setForm((state) => ({ ...state, receipt_ref: event.target.value }))
                }
                maxLength={200}
              />
            </Field>
          </div>

          <Field label={isAr ? "ملاحظات (اختياري)" : "Notes (optional)"}>
            <Textarea
              value={form.notes}
              onChange={(event) => setForm((state) => ({ ...state, notes: event.target.value }))}
              rows={2}
              maxLength={2000}
            />
          </Field>

          {error && <p className="text-sm text-destructive">{error}</p>}

          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onCancel}>
              {isAr ? "إلغاء" : "Cancel"}
            </Button>
            <Button type="submit" size="sm" disabled={saving}>
              {saving && <Loader2 className="size-4 animate-spin" />}
              {isAr ? "حفظ" : "Save"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

function SummaryCard({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "default" | "gold" | "up" | "down";
}) {
  return (
    <Card className="border-border bg-card backdrop-blur-sm">
      <CardContent className="p-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p
          className={cn(
            "mt-1 text-[21px] leading-snug font-semibold tracking-[-0.02em]",
            tone === "gold" && "text-[var(--apple-blue)]",
            tone === "up" && "text-emerald-500",
            tone === "down" && "text-rose-500",
            tone === "default" && "text-foreground"
          )}
          dir="ltr"
        >
          {value}
        </p>
        {hint && <p className="mt-1 text-[11px] text-muted-foreground">{hint}</p>}
      </CardContent>
    </Card>
  );
}

function Cell({
  label,
  value,
  extra,
  strong,
  tone = "default",
}: {
  label: string;
  value: string;
  extra?: string;
  strong?: boolean;
  tone?: "default" | "up" | "down";
}) {
  return (
    <div>
      <p className="text-[11px] text-muted-foreground">{label}</p>
      <p
        className={cn(
          "mt-0.5",
          strong ? "font-semibold text-foreground" : "text-foreground",
          tone === "up" && "text-emerald-500",
          tone === "down" && "text-rose-500"
        )}
        dir="ltr"
      >
        {value}
        {extra && <span className="ms-1 text-[11px] font-normal">({extra})</span>}
        {tone === "up" && <ArrowUpRight className="ms-1 inline size-3" />}
        {tone === "down" && <ArrowDownRight className="ms-1 inline size-3" />}
      </p>
    </div>
  );
}

function formatNumber(value: number | null | undefined, lang: string): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat(lang === "ar" ? "ar-EG" : "en-US", {
    maximumFractionDigits: 2,
  }).format(value);
}

function formatMoney(value: number | null | undefined, lang: string): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${new Intl.NumberFormat(lang === "ar" ? "ar-EG" : "en-US", {
    maximumFractionDigits: 2,
  }).format(value)} ${lang === "ar" ? "ج.م" : "EGP"}`;
}
