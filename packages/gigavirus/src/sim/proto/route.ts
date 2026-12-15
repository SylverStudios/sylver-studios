import { len, wrapAngle } from "../math.ts";
import type { PlayerBody } from "../player.ts";

export interface RouteDot {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  t0: number;
  t1: number;
  soft?: boolean;
}

export interface RouteSector {
  cx: number;
  cy: number;
  angle: number;
  half: number;
  rIn: number;
  rOut: number;
  t0: number;
  t1: number;
}

export interface RouteHazards {
  dots: Array<RouteDot>;
  sectors: Array<RouteSector>;
}

export interface RouteWorld {
  cx: number;
  cy: number;
  memR: number;
  mx: number;
  my: number;
  mr: number;
  coreR: number;
  inflate: number;
  invuln: number;
  body: PlayerBody;
  steer(b: PlayerBody, moveX: number, moveY: number, dt: number): void;
}

export interface RouteResult {
  ok: boolean;
  still: boolean;
  clear: number;
  passage: number;
  safe: number;
  tried: number;
}

export const ROUTE = {
  dt: 1 / 30,
  enough: 10,
  reaction: 0.25,
  slack: 0.1,
  stick: 0.75,
  angleStep: (15 * Math.PI) / 180,
  angleSteps: 8,
  radialStep: 70,
  far: 9999,
} as const;

export interface Goal {
  x: number;
  y: number;
}

interface PathRun {
  ok: boolean;
  clear: number;
  passage: number;
}

export interface RouteHandoff {
  goal: Goal;
  split: number;
}

export function detour(
  px: number,
  py: number,
  gx: number,
  gy: number,
  mx: number,
  my: number,
  keep: number,
): Goal {
  const dx = gx - px;
  const dy = gy - py;
  const l2 = dx * dx + dy * dy;
  if (l2 < 1) {
    return { x: gx, y: gy };
  }
  const t = Math.max(0, Math.min(1, ((mx - px) * dx + (my - py) * dy) / l2));
  if (len(px + dx * t - mx, py + dy * t - my) >= keep) {
    return { x: gx, y: gy };
  }
  const ap = Math.atan2(py - my, px - mx);
  const da = wrapAngle(Math.atan2(gy - my, gx - mx) - ap);
  const step = Math.sign(da) * Math.min(Math.abs(da), 0.6);
  const r = Math.max(len(px - mx, py - my), keep + 10);
  return { x: mx + Math.cos(ap + step) * r, y: my + Math.sin(ap + step) * r };
}

export function emptyHazards(): RouteHazards {
  return { dots: [], sectors: [] };
}

export function dotExit(
  cx: number,
  cy: number,
  memR: number,
  x: number,
  y: number,
  vx: number,
  vy: number,
  r: number,
): number {
  const speed = len(vx, vy);
  if (speed < 1e-6) {
    return Infinity;
  }
  const lim = memR - r * 0.5;
  const ox = x - cx;
  const oy = y - cy;
  const a = speed * speed;
  const b = 2 * (ox * vx + oy * vy);
  const c = ox * ox + oy * oy - lim * lim;
  const disc = b * b - 4 * a * c;
  if (disc <= 0) {
    return 0;
  }
  return Math.max(0, (-b + Math.sqrt(disc)) / (2 * a));
}

export function horizon(hz: RouteHazards): number {
  let t = 0;
  for (const d of hz.dots) {
    t = Math.max(t, Number.isFinite(d.t1) ? d.t1 : d.t0);
  }
  for (const s of hz.sectors) {
    t = Math.max(t, s.t1);
  }
  return t;
}

function goals(w: RouteWorld): Array<Goal> {
  const b = w.body;
  const dx = b.x - w.mx;
  const dy = b.y - w.my;
  const rho = len(dx, dy);
  const theta = Math.atan2(dy, dx);
  const lo = w.mr + w.coreR + 2;
  const hi = Math.max(lo, w.memR - b.r - 2 - len(w.mx - w.cx, w.my - w.cy));
  const radii = [rho, rho - ROUTE.radialStep, rho + ROUTE.radialStep, lo + 8].map((r) =>
    Math.min(hi, Math.max(lo, r)),
  );
  const out: Array<Goal> = [{ x: b.x, y: b.y }];
  for (let i = 0; i <= 2 * ROUTE.angleSteps; i++) {
    const k = i % 2 === 0 ? i / 2 : -(i + 1) / 2;
    if (Math.abs(k) > ROUTE.angleSteps) {
      continue;
    }
    const a = theta + k * ROUTE.angleStep;
    for (const r of radii) {
      out.push({ x: w.mx + Math.cos(a) * r, y: w.my + Math.sin(a) * r });
    }
  }
  return out;
}

function sectorEdge(s: RouteSector, x: number, y: number): number {
  const dx = x - s.cx;
  const dy = y - s.cy;
  const d = len(dx, dy);
  if (d < s.rIn) {
    return s.rIn - d;
  }
  if (d > s.rOut) {
    return d - s.rOut;
  }
  const off = Math.abs(wrapAngle(Math.atan2(dy, dx) - s.angle)) - s.half;
  if (off <= 0) {
    return -1;
  }
  return off >= Math.PI / 2 ? d : d * Math.sin(off);
}

function rayToCircle(ox: number, oy: number, dx: number, dy: number, r: number): number {
  const b = ox * dx + oy * dy;
  const c = ox * ox + oy * oy - r * r;
  const disc = b * b - c;
  return disc <= 0 ? 0 : Math.max(0, -b + Math.sqrt(disc));
}

function passageAt(w: RouteWorld, hz: RouteHazards, t: number, x: number, y: number): number {
  let best = Infinity;
  let ux = 0;
  let uy = 0;
  const live: Array<RouteDot> = [];
  for (const d of hz.dots) {
    if (t < d.t0 || t > d.t1) {
      continue;
    }
    live.push(d);
    const hx = d.x + d.vx * (t - d.t0);
    const hy = d.y + d.vy * (t - d.t0);
    const dist = len(hx - x, hy - y);
    const edge = dist - d.r;
    if (edge < best) {
      best = edge;
      ux = (hx - x) / Math.max(dist, 1e-6);
      uy = (hy - y) / Math.max(dist, 1e-6);
    }
  }
  for (const s of hz.sectors) {
    if (t < s.t0 || t > s.t1) {
      continue;
    }
    const edge = sectorEdge(s, x, y);
    if (edge >= 0 && edge < best) {
      best = edge;
      const dx = x - s.cx;
      const dy = y - s.cy;
      const a = Math.atan2(dy, dx);
      const off = wrapAngle(a - s.angle);
      const ea = s.angle + Math.sign(off) * s.half;
      const tx = -Math.sin(ea);
      const ty = Math.cos(ea);
      const side = dx * tx + dy * ty >= 0 ? -1 : 1;
      ux = tx * side;
      uy = ty * side;
    }
  }
  if (!Number.isFinite(best)) {
    return ROUTE.far;
  }
  let other = rayToCircle(x - w.cx, y - w.cy, -ux, -uy, w.memR);
  for (const d of live) {
    const hx = d.x + d.vx * (t - d.t0);
    const hy = d.y + d.vy * (t - d.t0);
    if ((hx - x) * ux + (hy - y) * uy < 0) {
      other = Math.min(other, len(hx - x, hy - y) - d.r);
    }
  }
  if ((w.mx - x) * ux + (w.my - y) * uy < 0) {
    other = Math.min(other, len(w.mx - x, w.my - y) - w.mr);
  }
  return Math.max(0, best) + Math.max(0, other);
}

function runPath(
  w: RouteWorld,
  hz: RouteHazards,
  goal: Goal,
  reaction: number,
  until: number,
  measure: boolean,
  handoff: RouteHandoff | null = null,
): PathRun {
  const b: PlayerBody = { ...w.body };
  let switchAt = Infinity;
  const vmax = Math.max(1, len(b.vx, b.vy));
  const holdX = b.vx / Math.max(vmax, 1);
  const holdY = b.vy / Math.max(vmax, 1);
  const hold = len(b.vx, b.vy) > 1;
  const reach = w.coreR + w.inflate;
  let clear = Infinity;
  let tightT = -1;
  let tightX = 0;
  let tightY = 0;
  const dt = ROUTE.dt;
  for (let t = 0; t <= until; t += dt) {
    const px0 = b.x;
    const py0 = b.y;
    let mx = 0;
    let my = 0;
    if (handoff && switchAt === Infinity && waveBehind(w, hz, handoff.split, t, b.x, b.y)) {
      switchAt = t + reaction;
    }
    const aim = t >= switchAt && handoff ? handoff.goal : goal;
    if (t < reaction) {
      if (hold) {
        mx = holdX;
        my = holdY;
      }
    } else {
      const way = detour(b.x, b.y, aim.x, aim.y, w.mx, w.my, w.mr + w.coreR + 12);
      const gx = way.x - b.x;
      const gy = way.y - b.y;
      const gd = len(gx, gy);
      const mag = Math.min(1, gd / 40) * ROUTE.stick;
      if (gd > 1) {
        mx = (gx / gd) * mag;
        my = (gy / gd) * mag;
      }
    }
    const armed = t + dt >= w.invuln;
    w.steer(b, mx, my, dt);
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    const ox = b.x - w.cx;
    const oy = b.y - w.cy;
    const od = len(ox, oy);
    const lim = w.memR - b.r;
    if (od > lim && od > 0) {
      b.x = w.cx + (ox / od) * lim;
      b.y = w.cy + (oy / od) * lim;
      const radial = (b.vx * ox + b.vy * oy) / od;
      if (radial > 0) {
        b.vx -= (ox / od) * radial;
        b.vy -= (oy / od) * radial;
      }
    }
    const mdx = b.x - w.mx;
    const mdy = b.y - w.my;
    const md = len(mdx, mdy) || 1;
    const solid = w.mr + w.coreR;
    if (armed && t >= reaction && md < solid - 1) {
      return { ok: false, clear: md - solid, passage: 0 };
    }
    if (md < solid) {
      b.x = w.mx + (mdx / md) * solid;
      b.y = w.my + (mdy / md) * solid;
      const radial = (b.vx * mdx + b.vy * mdy) / md;
      if (radial < 0) {
        b.vx -= (mdx / md) * radial;
        b.vy -= (mdy / md) * radial;
      }
    }
    const t1 = t + dt;
    const pvx = (b.x - px0) / dt;
    const pvy = (b.y - py0) / dt;
    for (const d of hz.dots) {
      if (!armed || t1 < d.t0 || t > d.t1) {
        continue;
      }
      const ts = Math.max(t, d.t0, w.invuln);
      const te = Math.min(t1, d.t1);
      const rx = d.x + d.vx * (ts - d.t0) - (px0 + pvx * (ts - t));
      const ry = d.y + d.vy * (ts - d.t0) - (py0 + pvy * (ts - t));
      const rvx = d.vx - pvx;
      const rvy = d.vy - pvy;
      const rv2 = rvx * rvx + rvy * rvy;
      const tc = rv2 > 1e-9 ? Math.min(te - ts, Math.max(0, -(rx * rvx + ry * rvy) / rv2)) : 0;
      const gap = len(rx + rvx * tc, ry + rvy * tc) - d.r - (d.soft ? w.coreR : reach);
      if (gap < 0) {
        return { ok: false, clear: gap, passage: 0 };
      }
      if (gap < clear) {
        clear = gap;
        tightT = ts + tc;
        tightX = px0 + pvx * (ts + tc - t);
        tightY = py0 + pvy * (ts + tc - t);
      }
    }
    for (const s of hz.sectors) {
      if (!armed || t < s.t0 || t > s.t1) {
        continue;
      }
      const edge = sectorEdge(s, b.x, b.y);
      const gap = edge < 0 ? -1 : edge - reach;
      if (gap < 0) {
        return { ok: false, clear: gap, passage: 0 };
      }
      if (gap < clear) {
        clear = gap;
        tightT = t;
        tightX = b.x;
        tightY = b.y;
      }
    }
  }
  const passage = measure && tightT >= 0 ? passageAt(w, hz, tightT, tightX, tightY) : ROUTE.far;
  return { ok: true, clear: Number.isFinite(clear) ? clear : ROUTE.far, passage };
}

function waveBehind(
  w: RouteWorld,
  hz: RouteHazards,
  split: number,
  t: number,
  x: number,
  y: number,
): boolean {
  const rho = len(x - w.mx, y - w.my);
  for (let i = 0; i < Math.min(split, hz.dots.length); i++) {
    const d = hz.dots[i];
    if (t < d.t0) {
      return false;
    }
    if (t > d.t1) {
      continue;
    }
    const hx = d.x + d.vx * (t - d.t0) - w.mx;
    const hy = d.y + d.vy * (t - d.t0) - w.my;
    if (len(hx, hy) - d.r <= rho + w.coreR + 4) {
      return false;
    }
  }
  return true;
}

export function guideRoute(
  w: RouteWorld,
  hz: RouteHazards,
  first: Goal,
  handoff: RouteHandoff,
): boolean {
  const until = horizon(hz);
  for (const reaction of [ROUTE.reaction, ROUTE.reaction + ROUTE.slack]) {
    if (!runPath(w, hz, first, reaction, until, false, handoff).ok) {
      return false;
    }
  }
  return true;
}

export function solveRoute(
  w: RouteWorld,
  hz: RouteHazards,
  enough: number = ROUTE.enough,
): RouteResult {
  const until = horizon(hz);
  const list = goals(w);
  let best: PathRun | null = null;
  let bestGoal: Goal | null = null;
  let safe = 0;
  let still = false;
  for (const [i, g] of list.entries()) {
    const a = runPath(w, hz, g, ROUTE.reaction, until, false);
    if (!a.ok) {
      continue;
    }
    const b = runPath(w, hz, g, ROUTE.reaction + ROUTE.slack, until, false);
    if (!b.ok) {
      continue;
    }
    if (i === 0) {
      still = true;
    }
    safe++;
    const clear = Math.min(a.clear, b.clear);
    if (!best || clear > best.clear) {
      best = { ok: true, clear, passage: 0 };
      bestGoal = g;
    }
    if (safe >= enough) {
      break;
    }
  }
  if (!best || !bestGoal) {
    return { ok: false, still: false, clear: 0, passage: 0, safe: 0, tried: list.length };
  }
  const m = runPath(w, hz, bestGoal, ROUTE.reaction, until, true);
  return { ok: true, still, clear: best.clear, passage: m.passage, safe, tried: list.length };
}
