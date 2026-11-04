"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  isKnownPublicToken,
  getCachedPublicHref,
  getPublicHref,
  getPublicHrefs,
  hasResolvedPublicPath,
  navigateToPublicHref,
  resolveInternalPathname,
  seedPublicHrefs,
} from "@/lib/url-obfuscation-client";
import {
  isOpaqueTokenPath,
  isPublicObfuscatablePath,
  splitInternalHref,
} from "@/lib/url-obfuscation-shared";

interface UrlObfuscationContextValue {
  initialTokens: Record<string, string>;
  version: number;
  internalPathname: string;
  internalPathResolved: boolean;
}

const UrlObfuscationContext = createContext<UrlObfuscationContextValue>({
  initialTokens: {},
  version: 0,
  internalPathname: "/",
  internalPathResolved: true,
});

function toInternalHref(raw: string): string | null {
  if (!raw || raw.startsWith("#") || raw.startsWith("//")) return null;
  if (/^(?:mailto|tel|javascript|data|blob):/i.test(raw)) return null;
  if (raw.startsWith("/")) return raw;

  try {
    const url = new URL(raw, window.location.href);
    if (url.origin !== window.location.origin) return null;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}

/**
 * Global, opt-out-free link obfuscation.
 *
 * Existing and future public links are covered without editing every call site:
 * links already rendered in the DOM are rewritten on hydration, a
 * MutationObserver handles links added later, and a capture-phase click handler
 * guarantees the first navigation to an unrewritten link still lands on its
 * opaque address. Admin/API/auth/static links are left untouched.
 */
export function UrlObfuscationProvider({
  initialTokens,
  children,
}: {
  initialTokens: Record<string, string>;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [version, setVersion] = useState(0);
  // Only an opaque address needs asynchronous resolution. Readable addresses
  // are derived directly so no state is set synchronously from an effect.
  const [resolvedTokenPath, setResolvedTokenPath] = useState<{
    token: string;
    path: string;
  } | null>(null);
  const seededRef = useRef(false);

  const currentPathname = pathname || "/";
  const opaquePath = isOpaqueTokenPath(currentPathname);
  const tokenResolved =
    resolvedTokenPath?.token === currentPathname ? resolvedTokenPath.path : null;
  const internalPathname = opaquePath ? tokenResolved ?? currentPathname : currentPathname;
  const internalPathResolved = !opaquePath || tokenResolved !== null;

  const bump = useCallback(() => {
    setVersion((value) => value + 1);
  }, []);

  // Seed the browser cache with the tokens rendered by the server. This makes
  // the SSR hrefs of navigation/footer links opaque from the first paint.
  useEffect(() => {
    if (seededRef.current) return;
    seededRef.current = true;
    seedPublicHrefs(initialTokens);
    bump();
  }, [initialTokens, bump]);

  // Resolve the internal name for analytics/active navigation. A token only
  // needs one lookup per tab; readable paths need none.
  useEffect(() => {
    if (!isOpaqueTokenPath(currentPathname)) return;
    let cancelled = false;
    void resolveInternalPathname(currentPathname).then((resolved) => {
      if (!cancelled) {
        setResolvedTokenPath({ token: currentPathname, path: resolved });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [currentPathname]);

  // Rewrite every current and future internal anchor.
  useEffect(() => {
    let flushing = false;
    let disposed = false;

    const collect = () => {
      if (disposed || typeof document === "undefined") return;
      const pending = new Map<string, Set<HTMLAnchorElement>>();

      document.querySelectorAll<HTMLAnchorElement>("a[href]").forEach((anchor) => {
        if (anchor.dataset.egoldPublicLink === "1") return;
        const raw = anchor.getAttribute("href");
        if (!raw) return;

        const internal = toInternalHref(raw);
        if (!internal) {
          anchor.dataset.egoldPublicLink = "1";
          return;
        }

        const split = splitInternalHref(internal);
        if (!split || !isPublicObfuscatablePath(split.path)) {
          anchor.dataset.egoldPublicLink = "1";
          return;
        }

        if (hasResolvedPublicPath(split.path) || isKnownPublicToken(split.path)) {
          const resolved = getCachedPublicHref(internal);
          if (resolved !== raw) anchor.setAttribute("href", resolved);
          anchor.dataset.egoldPublicLink = "1";
          return;
        }

        // Leave the anchor unmarked until the request finishes, otherwise the
        // flush pass below would see it as already handled and never resolve it.
        const group = pending.get(internal) ?? new Set<HTMLAnchorElement>();
        group.add(anchor);
        pending.set(internal, group);
      });

      return pending;
    };

    const flush = async () => {
      if (disposed || flushing) return;
      flushing = true;

      try {
        // Loop so anchors added while a batch request is in flight are picked
        // up instead of being left readable until the next DOM change.
        let again = true;
        while (again && !disposed) {
          again = false;
          const pending = collect();
          if (!pending || pending.size === 0) break;

          const hrefs = [...pending.keys()];
          const resolved = await getPublicHrefs(hrefs);
          if (disposed) return;

          for (const [href, anchors] of pending) {
            const next = resolved[href] ?? href;
            for (const anchor of anchors) {
              if (!anchor.isConnected) continue;
              if (next !== href) anchor.setAttribute("href", next);
              anchor.dataset.egoldPublicLink = "1";
            }
          }
          bump();

          // A mutation that arrived mid-request belongs to this flush.
          again = pending.size > 0;
        }
      } finally {
        flushing = false;
      }
    };

    const requestFlush = () => {
      void flush();
    };

    // Resolve the anchors rendered in this pass (and any already present).
    requestFlush();

    const observer = new MutationObserver((mutations) => {
      for (const mutation of mutations) {
        if (mutation.type === "attributes") {
          const target = mutation.target as HTMLElement;
          if (target instanceof HTMLAnchorElement && target.dataset.egoldPublicLink !== "1") {
            requestFlush();
            return;
          }
          continue;
        }
        if (mutation.addedNodes.length > 0) {
          requestFlush();
          return;
        }
      }
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["href"],
    });

    return () => {
      disposed = true;
      observer.disconnect();
    };
  }, [bump, pathname]);

  // A click that happens before a link has been rewritten must still land on the
  // opaque address. Modified clicks/new tabs are left to the browser; the proxy
  // redirects their readable path to the same token.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;

      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest<HTMLAnchorElement>("a[href]");
      if (!anchor) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;

      const raw = anchor.getAttribute("href");
      if (!raw) return;
      const internal = toInternalHref(raw);
      if (!internal) return;
      const split = splitInternalHref(internal);
      if (!split) return;

      // The DOM href may already be the opaque form while the React `Link`
      // still holds the readable prop it was rendered with. If the click is
      // left to Next, it pushes that readable prop and the address bar becomes
      // readable again, so the interceptor always drives the router itself.
      if (isOpaqueTokenPath(split.path)) {
        event.preventDefault();
        router.push(internal);
        return;
      }

      if (!isPublicObfuscatablePath(split.path)) return;

      event.preventDefault();
      const cached = getCachedPublicHref(internal);
      if (cached !== internal) {
        router.push(cached);
        return;
      }

      void getPublicHref(split.path)
        .then((token) => router.push(`${token}${split.suffix}`))
        .catch(() => router.push(internal));
    };

    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [router]);

  const value = useMemo(
    () => ({ initialTokens, version, internalPathname, internalPathResolved }),
    [initialTokens, version, internalPathname, internalPathResolved]
  );

  return (
    <UrlObfuscationContext.Provider value={value}>
      {children}
    </UrlObfuscationContext.Provider>
  );
}

/** Function-style resolver for links rendered inside a map/list. */
export function usePublicHrefResolver(): (href: string) => string {
  const { initialTokens, version } = useContext(UrlObfuscationContext);

  return useCallback(
    (href: string) => {
      void version;
      const split = splitInternalHref(href);
      if (!split || !isPublicObfuscatablePath(split.path)) return href;
      const fromServer = initialTokens[split.path];
      if (fromServer) return `${fromServer}${split.suffix}`;
      return getCachedPublicHref(href);
    },
    [initialTokens, version]
  );
}

export function usePublicHref(href: string): string {
  const resolve = usePublicHrefResolver();
  return useMemo(() => resolve(href), [resolve, href]);
}

export function useInternalPathname(): string {
  return useContext(UrlObfuscationContext).internalPathname;
}

/** False while an opaque address is being resolved to its internal path. */
export function useInternalPathResolved(): boolean {
  return useContext(UrlObfuscationContext).internalPathResolved;
}

export async function pushPublicHref(
  router: { push(href: string): void },
  href: string
): Promise<void> {
  await navigateToPublicHref(router, href);
}
