import test from "node:test";
import assert from "node:assert/strict";

import {
  buildDailyReportData,
  dateKeyInTimeZone,
  isValidDateKey,
  parseTimestamp,
  previousDateKey,
  summarizeMetric,
  zonedDayRange,
} from "../src/lib/daily-report-core.ts";
import {
  buildCompareChart,
  buildCompareRow,
  compareItemId,
  periodByKey,
  valueAtOrBefore,
} from "../src/lib/compare.ts";

const DAY = 86_400_000;

test("parseTimestamp treats SQLite UTC timestamps as UTC", () => {
  assert.equal(parseTimestamp("2026-10-28 21:30:00"), Date.UTC(2026, 9, 28, 21, 30, 0));
  assert.equal(parseTimestamp("2026-10-28T21:30:00Z"), Date.UTC(2026, 9, 28, 21, 30, 0));
  assert.equal(parseTimestamp("2026-10-28"), Date.UTC(2026, 9, 28));
  assert.equal(parseTimestamp("not a date"), null);
  assert.equal(parseTimestamp(""), null);
});

test("Africa/Cairo day range is calendar-correct around DST", () => {
  for (const dateKey of ["2026-01-15", "2026-04-24", "2026-10-29"]) {
    const range = zonedDayRange(dateKey);
    assert.ok(range.end > range.start);
    assert.ok(range.end - range.start >= 23 * 3_600_000);
    assert.ok(range.end - range.start <= 25 * 3_600_000);
    assert.equal(dateKeyInTimeZone(range.start), dateKey);
    assert.equal(dateKeyInTimeZone(range.end - 1), dateKey);
  }
});

test("date key helpers reject impossible dates and handle year boundaries", () => {
  assert.equal(previousDateKey("2026-03-01"), "2026-02-28");
  assert.equal(previousDateKey("2024-03-01"), "2024-02-29");
  assert.equal(previousDateKey("2026-01-01"), "2025-12-31");
  assert.equal(isValidDateKey("2026-02-29"), false);
  assert.equal(isValidDateKey("2024-02-29"), true);
});

test("summarizeMetric ignores missing or zero sell prices", () => {
  const expected = {
    key: "24K",
    name_ar: "عيار 24",
    name_en: "24K",
    unit: "gram",
    group: "karat",
  };
  const summary = summarizeMetric(expected, [
    { key: "24K", buy: 90, sell: 100, unit: "gram", at: "2026-10-29 08:00:00" },
    { key: "24K", buy: 95, sell: 0, unit: "gram", at: "2026-10-29 09:00:00" },
    { key: "24K", buy: 99, sell: 110, unit: "gram", at: "2026-10-29 10:00:00" },
  ]);
  assert.ok(summary);
  assert.equal(summary.first, 100);
  assert.equal(summary.last, 110);
  assert.equal(summary.low, 100);
  assert.equal(summary.high, 110);
  assert.equal(summary.samples, 2);
  assert.equal(summary.change, 10);
  assert.equal(summary.change_pct, 10);
});

test("daily report marks missing metrics as partial and never estimates them", () => {
  const expected = [
    { key: "24K", name_ar: "عيار 24", name_en: "24K", unit: "gram", group: "karat" },
    { key: "21K", name_ar: "عيار 21", name_en: "21K", unit: "gram", group: "karat" },
  ];
  const partial = buildDailyReportData({
    dateKey: "2026-10-29",
    expected,
    generatedAt: new Date("2026-10-30T01:00:00Z"),
    records: [
      { key: "24K", buy: 9000, sell: 9100, unit: "gram", at: "2026-10-29 09:00:00" },
      { key: "24K", buy: 9050, sell: 9150, unit: "gram", at: "2026-10-29 15:00:00" },
    ],
  });
  assert.equal(partial.status, "partial");
  assert.equal(partial.metrics.length, 1);
  assert.deepEqual(
    partial.missing_metrics.map((metric) => metric.key),
    ["21K"]
  );
  assert.equal(partial.sample_count, 2);
  assert.equal(partial.source, "price_history");
  assert.equal(partial.report_date, "2026-10-29");
  assert.equal(partial.metrics[0].last, 9150);

  const complete = buildDailyReportData({
    dateKey: "2026-10-29",
    expected,
    generatedAt: new Date("2026-10-30T01:00:00Z"),
    records: [
      { key: "24K", buy: 9000, sell: 9100, unit: "gram", at: "2026-10-29 09:00:00" },
      { key: "21K", buy: 7900, sell: 8000, unit: "gram", at: "2026-10-29 09:00:00" },
    ],
  });
  assert.equal(complete.status, "complete");
  assert.equal(complete.missing_metrics.length, 0);
});

test("comparison rows use the last value at or before the range start", () => {
  const now = Date.UTC(2026, 9, 29, 12);
  const item = {
    id: "gold:24K",
    kind: "gold",
    ref: "24K",
    label_ar: "24",
    label_en: "24K",
    unit_ar: "جرام",
    unit_en: "gram",
    points: [
      { t: now - 2 * DAY, v: 100 },
      { t: now - DAY, v: 120 },
      { t: now - 12 * 3_600_000, v: 115 },
    ],
  };
  const row = buildCompareRow(item, periodByKey("24h"), now);
  assert.equal(row.baselineKind, "at-or-before");
  assert.equal(row.baselinePartial, false);
  assert.equal(row.start.v, 120);
  assert.equal(row.end.v, 115);
  assert.equal(row.change, -5);
  assert.equal(row.changePct, -4.17);
  assert.equal(row.low, 115);
  assert.equal(row.high, 120);
});

test("comparison marks a series that starts after the requested range", () => {
  const now = Date.UTC(2026, 9, 29, 12);
  const item = {
    id: "currency:USD",
    kind: "currency",
    ref: "USD",
    label_ar: "دولار",
    label_en: "USD",
    unit_ar: "جنيه",
    unit_en: "EGP",
    points: [
      { t: now - 2 * DAY, v: 50 },
      { t: now - DAY, v: 55 },
    ],
  };
  const row = buildCompareRow(item, periodByKey("30d"), now);
  assert.equal(row.baselineKind, "first-in-range");
  assert.equal(row.baselinePartial, true);
  assert.equal(row.start.v, 50);
  assert.equal(row.changePct, 10);
});

test("chart uses forward-filled buckets and indexed/percent modes", () => {
  const now = Date.UTC(2026, 9, 29, 12);
  const item = {
    id: "gold:21K",
    kind: "gold",
    ref: "21K",
    label_ar: "21",
    label_en: "21K",
    unit_ar: "جرام",
    unit_en: "gram",
    points: [
      { t: now - 7 * DAY, v: 100 },
      { t: now - DAY, v: 110 },
    ],
  };
  const row = buildCompareRow(item, periodByKey("7d"), now);
  const indexed = buildCompareChart([row], periodByKey("7d"), now, "indexed");
  assert.ok(indexed.length >= 3);
  assert.equal(indexed[0].values[item.id], 100);
  assert.equal(indexed[indexed.length - 1].values[item.id], 110);

  const percent = buildCompareChart([row], periodByKey("7d"), now, "percent");
  assert.equal(percent[0].values[item.id], 0);
  assert.equal(percent[percent.length - 1].values[item.id], 10);
});

test("valueAtOrBefore and compareItemId are stable", () => {
  const points = [
    { t: 10, v: 1 },
    { t: 20, v: 2 },
    { t: 30, v: 3 },
  ];
  assert.equal(valueAtOrBefore(points, 19)?.v, 1);
  assert.equal(valueAtOrBefore(points, 20)?.v, 2);
  assert.equal(valueAtOrBefore(points, 5), null);
  assert.equal(compareItemId("product", 42), "product:42");
  assert.equal(periodByKey("unknown").key, "24h");
});
