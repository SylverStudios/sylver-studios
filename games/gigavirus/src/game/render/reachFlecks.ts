import type { DishTellView } from "../../sim/dishThreats.ts";
import { clamp01, len } from "../../sim/math.ts";
import {
  coneWeight,
  mouthOf,
  playerPulseCap,
  PULSE,
  pulseAccel,
  stepPulseFlow,
  pulseReach,
} from "../../sim/rotiferPulse.ts";
import type { Sim } from "../../sim/sim.ts";
import type { Creature } from "../../sim/types.ts";

export const REACH_FLECKS = {
  min: 8,
  max: 12,
  /** Width and longest stretch along the fleck's velocity, CSS px. */
  width: [2, 3],
  stretch: [4, 8],
  /** Seconds of travel drawn as the fleck's length. */
  streak: 0.05,
  alpha: [0.55, 0.7],
  lockAlpha: [0.85, 0.9],
  lockRise: 0.08,
  /** Cone weight below which a fleck leaves the water it was drawn in. */
  floor: 0.1,
  /** Flecks kept in the outer third of the reach. */
  outer: [2, 3],
  /** One fleck stays within this many of her radii while she is inside. */
  near: 1.6,
  inner: 0.12,
  stagger: 0.035,
  fadeIn: 0.1,
  fadeOut: 0.15,
  track: 0.15,
  settle: 6,
  swallow: 0.3,
  calm: 4,
  tint: 0xc4_d4_e0,
} as const;

/** Screen sprites the flecks are drawn with: position in device px, width and length in CSS px. */
export interface FleckPool {
  readonly length: number;
  show(
    i: number,
    x: number,
    y: number,
    alpha: number,
    angle: number,
    width: number,
    length: number,
  ): void;
  hide(i: number): void;
}

export interface DrawCamera {
  x: number;
  y: number;
  zoom: number;
  w: number;
  h: number;
  dpr: number;
}

interface Fleck {
  i: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  wait: number;
  k: number;
  out: boolean;
  alpha: number;
  lit: number;
  width: number;
  stretch: number;
}

interface LivePulse {
  c: Creature;
  tv: DishTellView;
}

type Band = "outer" | "mid" | "near";

function livePulse(sim: Sim): LivePulse | undefined {
  const th = sim.threats;
  if (!th) {
    return undefined;
  }
  for (const c of sim.creatures) {
    if (!c.alive || c.species.behavior !== "vortex") {
      continue;
    }
    const tv = th.tellOf(c, sim.time);
    if (tv && tv.kind === "inhale" && tv.phase !== "rest") {
      return { c, tv };
    }
  }
  return undefined;
}

function pullStrength(sim: Sim, live: LivePulse): number {
  const { c, tv } = live;
  if (tv.phase === "sweep") {
    return sim.threats?.pull(c, sim.time)?.player ?? 0;
  }
  if (!tv.locked) {
    return 0;
  }
  return clamp01((PULSE.lock - (1 - tv.u) * PULSE.gape) / PULSE.rise);
}

/**
 * Draws a rotifer's inhale as 8-12 light flecks in the water it actually draws
 * from: only inside the real cone and reach, at least two in its outer third,
 * and one near the swimmer while she is inside. They drift toward the mouth while
 * it tracks, ride the same current she feels once the aim locks, brighten on lock,
 * stretch along their velocity, and are replaced in the water as the mouth takes
 * them. When the inhale ends they slow and fade.
 */
export class ReachFlecks {
  private key = -1;
  private seed = 1;
  private want = 0;
  private outerWant = 0;
  private lock = 0;
  private slack = 0;
  private readonly flecks: Array<Fleck> = [];
  private readonly mouth = { x: 0, y: 0 };
  private aim = 0;
  private reach = 0;
  private readonly pull = { x: 0, y: 0 };
  private readonly flow = { x: 0, y: 0 };

  get count(): number {
    return this.flecks.filter((f) => f.wait <= 0 && f.k > 0).length;
  }

  update(sim: Sim, pool: FleckPool, cam: DrawCamera, dt: number): void {
    const live = livePulse(sim);
    if (!live) {
      this.key = -1;
      this.settle(pool, cam, dt);
      return;
    }
    const { c, tv } = live;
    const m = mouthOf(c, tv.aim, this.mouth);
    this.aim = tv.aim;
    this.reach = pulseReach(c);
    const p = sim.player;
    if (c.id !== this.key) {
      this.release(pool);
      this.key = c.id;
      this.seed = (c.id * 0x9e_37_79_b1 + Math.round(sim.time * 60)) >>> 0 || 1;
      this.want = this.pick(REACH_FLECKS.min, REACH_FLECKS.max + 1);
      this.outerWant = this.pick(REACH_FLECKS.outer[0], REACH_FLECKS.outer[1] + 1);
      this.lock = 0;
      this.fill(pool, cam, p, true);
    }
    this.slack = PULSE.slack;
    this.lock = tv.locked ? Math.min(1, this.lock + dt / REACH_FLECKS.lockRise) : 0;
    const reach = this.reach;
    const k = p.r < c.r ? pullStrength(sim, live) : 0;
    const ease = 1 - Math.exp(-REACH_FLECKS.settle * dt);
    for (const f of this.flecks) {
      if (f.wait > 0) {
        f.wait -= dt;
        continue;
      }
      const dx = m.x - f.x;
      const dy = m.y - f.y;
      const dist = len(dx, dy) || 1;
      if (tv.locked) {
        pulseAccel(m.x, m.y, tv.aim, reach, f.x, f.y, p.r, k, this.pull);
        this.flow.x = f.vx;
        this.flow.y = f.vy;
        stepPulseFlow(this.flow, this.pull.x, this.pull.y, dt, sim.topSpeed());
        f.vx = this.flow.x;
        f.vy = this.flow.y;
      } else {
        const w = coneWeight(m.x, m.y, tv.aim, reach, f.x, f.y);
        const v = (p.r < c.r ? playerPulseCap(p.r, dist, reach) : 0) * REACH_FLECKS.track * w;
        f.vx += ((dx / dist) * v - f.vx) * ease;
        f.vy += ((dy / dist) * v - f.vy) * ease;
      }
      f.x += f.vx * dt;
      f.y += f.vy * dt;
      if (
        !f.out &&
        (len(m.x - f.x, m.y - f.y) < c.r * REACH_FLECKS.swallow ||
          coneWeight(m.x, m.y, tv.aim, reach, f.x, f.y) < REACH_FLECKS.floor)
      ) {
        f.out = true;
      }
    }
    this.fill(pool, cam, p, false);
    this.show(pool, cam, dt);
  }

  private settle(pool: FleckPool, cam: DrawCamera, dt: number): void {
    if (this.flecks.length === 0) {
      return;
    }
    this.slack -= dt;
    if (this.slack <= 0) {
      this.release(pool);
      return;
    }
    const k = Math.exp(-REACH_FLECKS.calm * dt);
    for (const f of this.flecks) {
      f.out = true;
      f.vx *= k;
      f.vy *= k;
      f.x += f.vx * dt;
      f.y += f.vy * dt;
    }
    this.show(pool, cam, dt);
  }

  private show(pool: FleckPool, cam: DrawCamera, dt: number): void {
    const m = this.mouth;
    for (let n = this.flecks.length - 1; n >= 0; n--) {
      const f = this.flecks[n];
      if (f.wait > 0) {
        continue;
      }
      f.k = f.out ? f.k - dt / REACH_FLECKS.fadeOut : Math.min(1, f.k + dt / REACH_FLECKS.fadeIn);
      if (f.k <= 0 || coneWeight(m.x, m.y, this.aim, this.reach, f.x, f.y) <= 0) {
        pool.hide(f.i);
        this.flecks.splice(n, 1);
        continue;
      }
      const speed = (len(f.vx, f.vy) * cam.zoom) / cam.dpr;
      const length = Math.min(f.stretch, f.width + speed * REACH_FLECKS.streak);
      pool.show(
        f.i,
        cam.w / 2 + (f.x - cam.x) * cam.zoom,
        cam.h / 2 + (f.y - cam.y) * cam.zoom,
        (f.alpha + (f.lit - f.alpha) * this.lock) * f.k,
        speed > 1 ? Math.atan2(f.vy, f.vx) : 0,
        f.width,
        length,
      );
    }
  }

  private release(pool: FleckPool): void {
    for (const f of this.flecks) {
      pool.hide(f.i);
    }
    this.flecks.length = 0;
  }

  private fill(
    pool: FleckPool,
    cam: DrawCamera,
    p: Readonly<{ x: number; y: number; r: number }>,
    first: boolean,
  ): void {
    const m = this.mouth;
    const inside = coneWeight(m.x, m.y, this.aim, this.reach, p.x, p.y) >= REACH_FLECKS.floor;
    const far = (f: Fleck): boolean => len(f.x - m.x, f.y - m.y) >= (this.reach * 2) / 3;
    const close = (f: Fleck): boolean => len(f.x - p.x, f.y - p.y) <= p.r * REACH_FLECKS.near;
    for (let tries = 0; tries < REACH_FLECKS.max * 2; tries++) {
      const live = this.flecks.filter((f) => !f.out);
      const full = live.length >= this.want;
      const outer = live.filter(far).length;
      const near = live.some(close);
      let band: Band = outer < this.outerWant ? "outer" : inside && !near ? "near" : "mid";
      if (full && band === "mid") {
        return;
      }
      let at = this.place(band, cam, p);
      if (!at && band !== "mid" && !full) {
        band = "mid";
        at = this.place(band, cam, p);
      }
      if (!at) {
        if (full) {
          return;
        }
        continue;
      }
      if (full) {
        const spare = live
          .filter((f) => f.wait <= 0 && !far(f) && !close(f))
          .sort((a, b) => len(a.x - m.x, a.y - m.y) - len(b.x - m.x, b.y - m.y))[0];
        if (!spare) {
          return;
        }
        spare.out = true;
      }
      const i = this.slot(pool);
      if (i < 0) {
        return;
      }
      this.flecks.push({
        i,
        x: at.x,
        y: at.y,
        vx: 0,
        vy: 0,
        wait: first ? this.next() * REACH_FLECKS.stagger * this.want : 0,
        k: 0,
        out: false,
        alpha: this.span(REACH_FLECKS.alpha),
        lit: this.span(REACH_FLECKS.lockAlpha),
        width: this.span(REACH_FLECKS.width),
        stretch: this.span(REACH_FLECKS.stretch),
      });
    }
  }

  private slot(pool: FleckPool): number {
    const used = new Set(this.flecks.map((f) => f.i));
    for (let i = 0; i < Math.min(pool.length, REACH_FLECKS.max); i++) {
      if (!used.has(i)) {
        return i;
      }
    }
    return -1;
  }

  private place(
    band: Band,
    cam: DrawCamera,
    p: Readonly<{ x: number; y: number; r: number }>,
  ): { x: number; y: number } | null {
    const m = this.mouth;
    for (let n = 0; n < 6; n++) {
      let x: number;
      let y: number;
      if (band === "near") {
        const a = this.next() * Math.PI * 2;
        const d = p.r * (1.05 + this.next() * (REACH_FLECKS.near - 1.15));
        x = p.x + Math.cos(a) * d;
        y = p.y + Math.sin(a) * d;
      } else {
        const lo = band === "outer" ? 0.68 : REACH_FLECKS.inner;
        const hi = band === "outer" ? 0.97 : 0.66;
        const u = lo + this.next() * (hi - lo);
        const a = this.aim + (this.next() * 2 - 1) * PULSE.cone * 0.8;
        x = m.x + Math.cos(a) * u * this.reach;
        y = m.y + Math.sin(a) * u * this.reach;
      }
      const sx = cam.w / 2 + (x - cam.x) * cam.zoom;
      const sy = cam.h / 2 + (y - cam.y) * cam.zoom;
      if (sx < 0 || sy < 0 || sx > cam.w || sy > cam.h) {
        continue;
      }
      if (coneWeight(m.x, m.y, this.aim, this.reach, x, y) >= REACH_FLECKS.floor) {
        return { x, y };
      }
    }
    return null;
  }

  private next(): number {
    this.seed = (this.seed + 0x6d_2b_79_f5) | 0;
    let t = this.seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  }

  private span(range: readonly [number, number]): number {
    return range[0] + this.next() * (range[1] - range[0]);
  }

  private pick(lo: number, hi: number): number {
    return lo + Math.floor(this.next() * (hi - lo));
  }
}
