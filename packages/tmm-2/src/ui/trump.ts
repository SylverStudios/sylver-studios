import Phaser from "phaser";
import { PALETTE, SHEETS, TRUMP_FRAMES } from "../art/art.ts";
import { DEPTH } from "../juice/juice.ts";
import type { Point } from "../juice/juice.ts";
import { Spring } from "../juice/spring.ts";
import type { Rect } from "../layout.ts";

type Pose = keyof typeof TRUMP_FRAMES;

/** The trust fund himself. Squashes from the feet, leans away from pokes and gets giddy with speed. */
export class Trump {
  /** 0 when bored, 1 when being clicked as fast as a person can click. */
  excitement = 0;
  readonly zone: Phaser.GameObjects.Zone;
  private readonly sprite: Phaser.GameObjects.Sprite;
  private readonly rays: Phaser.GameObjects.Graphics;
  private readonly halo: Phaser.GameObjects.Graphics;
  private readonly shadow: Phaser.GameObjects.Ellipse;
  private readonly squash = new Spring(0, 520, 13);
  private readonly lean = new Spring(0, 340, 12);
  private readonly hop = new Spring(0, 460, 18);
  private size = 1;
  private feet = { x: 0, y: 0 };
  private time = 0;
  private cheerMs = 0;

  constructor(scene: Phaser.Scene) {
    for (const [pose, { frames, fps, repeat }] of Object.entries(TRUMP_FRAMES)) {
      scene.anims.create({
        key: `trump-${pose}`,
        frames: scene.anims.generateFrameNumbers("trump", { frames }),
        frameRate: fps,
        repeat,
      });
    }
    this.rays = scene.add.graphics().setDepth(DEPTH.rays);
    this.halo = scene.add.graphics().setDepth(DEPTH.rays);
    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * Math.PI * 2;
      this.rays
        .fillStyle(PALETTE.rays, 1)
        .fillTriangle(
          0,
          0,
          Math.cos(angle) * 420,
          Math.sin(angle) * 420,
          Math.cos(angle + 0.26) * 420,
          Math.sin(angle + 0.26) * 420,
        );
    }
    for (let i = 5; i > 0; i--) {
      this.halo.fillStyle(PALETTE.gold, 0.09).fillCircle(0, 0, i * 20);
    }
    this.shadow = scene.add.ellipse(0, 0, 96, 14, 0x00_00_00, 0.4).setDepth(DEPTH.rays);
    this.sprite = scene.add.sprite(0, 0, "trump").setOrigin(0.5, 1).setDepth(DEPTH.trump);
    this.zone = scene.add.zone(0, 0, 10, 10).setOrigin(0).setInteractive({ useHandCursor: true });
    this.pose("idle");
  }

  get handPoint(): Point {
    return { x: this.feet.x, y: this.feet.y - SHEETS.trump.height * this.size * 0.55 };
  }

  place(rect: Rect): void {
    const fit = Math.min((rect.height - 14) / SHEETS.trump.height, rect.width / SHEETS.trump.width);
    this.size = Math.max(0.5, Math.floor(fit * 4) / 4);
    this.feet = { x: Math.round(rect.x + rect.width / 2), y: rect.y + rect.height - 8 };
    this.zone.setPosition(rect.x, rect.y).setSize(rect.width, rect.height);
    this.shadow.setPosition(this.feet.x, this.feet.y).setScale(this.size);
    for (const light of [this.rays, this.halo]) {
      light.setPosition(this.handPoint.x, this.handPoint.y);
    }
  }

  poke(x: number): void {
    this.excitement = Math.min(1, this.excitement + 0.085);
    this.squash.kick(-3.4 - this.excitement * 1.6);
    this.lean.kick(x < this.feet.x ? 1.5 : -1.5);
    if (this.excitement < 0.55 && this.cheerMs <= 0) {
      this.pose("grab", true);
    }
  }

  cheer(ms: number): void {
    this.cheerMs = Math.max(this.cheerMs, ms);
    this.hop.kick(-420);
    this.squash.kick(4);
  }

  update(deltaMs: number): void {
    this.time += deltaMs;
    this.excitement = Math.max(0, this.excitement - deltaMs / 1700);
    this.cheerMs = Math.max(0, this.cheerMs - deltaMs);
    if (this.cheerMs > 0 || this.excitement >= 0.55) {
      this.pose("cheer");
    } else if (this.sprite.anims.getName() !== "trump-grab" || !this.sprite.anims.isPlaying) {
      this.pose("idle");
    }
    const breath = Math.sin(this.time * 0.0032) * 0.012;
    const squash = Phaser.Math.Clamp(this.squash.update(deltaMs) + breath, -0.3, 0.3);
    const lift = Math.min(0, this.hop.update(deltaMs));
    this.sprite
      .setPosition(this.feet.x, this.feet.y + lift)
      .setScale(this.size * (1 - squash * 0.8), this.size * (1 + squash))
      .setRotation(this.lean.update(deltaMs) * 0.9);
    this.shadow.setAlpha(1 + lift / 90);
    const glow = Math.max(this.excitement, this.cheerMs > 0 ? 0.8 : 0);
    this.rays.rotation += (deltaMs / 1000) * (0.1 + glow * 1.4);
    this.rays.setAlpha(0.1 + glow * 0.28);
    this.halo.setAlpha(0.5 + glow * 0.5).setScale(this.size * (1 + glow * 0.35));
  }

  private pose(pose: Pose, restart = false): void {
    this.sprite.play(`trump-${pose}`, !restart);
  }
}
