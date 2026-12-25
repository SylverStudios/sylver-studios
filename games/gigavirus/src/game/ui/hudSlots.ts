import type { Box } from "./fitPlan.ts";

/**
 * Who keeps a HUD text's pixels when two would share them. Warnings and the class card rank first, level with the
 * score row, the Frenzy line and CRITICAL MASS, which never move; toasts and celebration tallies next; banners, titles
 * and lesser callouts yield.
 */
export const TEXT_RANK = {
  warning: 5,
  fixed: 5,
  toast: 3,
  tally: 2,
  title: 1.5,
  callout: 1.2,
  banner: 1,
} as const;

export interface HudText<T> {
  id: T;
  box: Box;
  rank: number;
}

export function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** The texts that must give way this frame: each one that shares pixels with a text of higher rank still shown. */
export function yielders<T>(texts: ReadonlyArray<HudText<T>>): Array<T> {
  const order = [...texts].toSorted((a, b) => b.rank - a.rank);
  const shown: Array<HudText<T>> = [];
  const out: Array<T> = [];
  for (const t of order) {
    if (shown.some((s) => s.rank > t.rank && overlaps(s.box, t.box))) {
      out.push(t.id);
    } else {
      shown.push(t);
    }
  }
  return out;
}

/**
 * The first top, from the wanted one down in steps, at which a text's footprint shares no pixels with what is already
 * shown and still ends above the floor; null when there is none, and the text waits.
 */
export function slotBelow(
  want: Box,
  taken: ReadonlyArray<Box>,
  floor: number,
  step: number,
): number | null {
  for (let y = want.y; y + want.h <= floor; y += step) {
    const at = { ...want, y };
    if (!taken.some((b) => overlaps(at, b))) {
      return y;
    }
  }
  return null;
}
