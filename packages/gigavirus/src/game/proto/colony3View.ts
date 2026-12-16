import { drawRail } from "../camera/edgeRail.ts";
import type Phaser from "phaser";
import { len, TAU } from "../../sim/math.ts";
import { dishSd } from "../../sim/proto/c3route.ts";
import { C3 } from "../../sim/proto/colony3.ts";
import { shotHeading } from "../../sim/proto/colony3.ts";
import type { C3Band, C3Body, C3Event, C3SwimPose, Colony3 } from "../../sim/proto/colony3.ts";
import { seedAt } from "../../sim/proto/c3feed.ts";
import type { C3Seed } from "../../sim/proto/c3feed.ts";
import { flashScale, flickerRate } from "../services.ts";

export interface C3Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface C3Frame {
  cx: number;
  cy: number;
  s: number;
  k: number;
  rot: boolean;
  dpr: number;
  dishTop: number;
  dishBottom: number;
  dishLeft: number;
  dishRight: number;
}

const MAX_H: number = C3.dishH[2];

export function c3Frame(cssW: number, cssH: number, dpr: number, safe: C3Insets): C3Frame {
  const portrait = cssH >= cssW;
  let s: number;
  let cx: number;
  let cy: number;
  if (portrait) {
    const top = safe.top + 34;
    const thumb = Math.max(120, cssH * 0.2) + safe.bottom;
    const availW = cssW - safe.left - safe.right - 16;
    const availH = cssH - top - thumb - 8;
    s = Math.min(1, availW / C3.dishW, availH / MAX_H);
    cx = safe.left + (cssW - safe.left - safe.right) / 2;
    cy = top + 4 + availH / 2;
  } else {
    const availH = cssH - safe.top - safe.bottom - 24;
    const availW = cssW - safe.left - safe.right - 2 * 96;
    s = Math.min(1, availH / C3.dishW, availW / MAX_H);
    cx = safe.left + (cssW - safe.left - safe.right) / 2;
    cy = safe.top + 12 + availH / 2;
  }
  s = Math.max(0.3, s);
  const halfShort = (C3.dishW / 2) * s;
  const halfLong = (MAX_H / 2) * s;
  const hx = portrait ? halfShort : halfLong;
  const hy = portrait ? halfLong : halfShort;
  return {
    cx: cx * dpr,
    cy: cy * dpr,
    s,
    k: s * dpr,
    rot: !portrait,
    dpr,
    dishTop: (cy - hy) * dpr,
    dishBottom: (cy + hy) * dpr,
    dishLeft: (cx - hx) * dpr,
    dishRight: (cx + hx) * dpr,
  };
}

export function coreFloor(f: C3Frame): number {
  return Math.max(C3.coreD, C3.coreFloorCss / f.s);
}

const INK = 0x05_0b_0d;
const BACK = 0x0a_14_18;
const DISH = 0x10_22_26;
const RIM = 0x2e_4f_52;
const NEEDLE = 0xff_7a_52;
const NEEDLE_TIP = 0xff_f1_d6;
const LIVING = 0xc8_2c_b4;
const TEETH = 0xff_7c_f0;
const EDIBLE = 0x7d_ff_c4;
const SEAM = 0xff_b5_3a;
const MOTHER = 0x2a_44_38;
const RIND = 0x7e_9a_86;
const VIRUS = 0x3d_f5_c8;
const DANGER = 0xff_4b_2b;
const BUMP = 0xb8_c4_c0;
const HOSTILE = 0x5a_1c_1c;

interface Trail {
  pts: Array<{ x: number; y: number }>;
  flipT: number;
  first: boolean;
}

interface Heading {
  a: number;
  s: number;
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

export class Colony3View {
  private readonly back: Phaser.GameObjects.Graphics;
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly top: Phaser.GameObjects.Graphics;
  private readonly cover: Phaser.GameObjects.Graphics;
  frame: C3Frame;
  base: C3Frame;
  private t = 0;
  private trails = new Map<number, Trail>();
  private bursts: Array<Burst> = [];
  private wake: Array<{ x: number; y: number; t: number }> = [];
  private motes: Array<{ x0: number; y0: number; x1: number; y1: number; t: number }> = [];
  private hurtFlash = 0;
  private arcs: Array<{ x: number; y: number; nx: number; ny: number; t: number }> = [];
  private biteFlash = 0;

  constructor(scene: Phaser.Scene, frame: C3Frame) {
    this.frame = frame;
    this.base = frame;
    this.back = scene.add.graphics().setDepth(0);
    this.g = scene.add.graphics().setDepth(10);
    this.top = scene.add.graphics().setDepth(20);
    this.cover = scene.add.graphics().setDepth(30);
  }

  private applyCam(sim: Colony3): void {
    const b = this.base;
    const cam = sim.cam;
    const k = b.k * cam.zoom;
    this.frame = {
      ...b,
      s: b.s * cam.zoom,
      k,
      cx: b.rot ? b.cx + cam.y * k : b.cx - cam.x * k,
      cy: b.rot ? b.cy - cam.x * k : b.cy - cam.y * k,
    };
  }

  private drawCover(sim: Colony3): void {
    const g = this.cover;
    g.clear();
    if (!sim.cfg.camera.follow) {
      return;
    }
    const b = this.base;
    const W = 100_000;
    g.fillStyle(BACK, 1);
    g.fillRect(0, 0, W, b.dishTop);
    g.fillRect(0, b.dishBottom, W, W);
    g.fillRect(0, b.dishTop, b.dishLeft, b.dishBottom - b.dishTop);
    g.fillRect(b.dishRight, b.dishTop, W, b.dishBottom - b.dishTop);
    g.lineStyle(Math.max(1, b.dpr), RIM, 0.5);
    g.strokeRect(b.dishLeft, b.dishTop, b.dishRight - b.dishLeft, b.dishBottom - b.dishTop);
    drawRail(
      g,
      { left: b.dishLeft, top: b.dishTop, right: b.dishRight, bottom: b.dishBottom },
      sim.rail.map((c) => ({
        kind: c.kind,
        sx: this.sx(c.x, c.y),
        sy: this.sy(c.x, c.y),
        edible: c.edible,
        key: c.key,
        sweep: c.sweep === undefined ? undefined : this.sa(c.sweep),
      })),
      this.t,
      b.dpr,
    );
  }

  sx(x: number, y: number): number {
    const f = this.frame;
    return f.rot ? f.cx - y * f.k : f.cx + x * f.k;
  }

  sy(x: number, y: number): number {
    const f = this.frame;
    return f.rot ? f.cy + x * f.k : f.cy + y * f.k;
  }

  sa(a: number): number {
    return this.frame.rot ? a + Math.PI / 2 : a;
  }

  toWorldDir(dx: number, dy: number): { x: number; y: number } {
    return this.frame.rot ? { x: dy, y: -dx } : { x: dx, y: dy };
  }

  onEvent(e: C3Event, sim: Colony3): void {
    if (e.type === "bite") {
      this.burst(e.x, e.y, 0.22, 4, 26, SEAM, 2);
      this.biteFlash = 1;
    } else if (e.type === "bump") {
      this.arcs.push({ x: e.x, y: e.y, nx: e.nx, ny: e.ny, t: this.t });
    } else if (e.type === "hit") {
      this.hurtFlash = 1;
      this.burst(e.x, e.y, 0.3, 6, 30, DANGER, 2);
    } else if (e.type === "flip") {
      const tr = this.trails.get(this.nearestBody(sim, e.x, e.y));
      if (tr) {
        tr.flipT = this.t;
        tr.first = e.first;
      }
      if (sim.cfg.feed) {
        this.burst(e.x, e.y, 0.9, C3.daughterD / 2, 78, EDIBLE, 4);
        this.burst(e.x, e.y, 0.55, C3.daughterD / 2, 40, 0xff_ff_ff, 2.5);
        this.biteFlash = 1;
      }
      this.burst(
        e.x,
        e.y,
        e.first ? 0.6 : 0.3,
        C3.daughterD / 2,
        e.first ? 48 : 24,
        EDIBLE,
        e.first ? 3 : 1.5,
      );
    } else if (e.type === "eat" && sim.cfg.feed && e.kind !== "pod") {
      this.burst(e.x, e.y, 0.3, 4, 20, EDIBLE, 2);
      const p = sim.player;
      this.burst(p.x, p.y, 0.35, p.d / 2, p.d / 2 + 10, VIRUS, 2);
      const m = sim.mother;
      this.burst(m.x, m.y, 0.4, m.r + 8, m.r, DANGER, 2.5);
    } else if (e.type === "reabsorb") {
      this.burst(e.x, e.y, 0.3, C3.seedD / 2, 2, EDIBLE, 1);
    } else if (e.type === "hunt") {
      this.burst(sim.mother.x, sim.mother.y, 0.8, sim.mother.r, sim.mother.r + 60, EDIBLE, 4);
      this.biteFlash = 1;
    } else if (e.type === "devour") {
      for (const m of e.motes) {
        this.motes.push({ x0: m.x, y0: m.y, x1: e.x, y1: e.y, t: this.t });
      }
      this.burst(e.x, e.y, 0.7, 4, 70, EDIBLE, 4);
      this.biteFlash = 1;
    } else if (e.type === "eat") {
      this.burst(
        e.x,
        e.y,
        e.kind === "scrap" ? 0.15 : 0.35,
        2,
        e.kind === "scrap" ? 8 : 22,
        EDIBLE,
        1.5,
      );
    } else if (e.type === "dormant") {
      this.burst(e.x, e.y, 0.6, 10, 70, VIRUS, 2);
    } else if (e.type === "phase") {
      this.burst(sim.mother.x, sim.mother.y, 0.5, sim.mother.r, sim.mother.r + 40, DANGER, 3);
    }
  }

  private nearestBody(sim: Colony3, x: number, y: number): number {
    let best = -1;
    let bd = Number.POSITIVE_INFINITY;
    for (const b of sim.bodies) {
      const d = len(b.x - x, b.y - y);
      if (d < bd) {
        bd = d;
        best = b.id;
      }
    }
    return best;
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

  update(dt: number, sim: Colony3, aim: { x: number; y: number } | null, reach = false): void {
    this.t += dt;
    this.applyCam(sim);
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 3);
    this.biteFlash = Math.max(0, this.biteFlash - dt * 8);
    for (const b of sim.bodies) {
      let tr = this.trails.get(b.id);
      if (!tr) {
        tr = { pts: [], flipT: -1, first: false };
        this.trails.set(b.id, tr);
      }
      if (b.state === "out" || b.state === "back") {
        tr.pts.push({ x: b.x, y: b.y });
        if (tr.pts.length > 16) {
          tr.pts.shift();
        }
      } else if (tr.pts.length > 0) {
        tr.pts.shift();
      }
    }
    this.drawBack(sim);
    this.g.clear();
    this.top.clear();
    this.drawSites(sim);
    this.drawFood(sim);
    this.drawGlides(sim);
    this.drawMother(sim);
    this.drawSeeds(sim);
    this.drawTells(sim);
    this.drawBands(sim);
    for (const b of sim.bodies) {
      if (b.alive) {
        this.drawBody(b, sim.t);
      }
    }
    this.drawShots(sim);
    this.drawAim(sim, aim, reach);
    this.drawPlayer(sim);
    this.drawBursts();
    this.drawCover(sim);
  }

  private drawBack(sim: Colony3): void {
    const g = this.back;
    const f = this.frame;
    g.clear();
    g.fillStyle(BACK, 1);
    g.fillRect(0, 0, 100_000, 100_000);
    const k = f.k;
    const hw = sim.hw;
    const hh = sim.hh;
    const w = (f.rot ? hh : hw) * 2 * k;
    const h = (f.rot ? hw : hh) * 2 * k;
    const r = sim.rc * k;
    g.fillStyle(DISH, 1);
    g.fillRoundedRect(f.cx - w / 2, f.cy - h / 2, w, h, r);
    g.lineStyle(Math.max(1, 2 * f.dpr), RIM, 1);
    g.strokeRoundedRect(f.cx - w / 2, f.cy - h / 2, w, h, r);
    if (this.hurtFlash > 0) {
      g.lineStyle(Math.max(2, 4 * f.dpr), DANGER, 0.5 * this.hurtFlash * flashScale());
      g.strokeRoundedRect(f.cx - w / 2, f.cy - h / 2, w, h, r);
    }
  }

  private px(v: number): number {
    return v * this.frame.k;
  }

  private drawFood(sim: Colony3): void {
    const g = this.g;
    for (const fd of sim.food) {
      if (!fd.alive) {
        continue;
      }
      const age = sim.t - fd.t0;
      const fade = Math.min(1, (fd.life - age) / 0.8);
      const x = this.sx(fd.x, fd.y);
      const y = this.sy(fd.x, fd.y);
      const r = this.px(C3.foodR);
      g.fillStyle(INK, 0.9 * fade);
      g.fillCircle(x, y, r + this.px(1));
      g.fillStyle(EDIBLE, fade);
      g.fillCircle(x, y, r);
      g.fillStyle(INK, 0.8 * fade);
      g.fillCircle(x, y, r * 0.35);
    }
  }

  private drawMother(sim: Colony3): void {
    if (sim.devoured) {
      return;
    }
    const g = this.g;
    const m = sim.mother;
    const x = this.sx(m.x, m.y);
    const y = this.sy(m.x, m.y);
    const r = this.px(m.r);
    const lw = this.px(1.5);
    for (const v of sim.volleys) {
      if (v.anchor !== "lobe" || v.state !== "shown") {
        continue;
      }
      const u = Math.min(1, Math.max(0, 1 - (v.fire - sim.t) / 0.9));
      const a = this.sa(sim.lobeAngle(v.slot));
      const bx = x + Math.cos(a) * r * 0.78;
      const by = y + Math.sin(a) * r * 0.78;
      g.fillStyle(NEEDLE, 0.35 + 0.5 * u);
      g.fillCircle(bx, by, r * (0.3 + 0.22 * u));
      g.lineStyle(lw, INK, 0.9);
      g.strokeCircle(bx, by, r * (0.3 + 0.22 * u));
    }
    if (sim.cfg.feed) {
      this.drawFeedMother(sim, x, y, r);
      return;
    }
    g.fillStyle(m.edible ? EDIBLE : MOTHER, 1);
    g.fillCircle(x, y, r);
    g.lineStyle(this.px(3), m.edible ? EDIBLE : RIND, 1);
    g.strokeCircle(x, y, r);
    g.lineStyle(this.px(1.2), INK, 1);
    g.strokeCircle(x, y, r + this.px(1.8));
    if (m.edible) {
      return;
    }
    for (const k of [0, 1]) {
      const c = this.sa(sim.seamAngle(k));
      const half = C3.seamHalf;
      g.lineStyle(this.px(4), SEAM, 1);
      g.beginPath();
      g.arc(x, y, r, c - half, c + half, false);
      g.strokePath();
      const n = 6;
      g.fillStyle(SEAM, 1);
      for (let i = 0; i < n; i++) {
        const a = c - half + ((i + 0.5) / n) * half * 2;
        g.fillCircle(x + Math.cos(a) * r, y + Math.sin(a) * r, this.px(2.6));
      }
      g.fillStyle(INK, 0.85);
      for (let i = 0; i < n; i++) {
        const a = c - half + ((i + 0.5) / n) * half * 2;
        g.fillCircle(
          x + Math.cos(a) * (r - this.px(2.2)),
          y + Math.sin(a) * (r - this.px(2.2)),
          this.px(1.1),
        );
      }
    }
    g.fillStyle(INK, 0.5);
    g.fillCircle(x, y, r * 0.42);
  }

  private drawFeedMother(sim: Colony3, x: number, y: number, r: number): void {
    const g = this.g;
    const m = sim.mother;
    if (!m.edible) {
      const v = this.motherVel(sim);
      const e = 1 + 0.12 * Math.min(1, v.s / C3.P);
      const a = this.sa(v.a);
      g.fillStyle(HOSTILE, 1);
      this.trace(this.cell(x, y, r, a, e, 0, 0));
      g.fillPath();
      g.lineStyle(this.px(3), DANGER, 1);
      this.trace(this.cell(x, y, r, a, e, 0, 0));
      g.strokePath();
      g.lineStyle(this.px(1.2), INK, 1);
      this.trace(this.cell(x, y, r + this.px(1.8), a, e, 0, 0));
      g.strokePath();
      g.fillStyle(INK, 0.45);
      this.trace(this.cell(x, y, r * 0.42, a, e, 0, 0));
      g.fillPath();
      return;
    }
    const pose = sim.swimPose(sim.t) ?? this.drift(sim);
    const tell = pose.mode === "tell";
    const tumble = pose.mode === "tumble";
    const a = this.sa(pose.h);
    const round = tumble ? Math.sin(Math.min(1, pose.k * 2.5) * Math.PI * 0.5) : 0;
    const e = tumble
      ? 1 + 0.06 * (1 - round)
      : tell
        ? 1.06 + 0.04 * pose.u - 0.06 * pose.k
        : 1.04 + 0.16 * pose.u;
    const wob = tumble ? 0.07 * round : 0;
    const ph = this.t * (tumble ? 11 : 4);
    this.drawWake(sim);
    this.drawCilia(pose, x, y, r, a, e);
    const pulse = 0.5 + 0.5 * Math.sin(this.t * flickerRate(tell ? 22 : 9));
    g.fillStyle(INK, 1);
    this.trace(this.cell(x, y, r + this.px(2.4), a, e, wob, ph));
    g.fillPath();
    g.fillStyle(EDIBLE, 1);
    this.trace(this.cell(x, y, r, a, e, wob, ph));
    g.fillPath();
    g.lineStyle(this.px(tell ? 2.8 : 2), 0xff_ff_ff, (tell ? 0.7 : 0.5) + 0.3 * pulse);
    this.trace(this.cell(x, y, r + this.px(4), a, e, wob, ph));
    g.strokePath();
    g.lineStyle(this.px(1.6), INK, 0.8);
    const ca = Math.cos(a);
    const sn = Math.sin(a);
    const spin = this.t * (tumble ? 2.4 : 0.8);
    for (let i = 0; i < 10; i++) {
      const t0 = (i / 10) * TAU - spin;
      const lx = Math.cos(t0) * e;
      const ly = Math.sin(t0) / e;
      g.lineBetween(
        x + (lx * ca - ly * sn) * r * 0.9,
        y + (lx * sn + ly * ca) * r * 0.9,
        x + (lx * ca - ly * sn) * r * 0.5,
        y + (lx * sn + ly * ca) * r * 0.5,
      );
    }
    this.drawSwellings(sim, x, y, r);
  }

  private drift(sim: Colony3): C3SwimPose {
    const v = this.motherVel(sim);
    return { h: v.a, v: v.s / C3.P, u: 0.5, mode: "run", k: 0 };
  }

  private motherVel(sim: Colony3): Heading {
    const w0 = { x: 0, y: 0, vx: 0, vy: 0 };
    const w1 = { x: 0, y: 0, vx: 0, vy: 0 };
    sim.motherAt(sim.t - 0.03, w0);
    sim.motherAt(sim.t + 0.03, w1);
    const dx = w1.x - w0.x;
    const dy = w1.y - w0.y;
    return { a: Math.atan2(dy, dx), s: len(dx, dy) / 0.06 };
  }

  private trace(pts: ReadonlyArray<{ x: number; y: number }>): void {
    const g = this.g;
    g.beginPath();
    g.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      g.lineTo(pts[i].x, pts[i].y);
    }
    g.closePath();
  }

  private cell(
    x: number,
    y: number,
    r: number,
    a: number,
    e: number,
    wob: number,
    ph: number,
  ): Array<{ x: number; y: number }> {
    const out: Array<{ x: number; y: number }> = [];
    const ca = Math.cos(a);
    const sn = Math.sin(a);
    const n = 28;
    for (let i = 0; i < n; i++) {
      const t = (i / n) * TAU;
      const rr = r * (1 + wob * Math.sin(3 * t + ph) + wob * 0.5 * Math.sin(5 * t - ph * 1.3));
      const lx = Math.cos(t) * rr * e;
      const ly = (Math.sin(t) * rr) / e;
      out.push({ x: x + lx * ca - ly * sn, y: y + lx * sn + ly * ca });
    }
    return out;
  }

  private drawWake(sim: Colony3): void {
    const g = this.g;
    const m = sim.mother;
    const last = this.wake.at(-1);
    if (last && (sim.t < last.t || sim.t - last.t > 0.5)) {
      this.wake = [];
    }
    if (!last || sim.t - last.t >= 1 / 60) {
      this.wake.push({ x: m.x, y: m.y, t: sim.t });
    }
    this.wake = this.wake.filter((w) => sim.t - w.t < 0.5);
    const n = this.wake.length;
    for (let i = 1; i < n; i++) {
      const w0 = this.wake[i - 1];
      const w1 = this.wake[i];
      const u = 1 - (sim.t - w1.t) / 0.5;
      g.lineStyle(this.px(1 + 9 * u), EDIBLE, 0.22 * u);
      g.lineBetween(
        this.sx(w0.x, w0.y),
        this.sy(w0.x, w0.y),
        this.sx(w1.x, w1.y),
        this.sy(w1.x, w1.y),
      );
    }
  }

  private drawCilia(pose: C3SwimPose, x: number, y: number, r: number, a: number, e: number): void {
    const g = this.g;
    const tell = pose.mode === "tell";
    const tumble = pose.mode === "tumble";
    const rate = tumble ? 3.2 : tell ? 2.4 : 1.25;
    const amp = tumble ? 0.25 : tell ? 0.3 : 0.75;
    const reach = this.px(tumble ? 3 : tell ? 4 : 6 + 4 * pose.u);
    const ca = Math.cos(a);
    const sn = Math.sin(a);
    g.lineStyle(this.px(1.6), EDIBLE, 0.85);
    const n = 14;
    for (let i = 0; i < n; i++) {
      const t = Math.PI * 0.45 + (i / (n - 1)) * Math.PI * 1.1;
      const lx = Math.cos(t) * r * e;
      const ly = (Math.sin(t) * r) / e;
      const bx = x + lx * ca - ly * sn;
      const by = y + lx * sn + ly * ca;
      const out = Math.atan2(lx * sn + ly * ca, lx * ca - ly * sn);
      const sway =
        amp * Math.sin(this.t * rate * TAU - i * 0.6) + (tumble ? 0 : 0.5 * Math.sign(Math.sin(t)));
      const da = out + sway;
      g.lineBetween(bx, by, bx + Math.cos(da) * reach, by + Math.sin(da) * reach);
    }
  }

  private drawSwellings(sim: Colony3, x: number, y: number, r: number): void {
    const g = this.g;
    for (const v of sim.volleys) {
      if (v.state !== "shown" || v.anchor !== "mother" || (v.fam !== "hunt" && v.fam !== "trail")) {
        continue;
      }
      const span = Math.max(0.05, v.fire - v.show);
      const u = Math.min(1, Math.max(0, 1 - (v.fire - sim.t) / span));
      const sr = r * (v.fam === "trail" ? 0.08 + 0.06 * u : 0.1 + 0.1 * u);
      for (const a0 of v.angles) {
        const a = this.sa(a0);
        const bx = x + Math.cos(a) * (r - sr * 0.2);
        const by = y + Math.sin(a) * (r - sr * 0.2);
        g.fillStyle(INK, 0.9);
        g.fillCircle(bx, by, sr + this.px(1.6));
        g.fillStyle(NEEDLE, 0.65 + 0.35 * u);
        g.fillCircle(bx, by, sr);
      }
    }
  }

  private drawSeeds(sim: Colony3): void {
    const g = this.g;
    const sr = this.px(C3.seedD / 2);
    const lw = this.px(2.2);
    const m = sim.mother;
    for (const s of sim.seeds) {
      if (s.state === "wait") {
        const set = sim.set;
        const from = set ? set.tellAt : s.t0 - C3.setWind;
        const u = Math.min(1, Math.max(0, (sim.t - from) / Math.max(0.05, s.t0 - from)));
        const ox = s.route === 0 ? m.x + Math.cos(s.a) * (m.r + C3.seedD / 2 + 1) : s.ox;
        const oy = s.route === 0 ? m.y + Math.sin(s.a) * (m.r + C3.seedD / 2 + 1) : s.oy;
        const x = this.sx(ox, oy);
        const y = this.sy(ox, oy);
        const a = this.sa(s.a);
        const rr = sr * (0.4 + 0.6 * u);
        g.lineStyle(lw + this.px(1.6), INK, 0.8);
        g.strokeCircle(x, y, rr);
        g.lineStyle(lw, EDIBLE, 0.5 + 0.5 * u);
        g.strokeCircle(x, y, rr);
        const l0 = rr + this.px(2);
        const l1 = rr + this.px(4 + 8 * u);
        g.lineStyle(this.px(1.6), EDIBLE, 0.4 + 0.5 * u);
        g.lineBetween(
          x + Math.cos(a) * l0,
          y + Math.sin(a) * l0,
          x + Math.cos(a) * l1,
          y + Math.sin(a) * l1,
        );
        continue;
      }
      const x = this.sx(s.x, s.y);
      const y = this.sy(s.x, s.y);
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
      const fade = sim.seedFade(s, sim.t);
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

  private drawSeedTrail(sim: Colony3, s: C3Seed): void {
    const g = this.g;
    const tau = sim.t - s.t0;
    const w = { x: 0, y: 0, vx: 0, vy: 0 };
    const pts: Array<{ x: number; y: number }> = [{ x: s.x, y: s.y }];
    let run = 0;
    let lx = s.x;
    let ly = s.y;
    const trail = C3.seedD / 2 + C3.seedTrail;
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
        this.sx(pts[i - 1].x, pts[i - 1].y),
        this.sy(pts[i - 1].x, pts[i - 1].y),
        this.sx(pts[i].x, pts[i].y),
        this.sy(pts[i].x, pts[i].y),
      );
    }
    for (const seg of s.segs.slice(1)) {
      const age = tau - seg.t;
      if (age < 0 || age > C3.seedBankFlash) {
        continue;
      }
      const u = age / C3.seedBankFlash;
      const x = this.sx(seg.x, seg.y);
      const y = this.sy(seg.x, seg.y);
      g.lineStyle(this.px(1.8), EDIBLE, 0.9 * (1 - u) * flashScale());
      g.strokeCircle(x, y, this.px(C3.seedD / 2 + 3 + 10 * u));
      g.fillStyle(NEEDLE_TIP, 0.5 * (1 - u) * flashScale());
      g.fillCircle(x, y, this.px(3 * (1 - u)));
    }
  }

  private drawSites(sim: Colony3): void {
    if (sim.phase < 1) {
      return;
    }
    const g = this.g;
    const tmp = { x: 0, y: 0, vx: 0, vy: 0 };
    for (const slot of [0, 1]) {
      let hot = 0;
      for (const v of sim.volleys) {
        if (v.anchor === "site" && v.slot === slot && v.state === "shown") {
          hot = Math.max(hot, Math.min(1, Math.max(0, 1 - (v.fire - sim.t) / 0.65)));
        }
      }
      sim.siteAt(slot, tmp);
      const x = this.sx(tmp.x, tmp.y);
      const y = this.sy(tmp.x, tmp.y);
      const r = this.px(13 + 3 * hot);
      g.fillStyle(LIVING, 0.35 + 0.4 * hot);
      g.fillCircle(x, y, r);
      g.lineStyle(this.px(1.5), INK, 0.9);
      g.strokeCircle(x, y, r);
      g.fillStyle(TEETH, 0.5 + 0.5 * hot);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * TAU + this.t * 0.8 * (slot === 0 ? 1 : -1);
        g.fillCircle(x + Math.cos(a) * r * 0.6, y + Math.sin(a) * r * 0.6, this.px(1.6));
      }
    }
  }

  private drawGlides(sim: Colony3): void {
    const g = this.g;
    const m = sim.mother;
    for (const v of sim.volleys) {
      if (v.anchor !== "glide" || v.state !== "shown") {
        continue;
      }
      const flex = v.fam === "rake" ? C3.rakeFlex : C3.stitchFlex;
      const u = Math.min(1, Math.max(0, 1 - (v.fire - sim.t) / flex));
      const dist = v.fam === "rake" ? C3.rakeDist : C3.stitchDist;
      const x0 = this.sx(m.x, m.y);
      const y0 = this.sy(m.x, m.y);
      const ex = m.x + v.gx * dist;
      const ey = m.y + v.gy * dist;
      g.lineStyle(this.px(m.r * 2), MOTHER, 0.12 + 0.18 * u);
      g.lineBetween(x0, y0, this.sx(ex, ey), this.sy(ex, ey));
      g.lineStyle(this.px(1.5), RIND, 0.35 + 0.4 * u);
      g.strokeCircle(this.sx(ex, ey), this.sy(ex, ey), this.px(m.r));
      const ga = Math.atan2(v.gy, v.gx);
      g.lineStyle(this.px(1.6), NEEDLE, 0.3 + 0.6 * u);
      for (const side of [-1, 1]) {
        const na = ga + (side * Math.PI) / 2;
        for (let k = -1; k <= 1; k++) {
          const ox = m.x + Math.cos(ga) * k * m.r * 0.5;
          const oy = m.y + Math.sin(ga) * k * m.r * 0.5;
          const r0 = m.r + 2;
          const r1 = m.r + 5 + 7 * u;
          g.lineBetween(
            this.sx(ox + Math.cos(na) * r0, oy + Math.sin(na) * r0),
            this.sy(ox + Math.cos(na) * r0, oy + Math.sin(na) * r0),
            this.sx(ox + Math.cos(na) * r1, oy + Math.sin(na) * r1),
            this.sy(ox + Math.cos(na) * r1, oy + Math.sin(na) * r1),
          );
        }
      }
    }
  }

  private bandEnd(sim: Colony3, b: C3Band, a: number) {
    let d = 8;
    while (d < C3.bandLen) {
      const x = b.px + Math.cos(a) * (d + 6);
      const y = b.py + Math.sin(a) * (d + 6);
      if (dishSd(x, y, sim.hw, sim.hh, sim.rc) > 0) {
        break;
      }
      d += 6;
    }
    return { x: b.px + Math.cos(a) * d, y: b.py + Math.sin(a) * d };
  }

  private drawWedge(sim: Colony3, b: C3Band, u: number): void {
    const g = this.top;
    const x0 = this.sx(b.px, b.py);
    const y0 = this.sy(b.px, b.py);
    const steps = 14;
    g.fillStyle(DANGER, 0.1 + 0.12 * u);
    g.beginPath();
    g.moveTo(x0, y0);
    for (let i = 0; i <= steps; i++) {
      const e = this.bandEnd(sim, b, b.a0 + (b.dir * b.sweep * i) / steps);
      g.lineTo(this.sx(e.x, e.y), this.sy(e.x, e.y));
    }
    g.closePath();
    g.fillPath();
    const far = this.bandEnd(sim, b, b.a0 + b.dir * b.sweep);
    g.lineStyle(this.px(1), DANGER, 0.35 + 0.2 * u);
    g.lineBetween(x0, y0, this.sx(far.x, far.y), this.sy(far.x, far.y));
    const arm = 6;
    for (const frac of [0.3, 0.55, 0.8]) {
      for (let k = 0; k < 2; k++) {
        const phase = (this.t * C3.chevronRate + k * 0.5 + frac) % 1;
        const a = b.a0 + b.dir * b.sweep * phase;
        const e = this.bandEnd(sim, b, a);
        const l = len(e.x - b.px, e.y - b.py) * frac;
        const tx = Math.cos(a);
        const ty = Math.sin(a);
        const nx = -ty * b.dir;
        const ny = tx * b.dir;
        const cx = b.px + tx * l;
        const cy = b.py + ty * l;
        const ax = cx - nx * arm + tx * arm;
        const ay = cy - ny * arm + ty * arm;
        const bx = cx - nx * arm - tx * arm;
        const by = cy - ny * arm - ty * arm;
        g.lineStyle(this.px(2.2), DANGER, (0.5 + 0.45 * u) * (1 - 0.6 * Math.abs(phase - 0.5)));
        g.lineBetween(this.sx(ax, ay), this.sy(ax, ay), this.sx(cx, cy), this.sy(cx, cy));
        g.lineBetween(this.sx(cx, cy), this.sy(cx, cy), this.sx(bx, by), this.sy(bx, by));
      }
    }
    const e0 = this.bandEnd(sim, b, b.a0);
    g.lineStyle(this.px(2.6), DANGER, 0.7 + 0.3 * u);
    g.lineBetween(x0, y0, this.sx(e0.x, e0.y), this.sy(e0.x, e0.y));
  }

  private drawBands(sim: Colony3): void {
    const g = this.top;
    const t = sim.t;
    for (const b of sim.bands) {
      if (!b.alive || t < b.blushAt) {
        continue;
      }
      const x0 = this.sx(b.px, b.py);
      const y0 = this.sy(b.px, b.py);
      if (t < b.liveAt) {
        const u = Math.min(1, (t - b.blushAt) / (b.liveAt - b.blushAt));
        g.fillStyle(DANGER, 0.2 + 0.45 * u);
        g.fillCircle(x0, y0, this.px(8 + 8 * u));
        if (b.locked) {
          this.drawWedge(sim, b, u);
        }
        continue;
      }
      if (!sim.bandLive(b, t)) {
        continue;
      }
      const a = sim.bandAngle(b, t);
      const e = this.bandEnd(sim, b, a);
      const x1 = this.sx(e.x, e.y);
      const y1 = this.sy(e.x, e.y);
      g.lineStyle(this.px(C3.scarWidth + 3), INK, 0.9);
      g.lineBetween(x0, y0, x1, y1);
      g.lineStyle(this.px(C3.scarWidth), DANGER, 0.85);
      g.lineBetween(x0, y0, x1, y1);
      g.lineStyle(this.px(3), NEEDLE_TIP, 0.6);
      g.lineBetween(x0, y0, x1, y1);
    }
  }

  private drawTells(sim: Colony3): void {
    const g = this.g;
    const tmp = { x: 0, y: 0, vx: 0, vy: 0 };
    for (const v of sim.volleys) {
      if (v.state !== "shown") {
        continue;
      }
      if (v.anchor === "glide" || v.fam === "nurse") {
        continue;
      }
      if (v.anchor === "mother" && (v.fam === "hunt" || v.fam === "trail") && sim.cfg.feed) {
        continue;
      }
      const u = Math.min(1, Math.max(0, 1 - (v.fire - sim.t) / 0.65));
      sim.anchorAt(v.anchor, v.slot, sim.t, tmp);
      const ox = this.sx(tmp.x, tmp.y);
      const oy = this.sy(tmp.x, tmp.y);
      const lead =
        v.anchor === "lobe"
          ? sim.mother.r * v.lead
          : v.anchor === "socket"
            ? C3.daughterD / 2
            : v.lead;
      const r0 = this.px(lead);
      const r1 = this.px(lead + 3 + 7 * u);
      g.lineStyle(this.px(1.6), NEEDLE, 0.3 + 0.6 * u);
      for (const a0 of v.angles) {
        const a = this.sa(a0);
        g.lineBetween(
          ox + Math.cos(a) * r0,
          oy + Math.sin(a) * r0,
          ox + Math.cos(a) * r1,
          oy + Math.sin(a) * r1,
        );
      }
    }
  }

  private drawBody(b: C3Body, now: number): void {
    const g = this.g;
    const x = this.sx(b.x, b.y);
    const y = this.sy(b.x, b.y);
    const tr = this.trails.get(b.id);
    const flipAge = tr && tr.flipT >= 0 ? this.t - tr.flipT : 99;
    if (tr && tr.pts.length > 1) {
      const color = b.edible ? EDIBLE : LIVING;
      const strong = tr.first && flipAge < 0.8;
      for (let i = 1; i < tr.pts.length; i++) {
        const p0 = tr.pts[i - 1];
        const p1 = tr.pts[i];
        const a = i / tr.pts.length;
        g.lineStyle(this.px(strong ? 6 : 3) * a, color, (strong ? 0.9 : 0.35) * a);
        g.lineBetween(
          this.sx(p0.x, p0.y),
          this.sy(p0.x, p0.y),
          this.sx(p1.x, p1.y),
          this.sy(p1.x, p1.y),
        );
      }
    }
    let scale = 1;
    if (b.state === "swell" && !b.edible) {
      const u = Math.min(1, Math.max(0, (now - b.swellAt) / (b.launchAt - b.swellAt)));
      scale = 1 + 0.12 * Math.sin(u * Math.PI * 3) * u;
    }
    const r = this.px(b.d / 2) * scale;
    if (b.edible) {
      g.fillStyle(INK, 1);
      g.fillCircle(x, y, r + this.px(1.2));
      g.fillStyle(EDIBLE, 1);
      g.fillCircle(x, y, r);
      g.lineStyle(this.px(1.6), INK, 0.8);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * TAU + this.t * 0.6;
        g.lineBetween(
          x + Math.cos(a) * r * 0.92,
          y + Math.sin(a) * r * 0.92,
          x + Math.cos(a) * r * 0.55,
          y + Math.sin(a) * r * 0.55,
        );
      }
      return;
    }
    g.fillStyle(INK, 1);
    g.fillCircle(x, y, r + this.px(1.4));
    g.fillStyle(LIVING, 1);
    g.fillCircle(x, y, r);
    g.lineStyle(this.px(1.6), TEETH, 1);
    g.strokeCircle(x, y, r - this.px(0.8));
    g.fillStyle(TEETH, 1);
    const n = 9;
    const spin = this.t * 2.2 * (b.slot === 0 ? 1 : -1);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + spin;
      const w = 0.22;
      g.fillTriangle(
        x + Math.cos(a - w) * r * 0.58,
        y + Math.sin(a - w) * r * 0.58,
        x + Math.cos(a + w) * r * 0.58,
        y + Math.sin(a + w) * r * 0.58,
        x + Math.cos(a) * r * 0.92,
        y + Math.sin(a) * r * 0.92,
      );
    }
    g.fillStyle(INK, 0.9);
    g.fillCircle(x, y, r * 0.3);
    if (b.state === "swell" && Number.isFinite(b.tx)) {
      const dx = b.fx - b.lx;
      const dy = b.fy - b.ly;
      const a = this.sa(Math.atan2(dy, dx));
      const r0 = r + this.px(3);
      const r1 = r + this.px(13);
      g.lineStyle(this.px(2), TEETH, 0.9);
      g.lineBetween(
        x + Math.cos(a) * r0,
        y + Math.sin(a) * r0,
        x + Math.cos(a) * r1,
        y + Math.sin(a) * r1,
      );
      g.lineBetween(
        x + Math.cos(a) * r1,
        y + Math.sin(a) * r1,
        x + Math.cos(a + 2.6) * this.px(5) + Math.cos(a) * r1,
        y + Math.sin(a + 2.6) * this.px(5) + Math.sin(a) * r1,
      );
      g.lineBetween(
        x + Math.cos(a) * r1,
        y + Math.sin(a) * r1,
        x + Math.cos(a - 2.6) * this.px(5) + Math.cos(a) * r1,
        y + Math.sin(a - 2.6) * this.px(5) + Math.sin(a) * r1,
      );
    }
  }

  private drawShots(sim: Colony3): void {
    const g = this.g;
    const lw = this.px(1.25);
    for (const s of sim.shots) {
      if (!s.alive) {
        continue;
      }
      const x = this.sx(s.x, s.y);
      const y = this.sy(s.x, s.y);
      const r = this.px(s.r);
      const left = s.life - (sim.t - s.t0);
      const fade = left < 0.2 ? Math.max(0.35, left / 0.2) : 1;
      const a = this.sa(shotHeading(s, sim.t));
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

  private drawAim(sim: Colony3, aim: { x: number; y: number } | null, reach: boolean): void {
    const p = sim.player;
    if (!aim || p.lungeT >= 0 || (p.charges <= 0 && !reach) || sim.result !== "none") {
      return;
    }
    const al = len(aim.x, aim.y);
    if (al < 0.05) {
      return;
    }
    const hit = sim.aimPreview(p.x, p.y, aim.x / al, aim.y / al);
    if (hit.kind === "none" && !reach) {
      return;
    }
    const g = this.top;
    if (sim.cfg.feed) {
      g.lineStyle(
        this.px(1.3),
        hit.kind === "rind" ? DANGER : VIRUS,
        p.charges > 0 ? (hit.kind === "rind" ? 0.6 : 0.45) : 0.2,
      );
    } else if (hit.kind === "none" || p.charges <= 0) {
      g.lineStyle(this.px(1.2), VIRUS, 0.4);
    } else {
      g.lineStyle(
        this.px(1.5),
        hit.kind === "seam" ? SEAM : DANGER,
        hit.kind === "seam" ? 0.75 : 0.6,
      );
    }
    g.lineBetween(
      this.sx(p.x, p.y),
      this.sy(p.x, p.y),
      this.sx(hit.x, hit.y),
      this.sy(hit.x, hit.y),
    );
  }

  private drawPlayer(sim: Colony3): void {
    const g = this.top;
    const p = sim.player;
    const x = this.sx(p.x, p.y);
    const y = this.sy(p.x, p.y);
    const r = this.px(p.d / 2);
    const hurt = p.recovery > 0 && Math.floor(this.t * flickerRate(14)) % 2 === 0;
    g.fillStyle(VIRUS, hurt ? 0.12 : 0.22);
    g.fillCircle(x, y, r);
    g.lineStyle(this.px(1.5), VIRUS, hurt ? 0.4 : 0.85);
    g.strokeCircle(x, y, r);
    const face = Math.atan2(p.faceY, p.faceX);
    g.fillStyle(VIRUS, hurt ? 0.4 : 0.8);
    for (let i = 0; i < 6; i++) {
      const a = this.sa(face) + (i / 6) * TAU;
      g.fillCircle(x + Math.cos(a) * r, y + Math.sin(a) * r, this.px(1.6));
    }
    const max = sim.kit.lungeCharges;
    const charge = p.charges >= max ? 1 : p.rechargeT / sim.cfg.lungeRecharge;
    const ringR = r + this.px(3.5);
    g.lineStyle(this.px(2), SEAM, p.charges > 0 ? 0.95 : 0.4);
    const start = -Math.PI / 2;
    if (p.charges > 0) {
      for (let i = 0; i < p.charges; i++) {
        const span = TAU / max;
        g.beginPath();
        g.arc(x, y, ringR, start + i * span + 0.12, start + (i + 1) * span - 0.12, false);
        g.strokePath();
      }
    }
    if (p.charges < max) {
      const span = TAU / max;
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
    this.arcs = this.arcs.filter((a) => this.t - a.t < 0.15);
    for (const a of this.arcs) {
      const u = (this.t - a.t) / 0.15;
      const ang = this.sa(Math.atan2(a.ny, a.nx));
      const cx = this.sx(a.x, a.y) + Math.cos(ang) * this.px(2);
      const cy = this.sy(a.x, a.y) + Math.sin(ang) * this.px(2);
      const rr = this.px(7 + 7 * u);
      g.lineStyle(this.px(5), INK, 0.8 * (1 - u));
      g.beginPath();
      g.arc(cx, cy, rr, ang - 1.1, ang + 1.1, false);
      g.strokePath();
      g.lineStyle(this.px(2.5), BUMP, 1 - u);
      g.beginPath();
      g.arc(cx, cy, rr, ang - 1.1, ang + 1.1, false);
      g.strokePath();
    }
    this.motes = this.motes.filter((m) => this.t - m.t < 0.5);
    for (const m of this.motes) {
      const u = (this.t - m.t) / 0.5;
      const e = u * u;
      const mx = m.x0 + (m.x1 - m.x0) * e;
      const my = m.y0 + (m.y1 - m.y0) * e;
      g.fillStyle(EDIBLE, 0.85 * (1 - u * 0.6));
      g.fillCircle(this.sx(mx, my), this.sy(mx, my), this.px(2.6 * (1 - u * 0.5)));
    }
    const keep: Array<Burst> = [];
    const fs = flashScale();
    for (const b of this.bursts) {
      const u = (this.t - b.t) / b.dur;
      if (u >= 1) {
        continue;
      }
      keep.push(b);
      const r = this.px(b.r0 + (b.r1 - b.r0) * u);
      g.lineStyle(this.px(b.width), b.color, (1 - u) * Math.max(0.35, fs));
      g.strokeCircle(this.sx(b.x, b.y), this.sy(b.x, b.y), r);
    }
    this.bursts = keep;
  }

  destroy(): void {
    this.back.destroy();
    this.g.destroy();
    this.top.destroy();
  }
}
