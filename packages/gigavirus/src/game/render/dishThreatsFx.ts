import type Phaser from "phaser";
import { clamp01 } from "../../sim/math.ts";
import { THREAT } from "../../sim/dishThreats.ts";
import type { Sim } from "../../sim/sim.ts";
import type { Creature, ViewRect } from "../../sim/types.ts";
import { drawRail } from "../camera/edgeRail.ts";
import type { RailMark, RailRect } from "../camera/edgeRail.ts";
import { services } from "../services.ts";
import { TELL_CSS } from "./creatures.ts";
import type { CreatureBend } from "./creatures.ts";

const INK = 0x05_0b_0d;
const NEEDLE_TIP = 0xff_b8_4a;

function smooth(u: number): number {
  const x = clamp01(u);
  return x * x * (3 - 2 * x);
}

export function dishBend(sim: Sim, c: Creature): CreatureBend | undefined {
  const tv = sim.threats?.tellOf(c, sim.time);
  if (!tv || tv.kind === "fan") {
    return undefined;
  }
  const amt =
    tv.phase === "tell"
      ? smooth(tv.u) * (tv.u >= 1 ? 1 + 0.08 * Math.sin(sim.time * 31) : 1)
      : Math.max(0, 1 - smooth(tv.since / THREAT.unroll));
  const k = tv.phase === "sweep" ? tv.k * 1.1 : 0;
  if (amt <= 0 && k === 0) {
    return undefined;
  }
  return tv.kind === "curl"
    ? { coil: tv.side * amt, bow: 0, k }
    : { coil: 0, bow: -tv.side * amt, k };
}

export function drawFanTells(g: Phaser.GameObjects.Graphics, sim: Sim, zoom: number): void {
  const threats = sim.threats;
  if (!threats) {
    return;
  }
  const css = services.layout.dpr / Math.max(zoom, 1e-3);
  for (const c of sim.creatures) {
    if (!c.alive || c.species.id !== "vibrio") {
      continue;
    }
    const tv = threats.tellOf(c, sim.time);
    if (!tv || tv.kind !== "fan" || tv.phase !== "tell") {
      continue;
    }
    const u = smooth(tv.u);
    const h = c.heading;
    const fx = Math.cos(h);
    const fy = Math.sin(h);
    const px = -fy * tv.side;
    const py = fx * tv.side;
    const cr = Math.max(c.r * (0.16 + 0.3 * u), TELL_CSS * css * (0.4 + 0.6 * u));
    const cx = c.x + fx * c.r * 0.42 + px * (c.r * 0.32 + cr * 0.5);
    const cy = c.y + fy * c.r * 0.42 + py * (c.r * 0.32 + cr * 0.5);
    const colors = c.species.colors;
    g.fillStyle(INK, 0.9);
    g.fillCircle(cx, cy, cr + 1.2 * css);
    g.fillStyle(colors[0] ?? 0x48_d8_c8, 1);
    g.fillCircle(cx, cy, cr);
    g.fillStyle(colors[2] ?? 0xb6_ff_f0, 0.85);
    g.fillCircle(
      cx - fx * cr * 0.3 + px * cr * 0.25,
      cy - fy * cr * 0.3 + py * cr * 0.25,
      cr * 0.4,
    );
    if (tv.u > 0.55) {
      const v = (tv.u - 0.55) / 0.45;
      const mx = c.x + fx * c.r * 0.95;
      const my = c.y + fy * c.r * 0.95;
      for (const o of [-THREAT.fanSpread, 0, THREAT.fanSpread]) {
        const a = tv.aim + o;
        const tx = mx + Math.cos(a) * c.r * 0.35 * v;
        const ty = my + Math.sin(a) * c.r * 0.35 * v;
        g.fillStyle(INK, 0.9);
        g.fillCircle(tx, ty, (1.6 + v) * css + 0.8 * css);
        g.fillStyle(NEEDLE_TIP, 0.6 + 0.4 * v);
        g.fillCircle(tx, ty, (1.6 + v) * css);
      }
    }
  }
}

export class DishFans {
  private readonly g: Phaser.GameObjects.Graphics;

  constructor(scene: Phaser.Scene, layer: Phaser.GameObjects.Layer) {
    this.g = scene.add.graphics().setDepth(1001);
    layer.add(this.g);
  }

  draw(sim: Sim, zoom: number): void {
    this.g.clear();
    drawFanTells(this.g, sim, zoom);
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
