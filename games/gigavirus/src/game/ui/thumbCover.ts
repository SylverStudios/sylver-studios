export const THUMB_LINGER = 0.5;

export interface ThumbCover {
  x: number;
  y: number;
  lift: number;
}

/**
 * Where the stick thumb covers the screen: its live position while held, then the
 * same spot for a short linger after it lifts, then nothing.
 */
export function trackThumb(
  prev: ThumbCover | null,
  held: { x: number; y: number } | null,
  now: number,
): ThumbCover | null {
  if (held) {
    return { x: held.x, y: held.y, lift: -1 };
  }
  if (!prev) {
    return null;
  }
  if (prev.lift < 0) {
    return { x: prev.x, y: prev.y, lift: now };
  }
  return now - prev.lift >= THUMB_LINGER ? null : prev;
}
