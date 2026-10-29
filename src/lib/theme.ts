export const THEME_KEY = "theme";
export const THEME_EVENT = "egold:theme";

export type ThemeName = "light" | "dark";

/**
 * Applies a theme to the document and remembers it locally.
 *
 * The Navbar also listens to `THEME_EVENT`, so a change made from the account
 * settings is reflected in the header immediately instead of only after a
 * reload. `persist: false` is used for a server preference that should win on
 * the next visit without overwriting the visitor's explicit local choice.
 */
export function applyTheme(theme: ThemeName, persist = true) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", theme === "dark");
  if (persist) {
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch {
      // Storage can be blocked; the class change still takes effect.
    }
  }
  window.dispatchEvent(new CustomEvent(THEME_EVENT, { detail: theme }));
}
