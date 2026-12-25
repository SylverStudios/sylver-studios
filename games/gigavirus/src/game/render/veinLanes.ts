import type { ViewRect } from "../../sim/types.ts";
import { CURRENT, laneRadius } from "../../sim/vein.ts";

export const LANE_SHARE = 0.75;
const LANE_TRIES = 6;

export interface LaneSpot {
  lane: number;
  theta: number;
  offset: number;
  x: number;
  y: number;
}

function inView(x: number, y: number, view: ViewRect): boolean {
  return x >= view.x && x <= view.x + view.w && y >= view.y && y <= view.y + view.h;
}

export function placeOnLane(spot: LaneSpot, time: number, arenaR: number): void {
  const rho = CURRENT.lanes[spot.lane] ?? 0;
  const r = laneRadius(rho, spot.theta, time, arenaR) + spot.offset;
  spot.x = Math.cos(spot.theta) * r;
  spot.y = Math.sin(spot.theta) * r;
}

export function pickLaneSpot(
  view: ViewRect,
  time: number,
  arenaR: number,
  random: () => number,
  out: LaneSpot,
): boolean {
  for (let i = 0; i < LANE_TRIES; i++) {
    const x = view.x + random() * view.w;
    const y = view.y + random() * view.h;
    const r = Math.hypot(x, y);
    out.theta = Math.atan2(y, x);
    out.offset = CURRENT.laneHalfWidth * (random() + random() - 1);
    let best = -1;
    let bestD = Number.POSITIVE_INFINITY;
    for (let k = 0; k < CURRENT.lanes.length; k++) {
      out.lane = k;
      placeOnLane(out, time, arenaR);
      const d = Math.abs(r - Math.hypot(out.x, out.y));
      if (d < bestD && inView(out.x, out.y, view)) {
        best = k;
        bestD = d;
      }
    }
    if (best >= 0) {
      out.lane = best;
      placeOnLane(out, time, arenaR);
      return true;
    }
  }
  out.lane = -1;
  return false;
}

export function pickStreakSpot(
  view: ViewRect,
  time: number,
  arenaR: number,
  random: () => number,
  out: LaneSpot,
): boolean {
  if (random() < LANE_SHARE && pickLaneSpot(view, time, arenaR, random, out)) {
    return true;
  }
  out.lane = -1;
  out.offset = 0;
  out.x = view.x + random() * view.w;
  out.y = view.y + random() * view.h;
  out.theta = Math.atan2(out.y, out.x);
  return Math.hypot(out.x, out.y) <= arenaR - 6;
}

export function rideLane(
  spot: LaneSpot,
  speed: number,
  dt: number,
  time: number,
  arenaR: number,
): void {
  const r = Math.max(1, Math.hypot(spot.x, spot.y));
  spot.theta += (speed / r) * dt;
  placeOnLane(spot, time, arenaR);
}
