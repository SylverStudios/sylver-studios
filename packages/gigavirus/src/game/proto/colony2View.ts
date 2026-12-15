import type Phaser from "phaser";
import type { SimEvent } from "../../sim/events.ts";
import { clamp01, len, TAU } from "../../sim/math.ts";
import {
  C2,
  C2_FOOD,
  C2_SPORE,
  COLONY2,
  gateLaneHalf,
  pxPerUnit,
  socketAngle,
} from "../../sim/proto/colony2.ts";
import type { Colony2Boss } from "../../sim/proto/colony2.ts";
import type { Sim } from "../../sim/sim.ts";
import type { Creature } from "../../sim/types.ts";
import { flashScale, flickerRate, haptic, services } from "../services.ts";
import type { Particles, Rings } from "../fx/particles.ts";
import { hud } from "../scenes/hudBus.ts";

export interface Colony2ViewApi {
  particles: Particles;
  rings: Rings;
  hitStop(ms: number): void;
  flash(amount: number, color: number): void;
  trauma(v: number): void;
  slow(v: number, ms: number): void;
}

const DANGER = 0xff_4b_2b;
const ACID = 0xe8_f5_3a;
const WARM = 0xff_b0_3a;
const GOLD = 0xff_d3_4a;
const AQUA = 0x3d_f5_c8;
const MEMBRANE = 0xb8_ff_9e;
const INK = 0x02_08_09;

export class Colony2View {
  private readonly under: Phaser.GameObjects.Graphics;
  private readonly mid: Phaser.GameObjects.Graphics;
  private readonly over: Phaser.GameObjects.Graphics;
  private readonly top: Phaser.GameObjects.Graphics;
  private readonly api: Colony2ViewApi;
  private readonly sim: Sim;
  private t = 0;
  private crack: { x: number; y: number; t: number; from: number } | null = null;
  private bitten = false;
  private retapLeft = 0;
  private retapLive = false;
  private teachClear = -1;
  private noteAt = -1;
  private notes: Array<number> = [];

  constructor(scene: Phaser.Scene, layer: Phaser.GameObjects.Layer, sim: Sim, api: Colony2ViewApi) {
    this.sim = sim;
    this.api = api;
    this.under = scene.add.graphics().setDepth(100);
    this.mid = scene.add.graphics().setDepth(1002);
    this.over = scene.add.graphics().setDepth(9000);
    this.top = scene.add.graphics().setDepth(10_010);
    layer.add([this.under, this.mid, this.over, this.top]);
  }

  private get c2(): Colony2Boss | null {
    return this.sim.c2;
  }

  update(dtReal: number, zoom: number): void {
    this.t += dtReal;
    if (this.teachClear >= 0 && this.t >= this.teachClear) {
      this.teachClear = -1;
      hud().teach("", 0, false);
    }
    while (this.notes.length > 0 && this.notes[0] <= this.t) {
      this.notes.shift();
      services.audio.play("sfx.flip", { rate: 1.45, volume: 0.7 });
    }
    const c2 = this.c2;
    for (const g of [this.under, this.mid, this.over, this.top]) {
      g.clear();
    }
    if (!c2) {
      return;
    }
    const mother = this.sim.creatureById(c2.id);
    const px = services.layout.dpr / Math.max(zoom, 1e-4);
    this.drawMembrane(c2, px, dtReal);
    if (mother?.alive) {
      this.drawTelegraphs(c2, mother, px);
      this.drawSockets(c2, px);
      this.drawTwins(c2, px);
      this.drawFinish(c2, mother, px);
    }
    this.drawSpores(px);
    this.drawFood(px);
    this.drawCore(px);
    this.drawPreview(c2, px);
  }

  private pulse(hz: number): number {
    return 0.5 + 0.5 * Math.sin(this.t * flickerRate(hz));
  }

  private drawMembrane(c2: Colony2Boss, px: number, dt: number): void {
    const g = this.under;
    const R = c2.memR;
    const out = 4000;
    g.lineStyle(out, INK, 0.62);
    g.strokeCircle(c2.centerX, c2.centerY, R + out / 2 + 4 * px);
    g.lineStyle(10 * px, MEMBRANE, 0.12);
    g.strokeCircle(c2.centerX, c2.centerY, R + 3 * px);
    g.lineStyle(2.5 * px, MEMBRANE, 0.75);
    g.strokeCircle(c2.centerX, c2.centerY, R);
    this.drawScars(c2, px);
    this.drawSites(c2, px);
    if (this.crack) {
      const k = this.crack;
      k.t += dt;
      const life = C2.burstTime + 0.4;
      const a = 1 - clamp01(k.t / life);
      const fade = 1 - clamp01(k.t / 2.6);
      if (fade <= 0) {
        this.crack = null;
      } else {
        g.lineStyle(2 * px, MEMBRANE, 0.6 * fade);
        g.strokeCircle(c2.centerX, c2.centerY, k.from);
      }
      if (a > 0) {
        const base = Math.atan2(k.y - c2.centerY, k.x - c2.centerX);
        g.lineStyle(2.5 * px, 0xff_ff_ff, 0.8 * a);
        for (let i = 0; i < 7; i++) {
          const ang = base + (i - 3) * 0.32 + Math.sin(i * 7.3) * 0.08;
          const r0 = len(k.x - c2.centerX, k.y - c2.centerY);
          const r1 = r0 + (k.from - r0 + 40) * clamp01(k.t / 0.25);
          g.lineBetween(
            c2.centerX + Math.cos(ang) * r0,
            c2.centerY + Math.sin(ang) * r0,
            c2.centerX + Math.cos(ang + 0.05) * r1,
            c2.centerY + Math.sin(ang + 0.05) * r1,
          );
        }
      }
    }
  }

  private drawScars(c2: Colony2Boss, px: number): void {
    const g = this.under;
    const cx = c2.centerX;
    const cy = c2.centerY;
    for (const [i, sr] of c2.scars.entries()) {
      if (sr >= c2.memR - 1) {
        continue;
      }
      g.lineStyle(9 * px, MEMBRANE, 0.06);
      g.strokeCircle(cx, cy, sr);
      g.lineStyle(2 * px, MEMBRANE, 0.42);
      const steps = 120;
      let pen = false;
      g.beginPath();
      for (let j = 0; j <= steps; j++) {
        const a = (j / steps) * TAU;
        const torn = Math.sin(a * 7 + i * 1.7) + Math.sin(a * 13 + i * 3.1) > 1.25;
        if (torn) {
          if (pen) {
            g.strokePath();
            g.beginPath();
            pen = false;
          }
          continue;
        }
        const rr = sr + Math.sin(a * 29 + i) * 3 * px;
        const x = cx + Math.cos(a) * rr;
        const y = cy + Math.sin(a) * rr;
        if (pen) {
          g.lineTo(x, y);
        } else {
          g.moveTo(x, y);
          pen = true;
        }
      }
      if (pen) {
        g.strokePath();
      }
    }
  }

  private drawSites(c2: Colony2Boss, px: number): void {
    const g = this.under;
    const reveal = clamp01(c2.memT);
    const pod = COLONY2.twinR * 0.45 * (0.3 + 0.7 * reveal);
    for (const [i, s] of c2.sites.entries()) {
      const base = Math.atan2(s.y - c2.centerY, s.x - c2.centerX);
      g.lineStyle(3 * px, MEMBRANE, 0.35);
      for (const [da, l] of [
        [0, 1.25],
        [0.55, 1.05],
        [-0.55, 1.05],
        [Math.PI + 0.35, 0.8],
        [Math.PI - 0.35, 0.8],
      ]) {
        const a = base + da;
        g.lineBetween(
          s.x + Math.cos(a) * pod * 0.6,
          s.y + Math.sin(a) * pod * 0.6,
          s.x + Math.cos(a + 0.2) * pod * (1 + l),
          s.y + Math.sin(a + 0.2) * pod * (1 + l),
        );
      }
      const beat = this.pulse(1.2 + i * 0.3);
      g.fillStyle(0x2a_44_18, 0.95);
      g.fillCircle(s.x, s.y, pod);
      g.lineStyle(3 * px, MEMBRANE, 0.55 + 0.2 * beat);
      g.strokeCircle(s.x, s.y, pod);
      g.fillStyle(MEMBRANE, 0.25 + 0.2 * beat);
      g.fillCircle(s.x, s.y, pod * 0.38);
    }
  }

  private drawTelegraphs(c2: Colony2Boss, m: Creature, px: number): void {
    const g = this.mid;
    const tele = c2.state === "telegraph";
    const live = tele || c2.state === "cast";
    if (!live) {
      return;
    }
    const k = tele ? clamp01(c2.stateT / Math.max(0.01, c2.stateDur)) : 1;
    switch (c2.pattern) {
      case "ring": {
        const r0 = m.r + 6 * px;
        const r1 = C2.castR + 26 * px;
        const cue = !tele && c2.wavesFired < c2.waves;
        const holding = c2.gates2.length > 0 && c2.wavesFired > 0;
        if (tele || cue) {
          const kk = tele ? k : c2.beatProgress();
          g.lineStyle(3 * px, DANGER, holding ? 0.2 : 0.35 + 0.45 * kk);
          for (const a of c2.blocked) {
            g.lineBetween(
              m.x + Math.cos(a) * r0,
              m.y + Math.sin(a) * r0,
              m.x + Math.cos(a) * r1,
              m.y + Math.sin(a) * r1,
            );
          }
        }
        const flash = clamp01(1 - c2.handoffAge() / 0.45);
        for (const a of c2.gates) {
          this.drawGate(g, m, a, c2, px, holding ? 1 : cue ? c2.beatProgress() : k, false, flash);
        }
        for (const a of c2.gates2) {
          this.drawGate(g, m, a, c2, px, 0.5, true, 0);
        }
        break;
      }
      case "twins": {
        for (const t of c2.twins) {
          if (t.state !== "peel" && t.state !== "flying") {
            continue;
          }
          const tc = this.sim.creatureById(t.id);
          const r = tc?.r ?? COLONY2.twinR;
          const color = t.gift ? AQUA : DANGER;
          const reach = rayToCircle(t.x0 - c2.centerX, t.y0 - c2.centerY, t.dx, t.dy, c2.memR);
          const endX = t.x0 + t.dx * reach;
          const endY = t.y0 + t.dy * reach;
          g.lineStyle(r * 2, color, (tele ? 0.08 + 0.1 * k : 0.08) * (t.gift ? 0.7 : 1));
          g.lineBetween(t.x0, t.y0, endX, endY);
          const nx = -t.dy * r;
          const ny = t.dx * r;
          g.lineStyle(2 * px, color, tele ? 0.4 + 0.4 * k : 0.35);
          g.lineBetween(t.x0 + nx, t.y0 + ny, endX + nx, endY + ny);
          g.lineBetween(t.x0 - nx, t.y0 - ny, endX - nx, endY - ny);
        }
        const lanes = c2.twins.filter(
          (t) => (t.state === "peel" || t.state === "flying") && !t.gift,
        );
        if (lanes.length === 2 && tele) {
          const mx = (lanes[0].x0 + lanes[1].x0) / 2;
          const my = (lanes[0].y0 + lanes[1].y0) / 2;
          g.lineStyle(2 * px, AQUA, 0.25 + 0.35 * k);
          const ux = lanes[0].dx;
          const uy = lanes[0].dy;
          const reach = rayToCircle(mx - c2.centerX, my - c2.centerY, ux, uy, c2.memR);
          for (let d = 40; d + 12 * px < reach; d += 26 * px + 24) {
            g.lineBetween(
              mx + ux * d,
              my + uy * d,
              mx + ux * (d + 12 * px),
              my + uy * (d + 12 * px),
            );
          }
        }
        break;
      }
      case "pinwheel": {
        const arm = c2.arm;
        if (!arm) {
          break;
        }
        const sweep = c2.armSweep();
        const rr = m.r + 26 * px;
        g.lineStyle(5 * px, DANGER, 0.3 + 0.5 * k);
        g.beginPath();
        const steps = 16;
        for (let i = 0; i <= steps; i++) {
          const a = arm.a0 + arm.dir * sweep * (i / steps);
          const x = m.x + Math.cos(a) * rr;
          const y = m.y + Math.sin(a) * rr;
          if (i === 0) {
            g.moveTo(x, y);
          } else {
            g.lineTo(x, y);
          }
        }
        g.strokePath();
        const ae = arm.a0 + arm.dir * sweep;
        const hx = m.x + Math.cos(ae) * rr;
        const hy = m.y + Math.sin(ae) * rr;
        const tx = -Math.sin(ae) * arm.dir;
        const ty = Math.cos(ae) * arm.dir;
        const s = 12 * px;
        g.fillStyle(DANGER, 0.4 + 0.5 * k);
        g.fillTriangle(
          hx + tx * s,
          hy + ty * s,
          hx - tx * s * 0.4 + Math.cos(ae) * s * 0.7,
          hy - ty * s * 0.4 + Math.sin(ae) * s * 0.7,
          hx - tx * s * 0.4 - Math.cos(ae) * s * 0.7,
          hy - ty * s * 0.4 - Math.sin(ae) * s * 0.7,
        );
        if (tele) {
          g.lineStyle(2.5 * px, DANGER, 0.25 + 0.5 * k);
          g.lineBetween(
            m.x + Math.cos(arm.a0) * (m.r + 6 * px),
            m.y + Math.sin(arm.a0) * (m.r + 6 * px),
            m.x + Math.cos(arm.a0) * (m.r + 90 * px),
            m.y + Math.sin(arm.a0) * (m.r + 90 * px),
          );
        }
        break;
      }
      case "sweep": {
        const slamming = c2.slamT >= 0 && c2.slamT <= C2.sweepSlam;
        for (const s of c2.sectors) {
          const fill = slamming ? 0.55 : 0.1 + 0.3 * k;
          this.wedge(
            g,
            m.x,
            m.y,
            m.r,
            c2.memR,
            s.angle,
            s.half,
            slamming ? 0xff_e0_c0 : DANGER,
            fill,
          );
          g.lineStyle((1.5 + 3 * k) * px, DANGER, 0.5 + 0.5 * k);
          for (const side of [-1, 1]) {
            const a = s.angle + side * s.half;
            g.lineBetween(
              m.x + Math.cos(a) * m.r,
              m.y + Math.sin(a) * m.r,
              m.x + Math.cos(a) * c2.memR,
              m.y + Math.sin(a) * c2.memR,
            );
          }
        }
        break;
      }
      case "bloom": {
        this.drawBloom(g, c2, px, tele, k);
        break;
      }
      case "none": {
        break;
      }
    }
  }

  private drawBloom(
    g: Phaser.GameObjects.Graphics,
    c2: Colony2Boss,
    px: number,
    tele: boolean,
    k: number,
  ): void {
    const b = c2.bloom;
    if (!b) {
      return;
    }
    const nextIdx = b.waves.findIndex((w) => !w.fired);
    const spawn = COLONY2.twinR * 0.6;
    const sac = COLONY2.twinR * 0.7;
    for (const [i, w] of b.waves.entries()) {
      if (w.fired) {
        continue;
      }
      const next = i === nextIdx;
      if (!next && b.waves.slice(nextIdx, i).some((o) => o.side === w.side)) {
        continue;
      }
      const a = next ? (tele ? 0.35 + 0.55 * k : 0.85) : 0.3;
      g.fillStyle(DANGER, a * 0.3);
      g.fillCircle(w.sx, w.sy, sac);
      g.lineStyle((next ? 4 : 2) * px, DANGER, a);
      g.strokeCircle(w.sx, w.sy, sac + (next ? 4 * px * this.pulse(3) : 0));
      g.lineStyle((next ? 3 : 2) * px, DANGER, a * 0.9);
      for (const ang of w.angles) {
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        g.lineBetween(
          w.sx + ca * (spawn + 4 * px),
          w.sy + sa * (spawn + 4 * px),
          w.sx + ca * (spawn + 60 * px),
          w.sy + sa * (spawn + 60 * px),
        );
      }
    }
    const lanes = new Set<number>();
    g.lineStyle(2 * px, AQUA, tele ? 0.3 + 0.4 * k : 0.55);
    for (const w of b.waves) {
      if (w.fired || lanes.has(w.side)) {
        continue;
      }
      lanes.add(w.side);
      const dx = b.ex - w.sx;
      const dy = b.ey - w.sy;
      const d = len(dx, dy) || 1;
      const ux = dx / d;
      const uy = dy / d;
      for (let t = spawn + 20 * px; t < d + 60 * px; t += 26 * px) {
        g.lineBetween(
          w.sx + ux * t,
          w.sy + uy * t,
          w.sx + ux * (t + 12 * px),
          w.sy + uy * (t + 12 * px),
        );
      }
    }
    if (lanes.size > 0) {
      const pr = 16 * px + 5 * px * this.pulse(2);
      g.lineStyle(3 * px, AQUA, tele ? 0.45 + 0.45 * k : 0.85);
      g.strokeCircle(b.ex, b.ey, pr);
    }
  }

  private drawGate(
    g: Phaser.GameObjects.Graphics,
    m: Creature,
    a: number,
    c2: Colony2Boss,
    px: number,
    k: number,
    dashed = false,
    flash = 0,
  ): void {
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const memR = c2.memR;
    g.lineStyle(2 * px, AQUA, 0.2 + 0.4 * k);
    for (let d = m.r + 20; d < memR - 10; d += 34 * px + 10) {
      g.lineBetween(m.x + ca * d, m.y + sa * d, m.x + ca * (d + 12 * px), m.y + sa * (d + 12 * px));
    }
    if (flash > 0) {
      g.lineStyle((4 + 10 * flash) * px, 0xff_ff_ff, 0.55 * flash);
      g.lineBetween(
        m.x + ca * (m.r + 20),
        m.y + sa * (m.r + 20),
        m.x + ca * (memR - 10),
        m.y + sa * (memR - 10),
      );
    }
    const sporeR = c2.def().sporeR;
    const coreR = this.sim.coreRadius();
    const grace = C2.laneGraceCss / pxPerUnit(memR);
    const r0 = C2.castR;
    const r1 = memR - 4;
    g.lineStyle(3 * px, AQUA, 0.45 + 0.5 * k);
    const steps = dashed ? 24 : 12;
    for (const side of [-1, 1]) {
      g.beginPath();
      let started = false;
      for (let i = 0; i <= steps; i++) {
        const r = r0 + ((r1 - r0) * i) / steps;
        const lane = gateLaneHalf(c2.gateHalf, r, sporeR, coreR, grace);
        if (lane <= 0) {
          continue;
        }
        const e = a + side * lane;
        const x = m.x + Math.cos(e) * r;
        const y = m.y + Math.sin(e) * r;
        if (started && (!dashed || i % 2 === 1)) {
          g.lineTo(x, y);
        } else {
          g.moveTo(x, y);
          started = true;
        }
      }
      if (started) {
        g.strokePath();
      }
    }
    const lane0 = gateLaneHalf(c2.gateHalf, r0, sporeR, coreR, grace);
    if (lane0 > 0) {
      g.lineStyle(3 * px, 0xff_ff_ff, 0.5 + 0.4 * k);
      for (const side of [-1, 1]) {
        const e = a + side * lane0;
        g.lineBetween(
          m.x + Math.cos(e) * (r0 - 10 * px),
          m.y + Math.sin(e) * (r0 - 10 * px),
          m.x + Math.cos(e) * (r0 + 10 * px),
          m.y + Math.sin(e) * (r0 + 10 * px),
        );
      }
    }
  }

  private wedge(
    g: Phaser.GameObjects.Graphics,
    x: number,
    y: number,
    r0: number,
    r1: number,
    a: number,
    half: number,
    color: number,
    alpha: number,
  ): void {
    g.fillStyle(color, alpha);
    g.beginPath();
    const steps = 14;
    for (let i = 0; i <= steps; i++) {
      const t = a - half + (2 * half * i) / steps;
      const px = x + Math.cos(t) * r1;
      const py = y + Math.sin(t) * r1;
      if (i === 0) {
        g.moveTo(px, py);
      } else {
        g.lineTo(px, py);
      }
    }
    for (let i = steps; i >= 0; i--) {
      const t = a - half + (2 * half * i) / steps;
      g.lineTo(x + Math.cos(t) * r0, y + Math.sin(t) * r0);
    }
    g.closePath();
    g.fillPath();
  }

  private drawSockets(c2: Colony2Boss, px: number): void {
    const g = this.mid;
    const live = c2.state === "telegraph" || c2.state === "cast";
    const lit = new Set(live ? c2.litSlots : []);
    for (const id of c2.socketIds) {
      const n = this.sim.creatureById(id);
      if (!n?.alive) {
        continue;
      }
      const k = n.timer2;
      if (n.mode !== 1 && k < 0.3) {
        g.fillStyle(0x24_3a_14, 0.9);
        g.fillCircle(n.x, n.y, n.r * 0.7);
        g.lineStyle(2 * px, 0x0b_14_06, 0.9);
        g.strokeCircle(n.x, n.y, n.r * 0.7);
        g.lineStyle(1.5 * px, 0x6f_8f_3a, 0.8);
        g.lineBetween(n.x - n.r * 0.35, n.y, n.x + n.r * 0.35, n.y);
        if (lit.has(n.slot)) {
          const beat = this.pulse(4);
          const a = socketAngle(n.slot);
          g.fillStyle(GOLD, 0.12 + 0.12 * beat);
          g.fillCircle(n.x, n.y, n.r * (1.9 + 0.3 * beat));
          g.fillStyle(GOLD, 0.55 + 0.3 * beat);
          g.fillCircle(n.x, n.y, n.r * 0.55);
          g.lineStyle(5 * px, INK, 0.6);
          this.hex(g, n.x, n.y, n.r * (1.35 + 0.2 * beat), a);
          g.lineStyle(3 * px, GOLD, 0.65 + 0.35 * beat);
          this.hex(g, n.x, n.y, n.r * (1.35 + 0.2 * beat), a);
        }
        continue;
      }
      const a = socketAngle(n.slot);
      const beat = this.pulse(7);
      const hr = n.r * (1.22 + 0.06 * beat);
      g.lineStyle(5 * px, INK, 0.7);
      this.hex(g, n.x, n.y, hr, a);
      g.lineStyle(3 * px, GOLD, 0.95);
      this.hex(g, n.x, n.y, hr, a);
      if (n.mode === 1 && c2.state === "window") {
        const tl = clamp01(1 - c2.stateT / C2.windowTime);
        g.lineStyle(3 * px, 0xff_ff_ff, 0.85);
        g.beginPath();
        g.arc(n.x, n.y, hr + 7 * px, a - Math.PI * tl, a + Math.PI * tl, false);
        g.strokePath();
      }
      const ox = Math.cos(a);
      const oy = Math.sin(a);
      const jaw = hr + 14 * px + 4 * px * beat;
      const w = 9 * px;
      for (const side of [-1, 1]) {
        const bx = n.x + ox * jaw + -oy * side * w;
        const by = n.y + oy * jaw + ox * side * w;
        g.lineStyle(4 * px, INK, 0.7);
        g.lineBetween(
          bx,
          by,
          bx - ox * 10 * px + -oy * side * 7 * px,
          by - oy * 10 * px + ox * side * 7 * px,
        );
        g.lineStyle(2.5 * px, GOLD, 0.95);
        g.lineBetween(
          bx,
          by,
          bx - ox * 10 * px + -oy * side * 7 * px,
          by - oy * 10 * px + ox * side * 7 * px,
        );
      }
    }
  }

  private hex(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, a: number): void {
    g.beginPath();
    for (let i = 0; i <= 6; i++) {
      const t = a + (i / 6) * TAU;
      const hx = x + Math.cos(t) * r;
      const hy = y + Math.sin(t) * r;
      if (i === 0) {
        g.moveTo(hx, hy);
      } else {
        g.lineTo(hx, hy);
      }
    }
    g.strokePath();
  }

  private drawTwins(c2: Colony2Boss, px: number): void {
    const g = this.over;
    const sac = this.under;
    for (const t of c2.twins) {
      const tc = this.sim.creatureById(t.id);
      if (!tc?.alive || t.state === "gone") {
        continue;
      }
      if (t.state === "docked") {
        sac.fillStyle(0x5d_8f_2a, 0.35);
        sac.fillCircle(tc.x, tc.y, tc.r * 1.12);
        sac.lineStyle(2 * px, MEMBRANE, 0.4);
        sac.strokeCircle(tc.x, tc.y, tc.r * 1.12);
      }
      let alpha = 1;
      if (t.state === "returning") {
        const half = C2.returnTime / 2;
        alpha = t.t < half ? 1 - t.t / half : (t.t - half) / half;
        alpha *= 0.5;
      }
      if (tc.edible) {
        const spin = this.t * 2.5;
        g.lineStyle(4 * px, AQUA, 0.95 * alpha);
        for (let i = 0; i < 3; i++) {
          const a = spin + (i / 3) * TAU;
          g.beginPath();
          g.arc(tc.x, tc.y, tc.r * 1.08, a, a + 1.2, false);
          g.strokePath();
        }
      } else {
        g.lineStyle(6 * px, INK, 0.6 * alpha);
        g.strokeCircle(tc.x, tc.y, tc.r * 1.04);
        g.lineStyle(4 * px, DANGER, 0.95 * alpha);
        g.strokeCircle(tc.x, tc.y, tc.r * 1.04);
        g.lineStyle(3 * px, DANGER, 0.7 * alpha);
        g.strokeCircle(tc.x, tc.y, tc.r * 0.8);
      }
    }
  }

  private drawFinish(c2: Colony2Boss, m: Creature, px: number): void {
    if (c2.state !== "finished") {
      return;
    }
    const g = this.over;
    const beat = this.pulse(8);
    g.lineStyle(4 * px, AQUA, 0.6 + 0.35 * beat);
    g.strokeCircle(m.x, m.y, m.r + (10 + 6 * beat) * px);
    g.lineStyle(2 * px, 0xff_ff_ff, 0.5);
    g.strokeCircle(m.x, m.y, m.r + (22 + 8 * beat) * px);
  }

  private drawSpores(px: number): void {
    const g = this.over;
    for (const c of this.sim.creatures) {
      if (!c.alive || c.species.id !== C2_SPORE) {
        continue;
      }
      const sp = len(c.vx, c.vy) || 1;
      const ux = c.vx / sp;
      const uy = c.vy / sp;
      g.fillStyle(INK, 0.9);
      g.fillCircle(c.x, c.y, c.r + 2 * px);
      g.fillTriangle(
        c.x - ux * c.r * 2.1,
        c.y - uy * c.r * 2.1,
        c.x - uy * (c.r + 2 * px),
        c.y + ux * (c.r + 2 * px),
        c.x + uy * (c.r + 2 * px),
        c.y - ux * (c.r + 2 * px),
      );
      g.fillStyle(ACID, 1);
      g.fillCircle(c.x, c.y, c.r);
      g.fillTriangle(
        c.x - ux * c.r * 1.8,
        c.y - uy * c.r * 1.8,
        c.x - uy * c.r * 0.8,
        c.y + ux * c.r * 0.8,
        c.x + uy * c.r * 0.8,
        c.y - ux * c.r * 0.8,
      );
      g.fillStyle(WARM, 1);
      g.fillCircle(c.x + ux * c.r * 0.15, c.y + uy * c.r * 0.15, c.r * 0.55);
      g.fillStyle(0xff_f6_d8, 1);
      g.fillCircle(c.x + ux * c.r * 0.25, c.y + uy * c.r * 0.25, Math.max(1.5 * px, c.r * 0.22));
    }
  }

  private drawFood(px: number): void {
    const g = this.under;
    for (const c of this.sim.creatures) {
      if (!c.alive || c.species.id !== C2_FOOD || c.mode !== 2) {
        continue;
      }
      g.fillStyle(AQUA, 0.18 + 0.1 * this.pulse(6));
      g.fillCircle(c.x, c.y, c.r * 1.9);
      g.lineStyle(2 * px, AQUA, 0.7);
      g.strokeCircle(c.x, c.y, c.r * 1.35);
    }
  }

  private drawCore(px: number): void {
    const p = this.sim.player;
    if (!p.alive) {
      return;
    }
    const g = this.top;
    const r = this.sim.coreRadius();
    const hurt = p.invuln > 0 && Math.floor(this.t * flickerRate(18)) % 2 === 0;
    g.lineStyle(3 * px, INK, 0.85);
    g.strokeCircle(p.x, p.y, r + 1.5 * px);
    g.fillStyle(hurt ? 0xff_9e_9e : 0xff_f0_fb, 0.95);
    g.fillCircle(p.x, p.y, r);
    g.fillStyle(0xff_ff_ff, 1);
    g.fillCircle(p.x - r * 0.25, p.y - r * 0.25, r * 0.35);
  }

  private drawPreview(c2: Colony2Boss, px: number): void {
    const p = this.sim.player;
    if (!p.alive || c2.state !== "window" || p.lungeActive > 0) {
      return;
    }
    const g = this.top;
    const aim = this.sim.lungeAim();
    const reach = this.sim.lungeReach();
    const prot = reach * 0.68;
    const hostX = p.x;
    const hostY = p.y;
    let lock: Creature | null = null;
    let best = Infinity;
    for (const n of c2.ripeIds) {
      const t = this.sim.creatureById(n);
      if (!t?.alive || t.mode !== 1) {
        continue;
      }
      const dx = t.x - hostX;
      const dy = t.y - hostY;
      const d = len(dx, dy);
      const off = Math.abs(Math.atan2(dy, dx) - Math.atan2(aim.y, aim.x));
      const wrapped = Math.min(off, TAU - off);
      if (d <= reach + p.r + t.r * C2.catchScale && wrapped <= C2.aimAssist && wrapped < best) {
        best = wrapped;
        lock = t;
      }
    }
    const ready = p.lungeCharges > 0 || c2.strikeReady;
    let ax = aim.x;
    let ay = aim.y;
    let length = reach;
    if (lock) {
      const dx = lock.x - p.x;
      const dy = lock.y - p.y;
      const d = len(dx, dy) || 1;
      ax = dx / d;
      ay = dy / d;
      length = Math.max(0, d - p.r - lock.r * 0.9);
    }
    const sx = p.x + ax * p.r;
    const sy = p.y + ay * p.r;
    const ex = sx + ax * length;
    const ey = sy + ay * length;
    const color = lock ? GOLD : 0xff_9e_f2;
    const alpha = ready ? (lock ? 0.95 : 0.45) : 0.2;
    g.lineStyle((lock ? 6 : 3) * px, INK, alpha * 0.6);
    g.lineBetween(sx, sy, ex, ey);
    g.lineStyle((lock ? 4 : 2) * px, color, alpha);
    if (lock) {
      g.lineBetween(sx, sy, ex, ey);
      const nx = -ay;
      const ny = ax;
      const jaw = 8 * px;
      g.lineBetween(
        ex + nx * jaw,
        ey + ny * jaw,
        ex - ax * jaw * 0.8 + nx * jaw * 1.4,
        ey - ay * jaw * 0.8 + ny * jaw * 1.4,
      );
      g.lineBetween(
        ex - nx * jaw,
        ey - ny * jaw,
        ex - ax * jaw * 0.8 - nx * jaw * 1.4,
        ey - ay * jaw * 0.8 - ny * jaw * 1.4,
      );
      g.lineBetween(ex + nx * jaw, ey + ny * jaw, ex - nx * jaw, ey - ny * jaw);
    } else {
      for (let d = 0; d < length; d += 18 * px + 8) {
        const e = Math.min(length, d + 10 * px);
        g.lineBetween(sx + ax * d, sy + ay * d, sx + ax * e, sy + ay * e);
      }
      g.fillStyle(color, alpha);
      g.fillCircle(sx + ax * prot, sy + ay * prot, 3 * px);
    }
  }

  handle(e: SimEvent): boolean {
    const c2 = this.c2;
    const api = this.api;
    switch (e.type) {
      case "protoSeal": {
        api.rings.add({
          x: e.x,
          y: e.y,
          r0: e.r * 1.2,
          r1: e.r,
          width: 30,
          color: MEMBRANE,
          alpha: 0.6,
          life: 0.5,
        });
        services.audio.play("sfx.apex.roar", { volume: 0.8 });
        api.trauma(0.25);
        hud().teach("Only your bright core gets hit", 0xff_f0_fb, false);
        this.teachClear = this.t + 4;
        return true;
      }
      case "protoAbsorb": {
        api.particles.burst(e.x, e.y, 3, [MEMBRANE, 0x9c_cf_3e], 60, Math.max(2, e.r * 0.25), 0.4);
        return true;
      }
      case "protoTelegraph": {
        if (this.retapLive) {
          this.retapLive = false;
          hud().teach("", 0, false);
        }
        if (e.pattern === "twins") {
          services.audio.play("sfx.enemy.alert", { rate: 0.8, volume: 0.8 });
        } else if (e.pattern === "sweep") {
          services.audio.play("sfx.apex.warning", { volume: 0.6, rate: 1.2 });
        } else if (e.pattern === "ring2") {
          services.audio.play("sfx.enemy.alert", { rate: 1.5, volume: 0.7 });
        } else {
          services.audio.play("sfx.enemy.alert", { rate: 1.15, volume: 0.6 });
        }
        return true;
      }
      case "protoCast": {
        if (e.pattern === "sweep") {
          return true;
        }
        services.audio.play(e.pattern === "twins" ? "sfx.enemy.lunge" : "sfx.antibody.fire", {
          volume: 0.7,
        });
        return true;
      }
      case "protoSlam": {
        services.audio.play("sfx.apex.shrink", { rate: 0.7 });
        return true;
      }
      case "protoRipe": {
        services.audio.play("sfx.lunge.ready", { rate: 1.3 });
        if (!this.bitten) {
          this.teachClear = -1;
          const touch = services.layout.touch;
          hud().teach(touch ? "Tap  >  to Bite the gold" : "Space to Bite the gold", GOLD, touch);
        } else if (this.retapLeft > 0 && services.layout.touch) {
          this.retapLeft--;
          this.retapLive = true;
          this.teachClear = -1;
          hud().teach("Or lift your thumb and re-tap the stick", AQUA, false, true);
        }
        return true;
      }
      case "protoBite": {
        api.hitStop(55);
        api.particles.burst(e.x, e.y, 26, [GOLD, 0xff_ff_ff, 0xff_f4_b0], 260, 5, 0.5, { drag: 3 });
        api.rings.add({
          x: e.x,
          y: e.y,
          r0: 20,
          r1: 90,
          width: 12,
          color: GOLD,
          alpha: 0.9,
          life: 0.35,
        });
        services.audio.play("sfx.eat.big", { rate: 0.85 });
        haptic([30, 20, 40]);
        if (!this.bitten) {
          this.bitten = true;
          if (services.layout.touch) {
            hud().teach("Next Bite: lift your thumb, re-tap the stick", AQUA, false, true);
            this.teachClear = this.t + 3.5;
            this.retapLeft = 1;
          } else {
            hud().teach("", 0, false);
          }
        } else if (this.retapLive) {
          this.retapLive = false;
          hud().teach("", 0, false);
        }
        return true;
      }
      case "protoPhase": {
        if (!c2) {
          return true;
        }
        this.crack = { x: e.x, y: e.y, t: 0, from: c2.memR };
        api.slow(0.35, 260);
        api.rings.add({
          x: c2.centerX,
          y: c2.centerY,
          r0: c2.memR * 0.3,
          r1: e.r,
          width: 40,
          color: MEMBRANE,
          alpha: 0.7 * Math.max(0.3, flashScale()),
          life: C2.burstTime,
        });
        if (flashScale() >= 1) {
          api.flash(0.25, MEMBRANE);
          api.trauma(0.4);
        }
        services.audio.play("sfx.apex.roar", { rate: 1.15 });
        services.audio.play("sfx.capsid.break", { rate: 0.6, volume: 0.6 });
        hud().phaseTitle(e.name, 0xd3_ef_6a);
        return true;
      }
      case "protoTwinFlip": {
        api.slow(0.6, 160);
        api.rings.add({
          x: e.x,
          y: e.y,
          r0: COLONY2.twinR,
          r1: COLONY2.twinR * 1.8,
          width: 10,
          color: AQUA,
          alpha: 0.9,
          life: 0.4,
        });
        if (this.t - this.noteAt > 0.3) {
          this.noteAt = this.t;
          services.audio.play("sfx.flip", { rate: 1.2 });
          this.notes.push(this.t + 0.1);
        }
        return true;
      }
      case "protoTwinEaten": {
        api.particles.burst(e.x, e.y, 30, [AQUA, 0xff_ff_ff], 240, 5, 0.6);
        return true;
      }
      case "protoName": {
        return true;
      }
      default: {
        return false;
      }
    }
  }

  destroy(): void {
    for (const g of [this.under, this.mid, this.over, this.top]) {
      g.destroy();
    }
  }
}

function rayToCircle(ox: number, oy: number, dx: number, dy: number, r: number): number {
  const b = ox * dx + oy * dy;
  const c = ox * ox + oy * oy - r * r;
  const disc = b * b - c;
  return disc <= 0 ? 0 : Math.max(0, -b + Math.sqrt(disc));
}
