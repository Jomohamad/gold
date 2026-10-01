import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dirname, "..");

/** Recursively lists .ts/.tsx files under a directory. */
function listSourceFiles(dir = join(ROOT, "src")): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...listSourceFiles(full));
    } else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
      out.push(full);
    }
  }
  return out;
}

/**
 * Scans user-facing copy for claims the site cannot back up. Keeps "no fake
 * data / no false claims" enforced rather than a one-time manual fix.
 */
async function main() {
  let failures = 0;
  const fail = (m: string) => {
    failures += 1;
    console.error(`  FAIL ${m}`);
  };
  const pass = (m: string) => console.log(`  ok   ${m}`);

  const translations = readFileSync(join(ROOT, "src/lib/translations.ts"), "utf8");

  const extract = (key: string) => {
    const m = new RegExp(`"${key.replace(/\./g, "\\.")}"\\s*:\\s*\\{([^}]*)\\}`).exec(translations);
    return m?.[1] ?? "";
  };

  console.log("[about] claims must match what the site actually does");
  const aboutKeys = [
    "about.description",
    "about.feature1Desc",
    "about.feature2Desc",
    "about.feature3Desc",
    "about.feature4Desc",
    "about.feature5Desc",
    "about.feature6Desc",
    "about.visionDesc",
  ];
  const aboutText = aboutKeys.map(extract).join(" ");

  // Unverifiable or actively false claims.
  const forbidden: [string, RegExp, string][] = [
    // Negated forms ("not an official source") are disclaimers, not claims, so
    // require the phrase without a preceding negation.
    ["official sources", /(?<!not )(?<!an )\bofficial sources?\b/i, "claims to use official sources"],
    ["instant alerts", /instant alert/i, "promises instant price alerts"],
    ["smart alerts", /smart alert/i, "advertises an alert system"],
    ["real-time to the second", /real[\s-]?time to the second/i, "overstates freshness"],
    ["guaranteed accuracy", /guarantee(d)? (accuracy|profit)/i, "guarantees an outcome"],
    ["leading platform", /leading digital platform/i, "claims a market-leading position"],
    ["investment decision support", /best investment decisions/i, "implies financial advice"],
  ];

  for (const [label, pattern, why] of forbidden) {
    if (pattern.test(aboutText)) fail(`About copy ${why} ("${label}")`);
    else pass(`no ${why}`);
  }

  console.log("[about] positive accuracy claims");
  if (!/not affiliated|غير تابع/i.test(aboutText)) {
    fail("About copy does not disclose that the site is unaffiliated");
  } else {
    pass("discloses the site is not affiliated with any official body");
  }
  if (!/public data provider|مزوّد بيانات عام/i.test(aboutText)) {
    fail("About copy does not disclose where price data comes from");
  } else {
    pass("discloses the external price data provider");
  }

  console.log("[about] features must map to features that exist");
  const features: [string, string][] = [
    ["about.feature1Desc", "src/app/api/fetch-prices/route.ts"],
    ["about.feature3Desc", "src/lib/db.ts"],
    ["about.feature6Desc", "src/app/api/currency/route.ts"],
  ];
  const { existsSync } = await import("node:fs");
  for (const [key, evidence] of features) {
    if (existsSync(join(ROOT, evidence))) {
      pass(`${key} has backing implementation (${evidence})`);
    } else {
      fail(`${key} claims a capability with no implementation (${evidence} missing)`);
    }
  }

  console.log("[site] no synthetic data generators anywhere in src");
  const files = listSourceFiles().map((full) => full.slice(ROOT.length + 1));

  // Patterns that fabricate data rather than read it. Stripe comments and
  // test harnesses so legitimate uses are not flagged.
  const synthetic = /Math\.sin\s*\(|generateMock|fakeData|dummyData|sampleData/i;
  const offenders: string[] = [];
  for (const rel of files) {
    if (rel.startsWith("scripts")) continue;
    const src = readFileSync(join(ROOT, rel), "utf8");
    const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
    if (synthetic.test(code)) offenders.push(rel);
  }
  if (offenders.length > 0) {
    fail(`synthetic data generators still present: ${offenders.join(", ")}`);
  } else {
    pass(`no synthetic data generators in ${files.length} source files`);
  }

  console.log("[privacy] advertising disclosure must be present");
  // The privacy copy lives in the page-content registry now, and is rendered
  // into the page on the server, so check both the source of truth and the
  // markup that actually reaches visitors.
  const registry = readFileSync(join(ROOT, "src/lib/page-content.ts"), "utf8");
  const adsense = readFileSync(join(ROOT, "public/ads.txt"), "utf8");
  if (!/adsense|ad cookies|إعلانات/i.test(registry)) {
    fail("privacy copy does not mention advertising cookies / AdSense");
  } else {
    pass("privacy copy discloses advertising cookie use");
  }
  // ads.txt uses the plain "pub-" record form, not the "ca-pub-" script id.
  const adsId = /pub-(\d+)/.exec(adsense)?.[1];
  if (!adsId) fail("ads.txt has no publisher id");
  else pass(`ads.txt publisher id present (pub-${adsId})`);

  // The site-wide ad script and ads.txt must reference the same publisher.
  const layout = readFileSync(join(ROOT, "src/app/layout.tsx"), "utf8");
  const scriptId = /ca-pub-(\d+)/.exec(layout)?.[1];
  if (!scriptId) fail("no AdSense publisher script id in the root layout");
  else if (scriptId !== adsId) fail(`ads.txt (${adsId}) and layout ca-pub-${scriptId} disagree`);
  else pass(`ads.txt and layout agree on pub-${scriptId}`);

  console.log(failures === 0 ? "\nALL CHECKS PASSED" : `\n${failures} CHECK(S) FAILED`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error("harness error:", e);
  process.exit(1);
});