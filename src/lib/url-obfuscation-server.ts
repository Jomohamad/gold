import { encodePublicPath } from "./url-obfuscation";
import { isPublicObfuscatablePath } from "./url-obfuscation-shared";
import { PUBLIC_PAGES } from "./pages";

/**
 * Server-side seed for the browser link cache.
 *
 * The global client rewriter can resolve any link, but giving it the tokens for
 * the main navigation and footer on the first render keeps those hrefs opaque in
 * the server HTML as well. This is only a warm-up: it is not the list of routes
 * that get obfuscated, and a page added later still works through the client
 * resolver and the proxy.
 */
const SEED_PATHS = [
  "/advertisements",
  "/news/reports",
  "/news/analytics",
  "/portfolio",
  "/search",
] as const;

export function initialPublicTokens(): Record<string, string> {
  const paths = new Set<string>();
  for (const page of PUBLIC_PAGES) paths.add(page.href);
  for (const path of SEED_PATHS) paths.add(path);

  const tokens: Record<string, string> = {};
  for (const path of paths) {
    if (!isPublicObfuscatablePath(path)) continue;
    try {
      tokens[path] = `/${encodePublicPath(path)}`;
    } catch {
      // Missing/weak secret: leave the cache empty so readable links still work.
      return {};
    }
  }
  return tokens;
}
