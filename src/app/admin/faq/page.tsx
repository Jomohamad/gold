"use client";

import { useMemo, useState } from "react";
import { motion } from "framer-motion";
import toast from "react-hot-toast";
import {
  ArrowDown,
  ArrowUp,
  HelpCircle,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Save,
  Trash2,
  Users,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { FAQ_AUDIENCE_META, FAQ_CATEGORY_META, faqAudienceLabel, faqCategoryLabel } from "@/lib/faq";
import { useAdminFaq, type FaqEntry, type FaqEntryInput } from "@/hooks/use-gold";
import { useLanguage } from "@/contexts/language-context";

const EMPTY: FaqEntryInput = {
  question_ar: "",
  question_en: "",
  answer_ar: "",
  answer_en: "",
  category: "gold_prices",
  is_active: 1,
  audience: "public",
  alternates_json: "[]",
};

const TEXTAREA =
  "w-full rounded-lg border border-input bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none dark:bg-input/30";

/** Reads the safe, specific message the API returns, or falls back. */
function apiMessage(error: unknown, fallback: string): string {
  return (
    (error as { response?: { data?: { error?: string } } } | null)?.response?.data?.error || fallback
  );
}

/**
 * Admin -> FAQ.
 *
 * Entries are stored in the `faq_items` table and rendered by the public /faq
 * page. Every action performs a real write through /api/admin/faq and the list
 * is then re-read from the server, so this screen never claims a change that did
 * not persist.
 */
export default function AdminFaqPage() {
  const { lang } = useLanguage();
  const isAr = lang === "ar";
  const { data, isLoading, isError, saveFaq, deleteFaq, reorderFaq } = useAdminFaq();

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<FaqEntry | null>(null);
  const [form, setForm] = useState<FaqEntryInput>(EMPTY);
  const [confirmDelete, setConfirmDelete] = useState<FaqEntry | null>(null);

  const items = useMemo(() => data?.items ?? [], [data?.items]);

  const grouped = useMemo(() => {
    const map = new Map<string, FaqEntry[]>();
    for (const item of items) {
      const list = map.get(item.category) ?? [];
      list.push(item);
      map.set(item.category, list);
    }
    return [...map.entries()].map(([category, list]) => ({
      category,
      items: [...list].sort((a, b) => a.sort_order - b.sort_order || a.id - b.id),
    }));
  }, [items]);

  function openAdd() {
    setEditing(null);
    setForm(EMPTY);
    setShowForm(true);
  }

  function openEdit(item: FaqEntry) {
    setEditing(item);
    setForm({
      question_ar: item.question_ar,
      question_en: item.question_en,
      answer_ar: item.answer_ar,
      answer_en: item.answer_en,
      category: item.category,
      is_active: item.is_active,
      audience: item.audience,
      alternates_json: item.alternates_json ?? "[]",
    });
    setShowForm(true);
  }

  async function handleSubmit() {
    try {
      await saveFaq.mutateAsync({ id: editing?.id, values: form });
      setShowForm(false);
      toast.success(isAr ? "تم الحفظ" : "Saved");
    } catch (error) {
      toast.error(apiMessage(error, isAr ? "تعذر الحفظ" : "Could not save"));
    }
  }

  async function toggleActive(item: FaqEntry) {
    try {
      await saveFaq.mutateAsync({
        id: item.id,
        values: {
          question_ar: item.question_ar,
          question_en: item.question_en,
          answer_ar: item.answer_ar,
          answer_en: item.answer_en,
          category: item.category,
          sort_order: item.sort_order,
          is_active: item.is_active === 1 ? 0 : 1,
          audience: item.audience,
          alternates_json: item.alternates_json ?? "[]",
        },
      });
    } catch (error) {
      toast.error(apiMessage(error, isAr ? "تعذر تغيير الحالة" : "Could not change the status"));
    }
  }

  /** Switches an entry between public and internal without touching its copy. */
  async function toggleAudience(item: FaqEntry) {
    try {
      await saveFaq.mutateAsync({
        id: item.id,
        values: {
          question_ar: item.question_ar,
          question_en: item.question_en,
          answer_ar: item.answer_ar,
          answer_en: item.answer_en,
          category: item.category,
          sort_order: item.sort_order,
          is_active: item.is_active,
          audience: item.audience === "internal" ? "public" : "internal",
          alternates_json: item.alternates_json ?? "[]",
        },
      });
    } catch (error) {
      toast.error(apiMessage(error, isAr ? "تعذر تغيير الظهور" : "Could not change visibility"));
    }
  }

  async function remove(item: FaqEntry) {
    try {
      await deleteFaq.mutateAsync(item.id);
      setConfirmDelete(null);
      toast.success(isAr ? "تم الحذف" : "Deleted");
    } catch (error) {
      toast.error(apiMessage(error, isAr ? "تعذر الحذف" : "Could not delete"));
    }
  }

  /** Moves an item one slot up or down inside its category and persists the order. */
  async function move(item: FaqEntry, direction: -1 | 1) {
    const siblings = items
      .filter((i) => i.category === item.category)
      .sort((a, b) => a.sort_order - b.sort_order || a.id - b.id);
    const index = siblings.findIndex((i) => i.id === item.id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= siblings.length) return;

    const reordered = [...siblings];
    [reordered[index], reordered[target]] = [reordered[target], reordered[index]];

    try {
      await reorderFaq.mutateAsync(reordered.map((i) => i.id));
    } catch (error) {
      toast.error(apiMessage(error, isAr ? "تعذر تغيير الترتيب" : "Could not change the order"));
    }
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="size-6 animate-spin text-[var(--apple-blue)]" />
      </div>
    );
  }

  if (isError) {
    return (
      <Card className="border-destructive/40">
        <CardContent className="space-y-1 py-10 text-center">
          <p className="text-sm font-medium text-destructive">
            {isAr ? "تعذر تحميل الأسئلة الشائعة" : "Could not load the questions"}
          </p>
          <Button variant="outline" size="sm" onClick={openAdd}>
            {isAr ? "إضافة سؤال" : "Add a question"}
          </Button>
        </CardContent>
      </Card>
    );
  }

  const activeCount = items.filter((i) => i.is_active === 1).length;
  const internalCount = items.filter((i) => i.audience === "internal").length;
  const saving = saveFaq.isPending || deleteFaq.isPending || reorderFaq.isPending;

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col gap-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-full bg-secondary">
            <HelpCircle className="size-5 text-[var(--apple-blue)]" />
          </div>
          <div>
            <h1 className="text-[21px] leading-snug font-semibold tracking-[-0.02em] text-foreground">{isAr ? "الأسئلة الشائعة" : "FAQ"}</h1>
            <p className="text-sm text-muted-foreground">
              {isAr
                ? "الأسئلة التي تظهر في صفحة الأسئلة الشائعة للزوار."
                : "The questions visitors see on the public FAQ page."}
            </p>
          </div>
        </div>
        <Button size="sm" onClick={openAdd} className="gap-1.5">
          <Plus className="size-3.5" />
          {isAr ? "إضافة سؤال" : "Add question"}
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Badge variant="secondary" className="text-[10px]">
          {isAr ? `${items.length} سؤال` : `${items.length} questions`}
        </Badge>
        <Badge
          variant="secondary"
          className="border-emerald-500/40 bg-emerald-500/10 text-[10px] text-emerald-400"
        >
          {isAr ? `${activeCount} ظاهر` : `${activeCount} visible`}
        </Badge>
        {internalCount > 0 ? (
          <Badge
            variant="secondary"
            className="border-amber-500/40 bg-amber-500/10 text-[10px] text-amber-400"
          >
            {isAr ? `${internalCount} داخلي` : `${internalCount} internal`}
          </Badge>
        ) : null}
        <span>
          {isAr
            ? "المعطّل يبقى محفوظاً ولا يظهر. الداخلي لا يظهر للزوار إطلاقاً."
            : "Disabled entries stay saved but hidden. Internal entries are never shown to visitors."}
        </span>
      </div>

      {items.length === 0 ? (
        <Card className="border-border">
          <CardContent className="flex flex-col items-center justify-center py-16 text-center">
            <HelpCircle className="mb-3 size-8 text-muted-foreground/40" />
            <p className="text-sm text-muted-foreground">
              {isAr ? "لا توجد أسئلة بعد." : "No questions yet."}
            </p>
            <Button size="sm" className="mt-4" onClick={openAdd}>
              <Plus className="size-3.5" />
              {isAr ? "إضافة أول سؤال" : "Add the first question"}
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-5">
          {grouped.map((group) => (
            <Card key={group.category} className="border-border">
              <CardHeader className="pb-3">
                <CardTitle className="text-sm font-semibold text-[var(--apple-blue)]">
                  {faqCategoryLabel(group.category, isAr ? "ar" : "en")}
                </CardTitle>
              </CardHeader>
              <CardContent className="flex flex-col gap-2">
                {group.items.map((item, index) => (
                  <div
                    key={item.id}
                    className={
                      "flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5 " +
                      (item.is_active === 1 ? "bg-card" : "bg-muted/20 opacity-70")
                    }
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-sm font-medium text-foreground">
                          {item.question_ar || item.question_en}
                        </p>
                        <Badge
                          variant="secondary"
                          className={
                            "shrink-0 text-[10px] " +
                            (item.audience === "internal"
                              ? "border-amber-500/40 bg-amber-500/10 text-amber-400"
                              : "border-sky-500/40 bg-sky-500/10 text-sky-400")
                          }
                        >
                          {faqAudienceLabel(item.audience, isAr ? "ar" : "en")}
                        </Badge>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-muted-foreground" dir="ltr">
                        {item.question_en || item.question_ar}
                      </p>
                    </div>

                    <div className="flex items-center gap-1">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={isAr ? "تحريك للأعلى" : "Move up"}
                        disabled={saving || index === 0}
                        onClick={() => void move(item, -1)}
                      >
                        <ArrowUp className="size-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={isAr ? "تحريك للأسفل" : "Move down"}
                        disabled={saving || index === group.items.length - 1}
                        onClick={() => void move(item, 1)}
                      >
                        <ArrowDown className="size-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        disabled={saving}
                        onClick={() => void toggleActive(item)}
                      >
                        {item.is_active === 1 ? (
                          <span className="text-[11px] text-emerald-400">
                            {isAr ? "ظاهر" : "Visible"}
                          </span>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">
                            {isAr ? "مخفي" : "Hidden"}
                          </span>
                        )}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={isAr ? "تغيير الجهة" : "Change audience"}
                        title={
                          item.audience === "internal"
                            ? isAr
                              ? "تحويل إلى عام"
                              : "Make public"
                            : isAr
                              ? "تحويل إلى داخلي"
                              : "Make internal"
                        }
                        disabled={saving}
                        onClick={() => void toggleAudience(item)}
                      >
                        {item.audience === "internal" ? (
                          <Lock className="size-3.5 text-amber-400" />
                        ) : (
                          <Users className="size-3.5 text-sky-400" />
                        )}
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={isAr ? "تعديل" : "Edit"}
                        onClick={() => openEdit(item)}
                      >
                        <Pencil className="size-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={isAr ? "حذف" : "Delete"}
                        className="text-destructive hover:text-destructive"
                        disabled={saving}
                        onClick={() => setConfirmDelete(item)}
                      >
                        <Trash2 className="size-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Dialog open={showForm} onOpenChange={setShowForm}>
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {editing
                ? isAr
                  ? "تعديل السؤال"
                  : "Edit question"
                : isAr
                  ? "سؤال جديد"
                  : "New question"}
            </DialogTitle>
          </DialogHeader>

          <div className="flex flex-col gap-4">
            <div className="grid gap-3 md:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">
                  {isAr ? "التصنيف" : "Category"}
                </label>
                <select
                  value={form.category}
                  onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                  className="flex h-10 w-full rounded-lg border border-input bg-background px-2.5 text-sm text-foreground outline-none focus-visible:border-ring dark:bg-input/30"
                >
                  {FAQ_CATEGORY_META.map((c) => (
                    <option key={c.key} value={c.key}>
                      {isAr ? c.ar : c.en}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground">
                  {isAr ? "الجهة المستهدفة" : "Audience"}
                </label>
                <select
                  value={form.audience ?? "public"}
                  onChange={(e) => setForm((f) => ({ ...f, audience: e.target.value }))}
                  className="flex h-10 w-full rounded-lg border border-input bg-background px-2.5 text-sm text-foreground outline-none focus-visible:border-ring dark:bg-input/30"
                >
                  {FAQ_AUDIENCE_META.map((a) => (
                    <option key={a.key} value={a.key}>
                      {isAr ? a.ar : a.en}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-muted-foreground">
                  {isAr
                    ? FAQ_AUDIENCE_META.find((a) => a.key === (form.audience ?? "public"))
                        ?.descriptionAr
                    : FAQ_AUDIENCE_META.find((a) => a.key === (form.audience ?? "public"))
                        ?.descriptionEn}
                </p>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground" dir="rtl">
                  السؤال بالعربية
                </label>
                <textarea
                  dir="rtl"
                  rows={2}
                  value={form.question_ar}
                  onChange={(e) => setForm((f) => ({ ...f, question_ar: e.target.value }))}
                  className={TEXTAREA}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground" dir="ltr">
                  Question (English)
                </label>
                <textarea
                  dir="ltr"
                  rows={2}
                  value={form.question_en}
                  onChange={(e) => setForm((f) => ({ ...f, question_en: e.target.value }))}
                  className={TEXTAREA}
                />
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground" dir="rtl">
                  الإجابة بالعربية
                </label>
                <textarea
                  dir="rtl"
                  rows={7}
                  value={form.answer_ar}
                  onChange={(e) => setForm((f) => ({ ...f, answer_ar: e.target.value }))}
                  className={TEXTAREA}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label className="text-xs font-medium text-muted-foreground" dir="ltr">
                  Answer (English)
                </label>
                <textarea
                  dir="ltr"
                  rows={7}
                  value={form.answer_en}
                  onChange={(e) => setForm((f) => ({ ...f, answer_en: e.target.value }))}
                  className={TEXTAREA}
                />
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-muted-foreground">
                {isAr
                  ? "بدائل صياغة السؤال (JSON array — تساعد الأتمتة على المطابقة)"
                  : "Alternate phrasings (JSON array — helps automation match)"}
              </label>
              <textarea
                dir="ltr"
                rows={2}
                value={form.alternates_json ?? "[]"}
                onChange={(e) => setForm((f) => ({ ...f, alternates_json: e.target.value }))}
                placeholder='["alternative question 1", "alternative question 2"]'
                className={TEXTAREA}
              />
            </div>

            <label className="flex items-center gap-2 text-sm text-foreground">
              <input
                type="checkbox"
                checked={form.is_active === 1}
                onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked ? 1 : 0 }))}
                className="size-4 accent-[var(--apple-pricing-blue)]"
              />
              {isAr ? "ظاهر للزوار (للأسئلة العامة)" : "Visible to visitors (public entries)"}
            </label>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowForm(false)}>
              <X className="size-3.5" />
              {isAr ? "إلغاء" : "Cancel"}
            </Button>
            <Button onClick={() => void handleSubmit()} disabled={saveFaq.isPending}>
              {saveFaq.isPending ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Save className="size-3.5" />
              )}
              {isAr ? "حفظ" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={confirmDelete !== null} onOpenChange={(open) => !open && setConfirmDelete(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {isAr ? "تأكيد حذف السؤال" : "Confirm deleting the question"}
            </DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            {isAr ? "سيتم حذف السؤال نهائياً ولا يمكن التراجع. " : "This permanently removes the question. "}
            <span className="font-medium text-foreground">
              {confirmDelete?.question_ar || confirmDelete?.question_en}
            </span>
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDelete(null)}>
              {isAr ? "إلغاء" : "Cancel"}
            </Button>
            <Button
              variant="destructive"
              disabled={deleteFaq.isPending}
              onClick={() => confirmDelete && void remove(confirmDelete)}
            >
              {deleteFaq.isPending ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Trash2 className="size-3.5" />
              )}
              {isAr ? "حذف" : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </motion.div>
  );
}
