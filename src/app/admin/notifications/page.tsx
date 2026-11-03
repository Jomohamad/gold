"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  Plus,
  Trash2,
  Edit2,
  Eye,
  EyeOff,
  Send,
  BellOff,
  Users,
  UserRound,
  Globe2,
  AlertCircle,
} from "lucide-react";
import toast from "react-hot-toast";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import api from "@/lib/api";
import { useLanguage } from "@/contexts/language-context";
import { cn } from "@/lib/utils";

type NotificationType = "new" | "update" | "warning" | "general";
type Audience = "all" | "members" | "guests";
type DeliveryStatus =
  | "not_requested"
  | "queued"
  | "sent"
  | "partial"
  | "failed"
  | "no_subscribers";

interface Notification {
  id: number;
  title_ar: string;
  title_en: string;
  body_ar: string;
  body_en: string;
  type: NotificationType;
  is_published: number;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  audience: Audience;
  send_push: number;
  push_sent: number;
  push_failed: number;
  delivery_status: DeliveryStatus;
  delivered_at: string | null;
}

const TYPE_LABELS: Record<NotificationType, { ar: string; en: string; cls: string }> = {
  new: { ar: "جديد", en: "New", cls: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/40" },
  update: { ar: "تحديث", en: "Update", cls: "bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/40" },
  warning: { ar: "تحذير", en: "Warning", cls: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/40" },
  general: { ar: "عام", en: "General", cls: "bg-muted text-muted-foreground border-border" },
};

const AUDIENCE_LABELS: Record<Audience, { ar: string; en: string; icon: typeof Users }> = {
  all: { ar: "الجميع", en: "Everyone", icon: Globe2 },
  members: { ar: "الأعضاء المسجلون", en: "Signed-in members", icon: UserRound },
  guests: { ar: "الزوار", en: "Guests", icon: Users },
};

const DELIVERY_LABELS: Record<DeliveryStatus, { ar: string; en: string; cls: string }> = {
  not_requested: { ar: "بدون إشعار خارجي", en: "No push requested", cls: "border-border text-muted-foreground" },
  queued: { ar: "في الانتظار", en: "Queued", cls: "border-sky-500/40 text-sky-500" },
  sent: { ar: "تم الإرسال", en: "Sent", cls: "border-emerald-500/40 text-emerald-500" },
  partial: { ar: "إرسال جزئي", en: "Partly sent", cls: "border-amber-500/40 text-amber-500" },
  failed: { ar: "فشل الإرسال", en: "Push failed", cls: "border-destructive/40 text-destructive" },
  no_subscribers: { ar: "لا توجد أجهزة مشتركة", en: "No subscribed devices", cls: "border-border text-muted-foreground" },
};

const EMPTY_FORM = {
  title_ar: "",
  title_en: "",
  body_ar: "",
  body_en: "",
  type: "general" as NotificationType,
  is_published: false,
  audience: "all" as Audience,
  send_push: false,
};

export default function AdminNotificationsPage() {
  const { lang } = useLanguage();
  const qc = useQueryClient();
  const isAr = lang === "ar";

  const { data, isLoading, isError, error } = useQuery<{ notifications: Notification[] }>({
    queryKey: ["admin-notifications"],
    // api already has baseURL "/api"; adding it here produced /api/api/... and 404s.
    queryFn: async () => (await api.get("/admin/notifications")).data,
  });

  const [editing, setEditing] = useState<Notification | null>(null);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [formError, setFormError] = useState("");

  const resetForm = () => {
    setEditing(null);
    setForm({ ...EMPTY_FORM });
    setFormError("");
  };

  const createMutation = useMutation({
    mutationFn: async (payload: typeof form) => (await api.post("/admin/notifications", payload)).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-notifications"] });
      qc.invalidateQueries({ queryKey: ["notifications"] });
      resetForm();
      toast.success(isAr ? "تم حفظ الإشعار" : "Notification saved");
    },
    onError: (err: Error) => {
      setFormError(err.message || (isAr ? "تعذر حفظ الإشعار" : "Could not save the notification"));
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, payload }: { id: number; payload: Partial<typeof form> }) =>
      (await api.patch(`/admin/notifications/${id}`, payload)).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-notifications"] });
      qc.invalidateQueries({ queryKey: ["notifications"] });
      resetForm();
      toast.success(isAr ? "تم تحديث الإشعار" : "Notification updated");
    },
    onError: (err: Error) => {
      setFormError(err.message || (isAr ? "تعذر تحديث الإشعار" : "Could not update the notification"));
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => (await api.delete(`/admin/notifications/${id}`)).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-notifications"] });
      qc.invalidateQueries({ queryKey: ["notifications"] });
      toast.success(isAr ? "تم حذف الإشعار" : "Notification deleted");
    },
    onError: () => toast.error(isAr ? "تعذر حذف الإشعار" : "Could not delete the notification"),
  });

  const startEdit = (n: Notification) => {
    setEditing(n);
    setFormError("");
    setForm({
      title_ar: n.title_ar,
      title_en: n.title_en,
      body_ar: n.body_ar,
      body_en: n.body_en,
      type: n.type,
      is_published: n.is_published === 1,
      audience: n.audience ?? "all",
      send_push: n.send_push === 1,
    });
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");
    if (!form.title_ar.trim() || !form.title_en.trim()) {
      setFormError(isAr ? "العنوان مطلوب بالعربية والإنجليزية." : "A title is required in both languages.");
      return;
    }
    if (editing) {
      updateMutation.mutate({ id: editing.id, payload: form });
    } else {
      createMutation.mutate(form);
    }
  };

  const items = data?.notifications ?? [];
  const saving = createMutation.isPending || updateMutation.isPending;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] tracking-tight">
            <Bell className="size-6 text-[var(--apple-blue)]" />
            {isAr ? "إشعارات الموقع" : "Site Notifications"}
          </h1>
          <p className="text-muted-foreground">
            {isAr
              ? "أنشئ إشعارات ثنائية اللغة، واختر الجمهور، واطلب إشعارًا خارجيًا مع عرض نتيجة الإرسال الحقيقية."
              : "Create bilingual notifications, choose an audience, and optionally request a push with the real delivery result."}
          </p>
        </div>
        {!editing && (
          <Button onClick={() => setEditing({} as Notification)} className="gap-2">
            <Plus className="size-4" />
            {isAr ? "إشعار جديد" : "New notification"}
          </Button>
        )}
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{editing ? (isAr ? "تعديل الإشعار" : "Edit notification") : (isAr ? "إضافة إشعار جديد" : "Add notification")}</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={onSubmit} className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <label className="text-sm font-medium" htmlFor="title_ar">{isAr ? "العنوان بالعربية" : "Title (Arabic)"}</label>
                <Input id="title_ar" value={form.title_ar} onChange={(e) => setForm((f) => ({ ...f, title_ar: e.target.value }))} required maxLength={160} />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium" htmlFor="title_en">{isAr ? "العنوان بالإنجليزية" : "Title (English)"}</label>
                <Input id="title_en" value={form.title_en} onChange={(e) => setForm((f) => ({ ...f, title_en: e.target.value }))} required maxLength={160} />
              </div>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <label className="text-sm font-medium" htmlFor="body_ar">{isAr ? "النص بالعربية" : "Body (Arabic)"}</label>
                <Textarea id="body_ar" value={form.body_ar} onChange={(e) => setForm((f) => ({ ...f, body_ar: e.target.value }))} rows={4} maxLength={2000} />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium" htmlFor="body_en">{isAr ? "النص بالإنجليزية" : "Body (English)"}</label>
                <Textarea id="body_en" value={form.body_en} onChange={(e) => setForm((f) => ({ ...f, body_en: e.target.value }))} rows={4} maxLength={2000} />
              </div>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              <div className="space-y-2">
                <label className="text-sm font-medium" htmlFor="type">{isAr ? "نوع الإشعار" : "Type"}</label>
                <select
                  id="type"
                  className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  value={form.type}
                  onChange={(e) => setForm((f) => ({ ...f, type: e.target.value as NotificationType }))}
                >
                  <option value="general">{isAr ? "عام" : "General"}</option>
                  <option value="new">{isAr ? "جديد" : "New"}</option>
                  <option value="update">{isAr ? "تحديث" : "Update"}</option>
                  <option value="warning">{isAr ? "تحذير" : "Warning"}</option>
                </select>
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium" htmlFor="audience">{isAr ? "الجمهور" : "Audience"}</label>
                <select
                  id="audience"
                  className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  value={form.audience}
                  onChange={(e) => setForm((f) => ({ ...f, audience: e.target.value as Audience }))}
                >
                  <option value="all">{isAr ? "الجميع" : "Everyone"}</option>
                  <option value="members">{isAr ? "الأعضاء المسجلون" : "Signed-in members"}</option>
                  <option value="guests">{isAr ? "الزوار غير المسجلين" : "Guests"}</option>
                </select>
              </div>
              <div className="flex flex-col gap-2 pt-1">
                <label className="flex items-center gap-2 text-sm font-medium">
                  <input
                    id="pub"
                    type="checkbox"
                    checked={form.is_published}
                    onChange={(e) => setForm((f) => ({ ...f, is_published: e.target.checked }))}
                    className="size-4 rounded border-border"
                  />
                  {isAr ? "نشر الإشعار" : "Publish"}
                </label>
                <label className="flex items-center gap-2 text-sm font-medium">
                  <input
                    id="push"
                    type="checkbox"
                    checked={form.send_push}
                    onChange={(e) => setForm((f) => ({ ...f, send_push: e.target.checked }))}
                    className="size-4 rounded border-border"
                    disabled={!form.is_published}
                  />
                  {isAr ? "إرسال إشعار خارجي (Push)" : "Send web push"}
                </label>
              </div>
            </div>

            {formError && (
              <p role="alert" className="flex items-center gap-2 rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                <AlertCircle className="size-4" />
                {formError}
              </p>
            )}

            <div className="flex gap-2">
              <Button type="submit" disabled={saving}>
                {editing ? (isAr ? "حفظ التعديلات" : "Save changes") : (isAr ? "إضافة" : "Add")}
              </Button>
              {editing && (
                <Button type="button" variant="outline" onClick={resetForm}>
                  {isAr ? "إلغاء" : "Cancel"}
                </Button>
              )}
            </div>
            {form.send_push && (
              <p className="text-xs text-muted-foreground">
                {isAr
                  ? "الإشعار الخارجي يُرسل فقط للأجهزة المشتركة في الإشعارات. سيظهر عدد النجاح والفشل في القائمة أدناه."
                  : "Push is only delivered to devices with an active subscription. The real sent/failed counts appear in the list below."}
              </p>
            )}
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{isAr ? "قائمة الإشعارات" : "Notifications list"}</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-muted-foreground">{isAr ? "جاري التحميل..." : "Loading..."}</p>
          ) : isError ? (
            <p role="alert" className="flex items-center gap-2 text-sm text-destructive">
              <AlertCircle className="size-4" />
              {(error as Error)?.message || (isAr ? "تعذر تحميل الإشعارات" : "Could not load notifications")}
            </p>
          ) : items.length === 0 ? (
            <p className="text-muted-foreground">{isAr ? "لا توجد إشعارات بعد" : "No notifications yet"}</p>
          ) : (
            <div className="space-y-3">
              {items.map((n) => {
                const tlabel = TYPE_LABELS[n.type] ?? TYPE_LABELS.general;
                const audience = AUDIENCE_LABELS[n.audience] ?? AUDIENCE_LABELS.all;
                const delivery = DELIVERY_LABELS[n.delivery_status] ?? DELIVERY_LABELS.not_requested;
                const AudienceIcon = audience.icon;
                return (
                  <div key={n.id} className="flex flex-col gap-3 rounded-lg border border-border p-4 md:flex-row md:items-start md:justify-between">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={cn("inline-flex items-center rounded-full border px-2 py-0.5 text-xs", tlabel.cls)}>
                          {isAr ? tlabel.ar : tlabel.en}
                        </span>
                        {n.is_published === 1 ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2 py-0.5 text-xs text-emerald-600 dark:text-emerald-400">
                            <Eye className="size-3" /> {isAr ? "منشور" : "Published"}
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">
                            <EyeOff className="size-3" /> {isAr ? "مخفي" : "Hidden"}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">
                          <AudienceIcon className="size-3" /> {isAr ? audience.ar : audience.en}
                        </span>
                        <span className={cn("inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs", delivery.cls)}>
                          {n.send_push === 1 ? <Send className="size-3" /> : <BellOff className="size-3" />}
                          {isAr ? delivery.ar : delivery.en}
                          {n.send_push === 1 && (n.push_sent > 0 || n.push_failed > 0)
                            ? ` · ${n.push_sent}/${n.push_sent + n.push_failed}`
                            : ""}
                        </span>
                      </div>
                      <div>
                        <p className="font-medium">{isAr ? n.title_ar || n.title_en : n.title_en || n.title_ar}</p>
                        <p className="text-sm text-muted-foreground">{isAr ? n.body_ar || n.body_en : n.body_en || n.body_ar}</p>
                      </div>
                      <p className="text-xs text-muted-foreground">
                        {isAr ? "العربية:" : "AR:"} {n.title_ar} / {n.body_ar} · {isAr ? "الإنجليزية:" : "EN:"} {n.title_en} / {n.body_en}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button size="sm" variant="outline" onClick={() => startEdit(n)} aria-label={isAr ? "تعديل" : "Edit"}>
                        <Edit2 className="size-4" />
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        aria-label={n.is_published === 1 ? (isAr ? "إخفاء" : "Unpublish") : (isAr ? "نشر" : "Publish")}
                        onClick={() => {
                          updateMutation.mutate({ id: n.id, payload: { is_published: n.is_published !== 1 } });
                        }}
                      >
                        {n.is_published === 1 ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                      </Button>
                      <Button size="sm" variant="destructive" aria-label={isAr ? "حذف" : "Delete"} onClick={() => deleteMutation.mutate(n.id)}>
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
