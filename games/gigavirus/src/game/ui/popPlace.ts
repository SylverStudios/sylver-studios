import type { Box } from "./fitPlan.ts";

/** How far a pop moves to show whole, in device px. */
export interface PopShift {
  dx: number;
  dy: number;
}

/** A pop as drawn this frame: its box at its world point, and whether it carries action words rather than a score. */
export interface PopSpot {
  box: Box;
  word: boolean;
}

/** Where a pop goes this frame, and whether it shows: a score held into an action word's line yields when it cannot move. */
export interface PopPlace extends PopShift {
  show: boolean;
}

/** A span's start held inside `room` from `min`, centered when it cannot fit. */
function fit(lo: number, size: number, min: number, room: number): number {
  return size >= room ? min + (room - size) / 2 : Math.min(Math.max(lo, min), min + room - size);
}

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** How many free lines inward a held pop may step to clear another before it yields. */
const STEPS = 3;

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
    if (overlaps({ x, y, w: pop.w, h: pop.h }, k)) {
      y = Math.max(area.y, k.y - gap - pop.h);
    }
  }
  return { dx: x - pop.x, dy: y - pop.y };
}

/**
 * Every showing pop held whole on screen (`holdPop`). Where holding lands one pop on another, action words keep
 * their line and the other steps one free line inward, toward the screen's middle; a pop that still cannot clear
 * yields this frame. Pops that meet on their own world points are left as they are.
 */
export function placePops(
  pops: ReadonlyArray<PopSpot>,
  area: Box,
  avoid: ReadonlyArray<Box>,
  gap: number,
): Array<PopPlace> {
  const out: Array<PopPlace> = pops.map((p) => ({
    ...holdPop(p.box, area, avoid, gap),
    show: true,
  }));
  const held = out.map((s) => s.dx !== 0 || s.dy !== 0);
  const order = pops
    .map((_, i) => i)
    .sort((a, b) => Number(pops[b].word) - Number(pops[a].word) || a - b);
  const placed: Array<{ box: Box; held: boolean }> = [];
  const mid = area.y + area.h / 2;
  for (const i of order) {
    const p = pops[i];
    const s = out[i];
    let b = { ...p.box, x: p.box.x + s.dx, y: p.box.y + s.dy };
    let hit = placed.find((q) => (held[i] || q.held) && overlaps(b, q.box));
    for (let k = 0; hit && k < STEPS; k++) {
      const down = b.y + b.h / 2 <= mid;
      const next = { ...b, y: down ? hit.box.y + hit.box.h + gap : hit.box.y - gap - b.h };
      const again = holdPop(next, area, avoid, gap);
      b = { ...next, x: next.x + again.dx, y: next.y + again.dy };
      held[i] = true;
      hit = placed.find((q) => overlaps(b, q.box));
    }
    out[i] = { dx: b.x - p.box.x, dy: b.y - p.box.y, show: !hit };
    if (!hit) {
      placed.push({ box: b, held: held[i] });
    }
  }
  return out;
}
