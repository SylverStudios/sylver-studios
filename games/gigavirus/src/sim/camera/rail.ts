import type { ViewRect, ViewScreen } from "../types.ts";

export type RailMarkKind = "mother" | "food" | "volley" | "sweep";

export interface RailMark {
  kind: RailMarkKind;
  sx: number;
  sy: number;
  edible: boolean;
  key: number;
  sweep?: number;
  soon?: number;
}

export interface RailRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface RailPoint {
  x: number;
  y: number;
  nx: number;
  ny: number;
}

export interface PlacedMark extends RailPoint {
  kind: RailMarkKind;
  edible: boolean;
  keys: Array<number>;
  sweep?: number;
  soon: number;
  shift: number;
}

export const RAIL_INSET_PX = 3;
export const RAIL_FLOOR_CSS = 320;
const MERGE_PX = 24;
const SLIDE_STEPS = 8;

const PRIORITY: Record<RailMarkKind, number> = { sweep: 4, volley: 3, mother: 2, food: 1 };

export function railScreen(v: ViewRect): ViewScreen {
  if (v.screen) {
    return v.screen;
  }
  const k = RAIL_FLOOR_CSS / Math.max(1, Math.min(v.w, v.h));
  return { w: v.w * k, h: v.h * k, dpr: 1, safe: { top: 0, right: 0, bottom: 0, left: 0 } };
}

export function railRect(s: ViewScreen): RailRect {
  const inset = RAIL_INSET_PX * s.dpr;
  return {
    left: s.safe.left + inset,
    top: s.safe.top + inset,
    right: s.w - s.safe.right - inset,
    bottom: s.h - s.safe.bottom - inset,
  };
}

export function railPoint(rect: RailRect, sx: number, sy: number): RailPoint {
  const cx = (rect.left + rect.right) / 2;
  const cy = (rect.top + rect.bottom) / 2;
  const hw = (rect.right - rect.left) / 2;
  const hh = (rect.bottom - rect.top) / 2;
  const dx = sx - cx;
  const dy = sy - cy;
  const kx = Math.abs(dx) > 1e-6 ? hw / Math.abs(dx) : Number.POSITIVE_INFINITY;
  const ky = Math.abs(dy) > 1e-6 ? hh / Math.abs(dy) : Number.POSITIVE_INFINITY;
  const k = Math.min(kx, ky, 1);
  const x = cx + dx * k;
  const y = cy + dy * k;
  return kx < ky ? { x, y, nx: -Math.sign(dx), ny: 0 } : { x, y, nx: 0, ny: -Math.sign(dy) };
}

function nearest(placed: ReadonlyArray<PlacedMark>, x: number, y: number): number {
  let best = Number.POSITIVE_INFINITY;
  for (const q of placed) {
    best = Math.min(best, Math.hypot(q.x - x, q.y - y));
  }
  return best;
}

function freeSpot(
  rect: RailRect,
  p: RailPoint,
  placed: ReadonlyArray<PlacedMark>,
  gap: number,
): RailPoint {
  if (nearest(placed, p.x, p.y) >= gap) {
    return p;
  }
  const tx = -p.ny;
  const ty = p.nx;
  let best = p;
  let bestD = nearest(placed, p.x, p.y);
  for (let k = 1; k <= SLIDE_STEPS; k++) {
    for (const s of [1, -1]) {
      const d = (s * k * gap) / 2;
      const q = railPoint(rect, p.x + tx * d, p.y + ty * d);
      const free = nearest(placed, q.x, q.y);
      if (free >= gap) {
        return q;
      }
      if (free > bestD) {
        best = q;
        bestD = free;
      }
    }
  }
  return best;
}

export function placeRail(
  rect: RailRect,
  marks: ReadonlyArray<RailMark>,
  dpr: number,
): Array<PlacedMark> {
  const gap = MERGE_PX * dpr;
  const placed: Array<PlacedMark> = [];
  const order = [...marks].sort((a, b) => PRIORITY[b.kind] - PRIORITY[a.kind]);
  for (const mark of order) {
    const p = railPoint(rect, mark.sx, mark.sy);
    const same = placed.find(
      (q) =>
        q.kind === mark.kind && q.edible === mark.edible && Math.hypot(q.x - p.x, q.y - p.y) < gap,
    );
    if (same) {
      same.keys.push(mark.key);
      same.soon = Math.max(same.soon, mark.soon ?? 0);
      continue;
    }
    const at = freeSpot(rect, p, placed, gap);
    placed.push({
      ...at,
      kind: mark.kind,
      edible: mark.edible,
      keys: [mark.key],
      sweep: mark.sweep,
      soon: mark.soon ?? 0,
      shift: Math.hypot(at.x - p.x, at.y - p.y),
    });
  }
  return placed;
}
