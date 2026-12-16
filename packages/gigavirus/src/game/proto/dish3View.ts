import type Phaser from "phaser";
import { clamp, len, TAU } from "../../sim/math.ts";
import { seedAt } from "../../sim/proto/c3feed.ts";
import type { C3Seed, Vec } from "../../sim/proto/c3feed.ts";
import { C3, shotHeading } from "../../sim/proto/colony3.ts";
import { D3 } from "../../sim/proto/dish3.ts";
import type { D3Body, D3Event, D3Pose, D3Rail, Dish3 } from "../../sim/proto/dish3.ts";
import { flashScale, flickerRate } from "../services.ts";

export interface D3Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const INK = 0x05_0b_0d;
const BACK = 0x07_10_13;
const DISH = 0x10_22_26;
const SPECK = 0x1b_36_3a;
const POOL = 0x14_2a_2f;
const POOL_RIM = 0x2b_4c_52;
const SCRATCH = 0x07_12_15;
const SCRATCH_LIT = 0x23_41_47;
const RIM = 0x2e_4f_52;
const NEEDLE = 0xff_7a_52;
const NEEDLE_TIP = 0xff_f1_d6;
const LIVING = 0xc8_2c_b4;
const TEETH = 0xff_7c_f0;
const EDIBLE = 0x7d_ff_c4;
const SEAM = 0xff_b5_3a;
const VIRUS = 0x3d_f5_c8;
const DANGER = 0xff_4b_2b;
const HOSTILE = 0x5a_1c_1c;
const GUTTER = 0x0a_14_18;
const TELL_CSS = 4.6;

interface RailPoint {
  x: number;
  y: number;
  nx: number;
  ny: number;
}

interface Burst {
  x: number;
  y: number;
  t: number;
  dur: number;
  r0: number;
  r1: number;
  color: number;
  width: number;
}

function hash(i: number, j: number): number {
  let h = (i * 374_761_393 + j * 668_265_263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1_274_126_177);
  return ((h ^ (h >>> 16)) >>> 0) / 4_294_967_296;
}

export class Dish3View {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly top: Phaser.GameObjects.Graphics;
  private readonly frame: Phaser.GameObjects.Graphics;
  rect: D3Rect;
  dpr: number;
  private t = 0;
  private bursts: Array<Burst> = [];
  private hurtFlash = 0;
  private flips = new Map<number, number>();
  private wakes = new Map<number, Array<{ x: number; y: number; t: number }>>();
  private k = 1;
  private cx = 0;
  private cy = 0;
  private camX = 0;
  private camY = 0;
  private css = 1;

  constructor(scene: Phaser.Scene, rect: D3Rect, dpr: number) {
    this.rect = rect;
    this.dpr = dpr;
    this.g = scene.add.graphics().setDepth(10);
    this.top = scene.add.graphics().setDepth(20);
    this.frame = scene.add.graphics().setDepth(30);
  }

  sx(x: number): number {
    return this.cx + (x - this.camX) * this.k;
  }

  sy(y: number): number {
    return this.cy + (y - this.camY) * this.k;
  }

  px(v: number): number {
    return v * this.k;
  }

  private sync(sim: Dish3): void {
    const r = this.rect;
    this.k = sim.ppu * this.dpr;
    this.css = Math.max(0.1, sim.ppu);
    this.cx = r.x + r.w / 2;
    this.cy = r.y + r.h / 2;
    this.camX = sim.camX;
    this.camY = sim.camY;
  }

  onEvent(e: D3Event, sim: Dish3): void {
    const p = sim.player;
    if (e.type === "hit") {
      this.hurtFlash = 1;
      this.burst(e.x, e.y, 0.3, 6, 30, DANGER, 2);
    } else if (e.type === "eat") {
      this.burst(e.x, e.y, 0.3, 2, e.d, EDIBLE, 2);
      this.burst(p.x, p.y, 0.35, p.d / 2, p.d / 2 + 10, VIRUS, 2);
    } else if (e.type === "flip") {
      this.flips.set(e.id, this.t);
      this.burst(e.x, e.y, 0.8, 8, 46, EDIBLE, 3);
      this.burst(e.x, e.y, 0.5, 8, 30, 0xff_ff_ff, 2);
    } else if (e.type === "dormant") {
      this.burst(e.x, e.y, 0.6, 10, 70, VIRUS, 2);
    } else if (e.type === "full") {
      this.burst(e.x, e.y, 0.9, p.d / 2, p.d / 2 + 60, VIRUS, 3);
    }
  }

  private burst(
    x: number,
    y: number,
    dur: number,
    r0: number,
    r1: number,
    color: number,
    width: number,
  ): void {
    this.bursts.push({ x, y, t: this.t, dur, r0, r1, color, width });
  }

  update(dt: number, sim: Dish3, aim: { x: number; y: number } | null, reach = false): void {
    this.t += dt;
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 3);
    this.sync(sim);
    const g = this.g;
    g.clear();
    this.top.clear();
    this.drawDish(sim);
    this.drawChamber(sim);
    this.drawSeeds(sim);
    for (const b of sim.bodies) {
      if (b.state !== "gone" && this.near(b.x, b.y, 60)) {
        this.drawBody(sim, b);
      }
    }
    this.drawShots(sim);
    this.drawAim(sim, aim, reach);
    this.drawPlayer(sim);
    this.drawBursts();
    this.drawFrame(sim);
    this.drawRail(sim);
  }

  private drawPatches(sim: Dish3): void {
    const g = this.g;
    const seed = sim.seed >>> 0;
    const a0 = hash(seed & 0xff_ff, seed >>> 16) * TAU;
    const pool = { x: Math.cos(a0) * sim.R * 0.42, y: Math.sin(a0) * sim.R * 0.42 };
    const a1 = a0 + Math.PI * (0.75 + 0.5 * hash(seed >>> 8, 17));
    const cut = { x: Math.cos(a1) * sim.R * 0.55, y: Math.sin(a1) * sim.R * 0.55 };
    if (this.near(pool.x, pool.y, 110)) {
      const lobes = 7;
      g.fillStyle(POOL, 1);
      for (let i = 0; i < lobes; i++) {
        const a = (i / lobes) * TAU + a0;
        const rr = 34 + 14 * hash(seed + i, 5);
        g.fillCircle(
          this.sx(pool.x + Math.cos(a) * 38),
          this.sy(pool.y + Math.sin(a) * 38),
          this.px(rr),
        );
      }
      g.fillCircle(this.sx(pool.x), this.sy(pool.y), this.px(52));
      g.lineStyle(this.px(3), POOL_RIM, 0.55);
      for (let i = 0; i < lobes; i++) {
        const a = (i / lobes) * TAU + a0;
        const rr = 34 + 14 * hash(seed + i, 5);
        const cx = this.sx(pool.x + Math.cos(a) * 38);
        const cy = this.sy(pool.y + Math.sin(a) * 38);
        g.beginPath();
        g.arc(cx, cy, this.px(rr), a - 0.9, a + 0.9);
        g.strokePath();
      }
    }
    if (this.near(cut.x, cut.y, 160)) {
      const h = a1 + Math.PI / 2 + (hash(seed, 99) - 0.5);
      const bendK = (hash(seed, 7) - 0.5) * 0.006;
      for (const [off, col, w, al] of [
        [0, SCRATCH, 3, 0.9],
        [3.5, SCRATCH_LIT, 1.5, 0.7],
        [16, SCRATCH, 2, 0.6],
      ] as const) {
        g.lineStyle(this.px(w), col, al);
        g.beginPath();
        for (let i = 0; i <= 16; i++) {
          const s = -130 + (260 * i) / 16;
          const ly = off + bendK * s * s;
          const x = cut.x + Math.cos(h) * s - Math.sin(h) * ly;
          const y = cut.y + Math.sin(h) * s + Math.cos(h) * ly;
          if (i === 0) {
            g.moveTo(this.sx(x), this.sy(y));
          } else {
            g.lineTo(this.sx(x), this.sy(y));
          }
        }
        g.strokePath();
      }
    }
  }

  private near(x: number, y: number, pad: number): boolean {
    const r = this.rect;
    const X = this.sx(x);
    const Y = this.sy(y);
    const p = this.px(pad);
    return X > r.x - p && X < r.x + r.w + p && Y > r.y - p && Y < r.y + r.h + p;
  }

  private drawDish(sim: Dish3): void {
    const g = this.g;
    const r = this.rect;
    g.fillStyle(BACK, 1);
    g.fillRect(r.x, r.y, r.w, r.h);
    const ox = this.sx(0);
    const oy = this.sy(0);
    g.fillStyle(DISH, 1);
    g.fillCircle(ox, oy, this.px(sim.R));
    const cell = 46;
    const x0 = Math.floor((sim.camX - sim.viewW - cell) / cell);
    const x1 = Math.ceil((sim.camX + sim.viewW + cell) / cell);
    const y0 = Math.floor((sim.camY - sim.viewH - cell) / cell);
    const y1 = Math.ceil((sim.camY + sim.viewH + cell) / cell);
    for (let i = x0; i <= x1; i++) {
      for (let j = y0; j <= y1; j++) {
        const hx = hash(i, j);
        const hy = hash(j + 991, i - 37);
        const wx = (i + hx) * cell;
        const wy = (j + hy) * cell;
        if (wx * wx + wy * wy > (sim.R - 6) * (sim.R - 6)) {
          continue;
        }
        const s = hash(i * 7 + 3, j * 13 - 5);
        g.fillStyle(SPECK, 0.55 + 0.45 * s);
        g.fillCircle(this.sx(wx), this.sy(wy), this.px(1.2 + 2.2 * s));
      }
    }
    this.drawPatches(sim);
    g.lineStyle(Math.max(2, this.px(3)), RIM, 1);
    g.strokeCircle(ox, oy, this.px(sim.R));
    if (this.hurtFlash > 0) {
      g.lineStyle(Math.max(2, 4 * this.dpr), DANGER, 0.5 * this.hurtFlash * flashScale());
      g.strokeRect(r.x + 2, r.y + 2, r.w - 4, r.h - 4);
    }
  }

  private drawChamber(sim: Dish3): void {
    if (sim.chamberAt < 0) {
      return;
    }
    const u = clamp((sim.t - sim.chamberAt) / D3.withdrawTime, 0, 1);
    const g = this.g;
    const w = this.px(D3.chamberW);
    const h = this.px(D3.chamberH);
    const x = this.sx(sim.chamberX) - w / 2;
    const y = this.sy(sim.chamberY) - h / 2;
    g.fillStyle(INK, 0.35 * u);
    g.fillRoundedRect(x, y, w, h, this.px(D3.chamberRc));
    g.lineStyle(Math.max(2, this.px(2 + 2 * u)), RIM, u);
    g.strokeRoundedRect(x, y, w, h, this.px(D3.chamberRc));
    g.lineStyle(Math.max(1, this.px(1.2)), DANGER, 0.5 * u);
    g.strokeRoundedRect(
      x - this.px(3),
      y - this.px(3),
      w + this.px(6),
      h + this.px(6),
      this.px(D3.chamberRc + 3),
    );
  }

  private drawFrame(sim: Dish3): void {
    const f = this.frame;
    f.clear();
    const r = this.rect;
    const W = 100_000;
    f.fillStyle(GUTTER, 1);
    f.fillRect(-W, -W, 2 * W, W + r.y);
    f.fillRect(-W, r.y + r.h, 2 * W, W);
    f.fillRect(-W, r.y, W + r.x, r.h);
    f.fillRect(r.x + r.w, r.y, W, r.h);
    f.lineStyle(Math.max(1, this.dpr), RIM, 0.9);
    f.strokeRect(r.x, r.y, r.w, r.h);
    void sim;
  }

  private drawRail(sim: Dish3): void {
    const f = this.frame;
    const pad = 8 * this.dpr;
    for (const e of sim.rail) {
      const pt = this.edgePoint(e, pad);
      const color = e.kind === "food" ? EDIBLE : e.kind === "body" ? LIVING : NEEDLE;
      const pulse =
        0.5 + 0.5 * Math.sin(this.t * flickerRate(e.kind === "attack" ? 10 + 8 * e.u : 6));
      const alpha = e.kind === "food" ? 0.45 : 0.75 + 0.25 * pulse;
      const along = 12 * this.dpr * (e.kind === "attack" ? 1 + 0.5 * e.u : 1);
      const depth =
        6 * this.dpr * (e.kind === "attack" ? 0.6 + 0.6 * e.u : e.kind === "food" ? 0.6 : 0.9);
      const nx = pt.nx;
      const ny = pt.ny;
      const tx = -ny;
      const ty = nx;
      f.fillStyle(INK, 0.9);
      f.fillCircle(pt.x + nx * depth * 0.4, pt.y + ny * depth * 0.4, depth + 2 * this.dpr);
      f.fillStyle(color, alpha);
      f.lineStyle(Math.max(1, this.dpr), INK, 0.9);
      f.beginPath();
      for (let i = 0; i <= 10; i++) {
        const a = (i / 10 - 0.5) * 2;
        const bulge = Math.cos((a * Math.PI) / 2) * depth;
        const x = pt.x + tx * a * along + nx * bulge;
        const y = pt.y + ty * a * along + ny * bulge;
        if (i === 0) {
          f.moveTo(x, y);
        } else {
          f.lineTo(x, y);
        }
      }
      f.closePath();
      f.fillPath();
      f.strokePath();
    }
  }

  private edgePoint(e: D3Rail, pad: number): RailPoint {
    const r = this.rect;
    const ex = this.sx(e.x) - this.cx;
    const ey = this.sy(e.y) - this.cy;
    const hw = r.w / 2 - pad;
    const hh = r.h / 2 - pad;
    const s = Math.min(
      Math.abs(ex) > 1e-6 ? hw / Math.abs(ex) : 1e9,
      Math.abs(ey) > 1e-6 ? hh / Math.abs(ey) : 1e9,
    );
    const x = this.cx + ex * s;
    const y = this.cy + ey * s;
    const onSide = Math.abs(Math.abs(ex * s) - hw) < 1;
    const nx = onSide ? -Math.sign(ex) : 0;
    const ny = onSide ? 0 : -Math.sign(ey);
    return { x: x - nx * pad * 0.6, y: y - ny * pad * 0.6, nx, ny };
  }

  private drawSeeds(sim: Dish3): void {
    const g = this.g;
    const sr = this.px(D3.seedD / 2);
    const lw = this.px(2.2);
    for (const s of sim.seeds) {
      if (!this.near(s.x, s.y, 30)) {
        continue;
      }
      const x = this.sx(s.x);
      const y = this.sy(s.y);
      if (s.state === "dissolve") {
        const u = Math.min(1, (sim.t - s.doneAt) / C3.setDissolve);
        g.lineStyle(this.px(1.4), EDIBLE, 0.7 * (1 - u));
        g.strokeCircle(x, y, sr * (0.55 - 0.35 * u));
        continue;
      }
      if (s.state !== "fly") {
        continue;
      }
      this.drawSeedTrail(sim, s);
      const left = s.life - (sim.t - s.t0);
      const fade = left < 0.6 ? 1 - left / 0.6 : 0;
      const pulse = fade > 0 ? 0.5 + 0.5 * Math.sin(this.t * flickerRate(22)) : 0;
      const rr = sr * (1 - 0.35 * fade) * (1 + 0.12 * pulse);
      g.lineStyle(lw + this.px(2), INK, 0.9);
      g.strokeCircle(x, y, rr);
      g.fillStyle(EDIBLE, 0.12);
      g.fillCircle(x, y, rr);
      g.lineStyle(lw, EDIBLE, 1 - 0.4 * fade * pulse);
      g.strokeCircle(x, y, rr);
    }
  }

  private drawSeedTrail(sim: Dish3, s: C3Seed): void {
    const g = this.g;
    const tau = sim.t - s.t0;
    const w = { x: 0, y: 0, vx: 0, vy: 0 };
    const pts: Array<{ x: number; y: number }> = [{ x: s.x, y: s.y }];
    let run = 0;
    let lx = s.x;
    let ly = s.y;
    const trail = D3.seedD / 2 + C3.seedTrail;
    for (let k = 1; k <= 16 && run < trail; k++) {
      seedAt(s.segs, Math.max(0, tau - k * 0.02), w);
      run += len(w.x - lx, w.y - ly);
      lx = w.x;
      ly = w.y;
      pts.push({ x: w.x, y: w.y });
      if (tau - k * 0.02 <= 0) {
        break;
      }
    }
    for (let i = 1; i < pts.length; i++) {
      const f = 1 - i / pts.length;
      g.lineStyle(this.px(1 + 2.4 * f), EDIBLE, 0.55 * f);
      g.lineBetween(
        this.sx(pts[i - 1].x),
        this.sy(pts[i - 1].y),
        this.sx(pts[i].x),
        this.sy(pts[i].y),
      );
    }
  }

  private tellU(sim: Dish3, b: D3Body): number {
    const a = b.atk;
    if (!a || a.fired) {
      return 0;
    }
    return clamp((sim.t - a.tellAt) / Math.max(0.05, a.fireAt - a.tellAt), 0, 1);
  }

  private drawBody(sim: Dish3, b: D3Body): void {
    let alpha = 1;
    let grow = 1;
    if (b.state === "bud") {
      const u = clamp((sim.t - b.budAt) / Math.max(0.05, b.liveAt - b.budAt), 0, 1);
      grow = 0.35 + 0.65 * u;
      alpha = 0.4 + 0.5 * u;
    } else if (b.state === "withdraw") {
      alpha = clamp((b.goneAt - sim.t) / D3.withdrawTime, 0, 1);
    }
    const flipAge = this.t - (this.flips.get(b.id) ?? -99);
    const hostile = !b.edible;
    if (b.sp === "coccus") {
      this.drawCoccus(b, alpha, grow);
    } else if (b.sp === "teacher") {
      this.drawTeacher(sim, b, alpha, grow, hostile);
    } else {
      this.drawRod(sim, b, alpha, grow, hostile);
    }
    if (flipAge < 0.6) {
      const g = this.g;
      g.lineStyle(this.px(2), 0xff_ff_ff, (1 - flipAge / 0.6) * flashScale());
      g.strokeCircle(this.sx(b.x), this.sy(b.y), this.px(b.rad + b.half + 4 + 10 * flipAge));
    }
  }

  private drawCoccus(b: D3Body, alpha: number, grow: number): void {
    const g = this.g;
    const x = this.sx(b.x);
    const y = this.sy(b.y);
    const r = this.px(b.rad) * grow * (1 + 0.06 * Math.sin(this.t * 3.1 + b.phase));
    g.fillStyle(INK, alpha);
    g.fillCircle(x, y, r + this.px(1.3));
    g.fillStyle(EDIBLE, alpha);
    g.fillCircle(x, y, r);
    g.fillStyle(INK, 0.55 * alpha);
    const a = b.phase + this.t * 0.4;
    g.fillCircle(x + Math.cos(a) * r * 0.25, y + Math.sin(a) * r * 0.25, r * 0.32);
  }

  private bend(sim: Dish3, b: D3Body): number {
    const a = b.atk;
    const L = 2 * b.half + 2 * b.rad;
    const wig = (0.25 * Math.sin(this.t * (b.sp === "para" ? 2.2 : 5) + b.phase)) / L;
    if (b.sp === "vibrio") {
      const side = a && a.kind === "fan" ? a.side : 1;
      return (side * 1.3) / L + wig * 0.4;
    }
    if (!a || b.edible) {
      return wig;
    }
    if (!a.fired) {
      const u = this.tellU(sim, b);
      const amp = a.kind === "curl" ? 2.2 : 1.6;
      return (a.sign * amp * smoothU(u)) / L + wig * (1 - u);
    }
    if (sim.t < a.endAt) {
      const s = b.plan.find((p) => p.t0 <= sim.t && p.t0 + p.T >= sim.t && Math.abs(p.k) > 1e-6);
      return s ? s.k * 1.1 : wig;
    }
    return wig;
  }

  private spine(b: D3Body, kappa: number, grow: number, coil = 0): Array<{ x: number; y: number }> {
    const n = 7;
    const out: Array<{ x: number; y: number }> = [];
    const half = b.half * grow;
    const s0 = half / 3;
    const ca = Math.cos(b.h);
    const sa = Math.sin(b.h);
    for (let i = 0; i < n; i++) {
      const s = -half + (2 * half * i) / (n - 1);
      let lx = s;
      let ly = (kappa * s * s) / 2;
      if (coil !== 0 && s > s0) {
        const f = (s - s0) / (half - s0);
        ly += coil * f * f;
        lx -= Math.abs(coil) * 0.35 * f * f;
      }
      out.push({ x: b.x + lx * ca - ly * sa, y: b.y + lx * sa + ly * ca });
    }
    return out;
  }

  private tellAmp(sim: Dish3, b: D3Body, kind: "curl" | "bow"): number {
    const a = b.atk;
    if (!a || b.edible || a.kind !== kind) {
      return 0;
    }
    if (!a.fired) {
      const u = smoothU(this.tellU(sim, b));
      const shiver = a.armed && u >= 1 ? 1 + 0.08 * Math.sin(this.t * 31) : 1;
      return u * shiver;
    }
    return 1 - smoothU((sim.t - a.fireAt) / 0.28);
  }

  private drawRod(sim: Dish3, b: D3Body, alpha: number, grow: number, hostile: boolean): void {
    const g = this.g;
    const kappa = this.bend(sim, b);
    const sign = b.atk && b.atk.sign !== 0 ? b.atk.sign : 1;
    const curl = b.sp === "bacillus" ? this.tellAmp(sim, b, "curl") : 0;
    const bow = b.sp === "para" ? this.tellAmp(sim, b, "bow") : 0;
    const coil = sign * curl * Math.max(0.55 * b.rad, TELL_CSS / this.css);
    const pts = this.spine(b, kappa, grow, coil);
    const rad = b.rad * grow;
    const tellU = hostile ? this.tellU(sim, b) : 0;
    const ca = Math.cos(b.h);
    const sa = Math.sin(b.h);
    const nrm = pts.map((_, i) => {
      const a = pts[Math.max(0, i - 1)];
      const c = pts[Math.min(pts.length - 1, i + 1)];
      const tl = len(c.x - a.x, c.y - a.y) || 1;
      return {
        tx: (c.x - a.x) / tl,
        ty: (c.y - a.y) / tl,
        nx: -(c.y - a.y) / tl,
        ny: (c.x - a.x) / tl,
      };
    });
    const flat = (bow * TELL_CSS) / this.css / 2;
    const tail = pts[0];
    if (b.sp !== "para") {
      const beat = this.t * (b.sp === "vibrio" ? 14 : 9) * (1 + 1.5 * tellU) + b.phase;
      g.lineStyle(this.px(1.3), hostile ? TEETH : EDIBLE, 0.8 * alpha);
      let px = this.sx(tail.x - ca * rad * 0.8);
      let py = this.sy(tail.y - sa * rad * 0.8);
      for (let i = 1; i <= 6; i++) {
        const s = i * 3.2 * grow;
        const wob = Math.sin(beat - i * 0.9) * 2.6 * grow;
        const wx = tail.x - ca * (rad * 0.8 + s) - sa * wob;
        const wy = tail.y - sa * (rad * 0.8 + s) + ca * wob;
        const nx = this.sx(wx);
        const ny = this.sy(wy);
        g.lineBetween(px, py, nx, ny);
        px = nx;
        py = ny;
      }
    } else {
      const shimmer = this.t * (4 + 8 * tellU);
      g.lineStyle(this.px(1), hostile ? TEETH : EDIBLE, 0.7 * alpha);
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const q = nrm[i];
        for (const side of [-1, 1]) {
          const nx = q.nx * side;
          const ny = q.ny * side;
          const near = side === sign;
          const fold = near ? bow : 0;
          const sway = Math.sin(shimmer + i * 0.8) * 0.5 * (1 - fold) - 1.1 * fold;
          const r0 = rad + 0.5 - (near ? 2 * flat : 0);
          const r1 = near
            ? r0 + 3 * (1 - 0.75 * fold)
            : rad + 3.5 + 2 * tellU * (side === Math.sign(kappa || 1) ? 0 : 1);
          const dx = nx * (1 - 0.6 * fold) + q.tx * sway;
          const dy = ny * (1 - 0.6 * fold) + q.ty * sway;
          g.lineBetween(
            this.sx(p.x + nx * r0),
            this.sy(p.y + ny * r0),
            this.sx(p.x + dx * (r1 - r0) + nx * r0),
            this.sy(p.y + dy * (r1 - r0) + ny * r0),
          );
        }
      }
    }
    const shift = (i: number): Vec => ({
      x: pts[i].x - nrm[i].nx * sign * flat,
      y: pts[i].y - nrm[i].ny * sign * flat,
    });
    g.fillStyle(INK, alpha);
    for (let i = 0; i < pts.length; i++) {
      const p = shift(i);
      g.fillCircle(this.sx(p.x), this.sy(p.y), this.px(rad - flat + 1.4));
    }
    const fill = hostile ? LIVING : EDIBLE;
    g.fillStyle(fill, alpha);
    for (let i = 0; i < pts.length; i++) {
      const p = shift(i);
      g.fillCircle(this.sx(p.x), this.sy(p.y), this.px(rad - flat));
    }
    if (hostile) {
      g.fillStyle(TEETH, alpha);
      for (let i = 1; i < pts.length - 1; i += 1) {
        const p = shift(i);
        const q = nrm[i];
        for (const side of [-1, 1]) {
          const nx = q.nx * side;
          const ny = q.ny * side;
          const rr = rad - flat;
          const bx = p.x + nx * rr * 0.55;
          const by = p.y + ny * rr * 0.55;
          const tx = p.x + nx * rr * 0.95;
          const ty = p.y + ny * rr * 0.95;
          const w = rr * 0.22;
          g.fillTriangle(
            this.sx(bx - q.tx * w),
            this.sy(by - q.ty * w),
            this.sx(bx + q.tx * w),
            this.sy(by + q.ty * w),
            this.sx(tx),
            this.sy(ty),
          );
        }
      }
      g.fillStyle(INK, 0.85 * alpha);
      const mid = pts[3];
      const sweep = bow * Math.min(0.4 * rad, TELL_CSS / this.css) * sign;
      g.fillCircle(
        this.sx(mid.x + nrm[3].nx * sweep),
        this.sy(mid.y + nrm[3].ny * sweep),
        this.px(rad * 0.35),
      );
    } else {
      g.fillStyle(INK, 0.5 * alpha);
      const mid = pts[3];
      g.fillCircle(this.sx(mid.x), this.sy(mid.y), this.px(rad * 0.32));
    }
    if (b.sp === "vibrio" && hostile && b.atk && b.atk.kind === "fan" && !b.atk.fired) {
      const u = tellU;
      const a = b.atk.heading;
      const mid = pts[3];
      const cx = mid.x + Math.cos(a) * rad * 0.7;
      const cy = mid.y + Math.sin(a) * rad * 0.7;
      const cr = rad * (0.35 + 0.55 * smoothU(u));
      g.fillStyle(INK, 0.9 * alpha);
      g.fillCircle(this.sx(cx), this.sy(cy), this.px(cr + 1.4));
      g.fillStyle(NEEDLE, (0.55 + 0.45 * u) * alpha);
      g.fillCircle(this.sx(cx), this.sy(cy), this.px(cr));
      if (u > 0.55) {
        const v = (u - 0.55) / 0.45;
        g.fillStyle(NEEDLE_TIP, v * alpha);
        for (const o of [-D3.fanSpread, 0, D3.fanSpread]) {
          const ba = a + o;
          g.fillCircle(
            this.sx(cx + Math.cos(ba) * cr * 0.7),
            this.sy(cy + Math.sin(ba) * cr * 0.7),
            this.px(1.6 + v),
          );
        }
      }
    }
  }

  private drawTeacher(sim: Dish3, b: D3Body, alpha: number, grow: number, hostile: boolean): void {
    const g = this.g;
    const x = this.sx(b.x);
    const y = this.sy(b.y);
    const r = this.px(b.rad) * grow;
    if (!hostile) {
      this.drawWake(sim, b);
      const pulse = 0.5 + 0.5 * Math.sin(this.t * flickerRate(9));
      g.fillStyle(INK, alpha);
      g.fillCircle(x, y, r + this.px(2.4));
      g.fillStyle(EDIBLE, alpha);
      g.fillCircle(x, y, r);
      g.lineStyle(this.px(2), 0xff_ff_ff, (0.5 + 0.3 * pulse) * alpha);
      g.strokeCircle(x, y, r + this.px(4));
      g.lineStyle(this.px(1.4), INK, 0.8 * alpha);
      for (let i = 0; i < 6; i++) {
        const a = b.h + (i / 6) * TAU + this.t * 1.4;
        g.lineBetween(
          x + Math.cos(a) * r * 0.85,
          y + Math.sin(a) * r * 0.85,
          x + Math.cos(a) * r * 0.45,
          y + Math.sin(a) * r * 0.45,
        );
      }
      return;
    }
    const u = this.tellU(sim, b);
    const swell = 1 + 0.08 * smoothU(u) * Math.sin(this.t * 18);
    g.fillStyle(INK, alpha);
    g.fillCircle(x, y, r * swell + this.px(2));
    g.fillStyle(HOSTILE, alpha);
    g.fillCircle(x, y, r * swell);
    g.lineStyle(this.px(2.4), DANGER, alpha);
    g.strokeCircle(x, y, r * swell);
    g.fillStyle(INK, 0.45 * alpha);
    g.fillCircle(x, y, r * 0.42);
    g.fillStyle(TEETH, alpha);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + this.t * 0.6;
      g.fillCircle(x + Math.cos(a) * r * 0.72, y + Math.sin(a) * r * 0.72, this.px(1.3));
    }
    const a0 = b.atk;
    if (a0 && a0.kind === "ring" && !a0.fired) {
      for (const s of a0.shots) {
        const sr = r * (0.12 + 0.18 * smoothU(u));
        const bx = x + Math.cos(s.a) * r * 0.95;
        const by = y + Math.sin(s.a) * r * 0.95;
        g.fillStyle(INK, 0.9 * alpha);
        g.fillCircle(bx, by, sr + this.px(1.4));
        g.fillStyle(NEEDLE, (0.6 + 0.4 * u) * alpha);
        g.fillCircle(bx, by, sr);
      }
      for (const s of a0.seeds) {
        const sr = this.px(D3.seedD / 2) * (0.3 + 0.6 * smoothU(u));
        const bx = x + Math.cos(s.a) * (r + sr * 0.6);
        const by = y + Math.sin(s.a) * (r + sr * 0.6);
        g.lineStyle(this.px(2.6), INK, 0.8 * alpha);
        g.strokeCircle(bx, by, sr);
        g.lineStyle(this.px(1.8), EDIBLE, (0.5 + 0.5 * u) * alpha);
        g.strokeCircle(bx, by, sr);
      }
    }
  }

  private drawWake(sim: Dish3, b: D3Body): void {
    const g = this.g;
    let w = this.wakes.get(b.id);
    if (!w) {
      w = [];
      this.wakes.set(b.id, w);
    }
    const last = w.at(-1);
    if (!last || sim.t - last.t >= 1 / 60) {
      w.push({ x: b.x, y: b.y, t: sim.t });
    }
    while (w.length > 0 && sim.t - w[0].t > 0.5) {
      w.shift();
    }
    for (let i = 1; i < w.length; i++) {
      const u = 1 - (sim.t - w[i].t) / 0.5;
      g.lineStyle(this.px(1 + 8 * u), EDIBLE, 0.22 * u);
      g.lineBetween(this.sx(w[i - 1].x), this.sy(w[i - 1].y), this.sx(w[i].x), this.sy(w[i].y));
    }
  }

  private drawShots(sim: Dish3): void {
    const g = this.g;
    const lw = this.px(1.25);
    for (const s of sim.shots) {
      if (!s.alive || !this.near(s.x, s.y, 20)) {
        continue;
      }
      const x = this.sx(s.x);
      const y = this.sy(s.y);
      const r = this.px(s.r);
      const left = s.life - (sim.t - s.t0);
      const fade = left < 0.2 ? Math.max(0.35, left / 0.2) : 1;
      const a = shotHeading(s, sim.t);
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const tip = r + this.px(2);
      const half = r * 0.5;
      g.fillStyle(INK, fade);
      g.fillCircle(x, y, r + lw);
      g.fillTriangle(
        x + ca * (tip + lw),
        y + sa * (tip + lw),
        x - sa * (half + lw),
        y + ca * (half + lw),
        x + sa * (half + lw),
        y - ca * (half + lw),
      );
      g.fillStyle(NEEDLE, fade);
      g.fillCircle(x, y, r);
      g.fillStyle(NEEDLE_TIP, fade);
      g.fillTriangle(
        x + ca * tip,
        y + sa * tip,
        x - sa * half * 0.8,
        y + ca * half * 0.8,
        x + sa * half * 0.8,
        y - ca * half * 0.8,
      );
    }
  }

  private drawAim(sim: Dish3, aim: { x: number; y: number } | null, reach: boolean): void {
    const p = sim.player;
    if (!aim || p.lungeT >= 0 || (p.charges <= 0 && !reach) || sim.result !== "none") {
      return;
    }
    const al = len(aim.x, aim.y);
    if (al < 0.05 || !reach) {
      return;
    }
    const g = this.top;
    const d = sim.cfg.lungeDist;
    g.lineStyle(this.px(1.3), VIRUS, p.charges > 0 ? 0.45 : 0.2);
    g.lineBetween(
      this.sx(p.x),
      this.sy(p.y),
      this.sx(p.x + (aim.x / al) * d),
      this.sy(p.y + (aim.y / al) * d),
    );
  }

  private drawPlayer(sim: Dish3): void {
    const g = this.top;
    const p = sim.player;
    const x = this.sx(p.x);
    const y = this.sy(p.y);
    const r = this.px(p.d / 2);
    const hurt = p.recovery > 0 && Math.floor(this.t * flickerRate(14)) % 2 === 0;
    g.fillStyle(VIRUS, hurt ? 0.12 : 0.22);
    g.fillCircle(x, y, r);
    g.lineStyle(this.px(1.5), VIRUS, hurt ? 0.4 : 0.85);
    g.strokeCircle(x, y, r);
    const face = Math.atan2(p.faceY, p.faceX);
    g.fillStyle(VIRUS, hurt ? 0.4 : 0.8);
    for (let i = 0; i < 6; i++) {
      const a = face + (i / 6) * TAU;
      g.fillCircle(x + Math.cos(a) * r, y + Math.sin(a) * r, this.px(1.6));
    }
    const max = sim.kit.lungeCharges;
    const charge = p.charges >= max ? 1 : p.rechargeT / sim.cfg.lungeRecharge;
    const ringR = r + this.px(3.5);
    g.lineStyle(this.px(2), SEAM, p.charges > 0 ? 0.95 : 0.4);
    const start = -Math.PI / 2;
    const span = TAU / max;
    for (let i = 0; i < p.charges; i++) {
      g.beginPath();
      g.arc(x, y, ringR, start + i * span + 0.12, start + (i + 1) * span - 0.12, false);
      g.strokePath();
    }
    if (p.charges < max) {
      g.lineStyle(this.px(1.5), SEAM, 0.35);
      g.beginPath();
      g.arc(
        x,
        y,
        ringR,
        start + p.charges * span + 0.12,
        start + p.charges * span + 0.12 + (span - 0.24) * charge,
        false,
      );
      g.strokePath();
    }
    const cr = this.px(sim.coreR);
    g.fillStyle(INK, 1);
    g.fillCircle(x, y, cr + Math.max(1, this.px(1.5)));
    g.fillStyle(hurt ? DANGER : 0xff_ff_ff, 1);
    g.fillCircle(x, y, cr);
  }

  private drawBursts(): void {
    const g = this.top;
    const keep: Array<Burst> = [];
    const fs = flashScale();
    for (const b of this.bursts) {
      const u = (this.t - b.t) / b.dur;
      if (u >= 1) {
        continue;
      }
      keep.push(b);
      g.lineStyle(this.px(b.width), b.color, (1 - u) * Math.max(0.35, fs));
      g.strokeCircle(this.sx(b.x), this.sy(b.y), this.px(b.r0 + (b.r1 - b.r0) * u));
    }
    this.bursts = keep;
  }

  pose(): D3Pose {
    return { x: this.camX, y: this.camY, h: 0 };
  }

  destroy(): void {
    this.g.destroy();
    this.top.destroy();
    this.frame.destroy();
  }
}

function smoothU(u: number): number {
  const v = u < 0 ? 0 : u > 1 ? 1 : u;
  return v * v * (3 - 2 * v);
}
