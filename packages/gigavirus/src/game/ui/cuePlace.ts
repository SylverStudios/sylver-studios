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
/** Where the cue's centre sits, in device px. */
export interface CueSpot {
  x: number;
  y: number;
}

const STEP = 1;
/** How far, in degrees, the cue may turn off the flower's bearing when the straight ray has no clear point. */
const TURN_MAX = 90;
const TURN_STEP = 5;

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

function walk(i: CueInput, ux: number, uy: number): CueSpot | null {
  const v = i.view;
  const x0 = v.x + i.inset + i.reach;
  const x1 = v.x + v.w - i.inset - i.reach;
  const y0 = Math.max(v.y + i.inset, i.top) + i.reach;
  const y1 = v.y + v.h - i.inset - i.reach;
  const { x: cx, y: cy } = i.from;
  const room = Math.min(
    Math.abs(ux) < 1e-9 ? Number.POSITIVE_INFINITY : (ux > 0 ? x1 - cx : cx - x0) / Math.abs(ux),
    Math.abs(uy) < 1e-9 ? Number.POSITIVE_INFINITY : (uy > 0 ? y1 - cy : cy - y0) / Math.abs(uy),
  );
  for (let d = room; d >= 0; d -= STEP) {
    const x = cx + ux * d;
    const y = cy + uy * d;
    if (clearOf(i, x, y)) {
      return { x, y };
    }
  }
  return null;
}

/**
 * The cue's centre: on the ray toward the flower as far out as the whole cue, tip included, stays inside the edge
 * inset and below \`top\`; then walked back along the same ray until the whole cue clears every HUD box and control
 * zone. When nothing on that ray is clear (a thumb or the HUD over all of it), the nearest ray a few degrees either
 * side that has a clear point; the chevron still points at the flower. Null when none within the turn limit is clear.
 */
export function placeCue(i: CueInput): CueSpot | null {
  const len = Math.hypot(i.dx, i.dy);
  if (len < 1e-6) {
    return null;
  }
  const a = Math.atan2(i.dy, i.dx);
  for (let k = 0; k <= TURN_MAX; k += TURN_STEP) {
    for (const t of k === 0 ? [0] : [k, -k]) {
      const r = a + (t * Math.PI) / 180;
      const p = walk(i, Math.cos(r), Math.sin(r));
      if (p) {
        return p;
      }
    }
  }
  return null;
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
