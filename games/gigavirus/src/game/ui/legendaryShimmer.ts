/** How far in from the card's edge the Legendary shimmer may reach, in ui pixels: inside every content inset. */
export const SHIMMER_BAND = 4;
/** The sparkle sprite's size in ui pixels: centered on the frame line, it reaches exactly SHIMMER_BAND inward. */
export const SHIMMER_SIZE = SHIMMER_BAND * 2;
/** How far below the top edge the rarity and level chips reach, in ui pixels; the sweep stays under it. */
export const CHIP_DROP = 8;

export interface SparkAt {
  x: number;
  y: number;
}

/**
 * Where a sparkle sits on a `w`×`h` card (center origin, ui pixels) at sweep progress `k` in 0..1:
 * down the left frame line from under the chips, along the bottom, and up the right.
 */
export function shimmerPoint(w: number, h: number, k: number): SparkAt {
  const top = -h / 2 + CHIP_DROP + SHIMMER_SIZE / 2;
  const side = Math.max(0, h / 2 - top);
  let d = Math.min(Math.max(k, 0), 1) * (side + w + side);
  if (d <= side) {
    return { x: -w / 2, y: top + d };
  }
  d -= side;
  if (d <= w) {
    return { x: -w / 2 + d, y: h / 2 };
  }
  d -= w;
  return { x: w / 2, y: h / 2 - d };
}

/**
 * The frame flare's stroke: a SHIMMER_BAND-wide line whose outer edge is the card's own edge, down the left
 * frame line from under the chips, along the bottom and up the right. Points in ui pixels, center origin.
 */
export function flarePath(w: number, h: number): Array<SparkAt> {
  const inset = SHIMMER_BAND / 2;
  const top = -h / 2 + CHIP_DROP;
  return [
    { x: -w / 2 + inset, y: top },
    { x: -w / 2 + inset, y: h / 2 - inset },
    { x: w / 2 - inset, y: h / 2 - inset },
    { x: w / 2 - inset, y: top },
  ];
}
