import { len } from "../math.ts";
import { C3 } from "./colony3.ts";
import type { C3Input, Colony3 } from "./colony3.ts";
import { routeHeads, walkGap } from "./c3route.ts";
import type { C3Field, RouteOpts, Walker } from "./c3route.ts";

export interface C3Pilot {
  input(sim: Colony3): C3Input;
}

export class ParkPilot implements C3Pilot {
  input(): C3Input {
    return { moveX: 0, moveY: 0, lunge: false };
  }
}

export class HoldPilot implements C3Pilot {
  private readonly x: number;
  private readonly y: number;

  constructor(angle: number) {
    this.x = Math.cos(angle);
    this.y = Math.sin(angle);
  }

  input(): C3Input {
    return { moveX: this.x, moveY: this.y, lunge: false };
  }
}

export class OrbitPilot implements C3Pilot {
  private readonly dir: number;
  private readonly radius: number;

  constructor(dir: number, radius = 110) {
    this.dir = dir;
    this.radius = radius;
  }

  input(sim: Colony3): C3Input {
    const p = sim.player;
    const cy = 30;
    const dx = p.x;
    const dy = p.y - cy;
    const d = len(dx, dy) || 1;
    const tx = (-dy / d) * this.dir;
    const ty = (dx / d) * this.dir;
    const pull = (this.radius - d) / 40;
    const mx = tx + (dx / d) * pull;
    const my = ty + (dy / d) * pull;
    const m = len(mx, my) || 1;
    return { moveX: mx / m, moveY: my / m, lunge: false };
  }
}

interface Command {
  t: number;
  x: number;
  y: number;
  lunge: boolean;
}

export interface DodgeOpts {
  react: number;
  every: number;
  bite: boolean;
  speed: number;
  horizon: number;
}

export class DodgePilot implements C3Pilot {
  private readonly o: DodgeOpts;
  private queue: Array<Command> = [];
  private active: Command = { t: 0, x: 0, y: 0, lunge: false };
  private nextDecide = 0;
  plans = 0;

  constructor(o: Partial<DodgeOpts> = {}) {
    this.o = {
      react: o.react ?? 0.3,
      every: o.every ?? 0.1,
      bite: o.bite ?? false,
      speed: o.speed ?? 1,
      horizon: o.horizon ?? 1.6,
    };
  }

  input(sim: Colony3): C3Input {
    if (sim.t >= this.nextDecide) {
      this.nextDecide = sim.t + this.o.every;
      this.decide(sim);
    }
    let lunge = false;
    while (this.queue.length > 0 && this.queue[0].t <= sim.t) {
      const c = this.queue.shift()!;
      lunge = lunge || c.lunge;
      this.active = { ...c, lunge: false };
    }
    const mag = Math.pow(this.o.speed, 1 / C3.stickCurve);
    return { moveX: this.active.x * mag, moveY: this.active.y * mag, lunge };
  }

  private target(t: number): Command {
    let c = this.active;
    for (const q of this.queue) {
      if (q.t <= t) {
        c = q;
      }
    }
    return c;
  }

  private goal(sim: Colony3): Walker | null {
    if (!this.o.bite) {
      return null;
    }
    const p = sim.player;
    const m = sim.mother;
    let best: Walker | null = null;
    let bestD = Number.POSITIVE_INFINITY;
    for (const k of [0, 1]) {
      const a = sim.seamAngle(k);
      const nx = Math.cos(a);
      const ny = Math.sin(a);
      const gx = m.x + nx * (m.r + sim.bodyR + 34);
      const gy = m.y + ny * (m.r + sim.bodyR + 34);
      const room = -Math.max(Math.abs(gx) - (sim.hw - 20), Math.abs(gy) - (sim.hh - 20));
      if (room < 0) {
        continue;
      }
      const d = len(gx - p.x, gy - p.y);
      if (d < bestD) {
        bestD = d;
        best = { x: gx, y: gy, vx: nx, vy: ny };
      }
    }
    return best;
  }

  private decide(sim: Colony3): void {
    const t0 = sim.t;
    const o = sim.routeOpts();
    const f = sim.field(t0, this.o.horizon, [], []);
    const p = sim.player;
    const start: Walker = { x: p.x, y: p.y, vx: p.vx, vy: p.vy };
    const kr = Math.round(this.o.react / f.dt);
    const s0 = { ...start };
    let pre = Number.POSITIVE_INFINITY;
    const speed = this.o.speed * C3.P;
    for (let k = 0; k < kr && k < f.steps - 1; k++) {
      const c = this.target(t0 + k * f.dt);
      const g = walkGap(f, s0, k, k + 1, c.x * speed, c.y * speed, o);
      pre = Math.min(pre, g);
    }
    const goal = this.goal(sim);
    let bestScore = Number.NEGATIVE_INFINITY;
    let bestX = 0;
    let bestY = 0;
    const heads = routeHeads();
    const legs = [kr + Math.round(0.35 / f.dt), kr + Math.round(0.7 / f.dt)];
    const last = f.steps - 1;
    for (const [hx, hy] of heads) {
      for (const k1 of legs) {
        const s1 = { ...s0 };
        const g1 = walkGap(f, s1, kr, Math.min(k1, last), hx * speed, hy * speed, o);
        for (const [j, [gx, gy]] of heads.entries()) {
          if (j > 0 && j % 2 === 0) {
            continue;
          }
          const s2 = { ...s1 };
          const g2 = walkGap(f, s2, Math.min(k1, last), last, gx * speed, gy * speed, o);
          this.plans++;
          const gap = Math.min(g1, g2);
          let score = Math.min(gap, 14) * 3;
          if (gap < 0) {
            score = gap * 10 - 1000;
          }
          score -= this.wallPenalty(s2, sim, o);
          if (goal) {
            score -= len(s1.x - goal.x, s1.y - goal.y) * 0.08;
          } else {
            score -= len(s2.x, s2.y - 40) * 0.02;
          }
          if (score > bestScore) {
            bestScore = score;
            bestX = hx;
            bestY = hy;
          }
        }
      }
    }
    let lunge = false;
    let lx = bestX;
    let ly = bestY;
    if (goal && p.charges > 0 && p.lungeT < 0 && pre > 4) {
      const at = this.predictAt(sim, f, kr, o, speed);
      const m = sim.mother;
      const dx = m.x - at.x;
      const dy = m.y - at.y;
      const dl = len(dx, dy) || 1;
      const seam = sim.seamTarget(at.x, at.y, dx / dl, dy / dl);
      if (seam) {
        const sx = seam.x - at.x;
        const sy = seam.y - at.y;
        const sl = len(sx, sy) || 1;
        if (sl - sim.bodyR < sim.cfg.lungeDist * 0.95) {
          lunge = true;
          lx = sx / sl;
          ly = sy / sl;
        }
      }
    }
    this.queue.push({ t: t0 + this.o.react, x: lx, y: ly, lunge });
  }

  private predictAt(sim: Colony3, f: C3Field, kr: number, o: RouteOpts, speed: number): Walker {
    const p = sim.player;
    const s: Walker = { x: p.x, y: p.y, vx: p.vx, vy: p.vy };
    for (let k = 0; k < kr && k < f.steps - 1; k++) {
      const c = this.target(f.t0 + k * f.dt);
      walkGap(f, s, k, k + 1, c.x * speed, c.y * speed, o);
    }
    return s;
  }

  private wallPenalty(s: Walker, sim: Colony3, o: RouteOpts): number {
    const room = Math.min(o.hw - Math.abs(s.x), o.hh - Math.abs(s.y)) - sim.bodyR;
    return room < 30 ? (30 - room) * 0.3 : 0;
  }
}
