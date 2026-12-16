import type Phaser from "phaser";
import { colonyOf } from "../../sim/colony.ts";
import type { ColonyBandView } from "../../sim/colony.ts";
import { clamp01 } from "../../sim/math.ts";
import type { Sim } from "../../sim/sim.ts";
import type { ViewRect } from "../../sim/types.ts";
import { drawRail } from "../camera/edgeRail.ts";
import type { RailMark, RailRect } from "../camera/edgeRail.ts";
import { services } from "../services.ts";

const INK = 0x05_0b_0d;
const POLLEN = 0xff_7a_3d;
const POLLEN_HOT = 0xff_d8_8a;
const SCAR = 0xff_4b_2b;
const SCAR_CORE = 0xff_e6_c0;
const SLING = 0xff_9a_4a;

function easeOut(u: number): number {
  const x = clamp01(u);
  return 1 - (1 - x) * (1 - x);
}

function wedge(
  g: Phaser.GameObjects.Graphics,
  x: number,
  y: number,
  inner: number,
  outer: number,
  a0: number,
  a1: number,
): void {
  const lo = Math.min(a0, a1);
  const hi = Math.max(a0, a1);
  g.beginPath();
  g.arc(x, y, outer, lo, hi, false);
  g.arc(x, y, inner, hi, lo, true);
  g.closePath();
  g.fillPath();
}

function beam(
  g: Phaser.GameObjects.Graphics,
  b: ColonyBandView,
  a: number,
  width: number,
  color: number,
  alpha: number,
): void {
  const c = Math.cos(a);
  const s = Math.sin(a);
  g.lineStyle(width, color, alpha);
  g.lineBetween(b.x + c * b.inner, b.y + s * b.inner, b.x + c * b.outer, b.y + s * b.outer);
}

export class ColonyFx {
  private readonly rail: Phaser.GameObjects.Graphics;
  private readonly marks: Array<RailMark> = [];
  private time = 0;

  constructor(scene: Phaser.Scene, layer: Phaser.GameObjects.Layer) {
    this.rail = scene.add.graphics().setDepth(56);
    layer.add(this.rail);
  }

  drawTells(g: Phaser.GameObjects.Graphics, sim: Sim, zoom: number): void {
    const col = colonyOf(sim.boss);
    const m = sim.bossCreature();
    if (!col || !m || !m.alive) {
      return;
    }
    const px = 1 / Math.max(0.001, zoom);
    const t = sim.time;
    const v = col.volleyView(t);
    if (v) {
      const k = easeOut(v.u);
      const flick = v.u > 0.7 ? 0.5 + 0.5 * Math.sin(t * 50) : 1;
      for (const a of v.angles) {
        const c = Math.cos(a);
        const s = Math.sin(a);
        const x = m.x + c * (m.r + v.r * 0.3);
        const y = m.y + s * (m.r + v.r * 0.3);
        const r = v.r * (0.35 + 0.65 * k);
        g.lineStyle(Math.max(2 * px, v.r * 0.25), POLLEN, 0.25 + 0.45 * k);
        g.lineBetween(x, y, x + c * v.r * (1.5 + 3 * k), y + s * v.r * (1.5 + 3 * k));
        g.fillStyle(INK, 0.6);
        g.fillCircle(x, y, r + 2 * px);
        g.fillStyle(v.u > 0.7 ? POLLEN_HOT : POLLEN, (0.55 + 0.4 * k) * flick);
        g.fillCircle(x, y, r);
      }
    }
    const b = col.bandView(t, m);
    if (b) {
      const reach = Math.min(
        b.outer,
        Math.hypot(sim.player.x - m.x, sim.player.y - m.y) + sim.player.r * 4,
      );
      if (b.phase !== "live") {
        g.fillStyle(SCAR, b.phase === "blush" ? 0.05 + 0.06 * b.u : 0.12);
        wedge(g, b.x, b.y, b.inner, Math.max(b.inner + 1, reach), b.a0, b.a0 + b.sweep);
        const w = Math.max(2 * px, b.width * (b.phase === "lead" ? 0.4 + 0.6 * b.u : 0.3));
        const alpha =
          b.phase === "blush" ? 0.15 + 0.25 * b.u : b.phase === "lock" ? 0.85 : 0.5 + 0.45 * b.u;
        beam(g, b, b.a0, w + 4 * px, INK, alpha * 0.6);
        beam(g, b, b.a0, w, b.phase === "lock" ? SCAR_CORE : SCAR, alpha);
        const tip = b.a0 + b.sweep * 0.18;
        const ar = (b.inner + reach) / 2;
        g.lineStyle(Math.max(2 * px, b.width * 0.25), SCAR, 0.35 + 0.3 * b.u);
        g.beginPath();
        g.arc(b.x, b.y, ar, Math.min(b.a0, tip), Math.max(b.a0, tip), false);
        g.strokePath();
      } else {
        g.fillStyle(SCAR, 0.08 * (1 - b.u));
        wedge(g, b.x, b.y, b.inner, Math.max(b.inner + 1, reach), b.a0, b.angle);
        beam(g, b, b.angle, b.width * 1.6, SCAR, 0.35);
        beam(g, b, b.angle, b.width, SCAR, 0.95);
        beam(g, b, b.angle, Math.max(2 * px, b.width * 0.35), SCAR_CORE, 1);
      }
    }
    for (const s of col.slingViews(sim, t)) {
      const c = Math.cos(s.aim);
      const sn = Math.sin(s.aim);
      const k = easeOut(s.u);
      const from = s.r * 1.05;
      const to = from + (s.reach - from) * (0.35 + 0.65 * k);
      const dash = Math.max(10 * px, s.r * 0.35);
      g.lineStyle(Math.max(2 * px, s.r * (s.pod ? 0.08 : 0.12)), SLING, 0.3 + 0.5 * k);
      for (let d = from; d < to; d += dash * 2) {
        const e = Math.min(to, d + dash);
        g.lineBetween(s.x + c * d, s.y + sn * d, s.x + c * e, s.y + sn * e);
      }
    }
  }

  updateRail(sim: Sim, view: ViewRect, zoom: number, dt: number, visible: boolean): void {
    const g = this.rail;
    g.clear();
    this.time += dt;
    const col = colonyOf(sim.boss);
    if (!col || !visible || !sim.player.alive || sim.phase !== "boss") {
      return;
    }
    const sources = col.railSources({
      view,
      time: sim.time,
      creatureById: (id) => sim.creatureById(id),
    });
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
