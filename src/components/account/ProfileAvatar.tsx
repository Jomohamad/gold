import { cn } from "@/lib/utils";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/**
 * Initials avatar derived from the member's real display name.
 *
 * There is no image-upload storage in the project, so the profile shows a
 * deterministic monogram instead of inventing a placeholder image. Marks itself
 * `aria-hidden` because the name it is generated from is always shown next to it.
 */
export function ProfileAvatar({ name, className }: { name: string; className?: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-gold/30 to-gold/5 font-bold text-gold ring-1 ring-gold/20",
        className
      )}
    >
      {initials(name)}
    </div>
  );
}
