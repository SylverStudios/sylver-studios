import Phaser from "phaser";
import type { SimEvent } from "../../sim/events.ts";
import type { Sim } from "../../sim/sim.ts";
import { services } from "../services.ts";
import {
  CUE_MARGIN,
  CUE_POP,
  CUE_PX,
  CUE_REACH,
  RAIL_PX,
  cueMetrics,
  placeCue,
} from "../ui/cuePlace.ts";
import type { CueSpot } from "../ui/cuePlace.ts";
import type { Box } from "../ui/fitPlan.ts";
import type { Disk } from "../ui/threatCard.ts";

/** Under threat marks (55), ripples (54) and every body, so a host never covers a warning. */
const HOST_DEPTH = 50;
/** The off-screen cue: over most bodies (1000 less their radius), under every tell (above 1000). */
const CUE_DEPTH = 990;
/** Pale lilac and near white: never a tier colour, amber, danger red or food aqua. */
const HUSK = 0x3a_1a_4e;
const SHELL = 0xc8_a0_e0;
const SEED = 0xe8_c8_ff;
const PETAL = 0xff_c8_f6;
const CORE = 0xff_f4_fb;
const INK = 0x14_06_1c;
const PETALS = 6;
const DASHES = 8;
const PLANT_S = 0.3;
const RIPEN_S = 0.5;
const CASH_S = 0.35;
const CUE_INSET = RAIL_PX + CUE_MARGIN + CUE_PX * CUE_REACH;

/** What the cue keeps clear of, in screen px: the HUD's boxes, and the live touch controls and swimmer as disks. */
export interface CueKeep {
  avoid: ReadonlyArray<Box>;
  zones: ReadonlyArray<Disk>;
}

interface Ring {
  x: number;
  y: number;
  r0: number;
  r1: number;
  life: number;
  span: number;
  color: number;
}

/** Lysogeny's own plant (one of two takes), opening and cash-in sounds at their manifest gains; a settle is silent. */
export function lysogenySound(e: SimEvent): void {
  const audio = services.audio;
  if (e.type === "hostPlant") {
    audio.play("sfx.lysogeny.plant");
  } else if (e.type === "hostOpen") {
    audio.play("sfx.lysogeny.ripen");
  } else if (e.type === "hostCash") {
    audio.play("sfx.lysogeny.cash");
  }
}

/**
 * Lysogeny on the field, all code-drawn: an unripe host (or a ripe one you have not yet swum clear of) is a dark husk
 * in a dashed lilac shell around a small seed, breathing slowly; once ripe and clear it opens into the flower: six
 * bright petals around a white core in a solid ring that beats, with a soft glow. Opening rings out once; while an open
 * flower is off screen, a small flower with an open chevron sits inside the screen edge toward it, wholly clear of the
 * edge rail, the HUD and the live touch controls.
 */
export class LysogenyFx {
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly cue: Phaser.GameObjects.Graphics;
  private readonly glow: Phaser.GameObjects.Image;
  private readonly rings: Array<Ring> = [];
  private cuePop = 0;
  /** Where the cue sat last frame, in screen px; cleared whenever the cue is not shown. */
  private cueLast: CueSpot | undefined;
  private fade: { x: number; y: number; r: number; life: number } | null = null;

  constructor(scene: Phaser.Scene, layer: Phaser.GameObjects.Layer) {
    this.glow = scene.add
      .image(0, 0, "fx.glow")
      .setDepth(HOST_DEPTH - 0.1)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(PETAL)
      .setVisible(false);
    this.g = scene.add.graphics().setDepth(HOST_DEPTH);
    this.cue = scene.add.graphics().setDepth(CUE_DEPTH);
    layer.add([this.glow, this.g, this.cue]);
  }

  onEvent(e: SimEvent, sim: Sim): void {
    const r = Math.max(sim.host.r, sim.player.r * 0.45);
    if (e.type === "hostPlant") {
      this.rings.push({
        x: e.x,
        y: e.y,
        r0: e.r * 2.2,
        r1: e.r * 0.8,
        life: PLANT_S,
        span: PLANT_S,
        color: SHELL,
      });
    } else if (e.type === "hostOpen") {
      this.rings.push({
        x: e.x,
        y: e.y,
        r0: r,
        r1: r * 3.2,
        life: RIPEN_S,
        span: RIPEN_S,
        color: CORE,
      });
      this.cuePop = e.seen ? 0 : 1;
    } else if (e.type === "hostCash") {
      this.rings.push({
        x: e.x,
        y: e.y,
        r0: r * 1.1,
        r1: r * 0.2,
        life: CASH_S,
        span: CASH_S,
        color: CORE,
      });
    } else if (e.type === "hostLost" || e.type === "hostSettle") {
      this.fade = { x: e.x, y: e.y, r, life: 0.4 };
    }
  }

  /** `px` is world units per CSS pixel. */
  update(sim: Sim, dt: number, visible: boolean, px: number, keep: () => CueKeep): void {
    const g = this.g;
    g.clear();
    this.cue.clear();
    this.glow.setVisible(false);
    this.cuePop = Math.max(0, this.cuePop - dt * 2.5);
    const t = sim.time;
    const h = sim.host;
    const line = Math.max(1, 1.5 * px);
    const shown = Math.max(h.r, sim.player.r * 0.45);
    const open = h.state === "ripe" && h.away;
    if (visible && h.state !== "none" && !open) {
      const R = shown * (1 + 0.04 * Math.sin(t * 7.5));
      g.fillStyle(HUSK, 0.6);
      g.fillCircle(h.x, h.y, R * 0.85);
      g.lineStyle(Math.max(1.5, 2.2 * px), SHELL, 0.9);
      for (let i = 0; i < DASHES; i++) {
        const a = (i / DASHES) * Math.PI * 2 + t * 0.4;
        g.beginPath();
        g.arc(h.x, h.y, R * 0.85, a, a + (Math.PI / DASHES) * 1.1);
        g.strokePath();
      }
      g.fillStyle(SEED, 0.9);
      g.fillCircle(h.x, h.y, Math.max(1.5 * px, R * 0.26));
    } else if (visible && open) {
      const beat = 0.5 + 0.5 * Math.sin(t * 15.7);
      const R = shown * (1.05 + 0.2 * beat);
      this.glow
        .setVisible(true)
        .setPosition(h.x, h.y)
        .setScale((R * 3.2) / 64)
        .setAlpha(0.35 + 0.2 * beat);
      g.lineStyle(Math.max(1.5, 2.5 * px), CORE, 0.95);
      g.strokeCircle(h.x, h.y, R);
      this.flower(g, h.x, h.y, R * 0.78, t);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const k = this.rings[i];
      k.life -= dt;
      if (k.life <= 0) {
        this.rings.splice(i, 1);
        continue;
      }
      if (visible) {
        const run = 1 - k.life / k.span;
        g.lineStyle(Math.max(1, 2 * px), k.color, 1 - run);
        g.strokeCircle(k.x, k.y, k.r0 + (k.r1 - k.r0) * run);
      }
    }
    if (this.fade) {
      const f = this.fade;
      f.life -= dt;
      if (f.life <= 0) {
        this.fade = null;
      } else if (visible) {
        g.lineStyle(line, SHELL, f.life / 0.4);
        g.strokeCircle(f.x, f.y, f.r * (1 - f.life));
      }
    }
    if (!(visible && open && this.edgeCue(sim, px, t, keep))) {
      this.cueLast = undefined;
    }
  }

  /** Six petals and a core: the ripe host's shape, also used small for the edge cue. */
  private flower(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, t: number): void {
    for (let i = 0; i < PETALS; i++) {
      const a = (i / PETALS) * Math.PI * 2 + t * 0.8;
      g.fillStyle(PETAL, 0.95);
      g.fillCircle(x + Math.cos(a) * r, y + Math.sin(a) * r, r * 0.38);
    }
    g.fillStyle(CORE, 1);
    g.fillCircle(x, y, r * 0.48);
  }

  /**
   * A ripe host you cannot see: its small flower on the line toward it, as near the screen edge as the whole cue (chevron
   * tip at full pop included) stays clear of the edge rail, the HUD and the live controls, and a chevron along the
   * swimmer's heading to it, wherever the cue had to sit. Whether it drew.
   */
  private edgeCue(sim: Sim, px: number, t: number, keep: () => CueKeep): boolean {
    const v = sim.view;
    const h = sim.host;
    const inset = CUE_INSET * px;
    if (
      h.x + h.r > v.x + inset * 0.5 &&
      h.x - h.r < v.x + v.w - inset * 0.5 &&
      h.y + h.r > v.y + inset * 0.5 &&
      h.y - h.r < v.y + v.h - inset * 0.5
    ) {
      return false;
    }
    const scr = v.screen;
    const k = scr ? scr.w / v.w : 1 / px;
    const dpr = scr?.dpr ?? 1;
    const sw = v.w * k;
    const sh = v.h * k;
    const { avoid, zones } = keep();
    const spot = placeCue({
      ...cueMetrics(dpr, scr?.safe.top ?? 0),
      view: { x: 0, y: 0, w: sw, h: sh },
      from: { x: sw / 2, y: sh / 2 },
      dx: h.x - (v.x + v.w / 2),
      dy: h.y - (v.y + v.h / 2),
      avoid,
      zones,
      last: this.cueLast,
    });
    if (!spot) {
      return false;
    }
    this.cueLast = spot;
    const x = v.x + spot.x / k;
    const y = v.y + spot.y / k;
    const p = sim.player;
    const a = Math.atan2(h.y - p.y, h.x - p.x);
    const s = CUE_PX * px * (1 + CUE_POP * this.cuePop) * (1 + 0.08 * Math.sin(t * 15.7));
    const c = this.cue;
    c.fillStyle(INK, 0.55);
    c.fillCircle(x, y, s * 1.9);
    this.flower(c, x, y, s, t);
    const tipX = x + Math.cos(a) * s * 3;
    const tipY = y + Math.sin(a) * s * 3;
    const bx = x + Math.cos(a) * s * 2;
    const by = y + Math.sin(a) * s * 2;
    const nx = -Math.sin(a) * s * 0.9;
    const ny = Math.cos(a) * s * 0.9;
    c.lineStyle(Math.max(1, 2 * px), CORE, 0.95);
    c.beginPath();
    c.moveTo(bx + nx, by + ny);
    c.lineTo(tipX, tipY);
    c.lineTo(bx - nx, by - ny);
    c.strokePath();
    return true;
  }
}
