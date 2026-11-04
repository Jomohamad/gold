"use client";

import { useEffect, useRef } from "react";
import { useSearchParams } from "next/navigation";
import { trackEvent, trackPageView } from "@/lib/analytics";
import {
  useInternalPathname,
  useInternalPathResolved,
} from "@/components/url-obfuscation-provider";

/**
 * Real analytics instrumentation.
 *
 * Mounted once in the root layout. It records a `page_view` for every route
 * change (client-side navigations included) and a `session_start` the first time
 * a session id is seen in this tab. Both are backed by real events in
 * `analytics_events`; nothing is synthesised.
 *
 * Query strings are deliberately dropped so searches and tokens never leak into
 * the analytics store.
 */
export function AnalyticsTracker() {
  const pathname = useInternalPathname();
  const resolved = useInternalPathResolved();
  const searchParams = useSearchParams();
  const startedRef = useRef(false);

  // session_start once per tab, on the first committed route.
  useEffect(() => {
    if (!resolved) return;
    if (startedRef.current) return;
    startedRef.current = true;
    trackEvent({ name: "session_start", path: pathname || "/" });
  }, [pathname, resolved]);

  // page_view on every route change. Wait until an opaque address has been
  // resolved, so the token itself is never stored as a page path.
  useEffect(() => {
    if (!resolved || !pathname) return;
    const timer = setTimeout(() => {
      trackPageView(pathname);
    }, 0);
    return () => clearTimeout(timer);
  }, [pathname, searchParams, resolved]);

  return null;
}
