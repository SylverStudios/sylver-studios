import Phaser from "phaser";
import { ArcPhase, ArcShape, arcContact } from "../../sim/arcs.ts";
import type { Arc } from "../../sim/arcs.ts";
import { bossDef } from "../../sim/bosses.ts";
import { cortexArenaOf } from "../../sim/cortex/arena.ts";
import type { CortexArena } from "../../sim/cortex/arena.ts";
import { laneClearance } from "../../sim/cortex/ringLane.ts";
import { WARDEN, WARDEN_TELEGRAPH, wardenOf } from "../../sim/cortex/warden.ts";
import type { SimEvent } from "../../sim/events.ts";
import { anchorFieldDepth, anchorFieldRadius } from "../../sim/fields.ts";
import { clamp, len, TAU } from "../../sim/math.ts";
import type { Creature, ViewRect } from "../../sim/types.ts";
import { run } from "../run.ts";
import {
  crossCueLook,
  payFlashLook,
  rippleAt,
  slitAt,
  slitSize,
  wardenEye,
} from "../render/wardenCues.ts";
import { hud } from "../scenes/hudBus.ts";
import type { PlayHandle } from "../audio/audio.ts";
import { flashScale, haptic, services } from "../services.ts";
import type { StageFx, StageFxApi } from "./stageFx.ts";

/** Share of her line's charge spent drawing the beam from her eye to it before it spreads. */
const BAIT_BEAM = 0.3;
const CYAN = 0x5c_e6_ff;
const ICE = 0xc8_fa_ff;
const WHITE = 0xff_ff_ff;
const HAZARD = 0xf5_e6_63;
const VIOLET = 0xb9_a8_ff;
const PINK = 0xff_5f_b8;
const DANGER = 0xff_4b_2b;
const HOT = 0xff_f4_c8;
const PRACTICE = { text: "PRACTICE ZAP", band: 0.3 } as const;
const SEP = 0x14_0c_2a;
const SAFE = 0x3d_f5_c8;
const EYE_WHITE = 0xe4_fa_ff;
const INK = 0x0b_06_18;
/** Seconds the payment flash holds on the crossing point. */
const PAY_FLASH = 0.32;
const SLIT_KEY = "fx.warden.eye.slit";
const HALO_KEY = "fx.warden.eye.halo";
const RIPPLE_KEY = "fx.warden.ripple";
const PAY_KEY = "fx.warden.pay.flash";
/** Seconds each fx.warden.eye.slit frame starts after the lock (25 fps), the last held through the rush. */
const SLIT_FRAME = 0.04;
const WARDEN_COLORS = [0x8f_7f_e8, 0x5c_e6_ff, 0xc8_fa_ff, 0xff_6f_c0, 0xff_ff_ff];

interface Bolt {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  delay: number;
  life: number;
  age: number;
  seed: number;
  width: number;
}

function hash(seed: number, i: number, frame: number): number {
  const v = Math.sin(seed * 12.9898 + i * 78.233 + frame * 37.719) * 43_758.5453;
  return v - Math.floor(v);
}

export class CortexFx implements StageFx {
  private readonly api: StageFxApi;
  private readonly arena: CortexArena | null;
  private readonly under: Phaser.GameObjects.Graphics;
  private readonly over: Phaser.GameObjects.Graphics;
  private readonly seen = new Map<number, number>();
  private readonly charges = new Map<number, PlayHandle>();
  private practiced = false;
  private readonly bolts: Array<Bolt> = [];
  private time = 0;
  private fade = 1;
  private frame = 0;
  private zapsShown = 0;
  private sweep = 0;
  private readonly payFlashes: Array<{
    x: number;
    y: number;
    age: number;
    img: Phaser.GameObjects.Image | null;
  }> = [];
  private readonly cueImgs = new Map<string, Phaser.GameObjects.Image>();

  constructor(api: StageFxApi) {
    this.api = api;
    this.arena = cortexArenaOf(api.sim.twist);
    this.under = api.scene.add.graphics().setDepth(700);
    this.over = api.scene.add.graphics().setDepth(1500);
    api.layer.add([this.under, this.over]);
  }

  destroy(): void {
    for (const handle of this.charges.values()) {
      handle.stop();
    }
    this.charges.clear();
    for (const img of this.cueImgs.values()) {
      img.destroy();
    }
    for (const fl of this.payFlashes) {
      fl.img?.destroy();
    }
    this.under.destroy();
    this.over.destroy();
  }

  /** The named cue image (`slot`) drawing `key`, made on first use; additive where it glows. */
  private cueImg(slot: string, key: string, add: boolean): Phaser.GameObjects.Image {
    let img = this.cueImgs.get(slot);
    if (!img) {
      const art = services.art.get(key);
      img = this.api.scene.add.image(0, 0, art.tex, 0).setOrigin(art.originX, art.originY);
      img.setDepth(1500.5);
      if (add) {
        img.setBlendMode(Phaser.BlendModes.ADD);
      }
      this.api.layer.add(img);
      this.cueImgs.set(slot, img);
    }
    return img.setVisible(true);
  }

  private px(n: number): number {
    return (n * services.layout.dpr) / Math.max(1e-4, this.api.zoom());
  }

  update(_dt: number, dtReal: number): void {
    this.time += dtReal;
    this.frame = Math.floor(this.time * 24);
    if (this.api.outbreak()) {
      this.fade = Math.max(0, this.fade - dtReal * 2.5);
    }
    this.under.clear();
    this.over.clear();
    for (const img of this.cueImgs.values()) {
      img.setVisible(false);
    }
    this.stopCharges();
    const view = this.api.view();
    if (this.fade > 0) {
      this.drawLinks(view);
      this.drawWebs(view);
      this.drawSomas(view);
      this.drawArcs(view);
      this.drawLane();
      this.drawWarden();
      this.drawCrossCue();
    }
    this.drawPayFlashes(dtReal);
    this.drawBolts(dtReal);
    this.sweep -= dtReal;
    if (this.sweep <= 0) {
      this.sweep = 1;
      const live = new Set(this.arena?.arcs.arcs.map((a) => a.id) ?? []);
      for (const id of this.seen.keys()) {
        if (!live.has(id)) {
          this.seen.delete(id);
        }
      }
    }
  }

  private inView(view: ViewRect, x: number, y: number, r: number): boolean {
    return x + r > view.x && x - r < view.x + view.w && y + r > view.y && y - r < view.y + view.h;
  }

  private segInView(view: ViewRect, ax: number, ay: number, bx: number, by: number): boolean {
    const pad = this.px(40);
    return !(
      Math.max(ax, bx) < view.x - pad ||
      Math.min(ax, bx) > view.x + view.w + pad ||
      Math.max(ay, by) < view.y - pad ||
      Math.min(ay, by) > view.y + view.h + pad
    );
  }

  private drawLinks(view: ViewRect): void {
    const arena = this.arena;
    if (!arena) {
      return;
    }
    const g = this.under;
    const w = this.px(1);
    const sim = this.api.sim;
    arena.forEachLink((a, b) => {
      const shown = a.alive && b.alive && !sim.veiled(a) && !sim.veiled(b);
      if (!shown || !this.segInView(view, a.x, a.y, b.x, b.y)) {
        return;
      }
      g.lineStyle(w, CYAN, 0.07 * this.fade);
      g.lineBetween(a.x, a.y, b.x, b.y);
    });
  }

  private drawSomas(view: ViewRect): void {
    const g = this.over;
    const sim = this.api.sim;
    const boss = sim.phase === "boss" ? sim.boss : null;
    for (const c of sim.creatures) {
      if (!c.alive || c.species.id !== "neuron" || c.edible || !this.inView(view, c.x, c.y, c.r)) {
        continue;
      }
      if (boss?.harmlessBody?.(c) === true) {
        continue;
      }
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 7 + c.phase);
      g.lineStyle(this.px(2.2), DANGER, (0.4 + 0.45 * pulse) * this.fade);
      g.strokeCircle(c.x, c.y, c.r);
    }
  }

  private drawWebs(view: ViewRect): void {
    const g = this.under;
    const p = this.api.sim.player;
    for (const c of this.api.sim.creatures) {
      if (!c.alive || c.species.behavior !== "anchor") {
        continue;
      }
      const R = anchorFieldRadius(c);
      if (!this.inView(view, c.x, c.y, R)) {
        continue;
      }
      const inside = p.alive && anchorFieldDepth(c, p.x, p.y, p.r) > 0;
      const a = (inside ? 0.42 : 0.22) * this.fade;
      g.fillStyle(VIOLET, (inside ? 0.09 : 0.05) * this.fade);
      g.fillCircle(c.x, c.y, R);
      g.lineStyle(this.px(1.6), VIOLET, a);
      g.strokeCircle(c.x, c.y, R);
      g.lineStyle(this.px(1), VIOLET, a * 0.6);
      g.strokeCircle(c.x, c.y, R * 0.6);
      const n = 8;
      for (let i = 0; i < n; i++) {
        const ang = c.phase + (i / n) * TAU + Math.sin(this.time * 0.7 + i * 1.3) * 0.05;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const r0 = c.r * 0.85;
        const mid = (r0 + R) * 0.5;
        const sag = R * 0.07 * Math.sin(this.time * 0.9 + i);
        g.lineStyle(this.px(1), VIOLET, a * 0.8);
        g.beginPath();
        g.moveTo(c.x + ca * r0, c.y + sa * r0);
        g.lineTo(c.x + ca * mid - sa * sag, c.y + sa * mid + ca * sag);
        g.lineTo(c.x + ca * R, c.y + sa * R);
        g.strokePath();
      }
      if (inside) {
        const dx = p.x - c.x;
        const dy = p.y - c.y;
        const d = len(dx, dy) || 1;
        for (let k = -1; k <= 1; k++) {
          const ang = Math.atan2(dy, dx) + k * 0.5;
          const fl = 0.5 + 0.5 * hash(c.id, k + 2, this.frame);
          g.lineStyle(this.px(1), VIOLET, 0.45 * fl);
          g.lineBetween(
            c.x + Math.cos(ang) * c.r,
            c.y + Math.sin(ang) * c.r,
            p.x - (dx / d) * p.r * 0.6,
            p.y - (dy / d) * p.r * 0.6,
          );
        }
      }
    }
  }

  private drawArcs(view: ViewRect): void {
    const arena = this.arena;
    if (!arena) {
      return;
    }
    for (const arc of arena.arcs.arcs) {
      const prev = this.seen.get(arc.id);
      if (prev === undefined) {
        this.onCharge(arc);
      }
      if (prev !== ArcPhase.Fire && arc.phase === ArcPhase.Fire) {
        this.onFire(arc);
      }
      this.seen.set(arc.id, arc.phase);
      if (arc.phase === ArcPhase.Done) {
        continue;
      }
      if (!this.practiced && arc.id === arena.previewShown) {
        this.labelPractice(view, arc);
      }
      if (arc.shape === ArcShape.Ring) {
        if (
          !this.inView(view, arc.cx, arc.cy, arc.radius + this.px(20)) ||
          this.ringOutside(view, arc)
        ) {
          continue;
        }
        this.drawRing(arc);
      } else {
        if (!this.segInView(view, arc.ax, arc.ay, arc.bx, arc.by)) {
          continue;
        }
        this.drawLine(arc);
      }
    }
  }

  private ringOutside(view: ViewRect, arc: Arc): boolean {
    const cx = clamp(arc.cx, view.x, view.x + view.w);
    const cy = clamp(arc.cy, view.y, view.y + view.h);
    const corners = [
      [view.x, view.y],
      [view.x + view.w, view.y],
      [view.x, view.y + view.h],
      [view.x + view.w, view.y + view.h],
    ];
    let far = 0;
    for (const [x, y] of corners) {
      far = Math.max(far, len(x - arc.cx, y - arc.cy));
    }
    return far < arc.radius - this.px(30) && len(cx - arc.cx, cy - arc.cy) < 1;
  }

  private jagged(
    ax: number,
    ay: number,
    bx: number,
    by: number,
    seed: number,
    amp: number,
    width: number,
    color: number,
    alpha: number,
  ): void {
    const dx = bx - ax;
    const dy = by - ay;
    const L = len(dx, dy);
    if (L < 1 || alpha <= 0.002) {
      return;
    }
    const seg = Math.max(this.px(14), 10);
    const n = clamp(Math.ceil(L / seg), 2, 90);
    const nx = -dy / L;
    const ny = dx / L;
    const g = this.over;
    g.lineStyle(width, color, alpha);
    g.beginPath();
    g.moveTo(ax, ay);
    for (let i = 1; i < n; i++) {
      const u = i / n;
      const off = (hash(seed, i, this.frame) * 2 - 1) * amp * Math.sin(Math.PI * u);
      g.lineTo(ax + dx * u + nx * off, ay + dy * u + ny * off);
    }
    g.lineTo(bx, by);
    g.strokePath();
  }

  private dashed(
    ax: number,
    ay: number,
    bx: number,
    by: number,
    width: number,
    alpha: number,
    crawl: number,
  ): void {
    const dx = bx - ax;
    const dy = by - ay;
    const L = len(dx, dy);
    if (L < 1) {
      return;
    }
    const dash = this.px(9);
    const gap = this.px(6);
    const period = dash + gap;
    const ux = dx / L;
    const uy = dy / L;
    const g = this.over;
    let s = -((crawl % period) + period) % period;
    let k = 0;
    while (s < L) {
      const s0 = Math.max(0, s);
      const s1 = Math.min(L, s + dash);
      if (s1 > s0) {
        g.lineStyle(width, k % 2 === 0 ? HAZARD : SEP, k % 2 === 0 ? alpha : alpha * 0.8);
        g.lineBetween(ax + ux * s0, ay + uy * s0, ax + ux * s1, ay + uy * s1);
      }
      s += period;
      k++;
    }
  }

  /**
   * Her crossing line: cool and steady, never the hazard yellow, so it reads as safe to cross
   * for the swimmer. It fills in while it charges and glows once lit.
   */
  private drawBait(arc: Arc): void {
    const g = this.over;
    const f = this.fade;
    const k =
      arc.phase === ArcPhase.Charge
        ? clamp(arc.t / arc.charge, 0, 1)
        : arc.phase === ArcPhase.Fade
          ? 1 - clamp(arc.t / arc.fade, 0, 1)
          : 1;
    const lit = arc.phase === ArcPhase.Fire;
    const w = Math.max(arc.width * 0.7, this.px(2.4));
    const mx = (arc.ax + arc.bx) / 2;
    const my = (arc.ay + arc.by) / 2;
    const c = this.api.sim.bossCreature();
    let reach = arc.phase === ArcPhase.Charge ? k : 1;
    if (c && c.alive && c.id === arc.bait) {
      const dx = mx - c.x;
      const dy = my - c.y;
      const d = Math.hypot(dx, dy) || 1;
      const ex = c.x + (dx / d) * c.r * 0.9;
      const ey = c.y + (dy / d) * c.r * 0.9;
      const beam = arc.phase === ArcPhase.Charge ? clamp(k / BAIT_BEAM, 0, 1) : 1;
      reach = arc.phase === ArcPhase.Charge ? clamp((k - BAIT_BEAM) / (1 - BAIT_BEAM), 0, 1) : 1;
      const glow = arc.phase === ArcPhase.Fade ? k : 1;
      g.lineStyle(w * 0.8, ICE, (lit ? 0.3 : 0.75) * glow * f);
      g.lineBetween(ex, ey, ex + (mx - ex) * beam, ey + (my - ey) * beam);
      g.fillStyle(ICE, 0.9 * glow * f);
      g.fillCircle(ex, ey, w * 1.6);
    }
    if (reach <= 0) {
      return;
    }
    const ax = mx + (arc.ax - mx) * reach;
    const ay = my + (arc.ay - my) * reach;
    const bx = mx + (arc.bx - mx) * reach;
    const by = my + (arc.by - my) * reach;
    g.lineStyle(w * (lit ? 3.2 : 2), CYAN, (lit ? 0.28 : 0.1 + 0.12 * reach) * f);
    g.lineBetween(ax, ay, bx, by);
    g.lineStyle(w, ICE, (lit ? 0.95 * k : 0.35 + 0.5 * k) * f);
    g.lineBetween(ax, ay, bx, by);
    if (reach >= 1) {
      g.fillStyle(ICE, (0.5 + 0.5 * k) * f);
      g.fillCircle(arc.ax, arc.ay, w * 1.4);
      g.fillCircle(arc.bx, arc.by, w * 1.4);
    }
    this.drawRipple(arc, mx, my, w);
  }

  /** At her crossing's lock a bright ripple runs from her line's center out to both its ends. */
  private drawRipple(arc: Arc, mx: number, my: number, w: number): void {
    const sim = this.api.sim;
    const cue = wardenOf(sim.boss)?.crossCue();
    if (!cue || cue.arc !== arc.id) {
      return;
    }
    const look = crossCueLook(cue.first);
    const age = sim.time - cue.at;
    const head = rippleAt(age, look);
    if (head === null) {
      return;
    }
    const a = look.alpha * (1 - age / look.ripple) * this.fade;
    if (services.art.has(RIPPLE_KEY)) {
      const art = services.art.get(RIPPLE_KEY);
      const frame = Math.min(art.frames - 1, Math.floor((age / look.ripple) * art.frames));
      const scale = (w * look.width * 1.3) / art.fh;
      for (const [i, ex, ey] of [
        [0, arc.ax, arc.ay],
        [1, arc.bx, arc.by],
      ]) {
        const x1 = mx + (ex - mx) * head;
        const y1 = my + (ey - my) * head;
        const run = head * len(ex - mx, ey - my);
        const keep = Math.min(art.fw, run / scale);
        const img = this.cueImg(`ripple${i}`, RIPPLE_KEY, true);
        img.setFrame(frame);
        img.setPosition(x1, y1);
        img.setRotation(Math.atan2(ey - my, ex - mx));
        img.setScale(scale);
        img.setCrop(art.fw - keep, 0, keep, art.fh);
        img.setAlpha(a);
      }
      return;
    }
    const g = this.over;
    const tail = Math.max(0, head - 0.3);
    for (const [ex, ey] of [
      [arc.ax, arc.ay],
      [arc.bx, arc.by],
    ]) {
      const x0 = mx + (ex - mx) * tail;
      const y0 = my + (ey - my) * tail;
      const x1 = mx + (ex - mx) * head;
      const y1 = my + (ey - my) * head;
      g.lineStyle(w * look.width, CYAN, 0.45 * a);
      g.lineBetween(x0, y0, x1, y1);
      g.lineStyle(w * look.width * 0.45, WHITE, a);
      g.lineBetween(x0, y0, x1, y1);
      g.fillStyle(WHITE, a);
      g.fillCircle(x1, y1, w * look.width * 0.6);
    }
  }

  /** From her crossing's lock through its rush, her pupil is a frozen slit (a stand-in drawn over the sheet's eye). */
  private drawCrossCue(): void {
    const sim = this.api.sim;
    const c = sim.bossCreature();
    const cue = wardenOf(sim.boss)?.crossCue();
    if (!c || !c.alive || !cue) {
      return;
    }
    const look = crossCueLook(cue.first);
    const eye = wardenEye(c);
    const g = this.over;
    const f = this.fade;
    const age = sim.time - cue.at;
    if (services.art.has(SLIT_KEY)) {
      if (look.halo > 0 && services.art.has(HALO_KEY)) {
        const halo = this.cueImg("halo", HALO_KEY, true);
        halo.setPosition(eye.x, eye.y);
        halo.setScale((eye.r * 4.4) / services.art.get(HALO_KEY).fw);
        halo.setAlpha(f);
      }
      const art = services.art.get(SLIT_KEY);
      const img = this.cueImg("slit", SLIT_KEY, false);
      img.setFrame(Math.min(art.frames - 1, Math.floor(age / SLIT_FRAME)));
      img.setPosition(eye.x, eye.y);
      img.setRotation(eye.facing);
      img.setScale((eye.r * 2) / art.fw);
      img.setAlpha(f);
      return;
    }
    if (look.halo > 0) {
      g.fillStyle(ICE, 0.3 * look.halo * f);
      g.fillCircle(eye.x, eye.y, eye.r * 2.2);
      g.lineStyle(Math.max(this.px(1.5), eye.r * 0.22), ICE, look.halo * f);
      g.strokeCircle(eye.x, eye.y, eye.r * 1.5);
    }
    g.fillStyle(EYE_WHITE, f);
    g.fillCircle(eye.x, eye.y, eye.r * 0.98);
    const shut = slitAt(age, look);
    const { half, long } = slitSize(eye.r, shut, look, this.px(1));
    const ux = Math.cos(eye.facing);
    const uy = Math.sin(eye.facing);
    g.fillStyle(INK, f);
    g.beginPath();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      const along = Math.cos(a) * half;
      const across = Math.sin(a) * long;
      const x = eye.x + ux * along - uy * across;
      const y = eye.y + uy * along + ux * across;
      if (i === 0) {
        g.moveTo(x, y);
      } else {
        g.lineTo(x, y);
      }
    }
    g.closePath();
    g.fillPath();
  }

  /** The payment's flash, held on the crossing point her rush paid at. */
  private drawPayFlashes(dtReal: number): void {
    const g = this.over;
    const p = this.api.sim.player;
    const look = payFlashLook(services.save.data.settings.reducedFlashing);
    let w = 0;
    for (const fl of this.payFlashes) {
      fl.age += dtReal;
      const u = fl.age / PAY_FLASH;
      if (u >= 1) {
        fl.img?.destroy();
        continue;
      }
      this.payFlashes[w++] = fl;
      const k = 1 - u;
      if (fl.img) {
        const art = services.art.get(PAY_KEY);
        fl.img.setFrame(Math.min(art.frames - 1, Math.floor(u * art.frames)));
        fl.img.setScale((2 * (p.r * 1.4 + this.px(26))) / art.fw);
        fl.img.setAlpha(flashScale() * k);
        continue;
      }
      const r = this.px(10) + (p.r * 1.4 + this.px(16)) * Math.sqrt(u);
      g.fillStyle(ICE, look.glow * k * k);
      g.fillCircle(fl.x, fl.y, r);
      g.fillStyle(look.core, look.coreAlpha * k * k);
      g.fillCircle(fl.x, fl.y, r * 0.45);
    }
    this.payFlashes.length = w;
  }

  private drawLine(arc: Arc): void {
    if (arc.bait !== 0) {
      this.drawBait(arc);
      return;
    }
    const g = this.over;
    const f = this.fade;
    const warden = arc.owner !== 0;
    if (arc.phase === ArcPhase.Charge) {
      const k = clamp(arc.t / arc.charge, 0, 1);
      const flick = 0.6 + 0.4 * hash(arc.seed, 0, this.frame);
      const crawl = this.time * this.px(70) * (warden ? 1.4 : 1);
      const band = Math.max(arc.width * 2.2, this.px(7)) * (0.7 + 0.5 * k);
      g.lineStyle(band, HAZARD, (0.07 + 0.16 * k) * f);
      g.lineBetween(arc.ax, arc.ay, arc.bx, arc.by);
      this.dashed(
        arc.ax,
        arc.ay,
        arc.bx,
        arc.by,
        this.px(warden ? 2.6 : 2.2),
        (0.45 + 0.55 * k) * flick * f,
        crawl,
      );
      if (arc.shape === ArcShape.Line) {
        g.fillStyle(SEP, 0.7 * f);
        const gr = this.px(3) + arc.width * (0.6 + 1.2 * k);
        g.fillCircle(arc.ax, arc.ay, gr + this.px(1.5));
        g.fillCircle(arc.bx, arc.by, gr + this.px(1.5));
        g.fillStyle(HAZARD, (0.35 + 0.5 * k) * flick * f);
        g.fillCircle(arc.ax, arc.ay, gr);
        g.fillCircle(arc.bx, arc.by, gr);
      }
      return;
    }
    const fadeK = arc.phase === ArcPhase.Fade ? 1 - clamp(arc.t / arc.fade, 0, 1) : 1;
    const amp = Math.max(arc.width * 1.5, this.px(5));
    const alpha = fadeK * f;
    const rail = Math.max(arc.width * 0.8, this.px(2.4));
    g.lineStyle(rail + this.px(2), SEP, 0.75 * alpha);
    g.lineBetween(arc.ax, arc.ay, arc.bx, arc.by);
    g.lineStyle(rail, HAZARD, 0.95 * alpha);
    g.lineBetween(arc.ax, arc.ay, arc.bx, arc.by);
    this.jagged(arc.ax, arc.ay, arc.bx, arc.by, arc.seed, amp, arc.width * 2.6, HOT, 0.22 * alpha);
    this.jagged(
      arc.ax,
      arc.ay,
      arc.bx,
      arc.by,
      arc.seed,
      amp,
      Math.max(arc.width * 0.7, this.px(2.2)),
      WHITE,
      alpha,
    );
    if (arc.phase === ArcPhase.Fire) {
      this.jagged(
        arc.ax,
        arc.ay,
        arc.bx,
        arc.by,
        arc.seed + 11,
        amp * 1.6,
        this.px(1.1),
        HOT,
        0.7 * alpha,
      );
    }
  }

  private ringPoint(arc: Arc, ang: number, off: number): [number, number] {
    const r = arc.radius + off;
    return [arc.cx + Math.cos(ang) * r, arc.cy + Math.sin(ang) * r];
  }

  private ringPath(arc: Arc, width: number, color: number, alpha: number, amp: number): void {
    const span = TAU - arc.gapHalf * 2;
    const start = arc.gapAngle + arc.gapHalf;
    const seg = Math.max(this.px(14), 12);
    const n = clamp(Math.ceil((span * arc.radius) / seg), 8, 220);
    const g = this.over;
    g.lineStyle(width, color, alpha);
    g.beginPath();
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const edge = Math.min(1, Math.min(i, n - i) / 3);
      const off = amp > 0 ? (hash(arc.seed, i, this.frame) * 2 - 1) * amp * edge : 0;
      const [x, y] = this.ringPoint(arc, start + span * u, off);
      if (i === 0) {
        g.moveTo(x, y);
      } else {
        g.lineTo(x, y);
      }
    }
    g.strokePath();
  }

  private drawPosts(arc: Arc): void {
    const g = this.over;
    const f = this.fade * (arc.phase === ArcPhase.Fade ? 1 - clamp(arc.t / arc.fade, 0, 1) : 1);
    const p = this.api.sim.player;
    const clear = laneClearance(p.r, arc.width);
    const channel = arc.gapHalf - Math.asin(clamp(clear / Math.max(arc.radius, 1), 0, 1));
    const open = channel > 0.01;
    const half = open ? channel : 0;
    const post = this.px(16) + arc.width;
    for (const side of [-1, 1]) {
      const ang = arc.gapAngle + side * half;
      const [ix, iy] = this.ringPoint(arc, ang, -post);
      const [ox, oy] = this.ringPoint(arc, ang, post);
      g.lineStyle(this.px(5.5), SEP, 0.85 * f);
      g.lineBetween(ix, iy, ox, oy);
      g.lineStyle(this.px(2.6), SAFE, (open ? 0.95 : 0.35) * f);
      g.lineBetween(ix, iy, ox, oy);
      const [ex, ey] = this.ringPoint(arc, arc.gapAngle + side * arc.gapHalf, 0);
      g.fillStyle(SEP, 0.8 * f);
      g.fillCircle(ex, ey, arc.width * 0.9 + this.px(3));
      g.fillStyle(HAZARD, 0.95 * f);
      g.fillCircle(ex, ey, arc.width * 0.9 + this.px(1.5));
    }
    if (!open) {
      return;
    }
    const c = Math.cos(arc.gapAngle);
    const s = Math.sin(arc.gapAngle);
    const size = this.px(9);
    const beat = (this.time * 1.6) % 1;
    for (let i = 0; i < 2; i++) {
      const off = (i - 0.5) * size * 1.4 + beat * size * 0.6;
      const [tx, ty] = this.ringPoint(arc, arc.gapAngle, off + size * 0.5);
      const bx = tx - c * size;
      const by = ty - s * size;
      const a = (0.85 - 0.35 * i) * f;
      g.lineStyle(this.px(2.4), SAFE, a);
      g.lineBetween(bx - s * size * 0.8, by + c * size * 0.8, tx, ty);
      g.lineBetween(bx + s * size * 0.8, by - c * size * 0.8, tx, ty);
    }
  }

  private drawLane(): void {
    const sim = this.api.sim;
    const w = wardenOf(sim.boss);
    const arena = this.arena;
    if (!w || !w.lane || !arena) {
      return;
    }
    let charging = 0;
    let fired = Number.POSITIVE_INFINITY;
    for (const id of w.laneArcs) {
      const arc = arena.arcs.get(id);
      if (!arc) {
        continue;
      }
      if (arc.phase === ArcPhase.Charge) {
        charging++;
      } else if (arc.phase === ArcPhase.Fire) {
        fired = Math.min(fired, arc.t);
      }
    }
    const k = charging > 0 && fired === Number.POSITIVE_INFINITY ? 1 : clamp(1 - fired / 0.5, 0, 1);
    if (k <= 0) {
      return;
    }
    const g = this.over;
    const path = w.lane.path;
    const gap = this.px(12);
    const crawl = (this.time * this.px(40)) % gap;
    let carry = gap - crawl;
    const a = 0.75 * k * this.fade;
    for (let i = 1; i < path.length; i++) {
      const p0 = path[i - 1];
      const p1 = path[i];
      const L = len(p1.x - p0.x, p1.y - p0.y);
      let s = carry;
      while (s < L) {
        const t = s / L;
        const x = p0.x + (p1.x - p0.x) * t;
        const y = p0.y + (p1.y - p0.y) * t;
        g.fillStyle(SEP, a * 0.8);
        g.fillCircle(x, y, this.px(3.2));
        g.fillStyle(SAFE, a);
        g.fillCircle(x, y, this.px(2));
        s += gap;
      }
      carry = s - L;
    }
    for (const stop of w.lane.stops) {
      g.lineStyle(this.px(2), SAFE, a);
      g.strokeCircle(stop.x, stop.y, this.px(7));
    }
  }

  private drawRing(arc: Arc): void {
    const g = this.over;
    const f = this.fade;
    this.drawPosts(arc);
    if (arc.phase === ArcPhase.Charge) {
      const k = clamp(arc.t / arc.charge, 0, 1);
      const flick = 0.6 + 0.4 * hash(arc.seed, 0, this.frame);
      const band = Math.max(arc.width * 2.2, this.px(8)) * (0.7 + 0.5 * k);
      this.ringPath(arc, band, HAZARD, (0.07 + 0.16 * k) * f, 0);
      const span = TAU - arc.gapHalf * 2;
      const start = arc.gapAngle + arc.gapHalf;
      const dash = this.px(10);
      const steps = clamp(Math.floor((span * arc.radius) / (dash * 1.7)), 12, 260);
      const crawl = (this.time * 0.25) % 1;
      for (let i = 0; i < steps; i++) {
        const u0 = (i + crawl) / steps;
        const u1 = u0 + 1 / (steps * 1.7);
        if (u1 > 1) {
          continue;
        }
        const [ax, ay] = this.ringPoint(arc, start + span * u0, 0);
        const [bx, by] = this.ringPoint(arc, start + span * u1, 0);
        g.lineStyle(this.px(2.6), i % 2 === 0 ? HAZARD : SEP, (0.45 + 0.55 * k) * flick * f);
        g.lineBetween(ax, ay, bx, by);
      }
      return;
    }
    const fadeK = arc.phase === ArcPhase.Fade ? 1 - clamp(arc.t / arc.fade, 0, 1) : 1;
    const amp = Math.max(arc.width * 1.2, this.px(4));
    const a = fadeK * f;
    const rail = Math.max(arc.width * 0.8, this.px(2.4));
    this.ringPath(arc, rail + this.px(2), SEP, 0.75 * a, 0);
    this.ringPath(arc, rail, HAZARD, 0.95 * a, 0);
    this.ringPath(arc, arc.width * 2.6, HOT, 0.22 * a, amp);
    this.ringPath(arc, Math.max(arc.width * 0.7, this.px(2.2)), WHITE, a, amp);
  }

  private drawWarden(): void {
    const sim = this.api.sim;
    const c = sim.bossCreature();
    if (!c || !c.alive || c.species.id !== "warden" || c.telegraph <= 0) {
      return;
    }
    const kind = c.telegraphKind;
    if (kind !== WARDEN_TELEGRAPH.spokes && kind !== WARDEN_TELEGRAPH.rings) {
      return;
    }
    const k = 1 - clamp(c.telegraph / WARDEN.castTelegraph, 0, 1);
    const color = kind === WARDEN_TELEGRAPH.spokes ? CYAN : PINK;
    const g = this.over;
    for (let i = 0; i < 3; i++) {
      const t = (k + i / 3) % 1;
      const r = c.r * (2.4 - 1.3 * t);
      g.lineStyle(this.px(2) + c.r * 0.04 * t, color, 0.15 + 0.55 * t);
      g.strokeCircle(c.x, c.y, r);
    }
    for (let i = 0; i < 6; i++) {
      const a0 = hash(c.id, i, this.frame) * TAU;
      const a1 = a0 + 0.5 + hash(c.id, i + 9, this.frame) * 0.8;
      const r0 = c.r * (1.02 + 0.1 * hash(c.id, i + 3, this.frame));
      this.jagged(
        c.x + Math.cos(a0) * r0,
        c.y + Math.sin(a0) * r0,
        c.x + Math.cos(a1) * c.r * 1.25,
        c.y + Math.sin(a1) * c.r * 1.25,
        c.id + i,
        c.r * 0.08,
        this.px(1.6),
        i % 2 === 0 ? WHITE : color,
        0.4 + 0.5 * k,
      );
    }
  }

  private drawBolts(dtReal: number): void {
    let w = 0;
    for (const b of this.bolts) {
      b.age += dtReal;
      const t = b.age - b.delay;
      if (t > b.life) {
        continue;
      }
      if (t >= 0) {
        const k = 1 - t / b.life;
        const amp = Math.max(b.width * 1.8, this.px(6));
        this.jagged(b.ax, b.ay, b.bx, b.by, b.seed, amp, b.width * 2.8, HOT, 0.25 * k);
        this.jagged(
          b.ax,
          b.ay,
          b.bx,
          b.by,
          b.seed,
          amp,
          Math.max(b.width, this.px(2.4)),
          HAZARD,
          k,
        );
        this.jagged(
          b.ax,
          b.ay,
          b.bx,
          b.by,
          b.seed,
          amp,
          Math.max(b.width * 0.4, this.px(1.4)),
          WHITE,
          k,
        );
      }
      this.bolts[w++] = b;
    }
    this.bolts.length = w;
  }

  private nearArc(arc: Arc): number {
    const p = this.api.sim.player;
    const v = this.api.view();
    const screen = Math.max(v.w, v.h);
    const d = arcContact(arc, p.x, p.y).d;
    return clamp(1 - d / (screen * 0.85), 0, 1);
  }

  private labelPractice(view: ViewRect, arc: Arc): void {
    this.practiced = true;
    const vx = view.x + view.w / 2;
    const vy = view.y + view.h / 2;
    const dx = arc.bx - arc.ax;
    const dy = arc.by - arc.ay;
    const k = clamp(
      ((vx - arc.ax) * dx + (vy - arc.ay) * dy) / Math.max(dx * dx + dy * dy, 1),
      0,
      1,
    );
    const bx = view.w * PRACTICE.band;
    const by = view.h * PRACTICE.band;
    const x = clamp(arc.ax + dx * k, view.x + bx, view.x + view.w - bx);
    const y = clamp(arc.ay + dy * k, view.y + by, view.y + view.h - by);
    hud().popText(x, y, PRACTICE.text, HOT);
  }

  private stopCharges(): void {
    for (const [id, handle] of this.charges) {
      const arc = this.arena?.arcs.get(id);
      if (!arc || arc.phase !== ArcPhase.Charge) {
        handle.stop();
        this.charges.delete(id);
      }
    }
  }

  private onCharge(arc: Arc): void {
    const near = this.nearArc(arc);
    if (near <= 0) {
      return;
    }
    const warden = arc.owner !== 0;
    const handle = services.audio.play("sfx.arc.charge", {
      volume: (warden ? 0.6 : 0.25) + 0.5 * near,
      rate: 1,
      jitter: 0,
      endIn: arc.charge - arc.t,
    });
    if (handle) {
      this.charges.set(arc.id, handle);
    }
    services.audio.dipMusic(0.25 * near, 0.5);
  }

  private onFire(arc: Arc): void {
    this.charges.get(arc.id)?.stop();
    this.charges.delete(arc.id);
    const near = this.nearArc(arc);
    if (near <= 0) {
      return;
    }
    const warden = arc.owner !== 0;
    services.audio.play("sfx.arc.zap", {
      volume: (warden ? 0.55 : 0.3) + 0.5 * near,
      rate: warden ? 0.85 : 1,
      jitter: 0.08,
    });
    services.audio.dipMusic(0.4 * near, 0.2);
    this.api.cam.addTrauma((warden ? 0.22 : 0.12) * near * near);
    if (near > 0.75) {
      haptic(8);
    }
    const parts = warden ? 4 : 7;
    for (let i = 0; i < parts; i++) {
      let x: number;
      let y: number;
      if (arc.shape === ArcShape.Ring) {
        let a = Math.random() * TAU;
        if (
          Math.abs(Math.atan2(Math.sin(a - arc.gapAngle), Math.cos(a - arc.gapAngle))) < arc.gapHalf
        ) {
          a += Math.PI;
        }
        x = arc.cx + Math.cos(a) * arc.radius;
        y = arc.cy + Math.sin(a) * arc.radius;
      } else {
        const u = Math.random();
        x = arc.ax + (arc.bx - arc.ax) * u;
        y = arc.ay + (arc.by - arc.ay) * u;
      }
      this.api.particles.burst(
        x,
        y,
        3,
        [WHITE, HOT, HAZARD],
        120 + arc.width * 10,
        this.px(2),
        0.28,
        {
          additive: true,
          stretch: 0.012,
          tex: "fx.line",
          drag: 5,
        },
      );
    }
  }

  private cascade(x: number, y: number, screens: number, width: number, stagger: number): void {
    const sim = this.api.sim;
    const v = this.api.view();
    const reach = Math.max(v.w, v.h) * screens;
    const nodes: Array<Creature> = [];
    for (const c of sim.creatures) {
      if (c.alive && c.species.behavior === "arclink" && len(c.x - x, c.y - y) < reach) {
        nodes.push(c);
      }
    }
    nodes.sort((a, b) => len(a.x - x, a.y - y) - len(b.x - x, b.y - y));
    nodes.slice(0, 7).forEach((n, i) => {
      this.bolts.push({
        ax: x,
        ay: y,
        bx: n.x,
        by: n.y,
        delay: i * stagger,
        life: 0.42,
        age: 0,
        seed: Math.random() * 1000,
        width,
      });
    });
    this.arena?.forEachLink((a, b) => {
      if (!a.alive || !b.alive) {
        return;
      }
      const d = Math.min(len(a.x - x, a.y - y), len(b.x - x, b.y - y));
      if (d > reach) {
        return;
      }
      this.bolts.push({
        ax: a.x,
        ay: a.y,
        bx: b.x,
        by: b.y,
        delay: 0.12 + d / 1400,
        life: 0.38,
        age: 0,
        seed: Math.random() * 1000,
        width: width * 0.8,
      });
    });
    const scene = this.api.scene;
    for (let i = 0; i < 4; i++) {
      scene.time.delayedCall(i * stagger * 1000 + 40, () => {
        services.audio.play("sfx.arc.zap", { volume: 0.7, rate: 0.75 + i * 0.12, jitter: 0.05 });
      });
    }
  }

  private intro(x: number, y: number): void {
    const api = this.api;
    const def = bossDef("warden");
    run.bossName = def.title;
    const cam = api.cam;
    const scene = api.scene;
    cam.overrideX = x;
    cam.overrideY = y;
    cam.overrideZoom = cam.zoom * 0.72;
    scene.tweens.add({ targets: cam, overrideBlend: 1, duration: 900, ease: "Cubic.Out" });
    scene.tweens.add({ targets: api.slowmo, v: 0.18, duration: 300 });
    api.flash(0.4, ICE);
    api.ca.v = 0.022;
    this.cascade(x, y, 1.8, 7, 0.09);
    scene.time.delayedCall(450, () => hud().bossCard(def.title, def.subtitle, VIOLET));
    scene.time.delayedCall(550, () => {
      services.audio.play("sfx.apex.roar", { rate: 0.82 });
      cam.addTrauma(0.85);
      haptic([60, 40, 90]);
      const b = api.sim.bossCreature();
      const bx = b?.x ?? x;
      const by = b?.y ?? y;
      const br = b?.r ?? WARDEN.radius;
      api.rings.add({
        x: bx,
        y: by,
        r0: br,
        r1: br * 6,
        width: br * 0.14,
        color: CYAN,
        alpha: 0.9,
        life: 0.9,
      });
      api.particles.burst(bx, by, 50, WARDEN_COLORS, 360, Math.max(3, br * 0.05), 1.1, { drag: 2 });
    });
    scene.time.delayedCall(1500, () => {
      const b = api.sim.bossCreature();
      api.flash(0.28, CYAN);
      api.ca.v = 0.018;
      cam.addTrauma(0.5);
      this.cascade(b?.x ?? x, b?.y ?? y, 2.2, 8, 0.07);
    });
    const tracker = scene.time.addEvent({
      delay: 16,
      loop: true,
      callback: () => {
        const b = api.sim.bossCreature();
        if (b) {
          cam.overrideX = b.x;
          cam.overrideY = b.y;
        }
      },
    });
    scene.time.delayedCall(3300, () => {
      tracker.remove();
      scene.tweens.add({ targets: cam, overrideBlend: 0, duration: 900, ease: "Cubic.InOut" });
      scene.tweens.add({ targets: api.slowmo, v: 1, duration: 600 });
      scene.tweens.add({ targets: run, letterbox: 0, duration: 700, ease: "Cubic.In" });
      services.audio.music("music.apex", 0.6);
    });
  }

  private finale(x: number, y: number, r: number): void {
    const api = this.api;
    const scene = api.scene;
    api.ca.v = 0.035;
    this.cascade(x, y, 2.6, 10, 0.06);
    api.particles.burst(x, y, 90, WARDEN_COLORS, 520, Math.max(3, r * 0.08), 2.4, { drag: 1.1 });
    api.particles.burst(x, y, 40, [WHITE, CYAN], 700, Math.max(2, r * 0.05), 1.2, {
      additive: true,
      stretch: 0.02,
      tex: "fx.line",
      drag: 1.5,
    });
    for (let i = 0; i < 3; i++) {
      scene.time.delayedCall(260 + i * 380, () => {
        api.flash(0.5 - i * 0.1, i % 2 === 0 ? ICE : 0xff_d8_ff);
        api.cam.addTrauma(0.6);
        api.rings.add({
          x,
          y,
          r0: r,
          r1: r * (6 + i * 3),
          width: r * 0.12,
          color: i % 2 === 0 ? CYAN : PINK,
          alpha: 0.85,
          life: 0.8,
        });
        this.cascade(x, y, 2.6, 8, 0.05);
      });
    }
  }

  private wardenZapped(e: Extract<SimEvent, { type: "bossShrink" }>): void {
    const api = this.api;
    const b = api.sim.bossCreature();
    const bx = b?.x ?? e.x;
    const by = b?.y ?? e.y;
    services.audio.play("sfx.apex.shrink");
    if (services.audio.has("sfx.warden.pay")) {
      services.audio.play("sfx.warden.pay", { jitter: 0 });
    } else {
      services.audio.play("sfx.arc.zap", { volume: 1, rate: 0.78 });
    }
    api.cam.addTrauma(0.5);
    api.cam.addPunch(0.03);
    api.hitStop(60);
    let img: Phaser.GameObjects.Image | null = null;
    if (services.art.has(PAY_KEY)) {
      const art = services.art.get(PAY_KEY);
      img = api.scene.add.image(e.x, e.y, art.tex, 0).setOrigin(art.originX, art.originY);
      img.setBlendMode(Phaser.BlendModes.ADD).setDepth(1500.5);
      api.layer.add(img);
    }
    this.payFlashes.push({ x: e.x, y: e.y, age: 0, img });
    api.ca.v = Math.max(api.ca.v, 0.012);
    api.rings.add({
      x: bx,
      y: by,
      r0: e.r,
      r1: e.r * 1.6,
      width: e.r * 0.09,
      color: CYAN,
      alpha: 0.9,
      life: 0.45,
    });
    api.particles.burst(e.x, e.y, 30, WARDEN_COLORS, 260, 4, 0.7);
    api.particles.burst(e.x, e.y, 14, [WHITE, CYAN], 340, this.px(2.5), 0.4, {
      additive: true,
      stretch: 0.014,
      tex: "fx.line",
      drag: 4,
    });
    for (let i = 0; i < 4; i++) {
      const a = Math.random() * TAU;
      this.bolts.push({
        ax: e.x,
        ay: e.y,
        bx: bx + Math.cos(a) * e.r * 1.1,
        by: by + Math.sin(a) * e.r * 1.1,
        delay: i * 0.03,
        life: 0.25,
        age: 0,
        seed: Math.random() * 1000,
        width: 5,
      });
    }
    hud().bossDrain(e.x, e.y, e.self ?? false);
    this.zapsShown++;
    if (this.zapsShown === 1) {
      hud().callout("LIGHTNING SHRINKS IT!", CYAN, 0.9, "flip");
    } else {
      hud().popText(e.x, e.y, "ZAP!", ICE);
    }
    haptic([25, 20, 25]);
  }

  handle(e: SimEvent): boolean {
    switch (e.type) {
      case "bossSpawn":
        this.intro(e.x, e.y);
        return true;
      case "attackLock": {
        const cue = wardenOf(this.api.sim.boss)?.crossCue();
        if (cue && services.audio.has("sfx.warden.lock")) {
          services.audio.play("sfx.warden.lock", { volume: cue.first ? 1 : 0.7, jitter: 0 });
        }
        return false;
      }
      case "bossShrink": {
        const b = this.api.sim.bossCreature();
        if (b && b.id === e.id && b.species.id === "warden") {
          this.wardenZapped(e);
          return true;
        }
        return false;
      }
      case "bossDevour":
        this.finale(e.x, e.y, e.r);
        return false;
      case "shrink":
        if (e.source === "arc" && e.amount < 1) {
          this.api.particles.burst(e.x, e.y, 8, [WHITE, CYAN, ICE], 160, this.px(2), 0.3, {
            additive: true,
            stretch: 0.012,
            tex: "fx.line",
            drag: 5,
          });
        }
        return false;
      case "hit":
        if (e.byId === 0) {
          this.api.particles.burst(e.x, e.y, 16, [WHITE, CYAN, HAZARD], 260, this.px(2.5), 0.4, {
            additive: true,
            stretch: 0.014,
            tex: "fx.line",
            drag: 4,
          });
          services.audio.play("sfx.arc.zap", { volume: 0.9, rate: 1.15 });
        }
        return false;
      default:
        return false;
    }
  }
}
