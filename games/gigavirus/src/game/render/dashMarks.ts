import type Phaser from "phaser";
import type { SimEvent } from "../../sim/events.ts";
import type { Sim } from "../../sim/sim.ts";
import type { DashPlan } from "../../sim/types.ts";
import { services } from "../services.ts";
import type { PlayHandle } from "../audio/audio.ts";

/** The aim marks' tile on a phone, in CSS pixels: 12 for the notch and the pass hoop, 16 for the deflect stop. */
const MARK_CSS = 12;
const STOP_CSS = 16;
/** Above the creatures, so a rim mark reads over the body it marks. */
const MARK_DEPTH = 9100;

/**
 * The DASH outcome reads: Bond's notch on the one host this DASH would take, Lysis Wake's landing ring or
 * deflect bar, the drain tether while attached, and the one-shot release, pass and deflect effects.
 */
export class DashMarks {
  private readonly notch: Phaser.GameObjects.Sprite;
  private readonly landing: Phaser.GameObjects.Sprite;
  private readonly tether: Phaser.GameObjects.TileSprite | null;
  private drain: PlayHandle | null = null;
  plan: DashPlan | null = null;
  /** The barb or stop drawn this frame (world centre and half-size), or null. */
  mark: { x: number; y: number; r: number } | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly layer: Phaser.GameObjects.Layer,
  ) {
    const notch = services.art.get("fx.bond.notch");
    const landing = services.art.get("fx.lysis.landing");
    this.notch = scene.add.sprite(0, 0, notch.tex, 0).setDepth(MARK_DEPTH).setVisible(false);
    this.landing = scene.add.sprite(0, 0, landing.tex, 0).setDepth(MARK_DEPTH).setVisible(false);
    layer.add([this.notch, this.landing]);
    if (services.art.has("fx.leech.tether")) {
      const info = services.art.get("fx.leech.tether");
      this.tether = scene.add.tileSprite(0, 0, info.fw, info.fh, info.tex, 0).setVisible(false);
      this.tether.setOrigin(0, 0.5).setDepth(MARK_DEPTH - 1);
      layer.add(this.tether);
    } else {
      this.tether = null;
    }
  }

  private oneShot(
    key: string,
    x: number,
    y: number,
    rotation: number,
    cssW: number,
    toWorld: number,
  ): void {
    if (!services.art.has(key)) {
      return;
    }
    const info = services.art.get(key);
    const s = this.scene.add.sprite(x, y, info.tex, 0).setRotation(rotation);
    s.setScale((cssW * toWorld) / info.fw);
    this.layer.add(s);
    if (info.anim) {
      s.play(info.anim);
      s.once("animationcomplete", () => s.destroy());
    } else {
      this.scene.time.delayedCall(250, () => s.destroy());
    }
  }

  onEvent(e: SimEvent, sim: Sim, toWorld: number): void {
    const p = sim.player;
    switch (e.type) {
      case "latch":
        services.audio.play("sfx.leech.attach");
        this.stopDrain();
        this.drain = services.audio.play("sfx.leech.drain");
        break;
      case "unlatch":
        this.stopDrain();
        services.audio.play("sfx.leech.release");
        this.oneShot("fx.leech.release", e.x, e.y, 0, Math.max(24, (p.r * 2.2) / toWorld), toWorld);
        break;
      case "lysisWake": {
        const c = sim.creatureById(e.id);
        services.audio.play("sfx.lysis.pass");
        const ang = Math.atan2(e.ly - e.y, e.lx - e.x);
        const w = c ? (c.r * 2.4) / toWorld : 48;
        this.oneShot("fx.lysis.pass", c?.x ?? e.x, c?.y ?? e.y, ang, w, toWorld);
        break;
      }
      case "lysisDeflect":
        services.audio.play("sfx.lysis.deflect");
        this.oneShot("fx.lysis.deflect", e.x, e.y, 0, Math.max(24, (p.r * 2) / toWorld), toWorld);
        break;
      case "dashBrake":
        if (e.promised === "bond") {
          services.audio.play("sfx.leech.release");
          this.oneShot(
            "fx.leech.release",
            e.x,
            e.y,
            0,
            Math.max(24, (p.r * 2.2) / toWorld),
            toWorld,
          );
        } else {
          services.audio.play("sfx.lysis.deflect");
          this.oneShot("fx.lysis.deflect", e.x, e.y, 0, Math.max(24, (p.r * 2) / toWorld), toWorld);
        }
        break;
      default:
        break;
    }
  }

  private stopDrain(): void {
    this.drain?.stop();
    this.drain = null;
  }

  clear(): void {
    this.stopDrain();
    this.notch.setVisible(false);
    this.landing.setVisible(false);
    this.tether?.setVisible(false);
  }

  /** Places a mark tile `css` CSS pixels across, its +X facing `angle`. */
  private place(
    s: Phaser.GameObjects.Sprite,
    frame: number,
    x: number,
    y: number,
    angle: number,
    css: number,
    toWorld: number,
  ): void {
    s.setVisible(true).setFrame(frame).setPosition(x, y).setRotation(angle);
    s.setScale((css * toWorld) / s.frame.width);
    if (s === this.notch || frame === 1) {
      this.mark = { x, y, r: (css / 2) * toWorld };
    }
  }

  /** `toWorld` is world units per CSS pixel. */
  update(sim: Sim, toWorld: number, visible: boolean): void {
    this.mark = null;
    this.notch.setVisible(false);
    this.landing.setVisible(false);
    this.plan = visible ? sim.shown : null;
    const p = sim.player;
    const host = sim.mut.latchId !== 0 ? sim.creatureById(sim.mut.latchId) : undefined;
    if (this.tether) {
      if (visible && host) {
        const dx = p.x - host.x;
        const dy = p.y - host.y;
        const d = Math.hypot(dx, dy) || 1;
        const sx = host.x + (dx / d) * host.r * 0.9;
        const sy = host.y + (dy / d) * host.r * 0.9;
        const length = Math.max(1, d - host.r * 0.9 - p.r * 0.6);
        const scale = (8 * toWorld) / this.tether.height;
        this.tether.setVisible(true).setPosition(sx, sy).setRotation(Math.atan2(dy, dx));
        this.tether.setSize(length / scale, this.tether.height).setScale(scale);
        this.tether.tilePositionX -= 0.6;
      } else {
        this.tether.setVisible(false);
      }
    }
    if (!this.drain && host) {
      this.drain = services.audio.play("sfx.leech.drain");
    } else if (this.drain && !host) {
      this.stopDrain();
    }
    if (visible && host) {
      const a = Math.atan2(p.y - host.y, p.x - host.x);
      const half = (MARK_CSS / 2) * toWorld;
      const rim = host.r + half;
      this.place(
        this.notch,
        1,
        host.x + Math.cos(a) * rim,
        host.y + Math.sin(a) * rim,
        a + Math.PI,
        MARK_CSS,
        toWorld,
      );
      return;
    }
    const plan = this.plan;
    if (!plan) {
      return;
    }
    if (plan.kind === "pass") {
      this.place(this.landing, 0, plan.x, plan.y, Math.atan2(plan.ay, plan.ax), MARK_CSS, toWorld);
      return;
    }
    const c = sim.creatureById(plan.id);
    if (!c) {
      return;
    }
    const a = Math.atan2(plan.y - c.y, plan.x - c.x);
    const css = plan.kind === "bond" ? MARK_CSS : STOP_CSS;
    const rim = c.r + (css / 2) * toWorld;
    const x = c.x + Math.cos(a) * rim;
    const y = c.y + Math.sin(a) * rim;
    if (plan.kind === "bond") {
      this.place(this.notch, 0, x, y, a + Math.PI, css, toWorld);
    } else {
      this.place(this.landing, 1, x, y, a + Math.PI, css, toWorld);
    }
  }
}
