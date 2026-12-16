import Phaser from "phaser";
import { clamp01 } from "../../sim/math.ts";
import { THREAT } from "../../sim/dishThreats.ts";
import type { DishTellView } from "../../sim/dishThreats.ts";
import { PULSE, pulseReach } from "../../sim/rotiferPulse.ts";
import type { Sim } from "../../sim/sim.ts";
import type { Creature, ViewRect } from "../../sim/types.ts";
import { drawRail } from "../camera/edgeRail.ts";
import type { RailMark, RailRect } from "../camera/edgeRail.ts";
import { services } from "../services.ts";
import { COLORS } from "../ui/widgets.ts";
import { BEND, gapeOpen, TELL_CSS } from "./creatures.ts";
import type { CreatureBend } from "./creatures.ts";

const INK = 0x05_0b_0d;
const NEEDLE_TIP = 0xff_62_46;
const CHEEK_KEY = "fx.dish.vibrio.cheek";
const CHEEK_AT = { x: 12.5, y: -9.5, nx: Math.SQRT1_2, ny: -Math.SQRT1_2 };
const CHEEK_SEAT = 1;
const CHEEK_FULL_AT = 0.8;
const CHEEK_TURN = Math.PI / 4;
const CHEEK_RIM: ReadonlyArray<readonly [number, number]> = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [-1, -1],
  [1, -1],
];
const VIBRIO_MOUTH = 16;
const CILIA = 0xa8_ec_cc;
const PARAMECIUM = { cx: 1.5, halfLen: 25.5, halfWidth: 16 };
const LAST_THIRD = 2 / 3;

function smooth(u: number): number {
  const x = clamp01(u);
  return x * x * (3 - 2 * x);
}

function easeOut(u: number): number {
  const x = clamp01(u);
  return 1 - (1 - x) * (1 - x);
}

function unrolled(tv: DishTellView): number {
  return Math.max(0, 1 - smooth(tv.since / THREAT.unroll));
}

function bowFold(tv: DishTellView): number {
  return tv.phase === "tell" ? smooth((tv.u - LAST_THIRD) / (1 - LAST_THIRD)) : unrolled(tv);
}

export function dishBend(sim: Sim, c: Creature): CreatureBend | undefined {
  const tv = sim.threats?.tellOf(c, sim.time);
  if (!tv || (tv.kind !== "curl" && tv.kind !== "bow")) {
    return undefined;
  }
  let amt: number;
  if (tv.phase !== "tell") {
    amt = unrolled(tv);
  } else if (tv.kind === "curl") {
    amt = easeOut(tv.u) * (tv.u >= 1 ? 1 + 0.08 * Math.sin(sim.time * 31) : 1);
  } else {
    amt = 0.3 * easeOut(tv.u / LAST_THIRD) + 0.7 * bowFold(tv);
  }
  const k = tv.phase === "sweep" ? tv.k * 1.1 : 0;
  if (amt <= 0 && k === 0) {
    return undefined;
  }
  return tv.kind === "curl"
    ? { coil: tv.side * amt, bow: 0, k }
    : { coil: 0, bow: -tv.side * amt, k };
}

interface Frame {
  x: number;
  y: number;
  fx: number;
  fy: number;
  tex: number;
}

function frameOf(c: Creature): Frame {
  const art = services.art.get(c.species.artKey);
  return {
    x: c.x,
    y: c.y,
    fx: Math.cos(c.heading),
    fy: Math.sin(c.heading),
    tex: c.r / Math.max(1, art.bodyRadius),
  };
}

interface Pt {
  x: number;
  y: number;
}

function at(f: Frame, lx: number, ly: number): Pt {
  return {
    x: f.x + (lx * f.fx - ly * f.fy) * f.tex,
    y: f.y + (lx * f.fy + ly * f.fx) * f.tex,
  };
}

function cheekFrame(tv: DishTellView, frames: number): number {
  return Math.min(frames - 1, Math.floor((tv.u / CHEEK_FULL_AT) * frames));
}

function drawNeedlePips(
  g: Phaser.GameObjects.Graphics,
  c: Creature,
  tv: DishTellView,
  css: number,
): void {
  const v = clamp01((tv.u - 0.3) / 0.5);
  if (v <= 0) {
    return;
  }
  const f = frameOf(c);
  const mouth = at(f, VIBRIO_MOUTH, 0);
  const r = Math.max(1.2 * f.tex, 1.9 * css) * (0.7 + 0.3 * v);
  const back = Math.max(0.8 * f.tex, 1.2 * css);
  const lead = c.r * (0.12 + 0.3 * v);
  const gap = (r + back) * 2.4 * v;
  const ax = Math.cos(tv.aim);
  const ay = Math.sin(tv.aim);
  for (const o of [-1, 0, 1]) {
    const tx = mouth.x + ax * (lead - Math.abs(o) * gap * 0.35) - ay * o * gap;
    const ty = mouth.y + ay * (lead - Math.abs(o) * gap * 0.35) + ax * o * gap;
    g.fillStyle(INK, 0.95);
    g.fillCircle(tx, ty, r + back);
    g.fillStyle(NEEDLE_TIP, 0.7 + 0.3 * v);
    g.fillCircle(tx, ty, r);
  }
}

const GAPE_CILIA = 11;
const GAPE_FAN = 0.95;
const GAPE_RIM = 0.4;
const GAPE_WAVES = 3;
const GAPE_WAVE_RATE = 1.6;
const GAPE_ARC = 7;

function gapeAmount(tv: DishTellView): number {
  if (tv.phase === "tell") {
    return gapeOpen((1 - tv.u) * PULSE.gape);
  }
  if (tv.phase === "sweep") {
    return 1;
  }
  return 1 - smooth((tv.since - PULSE.pull) / PULSE.slack);
}

function drawGape(
  g: Phaser.GameObjects.Graphics,
  c: Creature,
  tv: DishTellView,
  css: number,
  time: number,
): void {
  const open = gapeAmount(tv);
  if (open <= 0) {
    return;
  }
  const hx = Math.cos(c.heading);
  const hy = Math.sin(c.heading);
  const mx = c.x + hx * c.r * PULSE.mouth;
  const my = c.y + hy * c.r * PULSE.mouth;
  const locked = tv.phase !== "tell" || tv.u >= 1 - PULSE.lock / PULSE.gape;
  const w = Math.max(1.3 * css, c.r * 0.03);
  const shiver = locked && tv.phase === "tell" ? 1 + 0.08 * Math.sin(time * 42) : 1;
  const reach = c.r * (0.1 + 0.3 * open) * shiver;
  for (let i = 0; i < GAPE_CILIA; i++) {
    const s = (2 * i) / (GAPE_CILIA - 1) - 1;
    const bx = mx - hy * c.r * GAPE_RIM * s;
    const by = my + hx * c.r * GAPE_RIM * s;
    const a = c.heading + s * GAPE_FAN * open;
    const ex = bx + Math.cos(a) * reach;
    const ey = by + Math.sin(a) * reach;
    g.lineStyle(w + 2 * css, INK, 0.85 * open);
    g.lineBetween(bx, by, ex, ey);
    g.lineStyle(w, COLORS.danger, open);
    g.lineBetween(bx, by, ex, ey);
  }
  if (!locked) {
    return;
  }
  const far = pulseReach(c);
  const edge = tv.phase === "tell" ? 0.8 : 0.55;
  for (const side of [-1, 1]) {
    const a = tv.aim + side * PULSE.cone;
    const x0 = mx + Math.cos(a) * c.r * 0.3;
    const y0 = my + Math.sin(a) * c.r * 0.3;
    const x1 = mx + Math.cos(a) * far * 0.45;
    const y1 = my + Math.sin(a) * far * 0.45;
    g.lineStyle(w + 2 * css, INK, 0.6 * edge * open);
    g.lineBetween(x0, y0, x1, y1);
    g.lineStyle(w, COLORS.danger, edge * open);
    g.lineBetween(x0, y0, x1, y1);
  }
  if (tv.phase !== "sweep") {
    return;
  }
  for (let k = 0; k < GAPE_WAVES; k++) {
    const f = (time * GAPE_WAVE_RATE + k / GAPE_WAVES) % 1;
    const d = far * (1 - f) * 0.9 + c.r * 0.3;
    for (const [lw, color, alpha] of [
      [w + 2 * css, INK, 0.45],
      [w, COLORS.danger, 0.75],
    ] as const) {
      g.lineStyle(lw, color, alpha * f * open);
      g.beginPath();
      for (let j = 0; j < GAPE_ARC; j++) {
        const a = tv.aim + PULSE.cone * 0.85 * ((2 * j) / (GAPE_ARC - 1) - 1);
        const x = mx + Math.cos(a) * d;
        const y = my + Math.sin(a) * d;
        if (j === 0) {
          g.moveTo(x, y);
        } else {
          g.lineTo(x, y);
        }
      }
      g.strokePath();
    }
  }
}

interface Cheek {
  body: Phaser.GameObjects.Image;
  rim: Array<Phaser.GameObjects.Image>;
  stamp: number;
}

function drawBow(
  g: Phaser.GameObjects.Graphics,
  c: Creature,
  tv: DishTellView,
  bend: CreatureBend | undefined,
  css: number,
): void {
  const fold = bowFold(tv);
  if (fold <= 0 || !bend) {
    return;
  }
  const f = frameOf(c);
  const side = tv.side;
  const art = services.art.get(c.species.artKey);
  const half = art.fw / 2;
  const B = Math.abs(bend.bow) * Math.max(art.fh * BEND.bow, (TELL_CSS * css) / f.tex);
  const P = PARAMECIUM;
  const len = 4.5 * fold;
  const w = Math.max(f.tex, 1.3 * css);
  const dx = -0.9;
  const dy = 0.44 * side;
  for (let lx = -18; lx <= 18; lx += 4.5) {
    const n = (lx - P.cx) / P.halfLen;
    const hw = P.halfWidth * Math.sqrt(Math.max(0, 1 - n * n));
    const q = 1 - Math.min(1, (lx / half) ** 2);
    const ly = side * (hw - B * q + 1.5);
    const a = at(f, lx, ly);
    const b = at(f, lx + dx * len, ly + dy * len);
    g.lineStyle(w + 2 * css, INK, 0.9);
    g.lineBetween(a.x, a.y, b.x, b.y);
    g.lineStyle(w, CILIA, 1);
    g.lineBetween(a.x, a.y, b.x, b.y);
  }
}

export class DishTells {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly cheeks = new Map<number, Cheek>();
  private stamp = 0;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly layer: Phaser.GameObjects.Layer,
  ) {
    this.g = scene.add.graphics().setDepth(1001);
    layer.add(this.g);
  }

  draw(sim: Sim, zoom: number): void {
    const g = this.g;
    g.clear();
    this.stamp++;
    const threats = sim.threats;
    if (threats) {
      const css = services.layout.dpr / Math.max(zoom, 1e-3);
      for (const c of sim.creatures) {
        if (!c.alive) {
          continue;
        }
        const tv = threats.tellOf(c, sim.time);
        if (!tv) {
          continue;
        }
        if (tv.kind === "fan" && tv.phase === "tell") {
          this.drawCheek(c, tv, css);
          drawNeedlePips(g, c, tv, css);
        } else if (tv.kind === "bow") {
          drawBow(g, c, tv, dishBend(sim, c), css);
        } else if (tv.kind === "inhale") {
          drawGape(g, c, tv, css, sim.time);
        }
      }
    }
    for (const [id, cheek] of this.cheeks) {
      if (cheek.stamp !== this.stamp) {
        cheek.body.destroy();
        for (const r of cheek.rim) {
          r.destroy();
        }
        this.cheeks.delete(id);
      }
    }
  }

  private drawCheek(c: Creature, tv: DishTellView, css: number): void {
    if (!services.art.has(CHEEK_KEY)) {
      return;
    }
    const art = services.art.get(CHEEK_KEY);
    const f = frameOf(c);
    const unit = Math.max(f.tex, 1.4 * css);
    const seat = (CHEEK_SEAT * unit) / f.tex;
    const base = at(f, CHEEK_AT.x - CHEEK_AT.nx * seat, CHEEK_AT.y - CHEEK_AT.ny * seat);
    const rot = c.heading + CHEEK_TURN;
    const frame = cheekFrame(tv, art.frames);
    const cos = Math.cos(rot) * unit;
    const sin = Math.sin(rot) * unit;
    const cheek = this.cheekFor(c.id, art.tex);
    cheek.stamp = this.stamp;
    for (let i = 0; i < CHEEK_RIM.length; i++) {
      const [dx, dy] = CHEEK_RIM[i];
      cheek.rim[i]
        .setFrame(frame)
        .setPosition(base.x + dx * cos - dy * sin, base.y + dx * sin + dy * cos)
        .setRotation(rot)
        .setScale(unit);
    }
    cheek.body.setFrame(frame).setPosition(base.x, base.y).setRotation(rot).setScale(unit);
  }

  private cheekFor(id: number, tex: string): Cheek {
    const have = this.cheeks.get(id);
    if (have) {
      return have;
    }
    const make = (depth: number): Phaser.GameObjects.Image => {
      const img = this.scene.add.image(0, 0, tex, 0).setOrigin(0.5, 1).setDepth(depth);
      this.layer.add(img);
      return img;
    };
    const rim = CHEEK_RIM.map(() =>
      make(1000.9).setTint(COLORS.danger).setTintMode(Phaser.TintModes.FILL),
    );
    const cheek = { body: make(1000.95), rim, stamp: 0 };
    this.cheeks.set(id, cheek);
    return cheek;
  }
}

export class DishRail {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly marks: Array<RailMark> = [];
  private time = 0;

  constructor(scene: Phaser.Scene, layer: Phaser.GameObjects.Layer) {
    this.g = scene.add.graphics().setDepth(55);
    layer.add(this.g);
  }

  update(sim: Sim, view: ViewRect, zoom: number, dt: number, visible: boolean): void {
    const g = this.g;
    g.clear();
    this.time += dt;
    const threats = sim.stageThreats;
    const phase = sim.phase;
    const live = phase === "feed" || phase === "critical" || phase === "boss";
    if (!threats || !visible || !sim.player.alive || !live) {
      return;
    }
    const sources = threats.railSources(sim.threatHost());
    if (sources.length === 0) {
      return;
    }
    const L = services.layout;
    const dpr = L.dpr;
    const inset = 3 * dpr;
    const rect: RailRect = {
      left: L.safe.left + inset,
      top: L.safe.top + inset,
      right: L.w - L.safe.right - inset,
      bottom: L.h - L.safe.bottom - inset,
    };
    this.marks.length = 0;
    for (const s of sources) {
      this.marks.push({
        kind: s.kind,
        sx: (s.x - view.x) * zoom,
        sy: (s.y - view.y) * zoom,
        edible: false,
        key: s.id,
        sweep: s.kind === "sweep" ? s.heading : undefined,
      });
    }
    drawRail(g, rect, this.marks, this.time, dpr);
  }
}
