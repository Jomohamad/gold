/**
 * Text placed in the native share sheet / clipboard for a single share target.
 *
 * It only ever describes the passed target, so a karat share can never include
 * another karat's price. Values come from the stored rows; nothing is estimated.
 * If the stored price is stale the text says so instead of implying freshness.
 */
export interface ShareTextValue {
  buy?: number;
  sell?: number;
  unit_ar: string;
  unit_en: string;
  suffix_ar?: string;
  suffix_en?: string;
  updatedAt?: string | null;
  stale?: boolean;
}

export interface ShareTextTarget {
  label_ar: string;
  label_en: string;
  value?: ShareTextValue;
  note_ar?: string;
  note_en?: string;
}

function formatNum(value: number, isAr: boolean, digits = 2): string {
  try {
    return new Intl.NumberFormat(isAr ? "ar-EG" : "en-US", {
      maximumFractionDigits: digits,
    }).format(value);
  } catch {
    return String(value);
  }
}

export function buildShareText(input: {
  target: ShareTextTarget;
  isAr: boolean;
  locale: string;
  lastUpdate?: string | null;
}): string {
  const { target, isAr, locale, lastUpdate } = input;
  const suffix = isAr ? target.value?.suffix_ar ?? "ج.م" : target.value?.suffix_en ?? "EGP";
  const lines: string[] = [isAr ? target.label_ar : target.label_en];

  const unit = target.value ? (isAr ? target.value.unit_ar : target.value.unit_en) : "";
  if (unit) lines.push(unit);

  if (target.value?.buy !== undefined) {
    lines.push(`${isAr ? "شراء" : "Buy"}: ${formatNum(target.value.buy, isAr)} ${suffix}`);
  }
  if (target.value?.sell !== undefined) {
    lines.push(`${isAr ? "بيع" : "Sell"}: ${formatNum(target.value.sell, isAr)} ${suffix}`);
  }

  const observedAt = target.value?.updatedAt ?? lastUpdate ?? null;
  const observedTime = observedAt ? new Date(observedAt) : null;
  if (observedTime && !Number.isNaN(observedTime.getTime())) {
    lines.push(`${isAr ? "آخر رصد" : "Observed"}: ${observedTime.toLocaleString(locale)}`);
  }

  const note = isAr ? target.note_ar : target.note_en;
  if (note) lines.push(note);
  if (target.value?.stale) {
    lines.push(isAr ? "آخر سعر صالح محفوظ" : "Last valid stored price");
  }

  return lines.join("\n");
}
