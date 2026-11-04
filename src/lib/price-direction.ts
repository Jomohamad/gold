/**
 * One source of truth for "did the price move?".
 *
 * A zero change is deliberately neutral: it must never be rendered as a green
 * rising price and it must never gain a decorative "unchanged" dash. Callers
 * keep showing the real value (including a legitimate minus sign on a negative
 * number); only the direction decoration is suppressed.
 */

export type PriceMovementDirection = "up" | "down" | "unchanged";

/** Values this close to zero are treated as exactly unchanged. */
const EPSILON = 1e-9;

export function priceDirection(value: number | null | undefined): PriceMovementDirection {
  if (value === null || value === undefined || !Number.isFinite(value)) return "unchanged";
  if (value > EPSILON) return "up";
  if (value < -EPSILON) return "down";
  return "unchanged";
}

/** Text colour for a direction. Unchanged stays neutral, never green. */
export function directionTextClass(
  direction: PriceMovementDirection,
  neutral = "text-muted-foreground"
): string {
  if (direction === "up") return "text-emerald-500";
  if (direction === "down") return "text-red-500";
  return neutral;
}

/**
 * Prefix a signed number without inventing a sign for zero.
 * Negative values keep their real minus sign.
 */
export function signedNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "";
  return value > EPSILON ? "+" : "";
}
