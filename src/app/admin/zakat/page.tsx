"use client";

import { useState } from "react";
import { Loader2, Scale, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { useLanguage } from "@/contexts/language-context";
import { useAdminZakat, type AdminZakatConfig } from "@/hooks/use-admin-zakat";

export default function AdminZakatPage() {
  const { lang } = useLanguage();
  const isAr = lang === "ar";
  const { query, save } = useAdminZakat();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-[28px] leading-[1.1] font-semibold tracking-[-0.02em] text-foreground">
          <Scale className="size-6 text-[var(--apple-blue)]" />
          {isAr ? "إعدادات الزكاة" : "Zakat settings"}
        </h1>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          {isAr
            ? "نصاب الزكاة الافتراضي 85 جرامًا من الذهب الخالص عيار 24 ومقدار الزكاة 2.5%. غيّر القيم فقط عند اعتماد مرجع شرعي موثّق، وأضف ملاحظة توضّح سبب التغيير."
            : "The default nisab is 85 g of pure 24K gold at a 2.5% rate. Only change these values against a documented scholarly reference, and add a note explaining why."}
        </p>
      </div>

      {query.isLoading ? (
        <div className="flex justify-center py-16">
          <Loader2 className="size-6 animate-spin text-[var(--apple-blue)]" />
        </div>
      ) : query.isError || !query.data ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-destructive">
            {isAr ? "تعذّر تحميل إعدادات الزكاة." : "Could not load the Zakat settings."}
          </CardContent>
        </Card>
      ) : (
        <>
          <ZakatConfigForm
            config={query.data.config}
            defaults={query.data.defaults}
            isAr={isAr}
            onSave={async (payload) => {
              await save.mutateAsync(payload);
            }}
            saving={save.isPending}
          />

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <ShieldCheck className="size-4 text-[var(--apple-blue)]" />
                {isAr ? "سجل التغييرات" : "Change history"}
              </CardTitle>
            </CardHeader>
            <CardContent>
              {query.data.history.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  {isAr
                    ? "لم يُسجَّل أي تغيير بعد. القيم الحالية هي الافتراضية."
                    : "No changes recorded yet. The current values are the defaults."}
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-sm">
                    <thead className="text-xs text-muted-foreground">
                      <tr>
                        <th className="py-2 text-start font-medium">{isAr ? "التاريخ" : "Date"}</th>
                        <th className="py-2 text-start font-medium">{isAr ? "النصاب (جرام)" : "Nisab (g)"}</th>
                        <th className="py-2 text-start font-medium">{isAr ? "النسبة" : "Rate"}</th>
                        <th className="py-2 text-start font-medium">{isAr ? "بواسطة" : "Changed by"}</th>
                        <th className="py-2 text-start font-medium">{isAr ? "ملاحظة" : "Note"}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {query.data.history.map((row) => (
                        <tr key={row.id}>
                          <td className="py-2.5 text-muted-foreground" dir="ltr">
                            {row.created_at
                              ? new Date(row.created_at).toLocaleString(isAr ? "ar-EG" : "en-GB")
                              : "—"}
                          </td>
                          <td className="py-2.5 font-medium" dir="ltr">
                            {row.nisab_grams}
                          </td>
                          <td className="py-2.5" dir="ltr">
                            {row.rate_percent}%
                          </td>
                          <td className="py-2.5 text-muted-foreground" dir="ltr">
                            {row.changed_by || "—"}
                          </td>
                          <td className="py-2.5 text-muted-foreground">{row.note || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}

function ZakatConfigForm({
  config,
  defaults,
  isAr,
  onSave,
  saving,
}: {
  config: AdminZakatConfig;
  defaults: { nisab_grams: number; rate_percent: number };
  isAr: boolean;
  onSave: (payload: { nisab_grams: number; rate_percent: number; note: string }) => Promise<void>;
  saving: boolean;
}) {
  const [nisab, setNisab] = useState(String(config.nisabGrams));
  const [rate, setRate] = useState(String(config.ratePercent));
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  const isCustom =
    config.nisabGrams !== defaults.nisab_grams || config.ratePercent !== defaults.rate_percent;

  const submit = async () => {
    setError("");
    setSaved(false);
    const nisabValue = Number(nisab);
    const rateValue = Number(rate);
    if (!Number.isFinite(nisabValue) || nisabValue < 1 || nisabValue > 10_000) {
      setError(isAr ? "أدخل نصابًا بين 1 و10000 جرام." : "Enter a nisab between 1 and 10,000 g.");
      return;
    }
    if (!Number.isFinite(rateValue) || rateValue < 0.1 || rateValue > 100) {
      setError(isAr ? "أدخل نسبة بين 0.1% و100%." : "Enter a rate between 0.1% and 100%.");
      return;
    }
    if (!note.trim()) {
      setError(
        isAr
          ? "أضف ملاحظة توضّح سبب التغيير (تُحفظ في سجل التدقيق)."
          : "Add a note explaining the change (saved to the audit trail)."
      );
      return;
    }
    try {
      await onSave({ nisab_grams: nisabValue, rate_percent: rateValue, note: note.trim() });
      setNote("");
      setSaved(true);
    } catch (saveError) {
      const response = (saveError as { response?: { data?: { error?: string } } }).response;
      setError(response?.data?.error || (saveError as Error).message || "Request failed");
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center gap-2 text-base">
          {isAr ? "النصاب ومقدار الزكاة" : "Nisab and Zakat rate"}
          <Badge variant="outline">
            {isCustom ? (isAr ? "قيمة مخصّصة" : "Custom") : isAr ? "القيمة الافتراضية" : "Default"}
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">
              {isAr ? "النصاب بالجرام (ذهب خالص 24)" : "Nisab in grams (pure 24K)"}
            </span>
            <Input
              type="number"
              min="1"
              max="10000"
              step="0.0001"
              value={nisab}
              onChange={(event) => setNisab(event.target.value)}
              dir="ltr"
            />
            <span className="text-[11px] text-muted-foreground">
              {isAr
                ? `الافتراضي: ${defaults.nisab_grams} جرام`
                : `Default: ${defaults.nisab_grams} g`}
            </span>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-xs font-medium text-muted-foreground">
              {isAr ? "مقدار الزكاة %" : "Zakat rate %"}
            </span>
            <Input
              type="number"
              min="0.1"
              max="100"
              step="0.0001"
              value={rate}
              onChange={(event) => setRate(event.target.value)}
              dir="ltr"
            />
            <span className="text-[11px] text-muted-foreground">
              {isAr ? `الافتراضي: ${defaults.rate_percent}%` : `Default: ${defaults.rate_percent}%`}
            </span>
          </label>
        </div>
        <label className="flex flex-col gap-1.5">
          <span className="text-xs font-medium text-muted-foreground">
            {isAr ? "سبب التغيير (مطلوب)" : "Reason for the change (required)"}
          </span>
          <Textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            rows={2}
            maxLength={500}
            placeholder={
              isAr
                ? "مثال: تحديث النصاب وفق قرار دار الإفتاء بتاريخ ..."
                : "e.g. Nisab updated per the Dar al-Ifta decision dated ..."
            }
          />
        </label>
        {config.updatedAt && (
          <p className="text-[11px] text-muted-foreground" dir="auto">
            {isAr ? "آخر تحديث: " : "Last updated: "}
            <span dir="ltr">{new Date(config.updatedAt).toLocaleString(isAr ? "ar-EG" : "en-GB")}</span>
            {config.updatedBy ? ` — ${config.updatedBy}` : ""}
          </p>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
        {saved && (
          <p className="text-sm text-emerald-500">
            {isAr ? "تم حفظ الإعدادات وإضافتها للسجل." : "Settings saved and added to the history."}
          </p>
        )}
        <div className="flex justify-end">
          <Button size="sm" onClick={submit} disabled={saving}>
            {saving && <Loader2 className="size-4 animate-spin" />}
            {isAr ? "حفظ الإعدادات" : "Save settings"}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
