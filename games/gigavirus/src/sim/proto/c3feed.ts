import { dishSd } from "./c3route.ts";
import type { Walker } from "./c3route.ts";

export interface SeedSeg {
  t: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export type SeedState = "wait" | "fly" | "eaten" | "dissolve" | "gone";

export interface C3Seed {
  id: number;
  set: number;
  route: number;
  idx: number;
  r: number;
  t0: number;
  life: number;
  ox: number;
  oy: number;
  a: number;
  segs: Array<SeedSeg>;
  state: SeedState;
  doneAt: number;
  fromX: number;
  fromY: number;
  x: number;
  y: number;
}

export interface Vec {
  x: number;
  y: number;
}

export interface SegHit {
  d: number;
  u: number;
}

export interface Dish {
  hw: number;
  hh: number;
  rc: number;
}

export interface SeedFlight {
  v0: number;
  v1: number;
  life: number;
  steep: number;
}

function wallNormal(x: number, y: number, d: Dish): Vec {
  const e = 0.5;
  const gx = dishSd(x + e, y, d.hw, d.hh, d.rc) - dishSd(x - e, y, d.hw, d.hh, d.rc);
  const gy = dishSd(x, y + e, d.hw, d.hh, d.rc) - dishSd(x, y - e, d.hw, d.hh, d.rc);
  const l = Math.hypot(gx, gy) || 1;
  return { x: gx / l, y: gy / l };
}

const STEP = 1 / 120;

function runUntilWall(
  x: number,
  y: number,
  dx: number,
  dy: number,
  v: number,
  dur: number,
  dish: Dish,
  r: number,
): number {
  for (let tau = STEP; tau <= dur; tau += STEP) {
    if (dishSd(x + dx * v * tau, y + dy * v * tau, dish.hw, dish.hh, dish.rc) > -r) {
      return tau - STEP;
    }
  }
  return Number.POSITIVE_INFINITY;
}

function rebound(
  bx: number,
  by: number,
  dx: number,
  dy: number,
  fl: SeedFlight,
  left: number,
  dish: Dish,
  r: number,
): Vec {
  const n = wallNormal(bx, by, dish);
  const dn = dx * n.x + dy * n.y;
  const rx = dx - 2 * dn * n.x;
  const ry = dy - 2 * dn * n.y;
  const cl = Math.hypot(bx, by) || 1;
  const cx = -bx / cl;
  const cy = -by / cl;
  let best: Vec = { x: cx, y: cy };
  let bestRun = -1;
  for (const w of [0, 0.25, 0.5, 0.75, 1]) {
    let ux = rx * (1 - w) + cx * w;
    let uy = ry * (1 - w) + cy * w;
    const ul = Math.hypot(ux, uy) || 1;
    ux /= ul;
    uy /= ul;
    if (-(ux * n.x + uy * n.y) < fl.steep) {
      continue;
    }
    const run = Math.min(left, runUntilWall(bx, by, ux, uy, fl.v1, left + STEP, dish, r));
    if (run >= left - 1e-6) {
      return { x: ux, y: uy };
    }
    if (run > bestRun) {
      bestRun = run;
      best = { x: ux, y: uy };
    }
  }
  return best;
}

export function seedPath(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  fl: SeedFlight,
  dish: Dish,
  r: number,
): Array<SeedSeg> {
  const segs: Array<SeedSeg> = [{ t: 0, x: ox, y: oy, vx: dx * fl.v0, vy: dy * fl.v0 }];
  let cur = segs[0];
  let v = fl.v0;
  let ux = dx;
  let uy = dy;
  for (let i = 0; i < 4; i++) {
    const left = fl.life - cur.t;
    const tb = runUntilWall(cur.x, cur.y, ux, uy, v, left, dish, r);
    if (!Number.isFinite(tb)) {
      break;
    }
    const bx = cur.x + ux * v * tb;
    const by = cur.y + uy * v * tb;
    const t = cur.t + tb;
    const u = rebound(bx, by, ux, uy, fl, fl.life - t, dish, r);
    v = fl.v1;
    ux = u.x;
    uy = u.y;
    cur = { t, x: bx, y: by, vx: ux * v, vy: uy * v };
    segs.push(cur);
  }
  return segs;
}

export function seedAt(segs: ReadonlyArray<SeedSeg>, tau: number, out: Walker): void {
  let s = segs[0];
  for (const g of segs) {
    if (g.t <= tau) {
      s = g;
    } else {
      break;
    }
  }
  const u = Math.max(0, tau - s.t);
  out.x = s.x + s.vx * u;
  out.y = s.y + s.vy * u;
}

export function segPointDist(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  px: number,
  py: number,
): SegHit {
  const sx = bx - ax;
  const sy = by - ay;
  const l2 = sx * sx + sy * sy;
  const u = l2 > 1e-9 ? Math.max(0, Math.min(1, ((px - ax) * sx + (py - ay) * sy) / l2)) : 0;
  return { d: Math.hypot(px - ax - sx * u, py - ay - sy * u), u };
}
