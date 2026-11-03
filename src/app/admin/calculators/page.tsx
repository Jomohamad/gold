"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { Calculator, Eye, EyeOff, Loader2 } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { CALCULATORS, type CalculatorDef } from "@/lib/calculators";
import { useAdminSettings } from "@/hooks/use-gold";
import { useLanguage } from "@/contexts/language-context";

function CalcToggle({ enabled, onToggle }: { enabled: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      onClick={onToggle}
      className={
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 " +
        (enabled ? "bg-emerald-500" : "bg-muted border border-border")
      }
    >
      <span
        className={
          "absolute start-1 top-0.5 size-4 rounded-full bg-white shadow-sm transition-transform duration-200 " +
          (enabled ? "ltr:translate-x-5 rtl:-translate-x-5" : "translate-x-0")
        }
      />
    </button>
  );
}

export default function AdminCalculatorsPage() {
  const { t } = useLanguage();
  const { data: settings, isLoading, updateSettings } = useAdminSettings();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="size-6 animate-spin text-[var(--apple-blue)]" />
      </div>
    );
  }

  const handleToggle = (def: CalculatorDef) => {
    const enabled = (settings?.[def.setting] ?? "1") !== "0";
    void updateSettings.mutate({ [def.setting]: enabled ? "0" : "1" });
  };

  return (
    <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex flex-col gap-6">
      <div>
        <h1 className="text-[21px] leading-snug font-semibold tracking-[-0.02em] text-foreground">{t("admin.calculators.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("admin.calculators.subtitle")}</p>
      </div>

      <div className="flex flex-col gap-3">
        {CALCULATORS.map((def, i) => {
          const enabled = (settings?.[def.setting] ?? "1") !== "0";
          return (
            <motion.div key={def.slug} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.04 }}>
              <Card className="border-border bg-card backdrop-blur-sm">
                <CardContent className="flex items-center justify-between gap-4 p-4">
                  <div className="flex items-center gap-3">
                    <div className="flex size-9 items-center justify-center rounded-full bg-secondary">
                      <Calculator className="size-4 text-[var(--apple-blue)]" />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-foreground">{t(def.titleKey)}</p>
                      <p className="text-[11px] text-muted-foreground">{t(def.tabKey)}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <span className={"flex items-center gap-1 text-xs " + (enabled ? "text-emerald-400" : "text-muted-foreground")}>
                      {enabled ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
                      {enabled ? t("admin.common.visible") : t("admin.common.hidden")}
                    </span>
                    <CalcToggle enabled={enabled} onToggle={() => handleToggle(def)} />
                    {updateSettings.isPending && <Loader2 className="size-3.5 animate-spin text-muted-foreground" />}
                  </div>
                </CardContent>
              </Card>
            </motion.div>
          );
        })}
      </div>

      <Link href="/calculators" className="w-fit text-xs font-medium text-[var(--apple-blue)] hover:underline">
        {t("admin.calculators.viewPage")}
      </Link>
    </motion.div>
  );
}