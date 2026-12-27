import Phaser from "phaser";
import { COLONY, colonyOf } from "../../sim/colony.ts";
import type { ColonyAttackView, ColonyBoss, ColonyPatchView } from "../../sim/colony.ts";
import { clamp01, smoothstep, wrapAngle } from "../../sim/math.ts";
import type { Sim } from "../../sim/sim.ts";
import type { Creature } from "../../sim/types.ts";
import { services } from "../services.ts";
import { SEPARATOR_COLOR } from "./creatures.ts";
import type { CreatureRim } from "./creatures.ts";
import { COLONY_CELLS, COLONY_CHUNKS, COLONY_PX } from "./colonyCells.ts";

/**
 * The Colony. Her body is a slime mat with her cells on it as separate sprites, so a warning can
 * light, swell or remove single cells; her Swarm's front is sprites too. Still drawn in code until
 * generated sheets replace them: the halo round lit cells, the Streamer rope, the Burst's ring,
 * the buds and the satellites' swell.
 */

const DEPTH_FX = 1000.9;

const COL = {
  slime: 0x24_3d_14,
  slimeLit: 0x35_5e_20,
  cell: 0x9c_cf_3e,
  cellRim: 0x4d_7a_22,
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
  /** Swarm warning: violet, so it reads apart from the Streamer's yellow and the Burst's red. */
  swarmGlow: 0xc0_7a_ff,
  bud: 0xd6_c8_4a,
} as const;

/** The glow color of each mother warning. */
const LIGHT = { streamer: COL.streamGlow, burst: COL.burstGlow, swarm: COL.swarmGlow } as const;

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

const MAT = "boss.colony.body";
const CELLS = "fx.colony.cells";
const SWARM = "fx.colony.swarm";
const SWARM_COLD = "fx.colony.swarm.cold";

/** The frames of the cell sheet: the same cells at rest, as food, and lit for each warning. */
const LOOK = { rest: 0, edible: 1, streamer: 2, burst: 3, swarm: 4 } as const;

/** Cells further out than this share of her radius are her rim, which a Burst tears away. */
const RIM = 0.7;

interface Placed {
  cell: number;
  x: number;
  y: number;
  /** Cell radius in body radii, and sprite scale for a body one unit in radius. */
  r: number;
  k: number;
  ph: number;
  rim: boolean;
}

function placed(cell: number, x: number, y: number, grow: number): Placed {
  return {
    cell,
    x,
    y,
    r: COLONY_CELLS[cell].r * grow,
    k: grow / COLONY_PX,
    ph: (cell * 2.17) % 6.283,
    rim: Math.hypot(x, y) > RIM,
  };
}

const WHOLE: ReadonlyArray<Placed> = COLONY_CELLS.map((c, i) => placed(i, c.x, c.y, 1));

/** Chunks share her area, so her cells keep their size on them. */
const CLUMPS: ReadonlyArray<ReadonlyArray<Placed>> = COLONY_CHUNKS.map((clump) =>
  clump.map((c) => placed(c.cell, c.x, c.y, Math.sqrt(COLONY.chunks / COLONY.chunkArea))),
);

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

/**
 * One body on screen, hers or a chunk's: mat, halo, cells, and a lit twin over each cell. Behind them, its
 * silhouette twice, grown for the outline and for the dark separator inside it.
 */
class BodyView {
  readonly root: Phaser.GameObjects.Container;
  readonly outline: Silhouette;
  readonly sep: Silhouette;
  readonly mat: Phaser.GameObjects.Image;
  readonly halo: Phaser.GameObjects.Graphics;
  readonly cells: ReadonlyArray<Phaser.GameObjects.Image>;
  readonly lit: ReadonlyArray<Phaser.GameObjects.Image>;

  constructor(
    scene: Phaser.Scene,
    world: Phaser.GameObjects.Layer,
    readonly layout: ReadonlyArray<Placed>,
  ) {
    this.outline = silhouette(scene, layout);
    this.sep = silhouette(scene, layout);
    this.mat = scene.add.image(0, 0, MAT);
    this.halo = scene.add.graphics();
    this.cells = layout.map((p) => scene.add.image(0, 0, CELLS, cellFrame(LOOK.rest, p.cell)));
    this.lit = layout.map((p) => scene.add.image(0, 0, CELLS, cellFrame(LOOK.rest, p.cell)));
    this.root = scene.add.container(0, 0, [
      this.outline.mat,
      ...this.outline.cells,
      this.sep.mat,
      ...this.sep.cells,
      this.mat,
      this.halo,
      ...layout.flatMap((_, i) => [this.cells[i], this.lit[i]]),
    ]);
    this.root.setVisible(false);
    world.add(this.root);
  }
}

interface Silhouette {
  mat: Phaser.GameObjects.Image;
  cells: ReadonlyArray<Phaser.GameObjects.Image>;
}

function flat(o: Phaser.GameObjects.Image): Phaser.GameObjects.Image {
  return o.setTintMode(Phaser.TintModes.FILL);
}

function silhouette(scene: Phaser.Scene, layout: ReadonlyArray<Placed>): Silhouette {
  return {
    mat: flat(scene.add.image(0, 0, MAT)),
    cells: layout.map((p) => flat(scene.add.image(0, 0, CELLS, cellFrame(LOOK.rest, p.cell)))),
  };
}

/** Grows a copy of `o` by `by` world units on every side. */
function growFrom(o: Phaser.GameObjects.Image, copy: Phaser.GameObjects.Image, by: number): void {
  copy.setVisible(o.visible);
  copy.setPosition(o.x, o.y);
  copy.setDisplaySize(o.displayWidth + 2 * by, o.displayHeight + 2 * by);
}

function cellFrame(look: number, cell: number): string {
  return `${look}.${cell}`;
}

/** Cuts the cell sheet into one frame per look and cell. */
function cutCells(scene: Phaser.Scene): void {
  const tex = scene.textures.get(CELLS);
  const { fw } = services.art.get(CELLS);
  for (const look of Object.values(LOOK)) {
    COLONY_CELLS.forEach((c, i) => {
      if (!tex.has(cellFrame(look, i))) {
        tex.add(cellFrame(look, i), 0, look * fw + c.sx, c.sy, c.w, c.h);
      }
    });
  }
}

export class ColonyFx {
  private readonly body: Phaser.GameObjects.Graphics;
  private readonly fx: Phaser.GameObjects.Graphics;
  private readonly whole: BodyView;
  private readonly chunks: Array<BodyView> = [];
  private readonly front: Array<Phaser.GameObjects.Image> = [];

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly world: Phaser.GameObjects.Layer,
    overlay: Phaser.GameObjects.Layer,
  ) {
    void overlay;
    this.body = scene.add.graphics();
    this.fx = scene.add.graphics().setDepth(DEPTH_FX);
    world.add(this.body);
    cutCells(scene);
    this.whole = new BodyView(scene, world, WHOLE);
    world.add(this.fx);
  }

  draw(sim: Sim, zoom: number, rimOf: (id: number) => CreatureRim | null): void {
    const B = this.body;
    const F = this.fx;
    B.clear();
    F.clear();
    this.whole.root.setVisible(false);
    for (const v of this.chunks) {
      v.root.setVisible(false);
    }
    for (const s of this.front) {
      s.setVisible(false);
    }
    const col = colonyOf(sim.boss);
    const m = sim.bossCreature();
    if (!col || !m || !m.alive) {
      return;
    }
    const css = services.layout.dpr / Math.max(zoom, 1e-3);
    if (col.broken()) {
      this.drawBuds(col, sim, css);
      let top = 0;
      let i = 0;
      for (const id of col.chunkIds()) {
        const n = sim.creatureById(id);
        if (n && n.alive) {
          top = Math.max(top, n.r);
          const view = this.chunkView(i, n, n === m);
          this.drawBody(sim, view, n, [], null);
          this.drawRim(view, rimOf(n.id));
          i++;
        }
      }
      B.setDepth(1000 - top + 0.001);
      return;
    }
    const views = col.attackViews(sim.time);
    const warns = views.filter((v) => v.phase === "warn" && v.kind !== "satellite");
    B.setDepth(1000 - m.r + 0.001);
    this.drawBuds(col, sim, css);
    this.drawBody(sim, this.whole, m, warns, col.patchView(sim.time));
    this.drawRim(this.whole, rimOf(m.id));
    for (const v of views) {
      if (v.kind === "streamer") {
        this.drawRope(v, css);
      } else if (v.kind !== "swarm") {
        this.drawRing(v, css);
      }
    }
    this.drawSatellites(col, sim, css);
    this.drawSwarm(col, sim, m);
  }

  /** Thorned violet cells on the way out, their bodies the size of what hits; bare, dull, smaller ones going home. */
  private drawSwarm(col: ColonyBoss, sim: Sim, m: Creature): void {
    const hot = services.art.get(SWARM);
    const cold = services.art.get(SWARM_COLD);
    col.swarmFront(sim.time, m).forEach((c, i) => {
      const s = (this.front[i] ??= this.frontCell());
      const art = c.cold ? cold : hot;
      s.setTexture(art.tex, c.cold ? 0 : Math.floor(sim.time * hot.fps + i) % hot.frames);
      s.setOrigin(art.originX, art.originY);
      s.setPosition(c.x, c.y);
      s.setScale((c.r * (c.cold ? 0.8 : 1)) / art.bodyRadius);
      s.setAlpha(c.cold ? 0.85 : 1);
      s.setVisible(true);
    });
  }

  private frontCell(): Phaser.GameObjects.Image {
    const s = this.scene.add.image(0, 0, SWARM).setDepth(DEPTH_FX);
    this.world.add(s);
    return s;
  }

  /** The view for the i-th chunk out, with the clump that chunk keeps as others are eaten. */
  private chunkView(i: number, n: Creature, own: boolean): BodyView {
    if (own) {
      this.keepNearest(n);
    }
    const kept = own ? this.chunks[0]?.layout : undefined;
    const layout = kept ?? CLUMPS[n.id % CLUMPS.length];
    if (this.chunks[i]?.layout !== layout) {
      this.chunks[i]?.root.destroy();
      this.chunks[i] = new BodyView(this.scene, this.world, layout);
    }
    return this.chunks[i];
  }

  /** Her own body stands in for the last chunk where that chunk was, so it keeps that chunk's look. */
  private keepNearest(n: Creature): void {
    const far = (v: BodyView): number => Math.hypot(v.root.x - n.x, v.root.y - n.y);
    this.chunks.sort((a, b) => far(a) - far(b));
    for (const v of this.chunks.splice(1)) {
      v.root.destroy();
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
   * Buds, over the bud's creature sprite, whose edible outline shows round it: a soft, dull slug that stretches and
   * bunches as it creeps and leaves a slime trail. One that has stopped to dig in draws itself into a ball inside
   * its outline and loses the trail. Stand-in for boss.colony.bud. Nothing in it is a danger color.
   */
  private drawBuds(col: ColonyBoss, sim: Sim, css: number): void {
    const B = this.body;
    const F = this.fx;
    for (const s of col.satelliteViews(sim.time)) {
      if (s.state !== "crawl" && s.state !== "dig") {
        continue;
      }
      const r = Math.max(s.bud, 9 * css);
      if (s.state === "dig") {
        const k = 0.9 - 0.12 * smoothstep(s.u);
        F.fillStyle(COL.cellRim, 1);
        F.fillCircle(s.x, s.y, r * k);
        F.fillStyle(COL.bud, 1);
        F.fillCircle(s.x, s.y, r * k * 0.84);
        F.fillStyle(COL.cellRim, 0.55);
        F.fillCircle(s.x, s.y, r * k * 0.3);
        continue;
      }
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

  /** A body, with every mother warning running now glowing for its whole length, overlaps included. */
  private drawBody(
    sim: Sim,
    view: BodyView,
    m: Creature,
    warns: ReadonlyArray<ColonyAttackView>,
    patch: ColonyPatchView | null,
  ): void {
    const H = view.halo;
    const t = sim.time;
    const R = m.r;
    view.root.setVisible(true);
    view.root.setPosition(m.x, m.y);
    view.root.setDepth(1000 - R + 0.002);
    view.mat.setScale(R / services.art.get(MAT).bodyRadius);
    H.clear();
    view.layout.forEach((c, i) => {
      const cell = view.cells[i];
      const lit = view.lit[i];
      let scale = 1;
      let px = c.x;
      let py = c.y;
      const ang = Math.atan2(c.y, c.x);
      if (patch && c.rim && Math.abs(wrapAngle(ang - patch.aim)) < 0.56) {
        scale = smoothstep(patch.regrow);
      }
      cell.setVisible(scale > 0.02);
      lit.setVisible(false);
      if (scale <= 0.02) {
        return;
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
      const wob = 0.012 * Math.sin(t * 2.3 + c.ph);
      const x = (px + wob) * R;
      const y = (py - wob) * R;
      scale *= 1 + 0.03 * Math.sin(t * 3.1 + c.ph * 1.7);
      let g = 0;
      let by: ColonyAttackView["kind"] = "burst";
      for (const w of warns) {
        const gw = colonyGlow(w, c.x, c.y);
        if (gw > g) {
          g = gw;
          by = w.kind;
        }
      }
      cell.setFrame(cellFrame(m.edible ? LOOK.edible : LOOK.rest, c.cell));
      cell.setPosition(x, y);
      cell.setScale(c.k * R * scale);
      if (g > 0.05 && by !== "satellite") {
        H.fillStyle(LIGHT[by], 0.45 * g);
        H.fillCircle(x, y, c.r * R * scale * 1.45);
        lit.setVisible(true);
        lit.setFrame(cellFrame(LOOK[by], c.cell));
        lit.setPosition(x, y);
        lit.setScale(cell.scale);
        lit.setAlpha(1 - (1 - g) ** 1.7);
      }
    });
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
        H.fillStyle(COL.streamGlow, 0.5);
        H.fillCircle(ca * s, sa * s, r * 1.6);
        H.fillStyle(mix(COL.cell, COL.streamGlow, 0.85), 1);
        H.fillCircle(ca * s, sa * s, r);
      }
    }
  }

  /** The live outline every creature carries, in the color and width the creature renderer gave this body. */
  private drawRim(view: BodyView, rim: CreatureRim | null): void {
    const paint = (s: Silhouette, by: number, color: number): void => {
      growFrom(view.mat, s.mat, by);
      s.mat.setTint(color);
      s.cells.forEach((copy, i) => {
        growFrom(view.cells[i], copy, by);
        copy.setTint(color);
      });
    };
    if (rim) {
      paint(view.sep, rim.sep, SEPARATOR_COLOR);
      paint(view.outline, rim.sep + rim.ring, rim.color);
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
