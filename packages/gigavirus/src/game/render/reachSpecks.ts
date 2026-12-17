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

export const REACH_SPECKS = {
  max: 5,
  min: 3,
  slots: [0.4, 0.65, 0.9],
  spread: [0.3, -0.35, 0.1],
  floor: 0.1,
  track: 0.15,
  settle: 6,
  swallow: 0.3,
  fadeIn: 0.25,
  fadeOut: 0.15,
  calm: 4,
  alpha: 0.7,
} as const;

export interface SpeckPool {
  readonly length: number;
  at(i: number): Readonly<{ x: number; y: number; alpha: number }>;
  hold(i: number, x: number, y: number, alpha: number, vx: number, vy: number): void;
  free(i: number, scatter: boolean): void;
}

export interface DrawCamera {
  x: number;
  y: number;
  zoom: number;
  w: number;
  h: number;
}

interface Drawn {
  i: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  from: number;
  k: number;
  out: boolean;
}

interface LivePulse {
  c: Creature;
  tv: DishTellView;
}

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

export class ReachSpecks {
  private key = -1;
  private locked = false;
  private slack = 0;
  private readonly drawn: Array<Drawn> = [];
  private readonly mouth = { x: 0, y: 0 };
  private readonly pull = { x: 0, y: 0 };
  private readonly flow = { x: 0, y: 0 };

  get count(): number {
    return this.drawn.length;
  }

  update(sim: Sim, pool: SpeckPool, cam: DrawCamera, dt: number): void {
    const live = livePulse(sim);
    if (!live) {
      this.key = -1;
      this.settle(pool, cam, dt);
      return;
    }
    const { c, tv } = live;
    if (c.id !== this.key) {
      this.release(pool);
      this.key = c.id;
      this.locked = false;
      this.enlist(pool, cam, live);
    }
    if (tv.locked && !this.locked) {
      this.locked = true;
      this.enlist(pool, cam, live);
    }
    this.slack = PULSE.slack;
    const m = mouthOf(c, tv.aim, this.mouth);
    const reach = pulseReach(c);
    const p = sim.player;
    const k = p.r < c.r ? pullStrength(sim, live) : 0;
    const ease = 1 - Math.exp(-REACH_SPECKS.settle * dt);
    for (const d of this.drawn) {
      const w = coneWeight(m.x, m.y, tv.aim, reach, d.x, d.y);
      const dx = m.x - d.x;
      const dy = m.y - d.y;
      const dist = len(dx, dy) || 1;
      if (tv.locked) {
        pulseAccel(m.x, m.y, tv.aim, reach, d.x, d.y, p.r, k, this.pull);
        this.flow.x = d.vx;
        this.flow.y = d.vy;
        stepPulseFlow(this.flow, this.pull.x, this.pull.y, dt, sim.topSpeed());
        d.vx = this.flow.x;
        d.vy = this.flow.y;
      } else {
        const cap = p.r < c.r ? playerPulseCap(p.r, dist, reach) : 0;
        const v = cap * REACH_SPECKS.track * w;
        d.vx += ((dx / dist) * v - d.vx) * ease;
        d.vy += ((dy / dist) * v - d.vy) * ease;
      }
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (!d.out && len(m.x - d.x, m.y - d.y) < c.r * REACH_SPECKS.swallow) {
        d.out = true;
      }
    }
    this.show(pool, cam, dt);
  }

  private settle(pool: SpeckPool, cam: DrawCamera, dt: number): void {
    if (this.drawn.length === 0) {
      return;
    }
    this.slack -= dt;
    if (this.slack <= 0) {
      this.release(pool);
      return;
    }
    const k = Math.exp(-REACH_SPECKS.calm * dt);
    for (const d of this.drawn) {
      d.vx *= k;
      d.vy *= k;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
    }
    this.show(pool, cam, dt);
  }

  private show(pool: SpeckPool, cam: DrawCamera, dt: number): void {
    for (let n = this.drawn.length - 1; n >= 0; n--) {
      const d = this.drawn[n];
      if (d.out) {
        d.k -= dt / REACH_SPECKS.fadeOut;
        if (d.k <= 0) {
          pool.free(d.i, true);
          this.drawn.splice(n, 1);
          continue;
        }
      } else {
        d.k = Math.min(1, d.k + dt / REACH_SPECKS.fadeIn);
      }
      pool.hold(
        d.i,
        cam.w / 2 + (d.x - cam.x) * cam.zoom,
        cam.h / 2 + (d.y - cam.y) * cam.zoom,
        d.out ? REACH_SPECKS.alpha * d.k : d.from + (REACH_SPECKS.alpha - d.from) * d.k,
        d.vx * cam.zoom,
        d.vy * cam.zoom,
      );
    }
  }

  private release(pool: SpeckPool): void {
    for (const d of this.drawn) {
      pool.free(d.i, d.out);
    }
    this.drawn.length = 0;
  }

  private enlist(pool: SpeckPool, cam: DrawCamera, live: LivePulse): void {
    const { c, tv } = live;
    const m = mouthOf(c, tv.aim, this.mouth);
    const reach = pulseReach(c);
    const inside = (x: number, y: number): boolean =>
      coneWeight(m.x, m.y, tv.aim, reach, x, y) >= REACH_SPECKS.floor;
    const taken = new Set(this.drawn.map((d) => d.i));
    let have = this.drawn.filter((d) => !d.out && inside(d.x, d.y)).length;
    const found: Array<{ i: number; x: number; y: number; d: number }> = [];
    const spares: Array<{ i: number; d: number }> = [];
    for (let i = 0; i < pool.length; i++) {
      if (taken.has(i)) {
        continue;
      }
      const s = pool.at(i);
      const x = cam.x + (s.x - cam.w / 2) / cam.zoom;
      const y = cam.y + (s.y - cam.h / 2) / cam.zoom;
      const d = len(x - m.x, y - m.y);
      if (inside(x, y)) {
        found.push({ i, x, y, d });
      } else {
        spares.push({ i, d });
      }
    }
    found.sort((a, b) => a.d - b.d);
    spares.sort((a, b) => b.d - a.d);
    const room = REACH_SPECKS.max - this.drawn.length;
    const pick =
      found.length <= room
        ? found
        : Array.from(
            { length: room },
            (_, n) => found[Math.round((n * (found.length - 1)) / Math.max(1, room - 1))],
          );
    for (const f of pick) {
      const from = pool.at(f.i).alpha;
      this.drawn.push({ i: f.i, x: f.x, y: f.y, vx: 0, vy: 0, from, k: 0, out: false });
      taken.add(f.i);
      have++;
    }
    for (let n = 0; n < REACH_SPECKS.slots.length && have < REACH_SPECKS.min; n++) {
      if (this.drawn.length >= REACH_SPECKS.max) {
        break;
      }
      const a = tv.aim + REACH_SPECKS.spread[n] * PULSE.cone;
      const x = m.x + Math.cos(a) * REACH_SPECKS.slots[n] * reach;
      const y = m.y + Math.sin(a) * REACH_SPECKS.slots[n] * reach;
      const sx = cam.w / 2 + (x - cam.x) * cam.zoom;
      const sy = cam.h / 2 + (y - cam.y) * cam.zoom;
      if (sx < 0 || sy < 0 || sx > cam.w || sy > cam.h) {
        continue;
      }
      const spare = spares.shift();
      if (!spare) {
        break;
      }
      const i = spare.i;
      this.drawn.push({ i, x, y, vx: 0, vy: 0, from: 0, k: 0, out: false });
      taken.add(i);
      have++;
    }
  }
}
