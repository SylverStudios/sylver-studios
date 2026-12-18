import type Phaser from "phaser";
import type { SimEvent } from "../../sim/events.ts";
import { MUTATION_TUNING as MT } from "../../sim/mutationTuning.ts";
import type { Sim } from "../../sim/sim.ts";

/** Organic tail fibre: ivory to rose, never the Warden's line colours, never red or aqua. */
const FIBRE = 0xf4_d2_c8;
/** The pup is your own magenta family, never white. */
const PUP = 0xe0_3c_ff;
const PUP_CORE = 0xff_b0_f4;
const FORK_S = 0.35;
const FIRED_S = 0.3;

interface Fork {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  bend: number;
  life: number;
}

/**
 * STAND-IN drawing for Phage Tail and Phagocyte Pup until rows 41–45 arrive: the rear tail fibres
 * (`body.mut.tail`), each fork (`fx.tail.fork`), the pup and its tether (`body.pup`, `fx.pup.tether`)
 * and the claim mark on the cell it claimed (`fx.pup.claim`).
 */
export class TailPupFx {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly forks: Array<Fork> = [];
  private fired = 0;

  constructor(scene: Phaser.Scene, layer: Phaser.GameObjects.Layer) {
    this.g = scene.add.graphics().setDepth(9995);
    layer.add(this.g);
  }

  onEvent(e: SimEvent): void {
    if (e.type !== "tailFork") {
      return;
    }
    this.fired = FIRED_S;
    for (const [i, t] of e.targets.entries()) {
      this.forks.push({
        x0: e.x,
        y0: e.y,
        x1: t.x,
        y1: t.y,
        bend: i === 0 ? 0.18 : -0.18,
        life: FORK_S,
      });
    }
  }

  update(sim: Sim, dt: number, facing: number, visible: boolean): void {
    const g = this.g;
    g.clear();
    this.fired = Math.max(0, this.fired - dt);
    for (const f of this.forks) {
      f.life -= dt;
    }
    while (this.forks.length > 0 && this.forks[0].life <= 0) {
      this.forks.shift();
    }
    if (!visible) {
      return;
    }
    const p = sim.player;
    const rank = sim.stats.tailRank;
    if (rank > 0) {
      const n = rank + 1;
      const splay = this.fired > 0 ? 0.55 : 0.32;
      const reach = p.r * (this.fired > 0 ? 0.75 : 0.5);
      g.lineStyle(Math.max(1, p.r * 0.08), FIBRE, 0.9);
      for (let i = 0; i < n; i++) {
        const a = facing + Math.PI + (n === 1 ? 0 : (i / (n - 1) - 0.5) * 2 * splay);
        const bx = p.x + Math.cos(a) * p.r;
        const by = p.y + Math.sin(a) * p.r;
        g.lineBetween(bx, by, bx + Math.cos(a) * reach, by + Math.sin(a) * reach);
      }
    }
    for (const f of this.forks) {
      const k = Math.min(1, (FORK_S - f.life) / 0.08);
      const ex = f.x0 + (f.x1 - f.x0) * k;
      const ey = f.y0 + (f.y1 - f.y0) * k;
      const mx = (f.x0 + ex) / 2 - (ey - f.y0) * f.bend;
      const my = (f.y0 + ey) / 2 + (ex - f.x0) * f.bend;
      g.lineStyle(Math.max(1, p.r * 0.07), FIBRE, Math.min(1, f.life / FORK_S + 0.2));
      g.beginPath();
      g.moveTo(f.x0, f.y0);
      for (let s = 1; s <= 8; s++) {
        const u = s / 8;
        const x = (1 - u) * (1 - u) * f.x0 + 2 * (1 - u) * u * mx + u * u * ex;
        const y = (1 - u) * (1 - u) * f.y0 + 2 * (1 - u) * u * my + u * u * ey;
        g.lineTo(x, y);
      }
      g.strokePath();
    }
    if (!sim.stats.pup) {
      return;
    }
    const m = sim.mut;
    const pr = p.r * MT.pup.size;
    const rx = p.x - Math.cos(facing) * p.r;
    const ry = p.y - Math.sin(facing) * p.r;
    if (Math.hypot(m.pupX - rx, m.pupY - ry) < p.r * 2.5) {
      g.lineStyle(Math.max(1, p.r * 0.05), PUP, 0.7);
      g.lineBetween(rx, ry, m.pupX, m.pupY);
    }
    g.fillStyle(PUP, 1);
    g.fillCircle(m.pupX, m.pupY, pr);
    g.fillStyle(PUP_CORE, 1);
    g.fillCircle(m.pupX + pr * 0.15, m.pupY - pr * 0.1, pr * 0.45);
    const c = m.pupClaim !== 0 ? sim.creatureById(m.pupClaim) : undefined;
    if (c) {
      const r = c.r + p.r * 0.25;
      g.lineStyle(Math.max(1, p.r * 0.07), m.pupGoing ? PUP : PUP_CORE, 0.95);
      if (m.pupGoing) {
        for (let i = 0; i < 8; i++) {
          const a0 = (i / 8) * Math.PI * 2;
          g.beginPath();
          g.arc(c.x, c.y, r, a0, a0 + Math.PI / 8);
          g.strokePath();
        }
      } else {
        const left = Math.max(0, 1 - (sim.time - m.pupClaimAt) / MT.pup.headStart);
        g.beginPath();
        g.arc(c.x, c.y, r, -Math.PI / 2, -Math.PI / 2 + left * Math.PI * 2);
        g.strokePath();
      }
    }
  }
}
