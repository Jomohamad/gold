import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import {
  buildDailyReportData,
  buildCurrencyChartSeries,
  buildCurrencyMetrics,
  buildReportChartSeries,
  dateKeyInTimeZone,
  downsamplePoints,
  egpPerUnit,
  isValidDateKey,
  parseTimestamp,
  previousDateKey,
  summarizeCurrencyStatus,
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
import { parseRichContent } from "../src/lib/news-content.ts";
import {
  NO_FLAGS,
  applyFlags,
  flagsFromRow,
  keepsRow,
  mergeFlags,
  parseGuestSavedItems,
  readFavoriteFlag,
  savedItemKey,
  serializeGuestSavedItems,
  upsertGuestItem,
} from "../src/lib/saved-items-core.ts";
import {
  ADMIN_ACTION_KEYS,
  ALL_ADMIN_PERMISSIONS,
  ALL_PERMISSION_KEYS,
  parseModeratorPermissions,
  permissionForAdminPath,
  permissionForSettingKey,
  permissionSatisfied,
  resolveAdminPathAccess,
} from "../src/lib/admin-permissions.ts";
import {
  AVATAR_MAX_BYTES,
  detectAvatarMime,
  validateAvatarUpload,
} from "../src/lib/avatar-image.ts";
import {
  DEFAULT_FOOTER_LINKS,
  FOOTER_ICON_OPTIONS,
  FOOTER_SECTION_KEYS,
  FOOTER_SECTION_META,
  isExternalFooterUrl,
  normalizeFooterIcon,
  normalizeFooterSectionKey,
  normalizeFooterText,
  normalizeFooterUrl,
} from "../src/lib/footer.ts";
import {
  directionTextClass,
  priceDirection,
  signedNumber,
} from "../src/lib/price-direction.ts";
import {
  buildItemReport,
  emptyItemReport,
  itemReportFreshness,
  itemReportsEquivalent,
  persistentItemReportPath,
} from "../src/lib/persistent-report-core.ts";
import {
  isObfuscationExcluded,
  isOpaqueTokenPath,
  isPublicObfuscatablePath,
  looksLikeObfuscatedTokenSegment,
  normalizeInternalPath,
  splitInternalHref,
} from "../src/lib/url-obfuscation-shared.ts";
import {
  decodePublicToken,
  encodePublicPath,
  toPublicHref,
} from "../src/lib/url-obfuscation.ts";

// The obfuscation key is read lazily on the first encode/decode call.
process.env.URL_OBFUSCATION_SECRET =
  process.env.URL_OBFUSCATION_SECRET ??
  "test-only-url-obfuscation-secret-0123456789abcdef";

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

test("currency metrics use exact report-day snapshots and label older ones", () => {
  const currencies = [
    { code: "EGP", name_ar: "جنيه", name_en: "Egyptian Pound" },
    { code: "USD", name_ar: "دولار", name_en: "US Dollar" },
    { code: "SAR", name_ar: "ريال", name_en: "Saudi Riyal" },
    { code: "AED", name_ar: "درهم", name_en: "UAE Dirham" },
  ];
  const snapshots = [
    { date: "2026-10-28", rates: { egp: 50, usd: 1, sar: 3.75 } },
    { date: "2026-10-29", rates: { egp: 51, usd: 1, sar: 3.8 } },
  ];

  const metrics = buildCurrencyMetrics({ dateKey: "2026-10-29", currencies, snapshots });
  const byCode = Object.fromEntries(metrics.map((metric) => [metric.code, metric]));

  assert.equal(byCode.USD.status, "exact");
  assert.equal(byCode.USD.rate, 51);
  assert.equal(byCode.USD.previous_rate, 50);
  assert.equal(byCode.USD.change, 1);
  assert.equal(byCode.USD.change_pct, 2);
  assert.equal(byCode.USD.observed_on, "2026-10-29");

  assert.equal(byCode.SAR.status, "exact");
  assert.equal(byCode.SAR.rate, 13.421053);
  assert.equal(byCode.SAR.previous_rate, 13.333333);

  assert.equal(byCode.AED.status, "missing");
  assert.equal(byCode.AED.rate, null);
  assert.equal(byCode.EGP.status, "exact");
  assert.equal(byCode.EGP.rate, 1);
  assert.equal(byCode.EGP.change, 0);

  assert.equal(summarizeCurrencyStatus(metrics), "partial");

  const previousOnly = buildCurrencyMetrics({
    dateKey: "2026-10-30",
    currencies,
    snapshots,
  });
  const usd = previousOnly.find((metric) => metric.code === "USD");
  assert.equal(usd.status, "previous");
  assert.equal(usd.observed_on, "2026-10-29");
  assert.equal(usd.rate, 51);

  const allMissing = buildCurrencyMetrics({
    dateKey: "2026-10-30",
    currencies,
    snapshots: [],
  });
  assert.equal(summarizeCurrencyStatus(allMissing), "unavailable");
});

test("EGP-per-unit derives from USD-based provider rates", () => {
  assert.equal(egpPerUnit({ egp: 50, usd: 1 }, "USD"), 50);
  assert.equal(egpPerUnit({ egp: 50, eur: 0.8 }, "EUR"), 62.5);
  assert.equal(egpPerUnit({ egp: 50 }, "EGP"), 1);
  assert.equal(egpPerUnit({ egp: 50 }, "SAR"), null);
  assert.equal(egpPerUnit({ usd: 1 }, "USD"), null);
});

test("report chart series keep only real observations and are bounded", () => {
  const expected = {
    key: "24K",
    name_ar: "عيار 24",
    name_en: "24K",
    unit: "gram",
    group: "karat",
  };
  const records = Array.from({ length: 10 }, (_, index) => ({
    key: "24K",
    buy: 100,
    sell: 100 + index,
    unit: "gram",
    at: `2026-10-29 0${index}:00:00`,
  }));
  const summary = summarizeMetric(expected, records);
  const series = buildReportChartSeries([summary], records, 4);
  assert.equal(series.length, 1);
  assert.ok(series[0].points.length <= 4);
  assert.equal(series[0].points[0].v, 100);
  assert.equal(series[0].points[series[0].points.length - 1].v, 109);

  const deduped = downsamplePoints(
    [
      { t: 1, v: 10 },
      { t: 1, v: 11 },
      { t: 2, v: 0 },
      { t: 3, v: 12 },
    ],
    10
  );
  assert.deepEqual(deduped, [
    { t: 1, v: 11 },
    { t: 3, v: 12 },
  ]);
});

test("currency chart series are in EGP per unit at noon UTC", () => {
  const series = buildCurrencyChartSeries(
    [{ code: "USD", name_ar: "دولار", name_en: "US Dollar" }],
    [
      { date: "2026-10-28", rates: { egp: 50, usd: 1 } },
      { date: "2026-10-29", rates: { egp: 51, usd: 1 } },
    ]
  );
  assert.equal(series.length, 1);
  assert.equal(series[0].unit, "currency");
  assert.deepEqual(
    series[0].points.map((point) => point.v),
    [50, 51]
  );
  assert.equal(series[0].points[0].t, Date.parse("2026-10-28T12:00:00.000Z"));
});

test("rich content keeps bold labels and their text", () => {
  const blocks = parseRichContent("- **عيار 21**: ٦٬٤٣٥٫٧٠ ج.م — ارتفاع ٤٥٫٧٠");
  assert.equal(blocks.length, 1);
  assert.equal(blocks[0].type, "paragraph");
  const segments = blocks[0].segments;
  const bold = segments.find((segment) => segment.bold);
  assert.ok(bold);
  assert.equal(bold.text, "عيار 21");
  const plain = segments.map((segment) => segment.text).join("");
  assert.ok(plain.includes("٦٬٤٣٥٫٧٠"));
  assert.ok(plain.includes("ارتفاع"));

  const mixed = parseRichContent("- **24K Gold**: 7,355.09 EGP — up 52.09");
  const mixedBold = mixed[0].segments.find((segment) => segment.bold);
  assert.equal(mixedBold?.text, "24K Gold");
  assert.equal(mixed[0].segments.map((segment) => segment.text).join(""), "- 24K Gold: 7,355.09 EGP — up 52.09");
});

/* -------------------------------------------------------------------------- */
/* Pin / favourite independence                                               */
/* -------------------------------------------------------------------------- */

const KARAT_21 = {
  item_type: "karat",
  item_key: "21K",
  label_ar: "عيار 21",
  label_en: "21K",
  href: "/item/21K",
};

function flagsIn(items, itemType, itemKey) {
  const item = items.find(
    (candidate) => candidate.item_type === itemType && candidate.item_key === itemKey
  );
  return item
    ? { pinned: item.pinned === true, favorite: readFavoriteFlag(item.favorite) }
    : { pinned: false, favorite: false };
}

test("pinning an item does not add it to favourites", () => {
  const pinnedOnly = upsertGuestItem([], KARAT_21, { pinned: true });
  assert.deepEqual(flagsIn(pinnedOnly, "karat", "21K"), { pinned: true, favorite: false });
  assert.equal(keepsRow(flagsIn(pinnedOnly, "karat", "21K")), true);
  assert.deepEqual(applyFlags(NO_FLAGS, { pinned: true }), { pinned: true, favorite: false });
});

test("unpinning an item does not remove an existing favourite", () => {
  const favourite = upsertGuestItem([], KARAT_21, { favorite: true });
  const both = upsertGuestItem(favourite, KARAT_21, { pinned: true });
  const unpinned = upsertGuestItem(both, KARAT_21, { pinned: false });
  assert.deepEqual(flagsIn(unpinned, "karat", "21K"), { pinned: false, favorite: true });
  assert.equal(keepsRow(flagsIn(unpinned, "karat", "21K")), true);
  // Applying the same patch with the pure helper keeps the favourite too.
  assert.deepEqual(applyFlags({ pinned: true, favorite: true }, { pinned: false }), {
    pinned: false,
    favorite: true,
  });
});

test("adding a favourite does not pin the item", () => {
  const favouriteOnly = upsertGuestItem([], KARAT_21, { favorite: true });
  assert.deepEqual(flagsIn(favouriteOnly, "karat", "21K"), { pinned: false, favorite: true });
  assert.deepEqual(applyFlags(NO_FLAGS, { favorite: true }), { pinned: false, favorite: true });
  // Pinning afterwards keeps both flags, in either order.
  const pinnedOnly = upsertGuestItem([], KARAT_21, { pinned: true });
  assert.deepEqual(flagsIn(upsertGuestItem(pinnedOnly, KARAT_21, { favorite: true }), "karat", "21K"), {
    pinned: true,
    favorite: true,
  });
});

test("removing a favourite does not unpin the item", () => {
  const pinnedOnly = upsertGuestItem([], KARAT_21, { pinned: true });
  const both = upsertGuestItem(pinnedOnly, KARAT_21, { favorite: true });
  const unfavourited = upsertGuestItem(both, KARAT_21, { favorite: false });
  assert.deepEqual(flagsIn(unfavourited, "karat", "21K"), { pinned: true, favorite: false });
  assert.equal(keepsRow(flagsIn(unfavourited, "karat", "21K")), true);

  // A favourite that is not pinned is simply removed when the flag is cleared.
  const favouriteOnly = upsertGuestItem([], KARAT_21, { favorite: true });
  assert.deepEqual(upsertGuestItem(favouriteOnly, KARAT_21, { favorite: false }), []);
  // A pin-only row is simply removed when unpinned.
  assert.deepEqual(upsertGuestItem(pinnedOnly, KARAT_21, { pinned: false }), []);
});

test("all four pin/favourite combinations survive a reload", () => {
  const favouriteOnly = upsertGuestItem([], KARAT_21, { favorite: true });
  const pinnedOnly = upsertGuestItem([], KARAT_21, { pinned: true });
  const both = upsertGuestItem(favouriteOnly, KARAT_21, { pinned: true });
  const cases = [
    [NO_FLAGS, []],
    [{ pinned: false, favorite: true }, favouriteOnly],
    [{ pinned: true, favorite: false }, pinnedOnly],
    [{ pinned: true, favorite: true }, both],
  ];
  for (const [expected, items] of cases) {
    const reloaded = parseGuestSavedItems(serializeGuestSavedItems(items));
    assert.deepEqual(flagsIn(reloaded, "karat", "21K"), expected);
  }
  // The serialized pin-only row must carry an explicit false so it is not
  // mistaken for a legacy favourite after reload.
  assert.equal(parseGuestSavedItems(serializeGuestSavedItems(pinnedOnly))[0].favorite, false);
  // A row written before the split has no flag and stays a favourite.
  const legacy = parseGuestSavedItems(
    JSON.stringify([{ item_type: "karat", item_key: "21K", href: "/item/21K", pinned: true }])
  );
  assert.deepEqual(flagsIn(legacy, "karat", "21K"), { pinned: true, favorite: true });
  // Database rows follow the same rule: an old row without the column default
  // is a favourite, and stored 0/1 values map exactly.
  assert.deepEqual(flagsFromRow({ pinned: 1, favorite: 0 }), { pinned: true, favorite: false });
  assert.deepEqual(flagsFromRow({ pinned: 0, favorite: 1 }), { pinned: false, favorite: true });
  assert.deepEqual(flagsFromRow({ pinned: 0 }), { pinned: false, favorite: true });
});

test("guest-to-account sync keeps pin and favourite states independent", () => {
  // Guest pin-only merged into an empty account stays pin-only.
  const pinOnly = mergeFlags(NO_FLAGS, { pinned: true, favorite: false });
  assert.deepEqual(pinOnly, { pinned: true, favorite: false });
  assert.equal(pinOnly.favorite, false);
  // Guest favourite, account pin-only: both survive, neither is converted.
  assert.deepEqual(
    mergeFlags({ pinned: true, favorite: false }, { pinned: false, favorite: true }),
    { pinned: true, favorite: true }
  );
  // Account favourite, guest pin-only: the favourite is never dropped.
  assert.deepEqual(
    mergeFlags({ pinned: false, favorite: true }, { pinned: true, favorite: false }),
    { pinned: true, favorite: true }
  );
  // Merging is idempotent.
  const some = { pinned: true, favorite: false };
  assert.deepEqual(mergeFlags(some, some), some);
});

test("pin/favourite state is language-independent", () => {
  const english = upsertGuestItem(
    [],
    { item_type: "currency", item_key: "USD", href: "/currency/USD", label_en: "US Dollar" },
    { favorite: true }
  );
  // Switching the interface language updates the visible label, not the flags
  // or the identity of the row.
  const arabic = upsertGuestItem(
    english,
    {
      item_type: "currency",
      item_key: "USD",
      href: "/currency/USD",
      label_ar: "دولار",
      label_en: "US Dollar",
    },
    { pinned: true }
  );
  assert.equal(arabic.length, 1);
  assert.deepEqual(flagsIn(arabic, "currency", "USD"), { pinned: true, favorite: true });
  assert.equal(arabic[0].label_ar, "دولار");
  assert.equal(arabic[0].label_en, "US Dollar");
  assert.equal(savedItemKey({ item_type: "currency", item_key: "USD" }), "currency:USD");
  // Same operations produce the same flags for the English labels.
  const fromArabicFirst = upsertGuestItem(
    [],
    { item_type: "currency", item_key: "USD", href: "/currency/USD", label_ar: "دولار" },
    { favorite: true }
  );
  assert.deepEqual(
    flagsIn(fromArabicFirst, "currency", "USD"),
    flagsIn(english, "currency", "USD")
  );
});

test("admin page permissions distinguish market from pages", () => {
  // The Comparisons hub is its own permission, not a synonym for the page
  // content editor: a moderator granted one must not silently get the other.
  assert.equal(permissionForAdminPath("/admin/market"), "market");
  assert.equal(permissionForAdminPath("/admin/pages"), "pages");
  assert.equal(permissionForAdminPath("/admin/pages/faq/"), "pages");
  assert.equal(permissionForAdminPath("/admin/news"), "news");

  // Unknown/admin-wide routes need no explicit permission (every signed-in
  // admin may open them, e.g. change-password).
  assert.equal(permissionForAdminPath("/admin/security/change-password"), null);
  assert.equal(permissionForAdminPath("/admin"), "dashboard");
});

test("market page visibility settings need the market permission", () => {
  for (const key of [
    "page_charts_enabled",
    "page_compare_enabled",
    "page_history_enabled",
    "page_currency_enabled",
    "page_analytics_enabled",
  ]) {
    assert.equal(permissionForSettingKey(key), "market", key);
  }

  // Other page toggles keep belonging to the page-content permission.
  assert.equal(permissionForSettingKey("page_faq_enabled"), "pages");
  assert.equal(permissionForSettingKey("page_news_enabled"), "pages");
  assert.equal(permissionForSettingKey("page_calculators_enabled"), "calculators");
  assert.equal(permissionForSettingKey("calculator_custom_enabled"), "calculators");
  assert.equal(permissionForSettingKey("admin_analytics_enabled"), "analytics");
  assert.equal(permissionForSettingKey("site_title"), "settings");
});

test("resolveAdminPathAccess never grants beyond the server-side role", () => {
  const marketOnly = new Set(["market"]);

  // Owner bypasses individual grants and even owner-only pages.
  assert.deepEqual(resolveAdminPathAccess("owner", new Set(), "/admin/market"), {
    allowed: true,
    permission: "market",
    ownerOnly: false,
  });
  assert.equal(resolveAdminPathAccess("owner", new Set(), "/admin/security/accounts").allowed, true);

  // Comparisons moderator: market hub yes, page content editor no.
  assert.equal(resolveAdminPathAccess("moderator", marketOnly, "/admin/market").allowed, true);
  assert.equal(resolveAdminPathAccess("moderator", marketOnly, "/admin/pages").allowed, false);
  assert.equal(resolveAdminPathAccess("moderator", marketOnly, "/admin/news").allowed, false);

  // A `pages` moderator must not be handed the market hub for free.
  assert.equal(resolveAdminPathAccess("moderator", new Set(["pages"]), "/admin/market").allowed, false);
  assert.equal(resolveAdminPathAccess("moderator", new Set(["pages"]), "/admin/pages").allowed, true);

  // Owner-only pages stay closed to every moderator, whatever they were granted.
  assert.equal(
    resolveAdminPathAccess("moderator", new Set(ALL_ADMIN_PERMISSIONS), "/admin/security/accounts").allowed,
    false
  );
  assert.equal(
    resolveAdminPathAccess("moderator", new Set(ALL_ADMIN_PERMISSIONS), "/admin/security/password-requests").allowed,
    false
  );

  // Pages that need no permission accept any authenticated moderator.
  assert.equal(
    resolveAdminPathAccess("moderator", new Set(), "/admin/security/change-password").allowed,
    true
  );

  // Array and Set grants behave the same.
  assert.equal(resolveAdminPathAccess("moderator", ["market"], "/admin/market").allowed, true);
});

test("an admin-tier account is still limited to explicit grants", () => {
  // `admin` is a label for a more senior delegated account, never an implicit
  // permission grant. It behaves exactly like a moderator for authorization.
  assert.equal(resolveAdminPathAccess("admin", new Set(), "/admin/prices").allowed, false);
  assert.equal(
    resolveAdminPathAccess("admin", new Set(["prices"]), "/admin/prices").allowed,
    true
  );
  assert.equal(
    resolveAdminPathAccess("admin", new Set(["prices:write"]), "/admin/prices").allowed,
    true
  );
  // owner-only pages stay closed to the admin tier
  assert.equal(
    resolveAdminPathAccess("admin", new Set(ALL_ADMIN_PERMISSIONS), "/admin/security/accounts")
      .allowed,
    false
  );
});

test("fine-grained action grants expand only in the documented direction", () => {
  // A legacy resource grant keeps working and implies every action on it.
  assert.equal(permissionSatisfied(["prices"], "prices:read"), true);
  assert.equal(permissionSatisfied(["prices"], "prices:write"), true);
  assert.equal(permissionSatisfied(new Set(["users"]), "users:write"), true);

  // A write action implies the matching read, but read does not imply write.
  assert.equal(permissionSatisfied(["prices:write"], "prices:read"), true);
  assert.equal(permissionSatisfied(["prices:read"], "prices:write"), false);

  // Action grants never leak into another resource.
  assert.equal(permissionSatisfied(["news:write"], "prices:write"), false);
  assert.equal(permissionSatisfied(["news:write"], "prices:read"), false);

  // Page requirements are satisfied by an action grant on that resource.
  assert.equal(permissionSatisfied(["news:write"], "news"), true);
  assert.equal(permissionSatisfied(["securityLog:read"], "securityLog"), true);
  assert.equal(permissionSatisfied(["news:write"], "pages"), false);

  // Deny by default: a grant only expands within its own resource.
  assert.equal(permissionSatisfied([], "prices:read"), false);
  assert.equal(permissionSatisfied(["unknown"], "prices:read"), false);
  assert.equal(permissionSatisfied(["prices"], "unknown:read"), false);
});

test("stored permission sets keep legacy keys and accept action keys", () => {
  // Legacy grants are returned exactly as stored, preserving existing accounts.
  assert.deepEqual(parseModeratorPermissions('["pages","market"]'), ["pages", "market"]);
  // Unknown values are discarded, not turned into trust.
  assert.deepEqual(parseModeratorPermissions(["pages", "made-up-role", "prices:write"]), [
    "pages",
    "prices:write",
  ]);
  // Object form (legacy boolean map) still parses.
  assert.deepEqual(parseModeratorPermissions({ news: true, faq: false }), ["news"]);
  // Both vocabularies are listed for the owner UI; no duplicates.
  assert.equal(new Set(ALL_PERMISSION_KEYS).size, ALL_PERMISSION_KEYS.length);
  assert.equal(ALL_PERMISSION_KEYS.length, ALL_ADMIN_PERMISSIONS.length + ADMIN_ACTION_KEYS.length);
});

/* -------------------------------------------------------------------------- */
/* Footer management                                                          */
/* -------------------------------------------------------------------------- */

test("footer URLs accept only safe destination types", () => {
  for (const url of [
    "/",
    "/privacy",
    "/news/1?x=2",
    "https://example.com/a",
    "http://example.com",
    "mailto:hello@example.com",
    "tel:+201234567890",
  ]) {
    assert.equal(normalizeFooterUrl(url), url, url);
  }

  for (const url of [
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
    "//evil.example.com",
    "https://",
    "/path with space",
    "http://example.com/a b",
    "\nhttps://example.com",
    "",
  ]) {
    assert.equal(normalizeFooterUrl(url), null, JSON.stringify(url));
  }

  assert.equal(normalizeFooterUrl(42), null);
});

test("footer text and icon input are normalised", () => {
  assert.equal(normalizeFooterText("  Privacy\n\tPolicy  "), "Privacy Policy");
  assert.equal(normalizeFooterText(42), "");
  assert.equal(normalizeFooterText("x".repeat(500)).length, 120);

  assert.equal(normalizeFooterIcon("mail"), "mail");
  assert.equal(normalizeFooterIcon("not-an-icon"), "link");
  assert.equal(normalizeFooterIcon(null), "link");
  assert.equal(normalizeFooterSectionKey("legal"), "legal");
  assert.equal(normalizeFooterSectionKey("unknown"), null);
});

test("every footer icon option maps to a valid stable key", () => {
  assert.ok(FOOTER_ICON_OPTIONS.length >= 7);
  const keys = FOOTER_ICON_OPTIONS.map((option) => option.key);
  assert.equal(new Set(keys).size, keys.length);
  for (const key of keys) assert.equal(normalizeFooterIcon(key), key);
});

test("footer sections and defaults preserve the destinations that existed before", () => {
  assert.deepEqual(
    FOOTER_SECTION_META.map((meta) => meta.key),
    [...FOOTER_SECTION_KEYS]
  );

  const bySection = (key) => DEFAULT_FOOTER_LINKS.filter((link) => link.section_key === key);
  assert.equal(bySection("quick_links").length, 11);
  assert.equal(bySection("legal").length, 5);
  assert.equal(bySection("connect").length, 2);

  for (const link of DEFAULT_FOOTER_LINKS) {
    assert.equal(normalizeFooterSectionKey(link.section_key), link.section_key);
    assert.ok(link.label_ar || link.label_en, link.url);
    assert.equal(normalizeFooterUrl(link.url), link.url, link.url);
    assert.equal(normalizeFooterIcon(link.icon), link.icon, link.icon);
  }

  const connectUrls = bySection("connect").map((link) => link.url);
  assert.ok(connectUrls.includes("https://www.instagram.com/im_notxyter?igsh=azJmZXN0cnZ1YWdz"));
  assert.ok(connectUrls.includes("https://x.com/abdalrahmanelge"));
  assert.equal(isExternalFooterUrl("https://x.com/abdalrahmanelge"), true);
  assert.equal(isExternalFooterUrl("/privacy"), false);
  assert.equal(isExternalFooterUrl("mailto:hello@example.com"), false);
});

test("the footer admin page and API are owner-only", () => {
  assert.equal(permissionForAdminPath("/admin/footer"), null);
  assert.equal(resolveAdminPathAccess("owner", new Set(), "/admin/footer").allowed, true);
  assert.equal(
    resolveAdminPathAccess("moderator", new Set(ALL_ADMIN_PERMISSIONS), "/admin/footer").allowed,
    false
  );

  const route = readFileSync(
    join(process.cwd(), "src/app/api/admin/footer/route.ts"),
    "utf8"
  );
  assert.equal((route.match(/export async function (GET|POST|PUT|DELETE)/g) ?? []).length, 4);
  assert.equal((route.match(/requireOwner\(request\)/g) ?? []).length, 4);
});

test("the public footer reads the saved configuration instead of hardcoded destinations", () => {
  const source = readFileSync(join(process.cwd(), "src/components/layout/Footer.tsx"), "utf8");
  assert.equal(source.includes("instagram.com"), false);
  assert.equal(source.includes("x.com/abdalrahmanelge"), false);
  assert.equal(source.includes("useFooterConfig"), true);
});

/* -------------------------------------------------------------------------- */
/* Avatar upload validation                                                   */
/* -------------------------------------------------------------------------- */

const JPEG_BYTES = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const WEBP_BYTES = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x24, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);

test("avatar detection uses the real bytes, not the declared MIME type", () => {
  assert.equal(detectAvatarMime(JPEG_BYTES), "image/jpeg");
  assert.equal(detectAvatarMime(PNG_BYTES), "image/png");
  assert.equal(detectAvatarMime(WEBP_BYTES), "image/webp");
  assert.equal(detectAvatarMime(new Uint8Array([1, 2, 3, 4])), null);
  // An SVG (or HTML) payload is not a raster image and must never pass.
  assert.equal(
    detectAvatarMime(new TextEncoder().encode("<svg xmlns=\"http://www.w3.org/2000/svg\"></svg>")),
    null
  );

  assert.deepEqual(validateAvatarUpload(JPEG_BYTES, "image/jpeg"), {
    ok: true,
    mime: "image/jpeg",
  });
  assert.deepEqual(validateAvatarUpload(PNG_BYTES, "image/png"), {
    ok: true,
    mime: "image/png",
  });
  assert.deepEqual(validateAvatarUpload(WEBP_BYTES, "image/webp"), {
    ok: true,
    mime: "image/webp",
  });
});

test("avatar uploads reject mismatched types, empty files and oversized files", () => {
  // A PNG announced as a JPEG is a mismatch.
  assert.equal(validateAvatarUpload(PNG_BYTES, "image/jpeg").ok, false);
  // SVG is not an allowed delivered type even if it somehow has valid bytes.
  assert.equal(validateAvatarUpload(JPEG_BYTES, "image/svg+xml").ok, false);
  assert.equal(validateAvatarUpload(new Uint8Array(), "image/jpeg").ok, false);
  assert.equal(validateAvatarUpload(new Uint8Array(AVATAR_MAX_BYTES + 1), "image/jpeg").ok, false);
});

test("the public comparison page no longer renders the admin manage shortcut", () => {
  const source = readFileSync(join(process.cwd(), "src/app/compare/page.tsx"), "utf8");
  assert.equal(source.includes("AdminManageLink"), false);
});

test("the account menu label is rendered inside a menu group", () => {
  // Base UI's GroupLabel throws without a Menu.Group context, which crashed the
  // whole signed-in header. Keep the label nested even if the menu is restyled.
  const source = readFileSync(
    join(process.cwd(), "src/components/layout/account-menu.tsx"),
    "utf8"
  );
  const groupStart = source.indexOf("<DropdownMenuGroup>");
  const groupEnd = source.indexOf("</DropdownMenuGroup>");
  const label = source.indexOf("<DropdownMenuLabel");
  assert.ok(groupStart > -1 && groupEnd > groupStart, "account label has a menu group");
  assert.ok(label > groupStart && label < groupEnd, "account label sits inside the menu group");
});

/* -------------------------------------------------------------------------- */
/* Price direction and persistent per-item reports                             */
/* -------------------------------------------------------------------------- */

test("price direction is neutral for zero and missing values", () => {
  assert.equal(priceDirection(12.5), "up");
  assert.equal(priceDirection(-3), "down");
  assert.equal(priceDirection(0), "unchanged");
  assert.equal(priceDirection(-0), "unchanged");
  assert.equal(priceDirection(1e-12), "unchanged");
  assert.equal(priceDirection(null), "unchanged");
  assert.equal(priceDirection(undefined), "unchanged");
  assert.equal(priceDirection(Number.NaN), "unchanged");
  // Unchanged must never be styled as a rising price.
  assert.equal(directionTextClass("unchanged"), "text-muted-foreground");
  assert.equal(directionTextClass("up"), "text-emerald-500");
  assert.equal(directionTextClass("down"), "text-red-500");
});

test("signed numbers add a plus only for positive values", () => {
  assert.equal(signedNumber(4.2), "+");
  assert.equal(signedNumber(-4.2), "");
  assert.equal(signedNumber(0), "");
  assert.equal(signedNumber(null), "");
  assert.equal(signedNumber(Number.NaN), "");
});

const GOLD_META = {
  kind: "gold",
  key: "21K",
  name_ar: "ذهب عيار 21",
  name_en: "21K Gold",
  unit_ar: "جرام",
  unit_en: "gram",
  href: "/item/21K",
};

test("buildItemReport uses only recorded observations", () => {
  const report = buildItemReport(
    GOLD_META,
    [
      { t: Date.UTC(2026, 9, 1), at: "2026-10-01T00:00:00.000Z", value: 3000 },
      { t: Date.UTC(2026, 9, 2), at: "2026-10-02T00:00:00.000Z", value: 3050 },
    ],
    new Date("2026-10-03T00:00:00.000Z")
  );

  assert.equal(report.status, "complete");
  assert.equal(report.current_value, 3050);
  assert.equal(report.previous_value, 3000);
  assert.equal(report.change.absolute, 50);
  assert.equal(report.change.percent, 1.67);
  assert.equal(report.change.direction, "up");
  assert.deepEqual(report.range, {
    low: 3000,
    high: 3050,
    samples: 2,
    first_at: "2026-10-01T00:00:00.000Z",
    last_at: "2026-10-02T00:00:00.000Z",
  });
  assert.deepEqual(report.series.points, [
    { t: Date.UTC(2026, 9, 1), v: 3000 },
    { t: Date.UTC(2026, 9, 2), v: 3050 },
  ]);
  assert.equal(report.source_updated_at, "2026-10-02T00:00:00.000Z");
});

test("buildItemReport keeps a zero movement neutral and a fall negative", () => {
  const flat = buildItemReport(GOLD_META, [
    { t: 1, at: "2026-10-01T00:00:00.000Z", value: 3000 },
    { t: 2, at: "2026-10-02T00:00:00.000Z", value: 3000 },
  ]);
  assert.equal(flat.change.absolute, 0);
  assert.equal(flat.change.direction, "unchanged");

  const falling = buildItemReport(GOLD_META, [
    { t: 1, at: "2026-10-01T00:00:00.000Z", value: 3000 },
    { t: 2, at: "2026-10-02T00:00:00.000Z", value: 2975 },
  ]);
  assert.equal(falling.change.absolute, -25);
  assert.equal(falling.change.direction, "down");
  assert.equal(signedNumber(falling.change.absolute), "");
});

test("buildItemReport is unavailable rather than estimated without data", () => {
  for (const input of [
    [],
    [{ t: 1, at: "2026-10-01T00:00:00.000Z", value: 0 }],
    [{ t: 1, at: "2026-10-01T00:00:00.000Z", value: Number.NaN }],
    [{ t: 1, at: "", value: 3000 }],
  ]) {
    const report = buildItemReport(GOLD_META, input);
    assert.equal(report.status, "unavailable");
    assert.equal(report.current_value, null);
    assert.equal(report.change.direction, null);
    assert.equal(report.series, null);
  }
});

test("emptyItemReport is explicit about having no reading", () => {
  const report = emptyItemReport(GOLD_META);
  assert.equal(report.status, "unavailable");
  assert.equal(report.current_value, null);
  assert.equal(report.change.absolute, null);
  assert.equal(report.range, null);
  assert.equal(report.series, null);
});

test("report equivalence ignores generated_at but detects real changes", () => {
  const observations = [
    { t: 1, at: "2026-10-01T00:00:00.000Z", value: 3000 },
    { t: 2, at: "2026-10-02T00:00:00.000Z", value: 3050 },
  ];
  const first = buildItemReport(GOLD_META, observations, new Date("2026-10-03T00:00:00.000Z"));
  const sameData = buildItemReport(GOLD_META, observations, new Date("2026-10-04T00:00:00.000Z"));
  const changed = buildItemReport(
    GOLD_META,
    [...observations, { t: 3, at: "2026-10-03T00:00:00.000Z", value: 3100 }],
    new Date("2026-10-04T00:00:00.000Z")
  );

  assert.equal(itemReportsEquivalent(first, sameData), true);
  assert.equal(itemReportsEquivalent(first, changed), false);
  assert.equal(itemReportsEquivalent(first, null), false);
});

test("item report freshness degrades honestly", () => {
  const now = Date.UTC(2026, 9, 3, 12, 0, 0);
  assert.equal(itemReportFreshness(null, now), "unavailable");
  assert.equal(itemReportFreshness("not a date", now), "unknown");
  assert.equal(itemReportFreshness(new Date(now - 5 * 60_000).toISOString(), 0), "unknown");
  assert.equal(itemReportFreshness(new Date(now - 5 * 60_000).toISOString(), now), "live");
  assert.equal(itemReportFreshness(new Date(now - 2 * 3_600_000).toISOString(), now), "recent");
  assert.equal(itemReportFreshness(new Date(now - 3 * DAY).toISOString(), now), "stale");
});

test("persistent report paths are stable and item-scoped", () => {
  assert.equal(persistentItemReportPath("gold", "21K"), "/news/gold/21K");
  assert.equal(persistentItemReportPath("currency", "USD"), "/news/currency/USD");
  assert.equal(persistentItemReportPath("gold", "half pound"), "/news/gold/half%20pound");
});

test("persistent reports are upserted on a stable (kind, item_key) key", () => {
  const source = readFileSync(join(process.cwd(), "src/lib/persistent-item-reports.ts"), "utf8");
  assert.ok(source.includes("ON CONFLICT(kind, item_key) DO UPDATE"));
  // A failed collection must never replace a complete stored report.
  assert.ok(source.includes('stored.status === "complete"'));
});

test("the scheduled report job updates in place instead of creating daily reports", () => {
  const source = readFileSync(
    join(process.cwd(), "src/app/api/cron/daily-report/route.ts"),
    "utf8"
  );
  assert.ok(source.includes("syncPersistentItemReports"));
  // The combined generator is only reachable through the explicit dated backfill.
  const scheduledBranch = source.slice(source.indexOf("if (dateParam)"));
  assert.ok(scheduledBranch.indexOf("generateDailyMarketReport") < scheduledBranch.indexOf("syncPersistentItemReports"));
});

test("URL obfuscation leaves the homepage and operational paths readable", () => {
  for (const path of [
    "/",
    "/admin",
    "/admin/prices",
    "/api",
    "/api/news",
    "/account",
    "/login",
    "/register",
    "/reset-password",
    "/out",
    "/og/item/gold/21K/2026-01-01",
    "/_next/static/chunk.js",
    "/fonts/ArabicUIDisplayBlack.otf",
    "/robots.txt",
    "/sitemap.xml",
  ]) {
    assert.equal(isObfuscationExcluded(path), true, path);
    assert.equal(isPublicObfuscatablePath(path), false, path);
  }
  for (const path of ["/news", "/item/21", "/community/12", "/news/gold/21K"]) {
    assert.equal(isObfuscationExcluded(path), false, path);
    assert.equal(isPublicObfuscatablePath(path), true, path);
  }
});

test("URL obfuscation rejects traversal and protocol-relative paths", () => {
  assert.equal(normalizeInternalPath("/news/../admin"), null);
  assert.equal(normalizeInternalPath("/news/%2e%2e/admin"), null);
  assert.equal(normalizeInternalPath("//evil.example/news"), null);
  assert.equal(normalizeInternalPath("news"), null);
  assert.equal(splitInternalHref("https://example.com/news"), null);
  assert.equal(splitInternalHref("mailto:owner@example.com"), null);
});

test("internal href splitting preserves query strings and fragments", () => {
  assert.deepEqual(splitInternalHref("/search?q=gold#top"), {
    path: "/search",
    suffix: "?q=gold#top",
  });
  assert.deepEqual(splitInternalHref("/news/"), {
    path: "/news",
    suffix: "",
  });
});

test("tokens are deterministic, opaque and authenticated", () => {
  const first = encodePublicPath("/news/gold/21K");
  const second = encodePublicPath("/news/gold/21K");
  assert.equal(first, second);
  assert.ok(first.startsWith("~"));
  assert.equal(decodePublicToken(first), "/news/gold/21K");
  assert.notEqual(first, encodePublicPath("/news/gold/24K"));

  // Changing one ciphertext byte must fail the GCM tag check.
  const body = first.slice(1);
  const tampered = `~${body[0] === "A" ? "B" : "A"}${body.slice(1)}`;
  assert.equal(decodePublicToken(tampered), null);
  assert.equal(decodePublicToken("~short"), null);
  assert.equal(decodePublicToken(body), null);
});

test("toPublicHref tokenizes public links but keeps external and excluded ones", () => {
  const tokenized = toPublicHref("/search?q=gold#results");
  assert.ok(tokenized.startsWith("/~"));
  assert.ok(tokenized.endsWith("?q=gold#results"));
  assert.equal(toPublicHref("/"), "/");
  assert.equal(toPublicHref("/admin"), "/admin");
  assert.equal(toPublicHref("/api/news"), "/api/news");
  assert.equal(toPublicHref("https://example.com/news"), "https://example.com/news");

  const segment = tokenized.slice(1, tokenized.indexOf("?"));
  assert.equal(looksLikeObfuscatedTokenSegment(segment), true);
  assert.equal(isOpaqueTokenPath(`/${segment}`), true);
  // A token is never wrapped in another token.
  assert.equal(toPublicHref(`/${segment}`), `/${segment}`);
});

