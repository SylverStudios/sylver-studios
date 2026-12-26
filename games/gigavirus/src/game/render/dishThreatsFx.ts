import Phaser from "phaser";
import { clamp01 } from "../../sim/math.ts";
import { THREAT } from "../../sim/dishThreats.ts";
import type { DishTellView } from "../../sim/dishThreats.ts";
import { PULSE } from "../../sim/rotiferPulse.ts";
import type { Sim } from "../../sim/sim.ts";
import type { Creature, ViewRect } from "../../sim/types.ts";
import { placeRail } from "../../sim/camera/rail.ts";
import type { PlacedMark } from "../../sim/camera/rail.ts";
import { drawRail } from "../camera/edgeRail.ts";
import type { RailMark, RailRect } from "../camera/edgeRail.ts";
import { services } from "../services.ts";
import { COLORS } from "../ui/widgets.ts";
import { BEND, TELL_CSS } from "./creatures.ts";
import type { CreatureBend, CreatureSkin } from "./creatures.ts";
import { bossRailMark, threatRailMarks } from "./drawn.ts";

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

const GAPE_KEY = "fx.dish.rotifer.gape";
const PULL_KEY = "fx.dish.rotifer.pull";

export function rotiferSkin(sim: Sim, c: Creature): CreatureSkin | undefined {
  const tv = sim.threats?.tellOf(c, sim.time);
  if (!tv || tv.kind !== "inhale") {
    return undefined;
  }
  if (tv.phase === "sweep") {
    return { key: PULL_KEY, frame: Math.min(3, Math.floor((4 * tv.since) / PULSE.pull)) % 2 };
  }
  return { key: GAPE_KEY, frame: tv.phase === "rest" ? 0 : tv.locked ? 2 : 1 };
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

const WARDEN_RAIL = "ui.rail.warden";
/** The Warden's rail mark's tile, in CSS px. */
const WARDEN_RAIL_CSS = 24;

export class DishRail {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly marks: Array<RailMark> = [];
  private time = 0;
  private readonly scene: Phaser.Scene;
  private readonly layer: Phaser.GameObjects.Layer;
  private warden: Phaser.GameObjects.Image | null = null;

  constructor(scene: Phaser.Scene, layer: Phaser.GameObjects.Layer) {
    this.scene = scene;
    this.layer = layer;
    this.g = scene.add.graphics().setDepth(55);
    layer.add(this.g);
  }

  update(sim: Sim, view: ViewRect, zoom: number, dt: number, visible: boolean): void {
    const g = this.g;
    g.clear();
    this.warden?.setVisible(false);
    this.time += dt;
    const threats = sim.stageThreats;
    const phase = sim.phase;
    const live = phase === "feed" || phase === "critical" || phase === "boss";
    if (!threats || !visible || !sim.player.alive || !live) {
      return;
    }
    const marks = threatRailMarks(sim, view, zoom, this.marks);
    const boss = bossRailMark(sim, view, zoom);
    if (boss) {
      marks.push(boss);
    }
    if (marks.length === 0) {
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
    const own =
      boss &&
      !boss.edible &&
      sim.bossCreature()?.species.id === "warden" &&
      services.art.has(WARDEN_RAIL)
        ? boss.key
        : null;
    const mine = (q: PlacedMark): boolean =>
      own !== null && q.kind === "mother" && q.keys.includes(own);
    drawRail(g, rect, marks, this.time, dpr, undefined, mine);
    if (own !== null) {
      const q = placeRail(rect, marks, dpr).find(mine);
      if (q) {
        this.drawWarden(q, dpr);
      }
    }
  }

  /** Her own rail mark: the slit eye, +X turned inward, its tile just inside the rail. */
  private drawWarden(q: PlacedMark, dpr: number): void {
    const art = services.art.get(WARDEN_RAIL);
    let img = this.warden;
    if (!img) {
      img = this.scene.add
        .image(0, 0, art.tex, 0)
        .setOrigin(art.originX, art.originY)
        .setDepth(55.1);
      this.layer.add(img);
      this.warden = img;
    }
    const size = WARDEN_RAIL_CSS * dpr;
    img.setVisible(true);
    img.setPosition(q.x + q.nx * size * 0.5, q.y + q.ny * size * 0.5);
    img.setRotation(Math.atan2(q.ny, q.nx));
    img.setScale(size / art.fw);
  }
}
