import type Phaser from "phaser";
import type { SimEvent } from "../../sim/events.ts";
import type { Sim } from "../../sim/sim.ts";
import type { DashPlan } from "../../sim/types.ts";
import { services } from "../services.ts";
import type { PlayHandle } from "../audio/audio.ts";

/** Stand-ins for asset rows 37 (`fx.bond.notch`) and 38 (`fx.lysis.landing`): gold, never red or aqua. */
const MARK = 0xff_d2_5a;
/** The preview marks' size on a phone, in CSS pixels. */
const MARK_CSS = 10;
const LINE_CSS = 2;
/** Above the creatures, so a rim mark reads over the body it marks. */
const MARK_DEPTH = 9100;

/**
 * The DASH outcome reads: Bond's notch on the one host this DASH would take, Lysis Wake's landing ring or
 * deflect bar, the drain tether while attached, and the one-shot release, pass and deflect effects.
 */
export class DashMarks {
  private readonly marks: Phaser.GameObjects.Graphics;
  private readonly tether: Phaser.GameObjects.TileSprite | null;
  private drain: PlayHandle | null = null;
  plan: DashPlan | null = null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly layer: Phaser.GameObjects.Layer,
  ) {
    this.marks = scene.add.graphics().setDepth(MARK_DEPTH);
    layer.add(this.marks);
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
    this.marks.clear();
    this.tether?.setVisible(false);
  }

  /** `toWorld` is world units per CSS pixel. */
  update(sim: Sim, toWorld: number, visible: boolean): void {
    const g = this.marks;
    g.clear();
    this.plan = visible ? sim.dashPreview() : null;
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
    const plan = this.plan;
    if (!plan) {
      return;
    }
    const size = MARK_CSS * toWorld;
    const line = LINE_CSS * toWorld;
    const c = sim.creatureById(plan.id);
    g.lineStyle(line, MARK, 0.95);
    if (plan.kind === "pass") {
      g.strokeCircle(plan.x, plan.y, Math.max(size * 0.5, p.r * 0.6));
      return;
    }
    if (!c) {
      return;
    }
    const a = Math.atan2(plan.y - c.y, plan.x - c.x);
    const ux = Math.cos(a);
    const uy = Math.sin(a);
    const tx = -uy;
    const ty = ux;
    const ox = plan.x + ux * line;
    const oy = plan.y + uy * line;
    if (plan.kind === "bond") {
      g.lineStyle(line * 1.5, MARK, 0.95);
      g.beginPath();
      g.moveTo(ox + ux * size + tx * size, oy + uy * size + ty * size);
      g.lineTo(ox, oy);
      g.lineTo(ox + ux * size - tx * size, oy + uy * size - ty * size);
      g.strokePath();
    } else {
      g.lineStyle(line * 1.5, MARK, 0.95);
      g.lineBetween(
        ox + tx * size * 1.3,
        oy + ty * size * 1.3,
        ox - tx * size * 1.3,
        oy - ty * size * 1.3,
      );
    }
  }
}
