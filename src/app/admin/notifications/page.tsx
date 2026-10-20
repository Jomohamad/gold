"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Bell, Plus, Trash2, Edit2, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import api from "@/lib/api";
import { useLanguage } from "@/contexts/language-context";
import { cn } from "@/lib/utils";

type NotificationType = "new" | "update" | "warning" | "general";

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
}

const TYPE_LABELS: Record<NotificationType, { ar: string; en: string; cls: string }> = {
  new: { ar: "جديد", en: "New", cls: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/40" },
  update: { ar: "تحديث", en: "Update", cls: "bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/40" },
  warning: { ar: "تحذير", en: "Warning", cls: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/40" },
  general: { ar: "عام", en: "General", cls: "bg-muted text-muted-foreground border-border" },
};

export default function AdminNotificationsPage() {
  const { lang } = useLanguage();
  const qc = useQueryClient();
  const isAr = lang === "ar";

  const { data, isLoading } = useQuery<{ notifications: Notification[] }>({
    queryKey: ["admin-notifications"],
    queryFn: async () => (await api.get("/api/admin/notifications")).data,
  });

  const [editing, setEditing] = useState<Notification | null>(null);
  const [form, setForm] = useState({
    title_ar: "",
    title_en: "",
    body_ar: "",
    body_en: "",
    type: "general" as NotificationType,
    is_published: false,
  });

  const createMutation = useMutation({
    mutationFn: async (payload: typeof form) => (await api.post("/api/admin/notifications", payload)).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-notifications"] });
      resetForm();
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, payload }: { id: number; payload: Partial<typeof form> }) =>
      (await api.patch(`/api/admin/notifications/${id}`, payload)).data,
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["admin-notifications"] });
      resetForm();
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => (await api.delete(`/api/admin/notifications/${id}`)).data,
    onSuccess: () => qc.invalidateQueries({ queryKey: ["admin-notifications"] }),
  });

  const resetForm = () => {
    setEditing(null);
    setForm({
      title_ar: "",
      title_en: "",
      body_ar: "",
      body_en: "",
      type: "general",
      is_published: false,
    });
  };

  const startEdit = (n: Notification) => {
    setEditing(n);
    setForm({
      title_ar: n.title_ar,
      title_en: n.title_en,
      body_ar: n.body_ar,
      body_en: n.body_en,
      type: n.type,
      is_published: n.is_published === 1,
    });
  };

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.title_ar.trim() || !form.title_en.trim()) return;
    if (editing) {
      updateMutation.mutate({ id: editing.id, payload: form });
    } else {
      createMutation.mutate(form);
    }
  };

  const items = data?.notifications ?? [];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold tracking-tight">
            <Bell className="size-6 text-gold" />
            {isAr ? "إشعارات الموقع" : "Site Notifications"}
          </h1>
          <p className="text-muted-foreground">
            {isAr ? "أضف تنبيهات، جديد، تحديث أو تحذير بالعربية والإنجليزية ويظهر حسب لغة الزائر" : "Add alerts in Arabic and English. They appear to visitors in their site language."}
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
                <label className="text-sm font-medium">{isAr ? "العنوان بالعربية" : "Title (Arabic)"}</label>
                <Input value={form.title_ar} onChange={(e) => setForm((f) => ({ ...f, title_ar: e.target.value }))} required />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">{isAr ? "العنوان بالإنجليزية" : "Title (English)"}</label>
                <Input value={form.title_en} onChange={(e) => setForm((f) => ({ ...f, title_en: e.target.value }))} required />
              </div>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <label className="text-sm font-medium">{isAr ? "النص بالعربية" : "Body (Arabic)"}</label>
                <Textarea value={form.body_ar} onChange={(e) => setForm((f) => ({ ...f, body_ar: e.target.value }))} rows={4} />
              </div>
              <div className="space-y-2">
                <label className="text-sm font-medium">{isAr ? "النص بالإنجليزية" : "Body (English)"}</label>
                <Textarea value={form.body_en} onChange={(e) => setForm((f) => ({ ...f, body_en: e.target.value }))} rows={4} />
              </div>
            </div>
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <label className="text-sm font-medium">{isAr ? "نوع الإشعار" : "Type"}</label>
                <select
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
              <div className="flex items-center gap-2 pt-6">
                <input
                  id="pub"
                  type="checkbox"
                  checked={form.is_published}
                  onChange={(e) => setForm((f) => ({ ...f, is_published: e.target.checked }))}
                  className="size-4 rounded border-border"
                />
                <label htmlFor="pub" className="text-sm font-medium">{isAr ? "نشر الإشعار" : "Publish"}</label>
              </div>
            </div>
            <div className="flex gap-2">
              <Button type="submit" disabled={createMutation.isPending || updateMutation.isPending}>
                {editing ? (isAr ? "حفظ التعديلات" : "Save changes") : (isAr ? "إضافة" : "Add")}
              </Button>
              {editing && (
                <Button type="button" variant="outline" onClick={resetForm}>
                  {isAr ? "إلغاء" : "Cancel"}
                </Button>
              )}
            </div>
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
          ) : items.length === 0 ? (
            <p className="text-muted-foreground">{isAr ? "لا توجد إشعارات بعد" : "No notifications yet"}</p>
          ) : (
            <div className="space-y-3">
              {items.map((n) => {
                const tlabel = TYPE_LABELS[n.type];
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
                      <Button size="sm" variant="outline" onClick={() => startEdit(n)}>
                        <Edit2 className="size-4" />
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          updateMutation.mutate({ id: n.id, payload: { is_published: n.is_published !== 1 } });
                        }}
                      >
                        {n.is_published === 1 ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                      </Button>
                      <Button size="sm" variant="destructive" onClick={() => deleteMutation.mutate(n.id)}>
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
