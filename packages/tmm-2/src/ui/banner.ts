import type Phaser from "phaser";
import { FONT_SIZE, PALETTE } from "../art/art.ts";
import { DEPTH } from "../juice/juice.ts";

/** Long enough to read the title and the joke under it. */
const STAY_MS = 4200;

/** A full-width headline for big moments. A new one replaces whatever is up. */
export class Banner {
  private readonly scene: Phaser.Scene;
  private readonly root: Phaser.GameObjects.Container;
  private readonly stripe: Phaser.GameObjects.Rectangle;
  private readonly edge: Phaser.GameObjects.Rectangle;
  private readonly title: Phaser.GameObjects.BitmapText;
  private readonly note: Phaser.GameObjects.BitmapText;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.edge = scene.add.rectangle(0, 0, 10, 56, PALETTE.gold);
    this.stripe = scene.add.rectangle(0, 0, 10, 50, 0x9c_11_1c);
    this.title = scene.add.bitmapText(0, -8, "cash", "").setOrigin(0.5);
    this.note = scene.add.bitmapText(0, 11, "label", "").setOrigin(0.5, 0).setCenterAlign();
    this.root = scene.add
      .container(0, 0, [this.edge, this.stripe, this.title, this.note])
      .setDepth(DEPTH.banner)
      .setVisible(false);
  }

  show(title: string, note: string): void {
    const { width, height } = this.scene.scale;
    this.scene.tweens.killTweensOf([this.root, this.title]);
    this.title.setFont("cash", FONT_SIZE.cash).setText(title);
    if (this.title.width > width - 12) {
      this.title.setFont("title", FONT_SIZE.title);
    }
    this.note.setText(note).setMaxWidth(width - 16);
    const extra = Math.max(0, Math.round(this.note.height) - 8);
    this.edge.setSize(width + 40, 56 + extra).setPosition(0, extra / 2);
    this.stripe.setSize(width + 40, 50 + extra).setPosition(0, extra / 2);
    this.root
      .setPosition(width / 2, Math.round(height * 0.4))
      .setScale(1, 0)
      .setAlpha(1)
      .setVisible(true);
    this.title.setScale(2.2).setX(0);
    this.scene.tweens.add({ targets: this.root, scaleY: 1, duration: 140, ease: "Back.easeOut" });
    this.scene.tweens.add({ targets: this.title, scale: 1, duration: 300, ease: "Back.easeOut" });
    this.scene.tweens.add({
      targets: this.root,
      scaleY: 0,
      delay: STAY_MS,
      duration: 160,
      ease: "Back.easeIn",
      onComplete: () => this.root.setVisible(false),
    });
  }
}
