"use client";

import { useState } from "react";
import {
  Factory,
  Loader2,
  Package,
  Pencil,
  Plus,
  Trash2,
  ExternalLink,
  Eye,
  EyeOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useLanguage } from "@/contexts/language-context";
import {
  useAdminManufacturerProducts,
  useAdminManufacturers,
  type AdminManufacturerRow,
  type AdminProductRow,
} from "@/hooks/use-admin-manufacturers";
import { cn } from "@/lib/utils";

const KARATS = [24, 22, 21, 18, 14, 12, 10, 9, 8];

interface ManufacturerForm {
  slug: string;
  name_ar: string;
  name_en: string;
  logo_url: string;
  country: string;
  website_url: string;
  description_ar: string;
  description_en: string;
  is_active: number;
  sort_order: string;
}

const EMPTY_MANUFACTURER: ManufacturerForm = {
  slug: "",
  name_ar: "",
  name_en: "",
  logo_url: "",
  country: "EG",
  website_url: "",
  description_ar: "",
  description_en: "",
  is_active: 1,
  sort_order: "0",
};

interface ProductForm {
  name_ar: string;
  name_en: string;
  product_type: "bar" | "coin";
  weight_grams: string;
  karat: number;
  making_charge_egp_per_gram: string;
  making_charge_percent: string;
  cashback_percent: string;
  retail_price_egp_per_gram: string;
  buyback_price_egp_per_gram: string;
  conditions_ar: string;
  conditions_en: string;
  notes_ar: string;
  notes_en: string;
  source_url: string;
  verification_status: "verified" | "unverified" | "outdated";
  verified_at: string;
  is_public: number;
  sort_order: string;
}

const EMPTY_PRODUCT: ProductForm = {
  name_ar: "",
  name_en: "",
  product_type: "bar",
  weight_grams: "",
  karat: 24,
  making_charge_egp_per_gram: "",
  making_charge_percent: "",
  cashback_percent: "",
  retail_price_egp_per_gram: "",
  buyback_price_egp_per_gram: "",
  conditions_ar: "",
  conditions_en: "",
  notes_ar: "",
  notes_en: "",
  source_url: "",
  verification_status: "unverified",
  verified_at: "",
  is_public: 1,
  sort_order: "0",
};

function optionalNumber(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function productToForm(product: AdminProductRow): ProductForm {
  return {
    name_ar: product.name_ar,
    name_en: product.name_en,
    product_type: product.product_type,
    weight_grams: String(product.weight_grams),
    karat: product.karat,
    making_charge_egp_per_gram:
      product.making_charge_egp_per_gram === null ? "" : String(product.making_charge_egp_per_gram),
    making_charge_percent:
      product.making_charge_percent === null ? "" : String(product.making_charge_percent),
    cashback_percent: product.cashback_percent === null ? "" : String(product.cashback_percent),
    retail_price_egp_per_gram:
      product.retail_price_egp_per_gram === null ? "" : String(product.retail_price_egp_per_gram),
    buyback_price_egp_per_gram:
      product.buyback_price_egp_per_gram === null ? "" : String(product.buyback_price_egp_per_gram),
    conditions_ar: product.conditions_ar,
    conditions_en: product.conditions_en,
    notes_ar: product.notes_ar,
    notes_en: product.notes_en,
    source_url: product.source_url,
    verification_status: product.verification_status,
    verified_at: product.verified_at ? product.verified_at.slice(0, 10) : "",
    is_public: product.is_public,
    sort_order: String(product.sort_order),
  };
}

export default function AdminManufacturersPage() {
  const { lang } = useLanguage();
  const isAr = lang === "ar";
  const { manufacturers, createManufacturer, updateManufacturer, deleteManufacturer } =
    useAdminManufacturers();

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [manufacturerDialog, setManufacturerDialog] = useState(false);
  const [editingManufacturer, setEditingManufacturer] = useState<AdminManufacturerRow | null>(null);
  const [manufacturerForm, setManufacturerForm] = useState<ManufacturerForm>(EMPTY_MANUFACTURER);
  const [manufacturerError, setManufacturerError] = useState("");
  const [deleteManufacturerTarget, setDeleteManufacturerTarget] =
    useState<AdminManufacturerRow | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [deleting, setDeleting] = useState(false);

  const productsApi = useAdminManufacturerProducts(selectedId);
  const products = productsApi.products.data ?? [];

  const [productDialog, setProductDialog] = useState(false);
  const [editingProduct, setEditingProduct] = useState<AdminProductRow | null>(null);
  const [productForm, setProductForm] = useState<ProductForm>(EMPTY_PRODUCT);
  const [productError, setProductError] = useState("");
  const [deleteProductTarget, setDeleteProductTarget] = useState<AdminProductRow | null>(null);

  const openDeleteManufacturer = (row: AdminManufacturerRow) => {
    setDeleteError("");
    setDeleteManufacturerTarget(row);
  };

  const openDeleteProduct = (row: AdminProductRow) => {
    setDeleteError("");
    setDeleteProductTarget(row);
  };

  const confirmDeleteManufacturer = async () => {
    if (!deleteManufacturerTarget) return;
    setDeleteError("");
    setDeleting(true);
    try {
      await deleteManufacturer.mutateAsync(deleteManufacturerTarget.id);
      if (selectedId === deleteManufacturerTarget.id) setSelectedId(null);
      setDeleteManufacturerTarget(null);
    } catch (error) {
      setDeleteError(serverError(error));
    } finally {
      setDeleting(false);
    }
  };

  const confirmDeleteProduct = async () => {
    if (!deleteProductTarget) return;
    setDeleteError("");
    setDeleting(true);
    try {
      await productsApi.deleteProduct.mutateAsync(deleteProductTarget.id);
      setDeleteProductTarget(null);
    } catch (error) {
      setDeleteError(serverError(error));
    } finally {
      setDeleting(false);
    }
  };

  const selectedManufacturer = manufacturers.data?.find((row) => row.id === selectedId) ?? null;

  const openManufacturerCreate = () => {
    setEditingManufacturer(null);
    setManufacturerForm(EMPTY_MANUFACTURER);
    setManufacturerError("");
    setManufacturerDialog(true);
  };

  const openManufacturerEdit = (row: AdminManufacturerRow) => {
    setEditingManufacturer(row);
    setManufacturerForm({
      slug: row.slug,
      name_ar: row.name_ar,
      name_en: row.name_en,
      logo_url: row.logo_url,
      country: row.country,
      website_url: row.website_url,
      description_ar: row.description_ar,
      description_en: row.description_en,
      is_active: row.is_active,
      sort_order: String(row.sort_order),
    });
    setManufacturerError("");
    setManufacturerDialog(true);
  };

  const submitManufacturer = async () => {
    setManufacturerError("");
    if (!manufacturerForm.name_ar.trim() && !manufacturerForm.name_en.trim()) {
      setManufacturerError(isAr ? "أدخل اسم المصنّع." : "Enter the manufacturer name.");
      return;
    }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(manufacturerForm.slug.trim())) {
      setManufacturerError(
        isAr
          ? "المعرّف (slug) بحروف إنجليزية صغيرة وأرقام وشرطات فقط."
          : "Slug must use lowercase letters, numbers and dashes only."
      );
      return;
    }
    const payload = {
      ...manufacturerForm,
      sort_order: Number(manufacturerForm.sort_order) || 0,
    };
    try {
      if (editingManufacturer) {
        await updateManufacturer.mutateAsync({ id: editingManufacturer.id, payload });
      } else {
        await createManufacturer.mutateAsync(payload);
      }
      setManufacturerDialog(false);
    } catch (error) {
      setManufacturerError(serverError(error));
    }
  };

  const openProductCreate = () => {
    if (!selectedId) return;
    setEditingProduct(null);
    setProductForm(EMPTY_PRODUCT);
    setProductError("");
    setProductDialog(true);
  };

  const openProductEdit = (row: AdminProductRow) => {
    setEditingProduct(row);
    setProductForm(productToForm(row));
    setProductError("");
    setProductDialog(true);
  };

  const submitProduct = async () => {
    if (!selectedId) return;
    setProductError("");
    const weight = Number(productForm.weight_grams);
    if (!Number.isFinite(weight) || weight <= 0) {
      setProductError(isAr ? "أدخل وزنًا صحيحًا." : "Enter a valid weight.");
      return;
    }
    if (!productForm.name_ar.trim() && !productForm.name_en.trim()) {
      setProductError(isAr ? "أدخل اسم المنتج." : "Enter the product name.");
      return;
    }
    if (productForm.verification_status === "verified" && !productForm.source_url.trim()) {
      setProductError(
        isAr
          ? "لا يمكن توثيق الرقم بدون رابط المصدر."
          : "A verified figure requires the source URL."
      );
      return;
    }
    const payload = {
      manufacturer_id: selectedId,
      name_ar: productForm.name_ar,
      name_en: productForm.name_en,
      product_type: productForm.product_type,
      weight_grams: weight,
      karat: productForm.karat,
      making_charge_egp_per_gram: optionalNumber(productForm.making_charge_egp_per_gram),
      making_charge_percent: optionalNumber(productForm.making_charge_percent),
      cashback_percent: optionalNumber(productForm.cashback_percent),
      retail_price_egp_per_gram: optionalNumber(productForm.retail_price_egp_per_gram),
      buyback_price_egp_per_gram: optionalNumber(productForm.buyback_price_egp_per_gram),
      conditions_ar: productForm.conditions_ar,
      conditions_en: productForm.conditions_en,
      notes_ar: productForm.notes_ar,
      notes_en: productForm.notes_en,
      source_url: productForm.source_url,
      verification_status: productForm.verification_status,
      verified_at: productForm.verified_at || null,
      is_public: productForm.is_public,
      sort_order: Number(productForm.sort_order) || 0,
    };
    try {
      if (editingProduct) {
        await productsApi.updateProduct.mutateAsync({ id: editingProduct.id, payload });
      } else {
        await productsApi.createProduct.mutateAsync(payload);
      }
      setProductDialog(false);
    } catch (error) {
      setProductError(serverError(error));
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground">
            <Factory className="size-6 text-[var(--apple-blue)]" />
            {isAr ? "مصنّعو الذهب" : "Gold manufacturers"}
          </h1>
          <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
            {isAr
              ? "سجّل المصنّعين ومنتجاتهم ورسومهم المنشورة فقط. لا تُدخل رقمًا بلا مصدر، واستخدم حالة «موثّق» عند التحقق من المصدر وتاريخه."
              : "Record manufacturers, products and only their published fees. Never enter a figure without a source; use “verified” once you have checked the source and date."}
          </p>
        </div>
        <Button size="sm" onClick={openManufacturerCreate}>
          <Plus className="size-4" />
          {isAr ? "مصنّع جديد" : "New manufacturer"}
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">
            {isAr ? "المصنّعون" : "Manufacturers"}{" "}
            <span className="text-xs font-normal text-muted-foreground">
              ({manufacturers.data?.length ?? 0})
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {manufacturers.isLoading ? (
            <div className="flex justify-center py-10">
              <Loader2 className="size-5 animate-spin text-[var(--apple-blue)]" />
            </div>
          ) : !manufacturers.data || manufacturers.data.length === 0 ? (
            <p className="py-10 text-center text-sm text-muted-foreground">
              {isAr ? "لا يوجد مصنّعون بعد." : "No manufacturers yet."}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="text-xs text-muted-foreground">
                  <tr>
                    <th className="py-2 text-start font-medium">{isAr ? "الاسم" : "Name"}</th>
                    <th className="py-2 text-start font-medium">{isAr ? "المعرّف" : "Slug"}</th>
                    <th className="py-2 text-start font-medium">{isAr ? "الدولة" : "Country"}</th>
                    <th className="py-2 text-start font-medium">{isAr ? "المنتجات" : "Products"}</th>
                    <th className="py-2 text-start font-medium">{isAr ? "الحالة" : "Status"}</th>
                    <th className="py-2 text-end font-medium">{isAr ? "إجراءات" : "Actions"}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {manufacturers.data.map((row) => (
                    <tr key={row.id} className={cn(selectedId === row.id && "bg-[var(--apple-paper-frost)]")}>
                      <td className="py-2.5">
                        <p className="font-medium text-foreground">
                          {isAr ? row.name_ar || row.name_en : row.name_en || row.name_ar}
                        </p>
                        {row.website_url && (
                          <a
                            href={row.website_url}
                            target="_blank"
                            rel="noopener noreferrer nofollow"
                            className="inline-flex items-center gap-1 text-[11px] text-muted-foreground hover:text-[var(--apple-blue)]"
                            dir="ltr"
                          >
                            <ExternalLink className="size-3" />
                            {row.website_url.replace(/^https?:\/\//, "")}
                          </a>
                        )}
                      </td>
                      <td className="py-2.5 font-mono text-xs text-muted-foreground" dir="ltr">
                        {row.slug}
                      </td>
                      <td className="py-2.5 text-muted-foreground">{row.country}</td>
                      <td className="py-2.5 text-muted-foreground">{row.product_count}</td>
                      <td className="py-2.5">
                        <Badge
                          variant="outline"
                          className={row.is_active ? "border-emerald-500/30 text-emerald-500" : ""}
                        >
                          {row.is_active ? (isAr ? "نشط" : "Active") : isAr ? "مخفي" : "Hidden"}
                        </Badge>
                      </td>
                      <td className="py-2.5">
                        <div className="flex justify-end gap-1">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => setSelectedId(row.id)}
                          >
                            <Package className="size-3.5" />
                            {isAr ? "المنتجات" : "Products"}
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            onClick={() => openManufacturerEdit(row)}
                            aria-label={isAr ? "تعديل" : "Edit"}
                          >
                            <Pencil className="size-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            className="text-destructive hover:text-destructive"
                            onClick={() => openDeleteManufacturer(row)}
                            aria-label={isAr ? "حذف" : "Delete"}
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {selectedManufacturer && (
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
            <CardTitle className="text-base">
              {isAr ? "منتجات " : "Products — "}
              {isAr
                ? selectedManufacturer.name_ar || selectedManufacturer.name_en
                : selectedManufacturer.name_en || selectedManufacturer.name_ar}
            </CardTitle>
            <Button size="sm" onClick={openProductCreate}>
              <Plus className="size-4" />
              {isAr ? "منتج جديد" : "New product"}
            </Button>
          </CardHeader>
          <CardContent>
            {productsApi.products.isLoading ? (
              <div className="flex justify-center py-8">
                <Loader2 className="size-5 animate-spin text-[var(--apple-blue)]" />
              </div>
            ) : products.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted-foreground">
                {isAr ? "لا توجد منتجات لهذا المصنّع." : "No products for this manufacturer yet."}
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[860px] text-sm">
                  <thead className="text-xs text-muted-foreground">
                    <tr>
                      <th className="py-2 text-start font-medium">{isAr ? "المنتج" : "Product"}</th>
                      <th className="py-2 text-start font-medium">{isAr ? "الوزن/العيار" : "Weight / karat"}</th>
                      <th className="py-2 text-start font-medium">{isAr ? "المصنعية" : "Making"}</th>
                      <th className="py-2 text-start font-medium">{isAr ? "إعادة البيع" : "Buyback"}</th>
                      <th className="py-2 text-start font-medium">{isAr ? "استرداد" : "Cashback"}</th>
                      <th className="py-2 text-start font-medium">{isAr ? "الحالة" : "Status"}</th>
                      <th className="py-2 text-end font-medium">{isAr ? "إجراءات" : "Actions"}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {products.map((row) => (
                      <tr key={row.id}>
                        <td className="py-2.5">
                          <p className="font-medium text-foreground">
                            {isAr ? row.name_ar || row.name_en : row.name_en || row.name_ar}
                          </p>
                          <p className="text-[11px] text-muted-foreground">
                            {row.product_type === "bar" ? (isAr ? "سبيكة" : "Bar") : isAr ? "عملة" : "Coin"}
                            {row.is_public ? "" : isAr ? " · غير منشور" : " · not public"}
                          </p>
                        </td>
                        <td className="py-2.5 text-muted-foreground" dir="ltr">
                          {row.weight_grams}g · {row.karat}K
                        </td>
                        <td className="py-2.5 text-muted-foreground" dir="ltr">
                          {row.making_charge_egp_per_gram !== null
                            ? `${row.making_charge_egp_per_gram} EGP/g`
                            : row.making_charge_percent !== null
                              ? `${row.making_charge_percent}%`
                              : "—"}
                        </td>
                        <td className="py-2.5 text-muted-foreground" dir="ltr">
                          {row.buyback_price_egp_per_gram !== null
                            ? `${row.buyback_price_egp_per_gram} EGP/g`
                            : "—"}
                        </td>
                        <td className="py-2.5 text-muted-foreground" dir="ltr">
                          {row.cashback_percent !== null ? `${row.cashback_percent}%` : "—"}
                        </td>
                        <td className="py-2.5">
                          <Badge
                            variant="outline"
                            className={cn(
                              "gap-1",
                              row.verification_status === "verified" &&
                                "border-emerald-500/30 text-emerald-500",
                              row.verification_status === "outdated" &&
                                "border-amber-500/30 text-amber-500"
                            )}
                          >
                            {row.is_public ? <Eye className="size-3" /> : <EyeOff className="size-3" />}
                            {row.verification_status === "verified"
                              ? isAr
                                ? "موثّق"
                                : "Verified"
                              : row.verification_status === "outdated"
                                ? isAr
                                  ? "قديم"
                                  : "Outdated"
                                : isAr
                                  ? "غير موثّق"
                                  : "Unverified"}
                          </Badge>
                        </td>
                        <td className="py-2.5">
                          <div className="flex justify-end gap-1">
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              onClick={() => openProductEdit(row)}
                              aria-label={isAr ? "تعديل" : "Edit"}
                            >
                              <Pencil className="size-4" />
                            </Button>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              className="text-destructive hover:text-destructive"
                              onClick={() => openDeleteProduct(row)}
                              aria-label={isAr ? "حذف" : "Delete"}
                            >
                              <Trash2 className="size-4" />
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Manufacturer form */}
      <Dialog open={manufacturerDialog} onOpenChange={setManufacturerDialog}>
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {editingManufacturer
                ? isAr
                  ? "تعديل المصنّع"
                  : "Edit manufacturer"
                : isAr
                  ? "مصنّع جديد"
                  : "New manufacturer"}
            </DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <AdminField label={isAr ? "الاسم بالعربية" : "Arabic name"}>
              <Input
                value={manufacturerForm.name_ar}
                onChange={(event) =>
                  setManufacturerForm((form) => ({ ...form, name_ar: event.target.value }))
                }
              />
            </AdminField>
            <AdminField label={isAr ? "الاسم بالإنجليزية" : "English name"}>
              <Input
                value={manufacturerForm.name_en}
                onChange={(event) =>
                  setManufacturerForm((form) => ({ ...form, name_en: event.target.value }))
                }
              />
            </AdminField>
            <AdminField label={isAr ? "المعرّف (slug)" : "Slug"}>
              <Input
                value={manufacturerForm.slug}
                onChange={(event) =>
                  setManufacturerForm((form) => ({
                    ...form,
                    slug: event.target.value.toLowerCase().replace(/[^a-z0-9-]/g, ""),
                  }))
                }
                dir="ltr"
                placeholder="manufacturer-name"
              />
            </AdminField>
            <AdminField label={isAr ? "الدولة" : "Country"}>
              <Input
                value={manufacturerForm.country}
                onChange={(event) =>
                  setManufacturerForm((form) => ({ ...form, country: event.target.value }))
                }
                dir="ltr"
                maxLength={8}
              />
            </AdminField>
            <AdminField label={isAr ? "رابط الشعار" : "Logo URL"}>
              <Input
                value={manufacturerForm.logo_url}
                onChange={(event) =>
                  setManufacturerForm((form) => ({ ...form, logo_url: event.target.value }))
                }
                dir="ltr"
                placeholder="https://"
              />
            </AdminField>
            <AdminField label={isAr ? "الموقع الرسمي" : "Website"}>
              <Input
                value={manufacturerForm.website_url}
                onChange={(event) =>
                  setManufacturerForm((form) => ({ ...form, website_url: event.target.value }))
                }
                dir="ltr"
                placeholder="https://"
              />
            </AdminField>
            <AdminField label={isAr ? "الوصف بالعربية" : "Arabic description"} className="sm:col-span-2">
              <Textarea
                value={manufacturerForm.description_ar}
                onChange={(event) =>
                  setManufacturerForm((form) => ({ ...form, description_ar: event.target.value }))
                }
                rows={2}
              />
            </AdminField>
            <AdminField label={isAr ? "الوصف بالإنجليزية" : "English description"} className="sm:col-span-2">
              <Textarea
                value={manufacturerForm.description_en}
                onChange={(event) =>
                  setManufacturerForm((form) => ({ ...form, description_en: event.target.value }))
                }
                rows={2}
              />
            </AdminField>
            <AdminField label={isAr ? "الترتيب" : "Sort order"}>
              <Input
                type="number"
                min="0"
                value={manufacturerForm.sort_order}
                onChange={(event) =>
                  setManufacturerForm((form) => ({ ...form, sort_order: event.target.value }))
                }
              />
            </AdminField>
            <label className="flex items-center gap-2 pt-5 text-sm">
              <input
                type="checkbox"
                checked={Boolean(manufacturerForm.is_active)}
                onChange={(event) =>
                  setManufacturerForm((form) => ({
                    ...form,
                    is_active: event.target.checked ? 1 : 0,
                  }))
                }
              />
              {isAr ? "نشط (يظهر في المقارنة)" : "Active (shown in comparison)"}
            </label>
          </div>
          {manufacturerError && <p className="text-sm text-destructive">{manufacturerError}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setManufacturerDialog(false)}>
              {isAr ? "إلغاء" : "Cancel"}
            </Button>
            <Button
              size="sm"
              onClick={submitManufacturer}
              disabled={createManufacturer.isPending || updateManufacturer.isPending}
            >
              {(createManufacturer.isPending || updateManufacturer.isPending) && (
                <Loader2 className="size-4 animate-spin" />
              )}
              {isAr ? "حفظ" : "Save"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Product form */}
      <Dialog open={productDialog} onOpenChange={setProductDialog}>
        <DialogContent className="max-h-[88vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {editingProduct
                ? isAr
                  ? "تعديل المنتج"
                  : "Edit product"
                : isAr
                  ? "منتج جديد"
                  : "New product"}
            </DialogTitle>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <AdminField label={isAr ? "اسم المنتج بالعربية" : "Arabic product name"}>
              <Input
                value={productForm.name_ar}
                onChange={(event) =>
                  setProductForm((form) => ({ ...form, name_ar: event.target.value }))
                }
              />
            </AdminField>
            <AdminField label={isAr ? "اسم المنتج بالإنجليزية" : "English product name"}>
              <Input
                value={productForm.name_en}
                onChange={(event) =>
                  setProductForm((form) => ({ ...form, name_en: event.target.value }))
                }
              />
            </AdminField>
            <AdminField label={isAr ? "النوع" : "Type"}>
              <select
                className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                value={productForm.product_type}
                onChange={(event) =>
                  setProductForm((form) => ({
                    ...form,
                    product_type: event.target.value as "bar" | "coin",
                  }))
                }
              >
                <option value="bar">{isAr ? "سبيكة" : "Bar"}</option>
                <option value="coin">{isAr ? "عملة/جنيه" : "Coin"}</option>
              </select>
            </AdminField>
            <AdminField label={isAr ? "الوزن (جرام)" : "Weight (g)"}>
              <Input
                type="number"
                min="0"
                step="0.001"
                value={productForm.weight_grams}
                onChange={(event) =>
                  setProductForm((form) => ({ ...form, weight_grams: event.target.value }))
                }
              />
            </AdminField>
            <AdminField label={isAr ? "العيار" : "Karat"}>
              <select
                className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                value={productForm.karat}
                onChange={(event) =>
                  setProductForm((form) => ({ ...form, karat: Number(event.target.value) }))
                }
              >
                {KARATS.map((karat) => (
                  <option key={karat} value={karat}>
                    {karat}K
                  </option>
                ))}
              </select>
            </AdminField>
            <AdminField label={isAr ? "المصنعية (ج.م/جرام)" : "Making charge (EGP/g)"}>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={productForm.making_charge_egp_per_gram}
                onChange={(event) =>
                  setProductForm((form) => ({
                    ...form,
                    making_charge_egp_per_gram: event.target.value,
                  }))
                }
              />
            </AdminField>
            <AdminField label={isAr ? "أو المصنعية كنسبة %" : "Or making charge as %"}>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={productForm.making_charge_percent}
                onChange={(event) =>
                  setProductForm((form) => ({ ...form, making_charge_percent: event.target.value }))
                }
              />
            </AdminField>
            <AdminField label={isAr ? "الاسترداد النقدي %" : "Cashback %"}>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={productForm.cashback_percent}
                onChange={(event) =>
                  setProductForm((form) => ({ ...form, cashback_percent: event.target.value }))
                }
              />
            </AdminField>
            <AdminField label={isAr ? "سعر التجزئة المنشور (ج.م/جرام)" : "Published retail (EGP/g)"}>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={productForm.retail_price_egp_per_gram}
                onChange={(event) =>
                  setProductForm((form) => ({
                    ...form,
                    retail_price_egp_per_gram: event.target.value,
                  }))
                }
              />
            </AdminField>
            <AdminField label={isAr ? "سعر إعادة البيع المنشور (ج.م/جرام)" : "Published buyback (EGP/g)"}>
              <Input
                type="number"
                min="0"
                step="0.01"
                value={productForm.buyback_price_egp_per_gram}
                onChange={(event) =>
                  setProductForm((form) => ({
                    ...form,
                    buyback_price_egp_per_gram: event.target.value,
                  }))
                }
              />
            </AdminField>
            <AdminField label={isAr ? "رابط المصدر" : "Source URL"}>
              <Input
                value={productForm.source_url}
                onChange={(event) =>
                  setProductForm((form) => ({ ...form, source_url: event.target.value }))
                }
                dir="ltr"
                placeholder="https://"
              />
            </AdminField>
            <AdminField label={isAr ? "تاريخ التحقق" : "Verification date"}>
              <Input
                type="date"
                value={productForm.verified_at}
                onChange={(event) =>
                  setProductForm((form) => ({ ...form, verified_at: event.target.value }))
                }
              />
            </AdminField>
            <AdminField label={isAr ? "حالة التحقق" : "Verification status"}>
              <select
                className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 dark:bg-input/30"
                value={productForm.verification_status}
                onChange={(event) =>
                  setProductForm((form) => ({
                    ...form,
                    verification_status: event.target.value as ProductForm["verification_status"],
                  }))
                }
              >
                <option value="unverified">{isAr ? "غير موثّق" : "Unverified"}</option>
                <option value="verified">{isAr ? "موثّق" : "Verified"}</option>
                <option value="outdated">{isAr ? "قديم" : "Outdated"}</option>
              </select>
            </AdminField>
            <AdminField label={isAr ? "الترتيب" : "Sort order"}>
              <Input
                type="number"
                min="0"
                value={productForm.sort_order}
                onChange={(event) =>
                  setProductForm((form) => ({ ...form, sort_order: event.target.value }))
                }
              />
            </AdminField>
            <AdminField label={isAr ? "شروط بالعربية" : "Arabic conditions"}>
              <Textarea
                value={productForm.conditions_ar}
                onChange={(event) =>
                  setProductForm((form) => ({ ...form, conditions_ar: event.target.value }))
                }
                rows={2}
              />
            </AdminField>
            <AdminField label={isAr ? "شروط بالإنجليزية" : "English conditions"}>
              <Textarea
                value={productForm.conditions_en}
                onChange={(event) =>
                  setProductForm((form) => ({ ...form, conditions_en: event.target.value }))
                }
                rows={2}
              />
            </AdminField>
            <AdminField label={isAr ? "ملاحظات بالعربية" : "Arabic notes"} className="sm:col-span-2">
              <Textarea
                value={productForm.notes_ar}
                onChange={(event) =>
                  setProductForm((form) => ({ ...form, notes_ar: event.target.value }))
                }
                rows={2}
              />
            </AdminField>
            <AdminField label={isAr ? "ملاحظات بالإنجليزية" : "English notes"} className="sm:col-span-2">
              <Textarea
                value={productForm.notes_en}
                onChange={(event) =>
                  setProductForm((form) => ({ ...form, notes_en: event.target.value }))
                }
                rows={2}
              />
            </AdminField>
            <label className="flex items-center gap-2 pt-5 text-sm">
              <input
                type="checkbox"
                checked={Boolean(productForm.is_public)}
                onChange={(event) =>
                  setProductForm((form) => ({
                    ...form,
                    is_public: event.target.checked ? 1 : 0,
                  }))
                }
              />
              {isAr ? "منشور في الصفحة العامة" : "Published on the public page"}
            </label>
          </div>
          {productError && <p className="text-sm text-destructive">{productError}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setProductDialog(false)}>
              {isAr ? "إلغاء" : "Cancel"}
            </Button>
            <Button
              size="sm"
              onClick={submitProduct}
              disabled={productsApi.createProduct.isPending || productsApi.updateProduct.isPending}
            >
              {(productsApi.createProduct.isPending || productsApi.updateProduct.isPending) && (
                <Loader2 className="size-4 animate-spin" />
              )}
              {isAr ? "حفظ" : "Save"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete manufacturer */}
      <Dialog
        open={Boolean(deleteManufacturerTarget)}
        onOpenChange={(open) => !open && setDeleteManufacturerTarget(null)}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{isAr ? "حذف المصنّع؟" : "Delete manufacturer?"}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {isAr
              ? "سيُحذف المصنّع وكل منتجاته نهائيًا. لا يمكن التراجع."
              : "The manufacturer and all its products will be permanently deleted. This cannot be undone."}
          </p>
          {deleteError && <p className="text-sm text-destructive">{deleteError}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setDeleteManufacturerTarget(null)}>
              {isAr ? "إلغاء" : "Cancel"}
            </Button>
            <Button variant="destructive" size="sm" disabled={deleting} onClick={confirmDeleteManufacturer}>
              {deleting && <Loader2 className="size-4 animate-spin" />}
              {isAr ? "حذف" : "Delete"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete product */}
      <Dialog
        open={Boolean(deleteProductTarget)}
        onOpenChange={(open) => !open && setDeleteProductTarget(null)}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{isAr ? "حذف المنتج؟" : "Delete product?"}</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {isAr
              ? "سيُحذف هذا المنتج ورسومه نهائيًا. لا يمكن التراجع."
              : "This product and its fees will be permanently deleted. This cannot be undone."}
          </p>
          {deleteError && <p className="text-sm text-destructive">{deleteError}</p>}
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="sm" onClick={() => setDeleteProductTarget(null)}>
              {isAr ? "إلغاء" : "Cancel"}
            </Button>
            <Button variant="destructive" size="sm" disabled={deleting} onClick={confirmDeleteProduct}>
              {deleting && <Loader2 className="size-4 animate-spin" />}
              {isAr ? "حذف" : "Delete"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function serverError(error: unknown): string {
  const response = (error as { response?: { data?: { error?: string } } }).response;
  return response?.data?.error || (error as Error)?.message || "Request failed";
}

function AdminField({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={cn("flex flex-col gap-1.5", className)}>
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

