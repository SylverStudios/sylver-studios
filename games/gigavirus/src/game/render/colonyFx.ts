import type Phaser from "phaser";
import { colonyOf } from "../../sim/colony.ts";
import type { ColonyAttackView, ColonyBoss, ColonyPatchView } from "../../sim/colony.ts";
import { clamp01, smoothstep, wrapAngle } from "../../sim/math.ts";
import type { Sim } from "../../sim/sim.ts";
import type { Creature } from "../../sim/types.ts";
import { services } from "../services.ts";

/**
 * Stand-in art for the Colony, drawn in code until generated sheets replace it: her body as many
 * cells in slime, the one warning glow that ripples through them toward the part about to act,
 * the Streamer rope, the Burst patch and its ring, and the gap the Burst leaves while it regrows.
 */

const DEPTH_FX = 1000.9;

const COL = {
  slime: 0x24_3d_14,
  slimeLit: 0x35_5e_20,
  cell: 0x9c_cf_3e,
  cellRim: 0x4d_7a_22,
  nucleus: 0xe9_f7_74,
  edible: 0x5f_f0_e0,
  /** Streamer warning: a narrow bright-yellow stripe running to her facing side, ending in a pointed nub. */
  streamGlow: 0xff_f2_6a,
  /** Burst warning: a wide red-orange patch that swells out of her rim. */
  burstGlow: 0xff_4a_2a,
  hot: 0xff_5a_2a,
  hotCore: 0xff_d0_80,
  ropeSlime: 0x5a_1a_10,
  food: 0xf3_f5_6a,
  ring: 0xff_40_20,
  ringEdge: 0xff_e0_b0,
  /** Swarm warning and front: violet, so it reads apart from the Streamer's yellow and the Burst's red. */
  swarmGlow: 0xc0_7a_ff,
  swarmCell: 0xa0_3a_e0,
  swarmCore: 0xf0_d0_ff,
  bud: 0xd6_c8_4a,
} as const;

const GLOW = {
  pulses: 2.6,
  band: 0.24,
  stripe: 0.4,
  /** Half-width of the dark notch in a Swarm's glow that shows where the front's gap will be. */
  notch: 0.2,
  nub: 0.55,
  swell: 0.45,
  push: 0.12,
  patchReach: 0.5,
} as const;

interface BodyCell {
  x: number;
  y: number;
  r: number;
  ph: number;
  rim: boolean;
}

/** A fixed layout of cells in the unit disc: a centre cell and four rings, the outer one on her rim. */
const CELLS: ReadonlyArray<BodyCell> = (() => {
  const out: Array<BodyCell> = [{ x: 0, y: 0, r: 0.15, ph: 0, rim: false }];
  const rings: ReadonlyArray<readonly [number, number, number]> = [
    [0.3, 7, 0.135],
    [0.53, 13, 0.125],
    [0.75, 19, 0.115],
    [0.92, 26, 0.095],
  ];
  let k = 1;
  for (const [rad, n, r] of rings) {
    for (let i = 0; i < n; i++) {
      const a = ((i + (k % 2) * 0.5) / n) * Math.PI * 2;
      out.push({
        x: Math.cos(a) * rad,
        y: Math.sin(a) * rad,
        r,
        ph: (k * 7.31 + i * 2.17) % 6.283,
        rim: rad > 0.9,
      });
    }
    k++;
  }
  return out;
})();

function mix(a: number, b: number, t: number): number {
  const k = clamp01(t);
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const r = Math.round(ar + (((b >> 16) & 255) - ar) * k);
  const g = Math.round(ag + (((b >> 8) & 255) - ag) * k);
  const bl = Math.round(ab + ((b & 255) - ab) * k);
  return (r << 16) | (g << 8) | bl;
}

function frac(x: number): number {
  return x - Math.floor(x);
}

/** How strongly the warning glow lights one body cell at unit offset (x, y), 0 to 1. */
export function colonyGlow(a: ColonyAttackView, x: number, y: number): number {
  if (a.phase !== "warn") {
    return 0;
  }
  const ca = Math.cos(a.aim);
  const sa = Math.sin(a.aim);
  const s = x * ca + y * sa;
  const lat = Math.abs(-x * sa + y * ca);
  const ramp = 0.35 + 0.65 * a.u;
  const phase = a.el * GLOW.pulses;
  if (a.kind === "swarm") {
    const across = -x * sa + y * ca;
    const w = -1.2 + 2.6 * frac(phase);
    const band = Math.exp(-(((s - w) / GLOW.band) ** 2));
    const notch = 1 - Math.exp(-(((across - a.gap * 0.95) / GLOW.notch) ** 2));
    return clamp01(notch * (ramp * band + (0.35 + 0.65 * a.u) * smoothstep((s + 0.35) / 0.8)));
  }
  if (a.kind === "streamer") {
    const w = -1.2 + 2.6 * frac(phase);
    const band = Math.exp(-(((s - w) / GLOW.band) ** 2));
    const mask = Math.exp(-((lat / GLOW.stripe) ** 2));
    return clamp01(mask * (ramp * band + (0.3 + 0.7 * a.u) * smoothstep((s + 0.3) / 1.1)));
  }
  const dT = Math.hypot(x - ca * 0.92, y - sa * 0.92);
  const w = 2 * (1 - frac(phase));
  const band = Math.exp(-(((dT - w) / GLOW.band) ** 2));
  const patch = dT < GLOW.patchReach ? smoothstep(1 - dT / GLOW.patchReach) : 0;
  return clamp01(ramp * band * 0.8 + patch * (0.3 + 0.7 * a.u));
}

/** Whether ColonyFx draws `c` itself: her body, and each chunk of it once she breaks. */
export function colonyDraws(sim: Sim, c: Creature): boolean {
  const col = colonyOf(sim.boss);
  return col !== null && (c.id === col.id || (col.broken() && col.chunkIds().includes(c.id)));
}

export class ColonyFx {
  private readonly body: Phaser.GameObjects.Graphics;
  private readonly fx: Phaser.GameObjects.Graphics;

  constructor(
    scene: Phaser.Scene,
    world: Phaser.GameObjects.Layer,
    overlay: Phaser.GameObjects.Layer,
  ) {
    void overlay;
    this.body = scene.add.graphics();
    this.fx = scene.add.graphics().setDepth(DEPTH_FX);
    world.add(this.body);
    world.add(this.fx);
  }

  draw(sim: Sim, zoom: number): void {
    const B = this.body;
    const F = this.fx;
    B.clear();
    F.clear();
    const col = colonyOf(sim.boss);
    const m = sim.bossCreature();
    if (!col || !m || !m.alive) {
      return;
    }
    const css = services.layout.dpr / Math.max(zoom, 1e-3);
    if (col.broken()) {
      this.drawBuds(col, sim, css);
      let top = 0;
      for (const id of col.chunkIds()) {
        const n = sim.creatureById(id);
        if (n && n.alive) {
          top = Math.max(top, n.r);
          this.drawBody(sim, n, [], null, css);
        }
      }
      B.setDepth(1000 - top + 0.001);
      return;
    }
    const views = col.attackViews(sim.time);
    const warns = views.filter((v) => v.phase === "warn" && v.kind !== "satellite");
    B.setDepth(1000 - m.r + 0.001);
    this.drawBuds(col, sim, css);
    this.drawBody(sim, m, warns, col.patchView(sim.time), css);
    for (const v of views) {
      if (v.kind === "streamer") {
        this.drawRope(v, css);
      } else if (v.kind !== "swarm") {
        this.drawRing(v, css);
      }
    }
    this.drawSatellites(col, sim, css);
    this.drawSwarm(col, sim, m, css);
  }

  private drawSwarm(col: ColonyBoss, sim: Sim, m: Creature, css: number): void {
    const F = this.fx;
    for (const c of col.swarmFront(sim.time, m)) {
      if (c.cold) {
        F.fillStyle(COL.cellRim, 0.8);
        F.fillCircle(c.x, c.y, c.r * 0.8);
        F.fillStyle(COL.cell, 0.7);
        F.fillCircle(c.x - c.r * 0.2, c.y - c.r * 0.2, c.r * 0.22);
        continue;
      }
      F.fillStyle(COL.swarmGlow, 0.35);
      F.fillCircle(c.x, c.y, c.r * 1.3);
      F.fillStyle(COL.swarmCell, 1);
      F.fillCircle(c.x, c.y, c.r);
      F.lineStyle(Math.max(2 * css, 1.5), COL.swarmCore, 0.9);
      F.strokeCircle(c.x, c.y, c.r);
      F.fillStyle(COL.swarmCore, 1);
      F.fillCircle(c.x - c.r * 0.25, c.y - c.r * 0.25, c.r * 0.3);
    }
  }

  /** The warning glow of a swelling satellite (its body is the creature sprite). */
  private drawSatellites(col: ColonyBoss, sim: Sim, css: number): void {
    const F = this.fx;
    for (const s of col.satelliteViews(sim.time)) {
      if (s.state === "swell") {
        const k = smoothstep(s.u);
        const pulse = 0.5 + 0.5 * Math.sin(sim.time * 18);
        F.fillStyle(COL.burstGlow, 0.18 + 0.3 * k * pulse);
        F.fillCircle(s.x, s.y, s.r * (1 + 0.22 * k));
        F.lineStyle(Math.max(2 * css, 1.5), COL.hotCore, 0.4 + 0.5 * k);
        F.strokeCircle(s.x, s.y, s.r * (1 + 0.22 * k));
      }
    }
  }

  /**
   * Crawling buds, over the bud's creature sprite, whose edible outline shows round it: a soft, dull slug that stretches and bunches as it creeps and
   * leaves a slime trail. Stand-in for boss.colony.bud. Nothing in it is a danger colour.
   */
  private drawBuds(col: ColonyBoss, sim: Sim, css: number): void {
    const B = this.body;
    const F = this.fx;
    for (const s of col.satelliteViews(sim.time)) {
      if (s.state !== "crawl") {
        continue;
      }
      const r = Math.max(s.bud, 9 * css);
      const ca = Math.cos(s.dir);
      const sa = Math.sin(s.dir);
      const inch = col.broken() ? 0 : Math.sin(sim.time * 5);
      for (let i = 5; i >= 1; i--) {
        B.fillStyle(COL.slimeLit, 0.5 * (1 - i / 6));
        B.fillCircle(s.x - ca * r * i * 0.75, s.y - sa * r * i * 0.75, r * (0.85 - i * 0.08));
      }
      const parts = [
        [-0.75 - 0.2 * inch, 0.62],
        [0, 0.9 - 0.08 * inch],
        [0.6 + 0.2 * inch, 0.7],
      ] as const;
      for (const [k, pr] of parts) {
        F.fillStyle(COL.cellRim, 1);
        F.fillCircle(s.x + ca * r * k, s.y + sa * r * k, r * pr);
      }
      for (const [k, pr] of parts) {
        F.fillStyle(COL.bud, 1);
        F.fillCircle(s.x + ca * r * k, s.y + sa * r * k, r * pr * 0.84);
      }
      for (const [k, pr] of parts) {
        F.fillStyle(COL.cellRim, 0.55);
        F.fillCircle(s.x + ca * r * k, s.y + sa * r * k, r * pr * 0.3);
      }
    }
  }

  /** Her body, with every mother warning running now glowing for its whole length, overlaps included. */
  private drawBody(
    sim: Sim,
    m: Creature,
    warns: ReadonlyArray<ColonyAttackView>,
    patch: ColonyPatchView | null,
    css: number,
  ): void {
    const B = this.body;
    const t = sim.time;
    const R = m.r;
    const edible = m.edible;
    B.fillStyle(COL.slime, 1);
    B.fillCircle(m.x, m.y, R * 1.05);
    B.fillStyle(edible ? mix(COL.slimeLit, COL.edible, 0.35) : COL.slimeLit, 0.9);
    B.fillCircle(m.x, m.y, R * 0.98);
    const glowOf = (w: ColonyAttackView): number =>
      w.kind === "streamer" ? COL.streamGlow : w.kind === "swarm" ? COL.swarmGlow : COL.burstGlow;
    for (const c of CELLS) {
      let scale = 1;
      let px = c.x;
      let py = c.y;
      const ang = Math.atan2(c.y, c.x);
      if (patch && c.rim && Math.abs(wrapAngle(ang - patch.aim)) < 0.56) {
        scale = smoothstep(patch.regrow);
        if (scale <= 0.02) {
          continue;
        }
      }
      for (const burstWarn of warns) {
        if (burstWarn.kind !== "burst") {
          continue;
        }
        const dT = Math.hypot(
          c.x - Math.cos(burstWarn.aim) * 0.92,
          c.y - Math.sin(burstWarn.aim) * 0.92,
        );
        if (dT < GLOW.patchReach) {
          const k = smoothstep(1 - dT / GLOW.patchReach) * smoothstep(burstWarn.u);
          scale *= 1 + GLOW.swell * k;
          px += Math.cos(burstWarn.aim) * GLOW.push * k;
          py += Math.sin(burstWarn.aim) * GLOW.push * k;
        }
      }
      const wob = 0.018 * Math.sin(t * 2.3 + c.ph);
      const x = m.x + (px + wob) * R;
      const y = m.y + (py - wob) * R;
      const r = c.r * R * scale * (1 + 0.04 * Math.sin(t * 3.1 + c.ph * 1.7));
      let g = 0;
      let glowColor: number = COL.burstGlow;
      for (const w of warns) {
        const gw = colonyGlow(w, c.x, c.y);
        if (gw > g) {
          g = gw;
          glowColor = glowOf(w);
        }
      }
      const base = edible ? mix(COL.cell, COL.edible, 0.65) : COL.cell;
      if (g > 0.05) {
        B.fillStyle(glowColor, 0.45 * g);
        B.fillCircle(x, y, r * 1.45);
      }
      B.fillStyle(COL.cellRim, 1);
      B.fillCircle(x, y, r);
      B.fillStyle(mix(base, glowColor, g), 1);
      B.fillCircle(x, y, r * 0.82);
      B.fillStyle(mix(COL.nucleus, 0xff_ff_ff, g), 1);
      B.fillCircle(x - r * 0.18, y - r * 0.18, Math.max(r * 0.26, css));
    }
    for (const warn of warns) {
      if (warn.kind !== "streamer") {
        continue;
      }
      const k = smoothstep(warn.u);
      const ca = Math.cos(warn.aim);
      const sa = Math.sin(warn.aim);
      const n = 4;
      for (let i = 0; i < n; i++) {
        const s = R * (0.96 + (GLOW.nub * (i + 1) * k) / n);
        const r = R * 0.09 * (1 - i * 0.15);
        const x = m.x + ca * s;
        const y = m.y + sa * s;
        B.fillStyle(COL.streamGlow, 0.5);
        B.fillCircle(x, y, r * 1.6);
        B.fillStyle(mix(COL.cell, COL.streamGlow, 0.85), 1);
        B.fillCircle(x, y, r);
      }
    }
  }

  private drawRope(a: ColonyAttackView, css: number): void {
    if (a.phase === "warn") {
      return;
    }
    const F = this.fx;
    const ca = Math.cos(a.aim);
    const sa = Math.sin(a.aim);
    const cool = a.phase === "cool" ? a.u : 0;
    const hw = Math.max(a.hw, 3 * css) * (1 - 0.5 * a.back);
    const tip = a.tip;
    F.lineStyle(hw * 2, mix(COL.ropeSlime, COL.slime, cool), 0.85);
    F.lineBetween(a.x0, a.y0, a.x0 + ca * tip, a.y0 + sa * tip);
    const step = a.cell * 2 * 1.25;
    const start = a.cell * 1.5 + step * 0.5;
    const cr = Math.max(a.cell, 2.5 * css) * (1 - 0.4 * a.back);
    for (let s = start; s <= tip; s += step) {
      const x = a.x0 + ca * s;
      const y = a.y0 + sa * s;
      F.fillStyle(mix(COL.hot, COL.cellRim, cool), 1);
      F.fillCircle(x, y, cr);
      F.fillStyle(mix(COL.hotCore, COL.cell, cool), 1);
      F.fillCircle(x - cr * 0.2, y - cr * 0.2, cr * 0.35);
    }
    if (a.phase === "live") {
      const x = a.x0 + ca * tip;
      const y = a.y0 + sa * tip;
      F.fillStyle(COL.hot, 1);
      F.fillCircle(x, y, cr * 1.3);
      F.lineStyle(Math.max(1.5 * css, 1), COL.hotCore, 0.9);
      F.strokeCircle(x, y, cr * 1.3);
    }
  }

  private drawRing(a: ColonyAttackView, css: number): void {
    if (a.phase === "warn") {
      return;
    }
    const F = this.fx;
    if (a.phase === "live") {
      F.fillStyle(COL.ring, 0.3);
      F.fillCircle(a.px, a.py, a.ring);
      F.lineStyle(Math.max(3 * css, 2), COL.ringEdge, 0.95);
      F.strokeCircle(a.px, a.py, a.ring);
      return;
    }
    const k = 1 - a.u;
    F.lineStyle(Math.max(2 * css, 1.5), 0xff_ff_ff, 0.7 * k);
    F.strokeCircle(a.px, a.py, a.pop * (1 + 0.06 * a.u));
  }
}
