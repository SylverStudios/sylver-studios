import { len } from "../math.ts";
import { C3 } from "./colony3.ts";
import type { C3Aim, C3Input, Colony3 } from "./colony3.ts";
import { seedAt } from "./c3feed.ts";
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

export type Retap = "none" | "tangent" | "mother";

export class OrbitPilot implements C3Pilot {
  private readonly dir: number;
  private readonly radius: number;
  private readonly retap: Retap;

  constructor(dir: number, radius = 110, retap: Retap = "none") {
    this.dir = dir;
    this.radius = radius;
    this.retap = retap;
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
    const out: C3Input = { moveX: mx / m, moveY: my / m, lunge: false };
    if (this.retap !== "none" && p.charges > 0 && p.lungeT < 0) {
      out.lunge = true;
      if (this.retap === "mother") {
        out.aimX = sim.mother.x - p.x;
        out.aimY = sim.mother.y - p.y;
      }
    }
    return out;
  }
}

interface Command {
  t: number;
  x: number;
  y: number;
  lunge: boolean;
}

export type FeedStyle = "off" | "careful" | "selective" | "greedy";

export type HuntStyle = "lead" | "chase";

export interface DodgeOpts {
  react: number;
  every: number;
  bite: boolean;
  speed: number;
  horizon: number;
  careful: boolean;
  feed: FeedStyle;
  hunt: HuntStyle;
  chaseLunge: number;
  dash: boolean;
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
      careful: o.careful ?? false,
      feed: o.feed ?? "off",
      hunt: o.hunt ?? "lead",
      chaseLunge: o.chaseLunge ?? 45,
      dash: o.dash ?? true,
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

  private feedGoal(sim: Colony3, f: C3Field, o: RouteOpts): Walker | null {
    const p = sim.player;
    const w: Walker = { x: 0, y: 0, vx: 0, vy: 0 };
    if (sim.mother.edible) {
      const tb = this.o.hunt === "lead" ? sim.nextTumble(sim.t) : null;
      if (tb && sim.t >= tb.at - C3.swimTell) {
        w.x = tb.x;
        w.y = tb.y;
        return w;
      }
      sim.motherAt(this.o.hunt === "chase" ? sim.t : sim.t + 0.3, w);
      return w;
    }
    const cands: Array<{ x: number; y: number; tau: number }> = [];
    const reachS = sim.bodyR + C3.seedD / 2;
    const see = (at: (t: number) => boolean, reach: number): void => {
      for (let tau = 0; tau <= 3; tau += 0.1) {
        if (!at(sim.t + tau)) {
          continue;
        }
        const d = len(w.x - p.x, w.y - p.y) - reach;
        if (d <= C3.P * 0.8 * Math.max(0, tau - 0.15)) {
          cands.push({ x: w.x, y: w.y, tau });
          return;
        }
      }
    };
    for (const s of sim.seeds) {
      if (s.state === "fly" || s.state === "wait") {
        see((t) => {
          const u = t - s.t0;
          if (u < 0 || u > s.life - 0.15) {
            return false;
          }
          seedAt(s.segs, u, w);
          return true;
        }, reachS);
      }
    }
    for (const b of sim.bodies) {
      if (b.alive && b.edible) {
        see(
          (t) => {
            sim.bodyAt(b, t, w);
            return true;
          },
          sim.bodyR + b.d / 2,
        );
      }
    }
    cands.sort((a, b) => a.tau - b.tau);
    for (const c of cands) {
      if (this.o.feed === "selective") {
        const dl = len(c.x - p.x, c.y - p.y) || 1;
        const s: Walker = { x: p.x, y: p.y, vx: p.vx, vy: p.vy };
        const k1 = Math.min(f.steps - 1, Math.round(Math.max(0.3, c.tau + 0.2) / f.dt));
        const sp = C3.P;
        if (walkGap(f, s, 0, k1, ((c.x - p.x) / dl) * sp, ((c.y - p.y) / dl) * sp, o) < 3) {
          continue;
        }
      }
      return { x: c.x, y: c.y, vx: 0, vy: 0 };
    }
    return null;
  }

  private goal(sim: Colony3, f: C3Field, o: RouteOpts): Walker | null {
    if (this.o.feed !== "off") {
      return this.feedGoal(sim, f, o);
    }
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
    const f = sim.field(t0, this.o.horizon);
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
    const goal = this.goal(sim, f, o);
    const pull =
      this.o.feed === "greedy" ? 0.3 : this.o.feed !== "off" && sim.mother.edible ? 0.25 : 0.08;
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
            const d1 = len(s1.x - goal.x, s1.y - goal.y);
            const d2 = this.o.feed === "off" ? d1 : len(s2.x - goal.x, s2.y - goal.y);
            score -= Math.min(d1, d2) * pull;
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
    if (this.o.feed !== "off") {
      if (this.o.dash && goal && p.charges > 0 && p.lungeT < 0) {
        const at = this.predictAt(sim, f, kr, o, speed);
        const dx = goal.x - at.x;
        const dy = goal.y - at.y;
        const dl = len(dx, dy) || 1;
        const reach = sim.mother.edible
          ? sim.mother.r + sim.bodyR - 4
          : sim.bodyR + C3.seedD / 2 - 3;
        const ok =
          this.o.feed === "greedy" || this.dashSafe(f, kr, at, dx / dl, dy / dl, sim, o, speed);
        const range =
          sim.mother.edible && this.o.hunt === "chase" ? this.o.chaseLunge : sim.cfg.lungeDist;
        if (dl - reach <= range && dl - reach > 10 && ok) {
          lunge = true;
          lx = dx / dl;
          ly = dy / dl;
        }
      }
      this.queue.push({ t: t0 + this.o.react, x: lx, y: ly, lunge });
      return;
    }
    if (goal && p.charges > 0 && p.lungeT < 0 && pre > 4) {
      const at = this.predictAt(sim, f, kr, o, speed);
      const m = sim.mother;
      const dx = m.x - at.x;
      const dy = m.y - at.y;
      const dl = len(dx, dy) || 1;
      const seam = sim.seamTarget(at.x, at.y, dx / dl, dy / dl);
      if (seam && (!this.o.careful || this.exitSafe(sim, f, kr, seam, o, speed))) {
        lunge = true;
        lx = seam.dx;
        ly = seam.dy;
      }
    }
    this.queue.push({ t: t0 + this.o.react, x: lx, y: ly, lunge });
  }

  private exitSafe(
    sim: Colony3,
    f: C3Field,
    kr: number,
    aim: C3Aim,
    o: RouteOpts,
    speed: number,
  ): boolean {
    const ki = kr + Math.round(aim.tau / f.dt);
    const mo: Walker = { x: 0, y: 0, vx: 0, vy: 0 };
    sim.motherAt(f.t0 + ki * f.dt, mo);
    const nl = len(aim.x - mo.x, aim.y - mo.y) || 1;
    const nx = (aim.x - mo.x) / nl;
    const ny = (aim.y - mo.y) / nl;
    const k0 = ki + Math.round(C3.kickTime / f.dt);
    const k1 = Math.min(f.steps - 1, k0 + Math.round(0.6 / f.dt));
    if (k0 >= k1) {
      return true;
    }
    const out = sim.bodyR + C3.kick;
    for (const [hx, hy] of routeHeads()) {
      const s: Walker = { x: aim.x + nx * out, y: aim.y + ny * out, vx: 0, vy: 0 };
      if (walkGap(f, s, k0, k1, hx * speed, hy * speed, o) >= 0) {
        return true;
      }
    }
    return false;
  }

  private dashSafe(
    f: C3Field,
    kr: number,
    at: Walker,
    dx: number,
    dy: number,
    sim: Colony3,
    o: RouteOpts,
    speed: number,
  ): boolean {
    const T = C3.lungeTime;
    const v0 = (2 * sim.cfg.lungeDist) / T;
    const s: Walker = { x: at.x, y: at.y, vx: 0, vy: 0 };
    let k = kr;
    for (let tau = f.dt; tau <= T + 1e-9 && k < f.steps - 1; tau += f.dt) {
      k++;
      const d = v0 * (tau - (tau * tau) / (2 * T));
      s.x = at.x + dx * d;
      s.y = at.y + dy * d;
      if (tau > C3.lungePass && !f.safe(k, s.x, s.y)) {
        return false;
      }
    }
    const k1 = Math.min(f.steps - 1, k + Math.round(0.5 / f.dt));
    if (k1 <= k) {
      return true;
    }
    for (const [hx, hy] of routeHeads()) {
      const w: Walker = { ...s };
      if (walkGap(f, w, k, k1, hx * speed, hy * speed, o) >= 0) {
        return true;
      }
    }
    return false;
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
