"use client";

import { Suspense } from "react";
import Script from "next/script";
import { AnalyticsTracker } from "@/components/analytics-tracker";
import { useConsent } from "@/components/consent/consent-provider";

const ADSENSE_CLIENT = "ca-pub-3541025583422325";

/**
 * Optional scripts that must not run before consent.
 *
 * The AdSense library and the first-party analytics beacon are mounted only
 * when their category is allowed. Necessary auth/session cookies are unaffected
 * and keep working without a choice.
 */
export function ConsentScripts() {
  const { allows } = useConsent();

  return (
    <>
      {allows("analytics") && (
        <Suspense fallback={null}>
          <AnalyticsTracker />
        </Suspense>
      )}
      {allows("marketing") && (
        <Script
          id="adsbygoogle-init"
          async
          strategy="afterInteractive"
          crossOrigin="anonymous"
          src={`https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${ADSENSE_CLIENT}`}
        />
      )}
    </>
  );
}
