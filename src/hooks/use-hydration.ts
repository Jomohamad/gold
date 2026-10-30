"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

/** Nothing ever changes, so there is nothing to subscribe to. */
const subscribeNoop = () => () => {};
const getClientHydrated = () => true;
const getServerHydrated = () => false;

/**
 * `true` only after React has hydrated the client tree.
 *
 * This replaces the `useEffect(() => setMounted(true), [])` pattern that the
 * React lint rules reject: the server render and the hydration pass both see
 * `false`, and React re-renders once with `true` as soon as it takes over.
 */
export function useHydrated(): boolean {
  return useSyncExternalStore(subscribeNoop, getClientHydrated, getServerHydrated);
}

/**
 * A clock that stays deterministic during SSR and updates on an interval.
 *
 * `initial` is what the server render (and hydration pass) sees, so callers keep
 * passing `0`/`null` semantics. The first real reading is scheduled
 * asynchronously rather than written directly inside the effect body, which
 * avoids a cascading render during paint.
 */
export function useNow(intervalMs = 60_000, initial = 0): number {
  const hydrated = useHydrated();
  const [now, setNow] = useState(initial);

  useEffect(() => {
    if (!hydrated || intervalMs <= 0) return;

    let active = true;
    let interval: ReturnType<typeof setInterval> | undefined;

    const timeout = setTimeout(() => {
      if (!active) return;
      setNow(Date.now());
      interval = setInterval(() => {
        if (active) setNow(Date.now());
      }, intervalMs);
    }, 0);

    return () => {
      active = false;
      clearTimeout(timeout);
      if (interval !== undefined) clearInterval(interval);
    };
  }, [hydrated, intervalMs]);

  return now;
}
