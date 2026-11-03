import { cn } from "@/lib/utils";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/**
 * Avatar for the member's real display name.
 *
 * When the member uploaded a small image it is shown; otherwise a deterministic
 * monogram is generated. The name is always rendered next to the avatar, so the
 * image itself is `aria-hidden` and never becomes the only label.
 */
export function ProfileAvatar({
  name,
  src,
  className,
}: {
  name: string;
  src?: string | null;
  className?: string;
}) {
  if (src) {
    return (
      <span
        aria-hidden
        className={cn(
          "relative flex shrink-0 overflow-hidden rounded-2xl bg-gold/10 ring-1 ring-gold/20",
          className
        )}
      >
        {/* eslint-disable-next-line @next/next/no-img-element -- avatars are same-origin upload paths or small legacy data URLs, never remote assets */}
        <img src={src} alt="" className="size-full object-cover" />
      </span>
    );
  }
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
