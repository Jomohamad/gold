"use client";

export function PageVisibilityToggle({
  enabled,
  togglable,
  onToggle,
  disabledTitle,
}: {
  enabled: boolean;
  togglable: boolean;
  onToggle: () => void;
  /** Tooltip when the switch is disabled; defaults to the "always visible" text. */
  disabledTitle?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      onClick={onToggle}
      disabled={!togglable}
      title={togglable ? undefined : (disabledTitle ?? "Always visible")}
      className={
        "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors duration-200 " +
        (enabled ? "bg-emerald-500" : "bg-muted border border-border/50") +
        (togglable ? "" : " cursor-not-allowed opacity-40")
      }
    >
      <span
        className={
          "absolute start-1 top-0.5 size-4 rounded-full bg-white shadow-sm transition-transform duration-200 " +
          (enabled ? "ltr:translate-x-5 rtl:-translate-x-5" : "translate-x-0")
        }
      />
    </button>
  );
}
