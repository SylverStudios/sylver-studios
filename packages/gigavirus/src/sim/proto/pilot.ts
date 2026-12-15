import { clamp, len, TAU, wrapAngle } from "../math.ts";
import { Rng } from "../rng.ts";
import type { Sim } from "../sim.ts";
import type { Vec2 } from "../twists.ts";
import type { Creature, SimInput } from "../types.ts";
import { C2_FOOD, C2_SPORE, socketAngle } from "./colony2.ts";
import { detour } from "./route.ts";

export interface PilotOptions {
  speed: number;
  reaction: number;
  dodge: boolean;
  bite: boolean;
  seed: number;
  wander: number;
  misread: number;
  aimError: number;
  chase: boolean;
  idle: boolean;
}

export const PILOT_DEFAULTS: PilotOptions = {
  speed: 0.75,
  reaction: 0.25,
  dodge: true,
  bite: true,
  seed: 1,
  wander: 0,
  misread: 0,
  aimError: 0,
  chase: true,
  idle: false,
};

interface PilotTarget {
  x: number;
  y: number;
  bite: boolean;
}

export class ProtoPilot {
  private readonly opts: PilotOptions;
  private seenState = "";
  private seenAt = 0;
  private moveX = 0;
  private moveY = 0;
  private lungeHeld = false;
  private readonly rng: Rng;
  private jitterA = 0;
  private homeK = 0.55;
  private slipX = 0;
  private slipY = 0;
  private misreadA: number | null = null;
  private aimTwist = 0;

  constructor(opts: Partial<PilotOptions> = {}) {
    this.opts = { ...PILOT_DEFAULTS, ...opts };
    this.rng = new Rng(this.opts.seed);
  }

  input(sim: Sim): SimInput {
    const c2 = sim.c2;
    const p = sim.player;
    const mother = c2 ? sim.creatureById(c2.id) : undefined;
    if (!c2 || !mother || !p.alive) {
      return { moveX: 0, moveY: 0, lunge: false };
    }
    const key = `${c2.state}:${c2.pattern}:${c2.phase}`;
    if (key !== this.seenState) {
      this.seenState = key;
      this.seenAt = sim.time;
      const w = this.opts.wander;
      if (w > 0) {
        this.jitterA = this.rng.range(-1, 1) * w * 0.7;
        this.homeK = this.rng.range(0.4, 0.75);
        const slip = this.rng.chance(w * 0.5);
        const a = this.rng.range(0, TAU);
        this.slipX = slip ? Math.cos(a) * this.opts.speed : 0;
        this.slipY = slip ? Math.sin(a) * this.opts.speed : 0;
      }
      if (c2.state === "telegraph") {
        this.misreadA = this.rng.chance(this.opts.misread) ? this.rng.range(-1.3, 1.3) : null;
      } else if (c2.state !== "cast") {
        this.misreadA = null;
      }
      if (c2.state === "window") {
        this.aimTwist = this.rng.range(-1, 1) * this.opts.aimError;
      }
    }
    if (
      this.opts.idle &&
      c2.state !== "finished" &&
      !(c2.state === "window" && sim.time - this.seenAt > 0.4)
    ) {
      this.lungeHeld = false;
      return { moveX: 0, moveY: 0, lunge: false };
    }
    const fresh = sim.time - this.seenAt < this.opts.reaction;
    if (fresh && (this.slipX !== 0 || this.slipY !== 0) && c2.state !== "window") {
      this.moveX = this.slipX;
      this.moveY = this.slipY;
    }
    let lunge = false;
    if (!fresh || c2.state === "window" || c2.state === "finished") {
      const t = this.target(sim, mother);
      const way =
        t.bite || c2.state === "finished"
          ? t
          : detour(p.x, p.y, t.x, t.y, mother.x, mother.y, mother.r + sim.coreRadius() + 14);
      let tx = way.x - p.x;
      let ty = way.y - p.y;
      const d = len(tx, ty);
      tx /= Math.max(d, 1);
      ty /= Math.max(d, 1);
      if (this.opts.dodge) {
        const rep = this.repel(sim);
        tx += rep.x;
        ty += rep.y;
      }
      const l = len(tx, ty);
      const mag = clamp(d / 40, 0, 1) * this.opts.speed;
      this.moveX = l > 0.001 ? (tx / l) * mag : 0;
      this.moveY = l > 0.001 ? (ty / l) * mag : 0;
      if (this.opts.bite && c2.state === "window" && t.bite) {
        const reach = sim.lungeReach() + p.r;
        if (d < reach && !this.lungeHeld && (p.lungeCharges > 0 || c2.strikeReady)) {
          lunge = true;
          const a = Math.atan2(t.y - p.y, t.x - p.x) + this.aimTwist;
          this.moveX = Math.cos(a);
          this.moveY = Math.sin(a);
        }
      }
    }
    this.lungeHeld = lunge;
    return { moveX: this.moveX, moveY: this.moveY, lunge };
  }

  private target(sim: Sim, mother: Creature): PilotTarget {
    const c2 = sim.c2;
    const p = sim.player;
    if (!c2) {
      return { x: p.x, y: p.y, bite: false };
    }
    const dx = p.x - mother.x;
    const dy = p.y - mother.y;
    const rho = len(dx, dy);
    const theta = Math.atan2(dy, dx);
    const coreR = sim.coreRadius();
    const home = Math.max(
      mother.r + coreR + 60,
      Math.min(rho, mother.r + (c2.memR - mother.r) * this.homeK),
    );
    const at = (a: number, r: number): PilotTarget => ({
      x: mother.x + Math.cos(a) * r,
      y: mother.y + Math.sin(a) * r,
      bite: false,
    });
    if (c2.state === "finished") {
      return { x: mother.x, y: mother.y, bite: false };
    }
    const twinPrey = this.opts.chase ? this.edibleTwin(sim) : null;
    if (twinPrey && c2.state !== "window") {
      return { x: twinPrey.x, y: twinPrey.y, bite: false };
    }
    if (c2.state === "window") {
      let best: Creature | null = null;
      let bestD = Infinity;
      for (const id of c2.ripeIds) {
        const n = sim.creatureById(id);
        if (n?.alive && n.mode === 1) {
          const d = len(n.x - p.x, n.y - p.y);
          if (d < bestD) {
            bestD = d;
            best = n;
          }
        }
      }
      if (best) {
        return { x: best.x, y: best.y, bite: true };
      }
    }
    if ((c2.state === "telegraph" || c2.state === "cast") && this.misreadA !== null) {
      return at(theta + this.misreadA, Math.max(home, rho));
    }
    if (c2.state === "telegraph" || c2.state === "cast") {
      switch (c2.pattern) {
        case "ring": {
          let g = c2.gates[0] ?? theta;
          for (const gate of c2.gates) {
            if (Math.abs(wrapAngle(gate - theta)) < Math.abs(wrapAngle(g - theta))) {
              g = gate;
            }
          }
          return at(g, Math.max(home, rho));
        }
        case "twins": {
          const lanes = c2.twins.filter(
            (t) => (t.state === "peel" || t.state === "flying") && !t.gift,
          );
          if (lanes.length === 2) {
            const mx = (lanes[0].x0 + lanes[1].x0) / 2;
            const my = (lanes[0].y0 + lanes[1].y0) / 2;
            const ux = lanes[0].dx;
            const uy = lanes[0].dy;
            const along = Math.max(60, (p.x - mx) * ux + (p.y - my) * uy);
            return { x: mx + ux * along, y: my + uy * along, bite: false };
          }
          return at(theta, home);
        }
        case "pinwheel": {
          const arm = c2.arm;
          if (arm) {
            const margin = (coreR + c2.def().sporeR + 30) / Math.max(rho, 1);
            return at(arm.a0 - arm.dir * (margin + 0.15), Math.max(home, rho));
          }
          return at(theta, home);
        }
        case "sweep": {
          for (const s of c2.sectors) {
            const off = wrapAngle(theta - s.angle);
            const margin = (coreR + 30) / Math.max(rho, 1);
            if (Math.abs(off) < s.half + margin) {
              const side = off >= 0 ? 1 : -1;
              return at(s.angle + side * (s.half + margin + 0.1), rho);
            }
          }
          return { x: p.x, y: p.y, bite: false };
        }
        case "bloom": {
          const b = c2.bloom;
          return b ? { x: b.ex, y: b.ey, bite: false } : at(theta, home);
        }
        case "none": {
          return at(theta, home);
        }
      }
    }
    const food = this.nearestFood(sim, 260);
    if (food) {
      return { x: food.x, y: food.y, bite: false };
    }
    let nearest = theta;
    let gap = Infinity;
    for (let i = 0; i < 6; i++) {
      const g = Math.abs(wrapAngle(socketAngle(i) - theta));
      if (g < gap) {
        gap = g;
        nearest = socketAngle(i);
      }
    }
    return at(nearest + this.jitterA, home);
  }

  private edibleTwin(sim: Sim): Creature | null {
    const c2 = sim.c2;
    if (!c2) {
      return null;
    }
    for (const t of c2.twins) {
      const tc = sim.creatureById(t.id);
      if (t.state !== "gone" && tc?.alive && tc.edible) {
        return tc;
      }
    }
    return null;
  }

  private nearestFood(sim: Sim, range: number): Creature | null {
    const p = sim.player;
    let best: Creature | null = null;
    let bestD = range;
    for (const c of sim.creatures) {
      if (!c.alive || c.species.id !== C2_FOOD) {
        continue;
      }
      const d = len(c.x - p.x, c.y - p.y);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  }

  private repel(sim: Sim): Vec2 {
    const p = sim.player;
    const coreR = sim.coreRadius();
    let rx = 0;
    let ry = 0;
    for (const c of sim.creatures) {
      if (!c.alive || c.species.id !== C2_SPORE) {
        continue;
      }
      const dx = p.x - c.x;
      const dy = p.y - c.y;
      const d = len(dx, dy);
      const closing = -(dx * c.vx + dy * c.vy) / Math.max(d, 1);
      const danger = coreR + c.r + 26 + Math.max(0, closing) * 0.18;
      if (d < danger && d > 0.01) {
        const w = (danger - d) / danger;
        const tx = -c.vy;
        const ty = c.vx;
        const tl = len(tx, ty) || 1;
        const side = dx * tx + dy * ty >= 0 ? 1 : -1;
        rx += ((tx / tl) * side + (dx / d) * 0.5) * w * 2.5;
        ry += ((ty / tl) * side + (dy / d) * 0.5) * w * 2.5;
      }
    }
    return { x: rx, y: ry };
  }
}
