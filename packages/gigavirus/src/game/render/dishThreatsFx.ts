import type Phaser from "phaser";
import { clamp01 } from "../../sim/math.ts";
import { THREAT } from "../../sim/dishThreats.ts";
import type { DishTellView } from "../../sim/dishThreats.ts";
import type { Sim } from "../../sim/sim.ts";
import type { Creature, ViewRect } from "../../sim/types.ts";
import { drawRail } from "../camera/edgeRail.ts";
import type { RailMark, RailRect } from "../camera/edgeRail.ts";
import { services } from "../services.ts";
import { COLORS } from "../ui/widgets.ts";
import { BEND, TELL_CSS } from "./creatures.ts";
import type { CreatureBend } from "./creatures.ts";

const INK = 0x05_0b_0d;
const NEEDLE_TIP = 0xff_b8_4a;
const CHEEK = { fill: 0x5f_cf_f7, light: 0xd3_f7_f4, ink: 0x00_09_2d };
const CHEEK_AT = { x: 12.5, y: -9.5, tx: Math.SQRT1_2, ty: Math.SQRT1_2 };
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

function steppedDome(f: Frame, unit: number, width: number, height: number): Array<Pt> {
  const s = unit / f.tex;
  const half = width / 2;
  const rows: Array<number> = [];
  for (let j = 0; j < height; j++) {
    rows.push(Math.max(1, Math.round(half * Math.sqrt(1 - ((j + 0.5) / height) ** 2))));
  }
  const pts: Array<Pt> = [];
  const put = (a: number, b: number): void => {
    pts.push(
      at(
        f,
        CHEEK_AT.x + (CHEEK_AT.tx * a + CHEEK_AT.ty * b) * s,
        CHEEK_AT.y + (CHEEK_AT.ty * a - CHEEK_AT.tx * b) * s,
      ),
    );
  };
  put(-half, -1.5);
  for (let j = 0; j < height; j++) {
    put(-rows[j], j);
    put(-rows[j], j + 1);
  }
  for (let j = height - 1; j >= 0; j--) {
    put(rows[j], j + 1);
    put(rows[j], j);
  }
  put(half, -1.5);
  return pts;
}

function fillPoly(g: Phaser.GameObjects.Graphics, pts: Array<Pt>): void {
  g.beginPath();
  g.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    g.lineTo(pts[i].x, pts[i].y);
  }
  g.closePath();
  g.fillPath();
}

function drawFan(g: Phaser.GameObjects.Graphics, c: Creature, tv: DishTellView, css: number): void {
  const f = frameOf(c);
  const unit = Math.max(f.tex, 1.4 * css);
  const e = easeOut(tv.u);
  const width = Math.round(4 + 5 * e);
  const height = Math.max(1, Math.round(1 + 4 * e));
  g.fillStyle(COLORS.danger, 1);
  fillPoly(g, steppedDome(f, unit, width + 4, height + 2));
  g.fillStyle(CHEEK.ink, 1);
  fillPoly(g, steppedDome(f, unit, width + 2, height + 1));
  g.fillStyle(CHEEK.fill, 1);
  fillPoly(g, steppedDome(f, unit, width, height));
  if (height >= 3) {
    g.fillStyle(CHEEK.light, 0.9);
    fillPoly(g, steppedDome(f, unit, Math.max(2, width - 4), height - 1));
    g.fillStyle(CHEEK.fill, 1);
    fillPoly(g, steppedDome(f, unit, Math.max(2, width - 4), height - 2));
  }
  const v = clamp01((tv.u - 0.3) / 0.5);
  if (v <= 0) {
    return;
  }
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

  constructor(scene: Phaser.Scene, layer: Phaser.GameObjects.Layer) {
    this.g = scene.add.graphics().setDepth(1001);
    layer.add(this.g);
  }

  draw(sim: Sim, zoom: number): void {
    const g = this.g;
    g.clear();
    const threats = sim.threats;
    if (!threats) {
      return;
    }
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
        drawFan(g, c, tv, css);
      } else if (tv.kind === "bow") {
        drawBow(g, c, tv, dishBend(sim, c), css);
      }
    }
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
    const threats = sim.threats;
    if (!threats || !visible || !sim.player.alive || sim.phase !== "feed") {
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
