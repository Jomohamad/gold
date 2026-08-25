"use client";

import { Input } from "@/components/ui/input";
import { useLanguage } from "@/contexts/language-context";
import type { BlockMode } from "@/types";

export function toLocalInput(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "";
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
export function BlockingFields({
  mode,
  start,
  end,
  onChange,
}: {
  mode: BlockMode;
  start: string;
  end: string;
  onChange: (v: { mode?: BlockMode; start?: string; end?: string }) => void;
}) {
  const { t } = useLanguage();
  return (
    <div className="rounded-lg border border-border/60 p-3">
      <p className="mb-2 text-xs font-semibold text-foreground">{t("admin.common.blocking")}</p>
      <select
        value={mode}
        onChange={(e) => onChange({ mode: e.target.value as BlockMode })}
        className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm text-foreground"
      >
        <option value="none">{t("admin.common.blockNone")}</option>
        <option value="permanent">{t("admin.common.blockPermanent")}</option>
        <option value="temporary">{t("admin.common.blockTemporary")}</option>
      </select>
      {mode === "temporary" && (
        <div className="mt-3 grid grid-cols-2 gap-3">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-muted-foreground">{t("admin.common.blockStart")}</label>
            <Input
              type="datetime-local"
              value={start}
              onChange={(e) => onChange({ start: e.target.value })}
              className="h-9 text-xs"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-muted-foreground">{t("admin.common.blockEnd")}</label>
            <Input
              type="datetime-local"
              value={end}
              onChange={(e) => onChange({ end: e.target.value })}
              className="h-9 text-xs"
            />
            {!end && <p className="text-[10px] text-red-400">{t("admin.common.blockEndRequired")}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
