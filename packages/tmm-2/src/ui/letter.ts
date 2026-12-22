import type Phaser from "phaser";
import { DEPTH } from "../juice/juice.ts";

/** A framed card over a dimmed screen that waits for one tap anywhere. */
export class Letter {
  private readonly scene: Phaser.Scene;
  private readonly root: Phaser.GameObjects.Container;
  private readonly shade: Phaser.GameObjects.Rectangle;
  private readonly card: Phaser.GameObjects.NineSlice;
  private readonly title: Phaser.GameObjects.BitmapText;
  private readonly amount: Phaser.GameObjects.BitmapText;
  private readonly body: Phaser.GameObjects.BitmapText;
  private readonly action: Phaser.GameObjects.BitmapText;
  private close: (() => void) | null = null;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.shade = scene.add.rectangle(0, 0, 10, 10, 0x12_06_0a, 0.78).setInteractive();
    this.card = scene.add.nineslice(0, 0, "panel", 0, 264, 184, 8, 8, 8, 8);
    this.title = scene.add.bitmapText(0, -70, "title", "").setOrigin(0.5).setTint(0xff_d5_4a);
    this.amount = scene.add.bitmapText(0, -40, "cash", "").setOrigin(0.5);
    this.body = scene.add
      .bitmapText(0, -14, "title", "")
      .setOrigin(0.5, 0)
      .setLineSpacing(-5)
      .setCenterAlign();
    this.action = scene.add.bitmapText(0, 70, "title", "").setOrigin(0.5).setTint(0x8d_ff_7a);
    this.root = scene.add
      .container(0, 0, [this.shade, this.card, this.title, this.amount, this.body, this.action])
      .setDepth(DEPTH.overlay)
      .setVisible(false);
    this.shade.on("pointerdown", () => this.dismiss());
    scene.tweens.add({ targets: this.action, alpha: 0.35, duration: 520, yoyo: true, repeat: -1 });
  }

  get open(): boolean {
    return this.root.visible;
  }

  place(width: number, height: number): void {
    this.root.setPosition(Math.round(width / 2), Math.round(height / 2));
    this.shade.setSize(width + 60, height + 60);
  }

  show(
    copy: { title: string; amount: string; body: string; action: string },
    onClose: () => void,
  ): void {
    this.title.setText(copy.title);
    this.amount.setText(copy.amount).setScale(1);
    this.amount.setScale(Math.min(1, 246 / this.amount.width));
    this.body.setText(copy.body).setMaxWidth(236);
    this.action.setText(copy.action);
    this.close = onClose;
    this.root.setVisible(true);
    this.card.setScale(0.8);
    this.scene.tweens.add({ targets: this.card, scale: 1, duration: 320, ease: "Back.easeOut" });
  }

  dismiss(): void {
    if (!this.open) {
      return;
    }
    this.root.setVisible(false);
    this.close?.();
  }
}
