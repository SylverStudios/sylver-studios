import type { Box } from "./fitPlan.ts";

/** How far a pop moves to show whole, in device px. */
export interface PopShift {
  dx: number;
  dy: number;
}

/** A span's start held inside `room` from `min`, centred when it cannot fit. */
function fit(lo: number, size: number, min: number, room: number): number {
  return size >= room ? min + (room - size) / 2 : Math.min(Math.max(lo, min), min + room - size);
}

/**
 * How far to move a pop so all of it shows: inside `area` (the screen inside the safe insets, below the top HUD
 * rows) and off every `avoid` box (the live touch controls), lifted clear above any it would cover. A pop already
 * clear stays where it is, on its world point.
 */
export function holdPop(pop: Box, area: Box, avoid: ReadonlyArray<Box>, gap: number): PopShift {
  const x = fit(pop.x, pop.w, area.x, area.w);
  let y = fit(pop.y, pop.h, area.y, area.h);
  for (const k of [...avoid].sort((a, b) => b.y - a.y)) {
    if (k.w <= 0 || k.h <= 0) {
      continue;
    }
    if (x < k.x + k.w && k.x < x + pop.w && y < k.y + k.h && k.y < y + pop.h) {
      y = Math.max(area.y, k.y - gap - pop.h);
    }
  }
  return { dx: x - pop.x, dy: y - pop.y };
}
