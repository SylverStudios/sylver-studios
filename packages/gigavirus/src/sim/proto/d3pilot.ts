import { len } from "../math.ts";
import { seedAt } from "./c3feed.ts";
import { routeHeads, walkGap } from "./c3route.ts";
import type { Walker } from "./c3route.ts";
import { C3 } from "./colony3.ts";
import type { C3Input } from "./colony3.ts";
import type { Dish3 } from "./dish3.ts";

export interface D3Pilot {
  input(sim: Dish3): C3Input;
}

export class D3ParkPilot implements D3Pilot {
  input(): C3Input {
    return { moveX: 0, moveY: 0, lunge: false };
  }
}

export class D3HoldPilot implements D3Pilot {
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

export class D3OrbitPilot implements D3Pilot {
  private readonly dir: number;
  private readonly radius: number;
  private cx = Number.NaN;
  private cy = 0;

  constructor(dir: number, radius = 110) {
    this.dir = dir;
    this.radius = radius;
  }

  input(sim: Dish3): C3Input {
    const p = sim.player;
    if (Number.isNaN(this.cx)) {
      const r = len(p.x, p.y) || 1;
      const k = Math.max(0, r - this.radius) / r;
      this.cx = p.x * k;
      this.cy = p.y * k;
    }
    const dx = p.x - this.cx;
    const dy = p.y - this.cy;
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

export interface D3PilotOpts {
  react: number;
  every: number;
  speed: number;
  horizon: number;
  dash: boolean;
  greedy: boolean;
  cap: number;
}

interface Command {
  t: number;
  x: number;
  y: number;
  lunge: boolean;
}

export class D3FeedPilot implements D3Pilot {
  private readonly o: D3PilotOpts;
  private queue: Array<Command> = [];
  private active: Command = { t: 0, x: 0, y: 0, lunge: false };
  private nextDecide = 0;

  constructor(o: Partial<D3PilotOpts> = {}) {
    this.o = {
      react: o.react ?? 0.3,
      every: o.every ?? 0.1,
      speed: o.speed ?? 1,
      horizon: o.horizon ?? 1.6,
      dash: o.dash ?? false,
      greedy: o.greedy ?? false,
      cap: o.cap ?? 14,
    };
  }

  input(sim: Dish3): C3Input {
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

  private goal(sim: Dish3): Walker | null {
    const p = sim.player;
    const w: Walker = { x: 0, y: 0, vx: 0, vy: 0 };
    const pose = { x: 0, y: 0, h: 0 };
    let best: Walker | null = null;
    let bestT = Number.POSITIVE_INFINITY;
    const see = (at: (t: number) => boolean, reach: number): void => {
      for (let tau = 0; tau <= 3; tau += 0.1) {
        if (!at(sim.t + tau)) {
          continue;
        }
        const d = len(w.x - p.x, w.y - p.y) - reach;
        if (d <= C3.P * 0.85 * Math.max(0, tau - 0.15)) {
          if (tau < bestT) {
            bestT = tau;
            best = { x: w.x, y: w.y, vx: 0, vy: 0 };
          }
          return;
        }
      }
    };
    for (const s of sim.seeds) {
      if (s.state === "fly" && sim.onScreen(s.x, s.y)) {
        see((t) => {
          const u = t - s.t0;
          if (u < 0 || u > s.life - 0.15) {
            return false;
          }
          seedAt(s.segs, u, w);
          return true;
        }, sim.bodyR + s.r);
      }
    }
    for (const b of sim.bodies) {
      if (b.edible && sim.active(b) && (sim.onScreen(b.x, b.y) || sim.railed(b.id))) {
        see(
          (t) => {
            sim.bodyAt(b, t, pose);
            w.x = pose.x;
            w.y = pose.y;
            return true;
          },
          sim.bodyR + b.rad - 1,
        );
      }
    }
    if (!best) {
      for (const r of sim.rail) {
        if (r.kind === "food") {
          return { x: r.x, y: r.y, vx: 0, vy: 0 };
        }
      }
    }
    return best;
  }

  private decide(sim: Dish3): void {
    const t0 = sim.t;
    const o = sim.routeOpts();
    const f = sim.field(t0, this.o.horizon);
    const p = sim.player;
    const start: Walker = { x: p.x, y: p.y, vx: p.vx, vy: p.vy };
    const kr = Math.round(this.o.react / f.dt);
    const s0 = { ...start };
    const speed = this.o.speed * C3.P;
    for (let k = 0; k < kr && k < f.steps - 1; k++) {
      const c = this.target(t0 + k * f.dt);
      walkGap(f, s0, k, k + 1, c.x * speed, c.y * speed, o);
    }
    const goal = this.goal(sim);
    const pull = this.o.greedy ? 0.35 : 0.22;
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
          const gap = Math.min(g1, g2);
          let score = Math.min(gap, this.o.cap) * 3;
          if (gap < 0) {
            score = gap * 10 - 1000;
          }
          const room = sim.R - len(s2.x, s2.y) - sim.bodyR;
          if (room < 30) {
            score -= (30 - room) * 0.3;
          }
          if (goal) {
            const d1 = len(s1.x - goal.x, s1.y - goal.y);
            const d2 = len(s2.x - goal.x, s2.y - goal.y);
            score -= Math.min(d1, d2) * pull;
          } else {
            score -= len(s2.x * 0.3, s2.y * 0.3) * 0.02;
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
    if (this.o.dash && goal && p.charges > 0 && p.lungeT < 0) {
      const dx = goal.x - p.x;
      const dy = goal.y - p.y;
      const dl = len(dx, dy) || 1;
      if (dl - sim.bodyR < sim.cfg.lungeDist && dl - sim.bodyR > 14 && bestScore > 0) {
        lunge = true;
        lx = dx / dl;
        ly = dy / dl;
      }
    }
    this.queue.push({ t: t0 + this.o.react, x: lx, y: ly, lunge });
  }
}

export interface D3ChaseOpts {
  every: number;
  stick: number;
  track: boolean;
  speed: number;
}

export class D3ChasePilot implements D3Pilot {
  private readonly o: D3ChaseOpts;
  private key = "";
  private x = 0;
  private y = 0;
  private nextDecide = 0;

  constructor(o: Partial<D3ChaseOpts> = {}) {
    this.o = {
      every: o.every ?? 0.3,
      stick: o.stick ?? 0.85,
      track: o.track ?? false,
      speed: o.speed ?? 1,
    };
  }

  input(sim: Dish3): C3Input {
    const p = sim.player;
    if (sim.t >= this.nextDecide) {
      this.nextDecide = sim.t + this.o.every;
      this.pick(sim);
    }
    if (this.o.track && this.key !== "") {
      this.aim(sim);
    }
    const mag = Math.pow(this.o.speed, 1 / C3.stickCurve);
    const dx = this.x - p.x;
    const dy = this.y - p.y;
    const dl = len(dx, dy);
    if (this.key === "" || dl < 1) {
      return { moveX: 0, moveY: 0, lunge: false };
    }
    return { moveX: (dx / dl) * mag, moveY: (dy / dl) * mag, lunge: false };
  }

  private meals(sim: Dish3): Array<{ key: string; x: number; y: number }> {
    const out: Array<{ key: string; x: number; y: number }> = [];
    for (const b of sim.bodies) {
      if (b.edible && sim.active(b) && sim.onScreen(b.x, b.y)) {
        out.push({ key: "b" + b.id, x: b.x, y: b.y });
      }
    }
    for (const s of sim.seeds) {
      if (s.state === "fly" && sim.onScreen(s.x, s.y)) {
        out.push({ key: "s" + s.id, x: s.x, y: s.y });
      }
    }
    return out;
  }

  private aim(sim: Dish3): void {
    for (const m of this.meals(sim)) {
      if (m.key === this.key) {
        this.x = m.x;
        this.y = m.y;
        return;
      }
    }
  }

  private pick(sim: Dish3): void {
    const p = sim.player;
    let best = "";
    let bd = Number.POSITIVE_INFINITY;
    let bx = 0;
    let by = 0;
    for (const m of this.meals(sim)) {
      const d = len(m.x - p.x, m.y - p.y) * (m.key === this.key ? this.o.stick : 1);
      if (d < bd) {
        bd = d;
        best = m.key;
        bx = m.x;
        by = m.y;
      }
    }
    if (best === "") {
      for (const r of sim.rail) {
        if (r.kind === "food") {
          this.key = "rail";
          this.x = r.x;
          this.y = r.y;
          return;
        }
      }
      this.key = "";
      return;
    }
    this.key = best;
    this.x = bx;
    this.y = by;
  }
}

export interface D3DodgeOpts {
  react: number;
  every: number;
  look: number;
  stick: number;
  margin: number;
  coil: number;
}

const DODGE_OFFS = [0, 0.4, -0.4, 0.8, -0.8, 1.25, -1.25, 1.75, -1.75, 2.4, -2.4, Math.PI];

export class D3DodgePilot implements D3Pilot {
  private readonly o: D3DodgeOpts;
  private queue: Array<Command> = [];
  private active: Command = { t: 0, x: 0, y: 0, lunge: false };
  private nextDecide = 0;
  private key = "";

  constructor(o: Partial<D3DodgeOpts> = {}) {
    this.o = {
      react: o.react ?? 0.3,
      every: o.every ?? 0.1,
      look: o.look ?? 1,
      stick: o.stick ?? 0.85,
      margin: o.margin ?? 2,
      coil: o.coil ?? 30,
    };
  }

  input(sim: Dish3): C3Input {
    if (sim.t >= this.nextDecide) {
      this.nextDecide = sim.t + this.o.every;
      this.decide(sim);
    }
    while (this.queue.length > 0 && this.queue[0].t <= sim.t) {
      this.active = this.queue.shift()!;
    }
    return { moveX: this.active.x, moveY: this.active.y, lunge: false };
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

  private meal(sim: Dish3, x: number, y: number): { x: number; y: number } | null {
    let best: { x: number; y: number } | null = null;
    let bd = Number.POSITIVE_INFINITY;
    let bk = "";
    const see = (key: string, mx: number, my: number): void => {
      const d = len(mx - x, my - y) * (key === this.key ? this.o.stick : 1);
      if (d < bd) {
        bd = d;
        bk = key;
        best = { x: mx, y: my };
      }
    };
    for (const b of sim.bodies) {
      if (b.edible && sim.active(b) && sim.onScreen(b.x, b.y)) {
        see("b" + b.id, b.x, b.y);
      }
    }
    for (const s of sim.seeds) {
      if (s.state === "fly" && sim.onScreen(s.x, s.y)) {
        see("s" + s.id, s.x, s.y);
      }
    }
    if (!best) {
      for (const r of sim.rail) {
        if (r.kind === "food") {
          see("r" + r.id, r.x, r.y);
          break;
        }
      }
    }
    this.key = bk;
    return best;
  }

  private decide(sim: Dish3): void {
    const t0 = sim.t;
    const o = sim.routeOpts();
    const f = sim.field(t0, this.o.react + this.o.look, null, undefined, this.o.coil);
    const p = sim.player;
    const kr = Math.min(f.steps - 1, Math.round(this.o.react / f.dt));
    const s0: Walker = { x: p.x, y: p.y, vx: p.vx, vy: p.vy };
    for (let k = 0; k < kr; k++) {
      const c = this.target(t0 + k * f.dt);
      walkGap(f, s0, k, k + 1, c.x * C3.P, c.y * C3.P, o);
    }
    const goal = this.meal(sim, s0.x, s0.y);
    const base = goal ? Math.atan2(goal.y - s0.y, goal.x - s0.x) : Math.atan2(-s0.y, -s0.x);
    const last = f.steps - 1;
    let bx = 0;
    let by = 0;
    let bestGap = Number.NEGATIVE_INFINITY;
    for (const off of DODGE_OFFS) {
      const hx = Math.cos(base + off);
      const hy = Math.sin(base + off);
      const g = walkGap(f, { ...s0 }, kr, last, hx * C3.P, hy * C3.P, o);
      if (g >= this.o.margin) {
        bx = hx;
        by = hy;
        bestGap = g;
        break;
      }
      if (g > bestGap) {
        bestGap = g;
        bx = hx;
        by = hy;
      }
    }
    if (bestGap < this.o.margin) {
      const g = walkGap(f, { ...s0 }, kr, last, 0, 0, o);
      if (g > bestGap) {
        bx = 0;
        by = 0;
      }
    }
    this.queue.push({ t: t0 + this.o.react, x: bx, y: by, lunge: false });
  }
}
