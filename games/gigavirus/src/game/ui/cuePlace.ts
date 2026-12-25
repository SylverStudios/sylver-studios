import type { Box } from "./fitPlan.ts";
import { boxDistance } from "./threatCard.ts";
import type { Disk } from "./threatCard.ts";

export interface CueInput {
  /** The screen in device px. */
  view: Box;
  /** Where the ray starts (the view's centre) and its direction toward the off-screen flower. */
  from: { x: number; y: number };
  dx: number;
  dy: number;
  /** The cue's furthest reach from its centre: the chevron tip at full pop and beat. */
  reach: number;
  /** How far the whole cue stays inside each screen edge: the edge rail and a margin. */
  inset: number;
  /** No part of the cue above this line. */
  top: number;
  /** Clear space kept between the cue's reach and anything it avoids. */
  gap: number;
  /** The HUD's boxes: score row, bars, CRITICAL MASS, Frenzy, pause, the DASH label. */
  avoid: ReadonlyArray<Box>;
  /** The live touch controls and the swimmer, as disks. */
  zones: ReadonlyArray<Disk>;
  /** Where the cue sat last frame, so a small turn of the flower moves it a little and never flips it across. */
  last?: CueSpot;
}

/** The edge rail's width in CSS px; the whole cue, chevron tip and pop included, stays this far plus a margin inside. */
export const RAIL_PX = 16;
export const CUE_MARGIN = 8;
/** The cue flower's size in CSS px, and how much it swells when a flower opens unseen. */
export const CUE_PX = 7;
export const CUE_POP = 0.5;
/** The cue's furthest reach from its centre (the chevron tip) at full pop and beat, in multiples of its size. */
export const CUE_REACH = 3 * (1 + CUE_POP) * 1.08;
/** No part of the cue in the screen's top 96 CSS px below the safe area, whatever the HUD rows measure. */
const CUE_TOP = 96;
/** Clear CSS px between the cue's full reach and any HUD box, control zone or the swimmer. */
const CUE_GAP = 4;
/** Where the cue's centre sits, in device px, and how many degrees its ray turned off the flower's bearing. */
export interface CueSpot {
  x: number;
  y: number;
  turn: number;
}

/** Spots tried along each ray, in CSS px. */
const STEP = 2;
/** How far, in degrees, the cue may turn off the flower's bearing when the straight ray has no clear point. */
const TURN_MAX = 90;
const TURN_STEP = 5;
/** One degree of turn off the bearing weighs as much as this many CSS px walked in from the edge. */
const TURN_PX = 20;
/** A move from last frame's spot is free up to this many CSS px; past it, each px weighs MOVE_COST px walked in. */
const FREE_PX = 12;
const MOVE_COST = 3;

/** The cue's reach, edge inset, top line and gap in device px. */
export function cueMetrics(
  dpr: number,
  safeTop: number,
): Pick<CueInput, "reach" | "inset" | "top" | "gap"> {
  return {
    reach: CUE_PX * CUE_REACH * dpr,
    inset: (RAIL_PX + CUE_MARGIN) * dpr,
    top: safeTop + CUE_TOP * dpr,
    gap: CUE_GAP * dpr,
  };
}

function clearOf(i: CueInput, x: number, y: number): boolean {
  const need = i.reach + i.gap;
  return (
    i.avoid.every((b) => b.w <= 0 || b.h <= 0 || boxDistance(b, x, y) >= need) &&
    i.zones.every((z) => z.r <= 0 || Math.hypot(x - z.x, y - z.y) - z.r >= need)
  );
}

/** How far along a ray the whole cue can sit before it crosses the edge inset or the top line. */
function room(i: CueInput, ux: number, uy: number): number {
  const v = i.view;
  const x0 = v.x + i.inset + i.reach;
  const x1 = v.x + v.w - i.inset - i.reach;
  const y0 = Math.max(v.y + i.inset, i.top) + i.reach;
  const y1 = v.y + v.h - i.inset - i.reach;
  const { x: cx, y: cy } = i.from;
  return Math.min(
    Math.abs(ux) < 1e-9 ? Number.POSITIVE_INFINITY : (ux > 0 ? x1 - cx : cx - x0) / Math.abs(ux),
    Math.abs(uy) < 1e-9 ? Number.POSITIVE_INFINITY : (uy > 0 ? y1 - cy : cy - y0) / Math.abs(uy),
  );
}

/**
 * The cue's centre: the clear spot (its whole reach, tip included, inside the edge inset, below `top` and clear of every
 * HUD box and control zone) that best keeps it on the flower's bearing and out at the screen edge. Each degree it turns
 * off the bearing costs as much as TURN_PX px walked in from the edge. Given where it sat last frame, any move past
 * FREE_PX costs too, so a small turn of the flower slides it along and never throws it across a thumb or to the other
 * side (the ray through its old place is always among those tried); it moves far only when its old place stops being
 * any good. Null when no ray within the turn limit has a clear spot.
 */
export function placeCue(i: CueInput): CueSpot | null {
  const len = Math.hypot(i.dx, i.dy);
  if (len < 1e-6) {
    return null;
  }
  const a = Math.atan2(i.dy, i.dx);
  const scale = i.reach / CUE_PX / CUE_REACH;
  let best: CueSpot | null = null;
  let bestCost = Number.POSITIVE_INFINITY;
  const turns: Array<number> = [0];
  if (i.last) {
    const was = Math.atan2(i.last.y - i.from.y, i.last.x - i.from.x) - a;
    const t = (Math.atan2(Math.sin(was), Math.cos(was)) * 180) / Math.PI;
    if (Math.abs(t) <= TURN_MAX) {
      turns.unshift(t);
    }
  }
  for (let k = TURN_STEP; k <= TURN_MAX; k += TURN_STEP) {
    turns.push(k, -k);
  }
  for (const t of turns) {
    const r = a + (t * Math.PI) / 180;
    const ux = Math.cos(r);
    const uy = Math.sin(r);
    const far = room(i, ux, uy);
    const turnCost = Math.abs(t) * TURN_PX * scale;
    if (turnCost >= bestCost) {
      continue;
    }
    for (let d = Math.max(0, far); d >= 0; d -= STEP * scale) {
      const x = i.from.x + ux * d;
      const y = i.from.y + uy * d;
      let cost = turnCost + (far - d);
      if (i.last) {
        cost += MOVE_COST * Math.max(0, Math.hypot(x - i.last.x, y - i.last.y) - FREE_PX * scale);
      }
      if (cost < bestCost && clearOf(i, x, y)) {
        best = { x, y, turn: t };
        bestCost = cost;
      }
    }
  }
  return best;
}

/** Whether a cue at (x, y) with its full reach stays inside the inset, below `top` and clear of every box and zone. */
export function cueClear(i: CueInput, x: number, y: number): boolean {
  const v = i.view;
  const e = 1e-6;
  return (
    x - i.reach >= v.x + i.inset - e &&
    x + i.reach <= v.x + v.w - i.inset + e &&
    y - i.reach >= Math.max(v.y + i.inset, i.top) - e &&
    y + i.reach <= v.y + v.h - i.inset + e &&
    clearOf({ ...i, gap: 0 }, x, y)
  );
}
